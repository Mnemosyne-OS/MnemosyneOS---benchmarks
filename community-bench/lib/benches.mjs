/**
 * The three benches. Each takes the same context and returns the summary the
 * result schema carries (apps/license-gate/lib/benchResults.ts).
 *
 * ctx = { baseUrl, model, apiKey, dataset, log, fetchImpl }
 */
import { randomUUID } from 'node:crypto';
import { chat, chatStream, HttpError } from './client.mjs';
import { scoreRecall, scoreToolCall, callFromNative, callFromPrompted, stripThinking } from './score.mjs';

/** The benches this runner knows. A dataset can only pick among these. */
export const BENCHES = {
  speed: {
    title: 'Speed',
    what: 'Time to first token and tokens per second, on a short and a long prompt (3 runs each).',
    minutes: '1 to 5',
  },
  recall: {
    title: 'Notebook recall',
    what: 'Questions about a fictional notebook given in the prompt (~1,500 then ~9,500 tokens). Needs a context of 16k tokens for the long half.',
    minutes: '3 to 30',
  },
  tools: {
    title: 'Tool calling',
    what: 'Eight requests, seven tools: does the model pick the right tool with the right arguments?',
    minutes: '1 to 5',
  },
};

/**
 * Token budget of one recall or tool answer. A reasoning model thinks before it
 * answers, and the thinking counts: at 1 024 tokens LFM2.5-8B-A1B once spent the
 * whole budget thinking on a 10 000-token notebook and returned an empty answer
 * (2026-12-03). 4 096 leaves room for that, and a cut is said on screen.
 */
export const ANSWER_MAX_TOKENS = 4096;

/** A line saying the answer was cut by the budget, or '' when it was not. */
function cutNote(body) {
  return body.choices?.[0]?.finish_reason === 'length'
    ? ` [stopped at the ${ANSWER_MAX_TOKENS}-token budget before answering]`
    : '';
}

const round = (n, d = 1) => (n === null || n === undefined || !Number.isFinite(n) ? null : Math.round(n * 10 ** d) / 10 ** d);

function opts(ctx, timeoutMs) {
  return { apiKey: ctx.apiKey, fetchImpl: ctx.fetchImpl, timeoutMs };
}

export async function runSpeed(ctx) {
  const { cases, runsPerCase } = ctx.dataset.speed;
  // Warm-up: the first request may load the model from disk. Timed apart, so
  // the load does not pollute the first measured run.
  let warmupMs = null;
  try {
    const w = await chat(ctx.baseUrl, { model: ctx.model, messages: [{ role: 'user', content: 'Say OK.' }], max_tokens: 8, temperature: 0 }, opts(ctx, 600000));
    warmupMs = round(w.ms, 0);
  } catch (err) {
    ctx.log(`  warm-up failed: ${err.message}`);
  }
  const runs = [];
  for (const c of cases) {
    for (let i = 0; i < runsPerCase; i++) {
      try {
        // A fresh tag at the very START of each prompt: llama.cpp and Ollama reuse
        // a cached prefix, and runs 2 and 3 of the same text would otherwise time
        // the cache instead of the prompt processing.
        const prompt = `(run ${randomUUID().slice(0, 8)})
${c.prompt}`;
        const s = await chatStream(
          ctx.baseUrl,
          { model: ctx.model, messages: [{ role: 'user', content: prompt }], max_tokens: c.maxTokens, temperature: 0.7, seed: i },
          opts(ctx, 600000),
        );
        const promptTokens = s.usage?.prompt_tokens ?? s.timings?.prompt_n ?? null;
        const outputTokens = s.usage?.completion_tokens ?? s.timings?.predicted_n ?? s.chunks;
        let genTokPerSec;
        let promptTokPerSec;
        let source;
        if (s.timings?.predicted_per_second) {
          genTokPerSec = s.timings.predicted_per_second;
          promptTokPerSec = s.timings.prompt_per_second ?? null;
          source = 'server';
        } else {
          genTokPerSec = s.genMs && outputTokens > 1 ? (outputTokens - 1) / (s.genMs / 1000) : null;
          // Includes the request overhead, so it reads a little low; said by `source`.
          promptTokPerSec = promptTokens && s.ttftMs ? promptTokens / (s.ttftMs / 1000) : null;
          source = 'client';
        }
        const run = {
          case: c.id,
          promptTokens,
          outputTokens,
          ttftMs: round(s.ttftMs, 0),
          genTokPerSec: round(genTokPerSec),
          promptTokPerSec: round(promptTokPerSec),
          source,
        };
        runs.push(run);
        ctx.log(`  ${c.id} #${i + 1}: ${run.genTokPerSec ?? '?'} tok/s, first token ${run.ttftMs ?? '?'} ms`);
      } catch (err) {
        ctx.log(`  ${c.id} #${i + 1} failed: ${err.message}`);
      }
    }
  }
  return { warmupMs, runs };
}

export async function runRecall(ctx) {
  const r = ctx.dataset.recall;
  const byId = new Map(r.questions.map((q) => [q.id, q]));
  const cases = [];
  let truncatedSuspected = false;
  for (const step of r.plan) {
    const q = byId.get(step.question);
    const notes = r.haystacks[step.size];
    if (!q || notes === undefined) continue;
    const messages = [
      { role: 'system', content: r.system },
      { role: 'user', content: `My notes:\n${notes}\n\nQuestion: ${q.question}` },
    ];
    try {
      const { body, ms } = await chat(ctx.baseUrl, { model: ctx.model, messages, max_tokens: ANSWER_MAX_TOKENS, temperature: 0 }, opts(ctx, 600000));
      const answer = body.choices?.[0]?.message?.content ?? '';
      const promptTokens = body.usage?.prompt_tokens ?? null;
      // A server that silently cut the prompt to its context window reports far
      // fewer prompt tokens than the notebook holds (Ollama does this by default).
      if (promptTokens !== null && promptTokens < notes.length / 4 / 2) truncatedSuspected = true;
      const ok = scoreRecall(answer, q);
      cases.push({ id: q.id, size: step.size, ok, ms: round(ms, 0), promptTokens });
      ctx.log(`  ${q.id} (${step.size}): ${ok ? 'right' : 'wrong'} — ${stripThinking(answer).slice(0, 80).replace(/\s+/g, ' ')}${cutNote(body)}`);
    } catch (err) {
      // A context-window refusal is a wrong answer for this machine's setup, and
      // says so on the screen; the run goes on.
      cases.push({ id: q.id, size: step.size, ok: false, ms: null, promptTokens: null });
      ctx.log(`  ${q.id} (${step.size}) failed: ${err.message}`);
      if (err instanceof HttpError && /context|too long|exceed/i.test(err.body)) truncatedSuspected = true;
    }
  }
  return { asked: cases.length, correct: cases.filter((c) => c.ok).length, truncatedSuspected, cases };
}

function promptedSystem(t) {
  return `${t.system}\n\nTools available (JSON Schema):\n${JSON.stringify(t.tools.map((x) => x.function))}\n\n` +
    'Reply with ONE JSON object and nothing else: {"tool": "<name>", "arguments": {...}} to call a tool, ' +
    'or {"tool": null, "answer": "<text>"} when no tool fits.';
}

async function oneToolCase(ctx, c, mode) {
  const t = ctx.dataset.tools;
  if (mode === 'native') {
    const { body, ms } = await chat(
      ctx.baseUrl,
      {
        model: ctx.model,
        messages: [{ role: 'system', content: t.system }, { role: 'user', content: c.request }],
        tools: t.tools,
        tool_choice: 'auto',
        max_tokens: ANSWER_MAX_TOKENS,
        temperature: 0,
      },
      opts(ctx, 300000),
    );
    return { call: callFromNative(body.choices?.[0]?.message), ms, cut: cutNote(body) };
  }
  const { body, ms } = await chat(
    ctx.baseUrl,
    {
      model: ctx.model,
      messages: [{ role: 'system', content: promptedSystem(t) }, { role: 'user', content: c.request }],
      max_tokens: ANSWER_MAX_TOKENS,
      temperature: 0,
    },
    opts(ctx, 300000),
  );
  return { call: callFromPrompted(body.choices?.[0]?.message?.content ?? ''), ms, cut: cutNote(body) };
}

export async function runTools(ctx) {
  const t = ctx.dataset.tools;
  let mode = 'native';
  const cases = [];
  for (let i = 0; i < t.cases.length; i++) {
    const c = t.cases[i];
    try {
      const { call, ms, cut } = await oneToolCase(ctx, c, mode);
      const s = scoreToolCall(call, c);
      cases.push({ id: c.id, ...s, ms: round(ms, 0) });
      ctx.log(`  ${c.id}: ${s.ok ? 'right' : 'wrong'} — called ${call.name ?? 'nothing'}${cut}`);
    } catch (err) {
      // A server without the `tools` field refuses the very first case: start
      // over in prompted mode, once, and say which mode the numbers are from.
      if (mode === 'native' && i === 0 && err instanceof HttpError && err.status >= 400 && err.status < 500) {
        ctx.log(`  this server refused native tool calls (${err.message.slice(0, 80)}); switching to JSON-in-text`);
        mode = 'prompted';
        i = -1;
        continue;
      }
      cases.push({ id: c.id, ok: false, rightTool: false, argsOk: false, ms: null });
      ctx.log(`  ${c.id} failed: ${err.message}`);
    }
  }
  return { asked: cases.length, correct: cases.filter((c) => c.ok).length, mode, cases };
}

export const RUNNERS = { speed: runSpeed, recall: runRecall, tools: runTools };
