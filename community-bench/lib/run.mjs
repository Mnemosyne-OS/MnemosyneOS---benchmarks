/**
 * The part of a run that the terminal and the web page share: run the chosen
 * benches, build the result, write it to disk. One code path, so a result from
 * the page and a result from the terminal are the same instrument.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { BENCHES, RUNNERS } from './benches.mjs';

export const RUNNER_VERSION = '0.2.0';
export const SCHEMA_VERSION = 1;

/**
 * The model id as it may be published. llama-server lists the path given to
 * `-m` as the id (C:\Users\<name>\models\x.gguf): a path keeps only its
 * file name, so no username reaches a public issue. A Hugging Face style id
 * (`org/model`) is kept whole.
 */
export function publicModelName(id) {
  const s = String(id);
  const isPath = s.includes('\\') || /^([A-Za-z]:|\/|~)/.test(s);
  return (isPath ? s.split(/[\\/]/).filter(Boolean).pop() ?? s : s).slice(0, 160);
}

export function serverName(baseUrl) {
  const port = new URL(baseUrl).port;
  return { 11434: 'ollama', 1234: 'lm-studio', 8080: 'llama.cpp', 8000: 'vllm', 1337: 'jan', 5001: 'koboldcpp' }[port] ?? 'openai-compatible';
}

/** Bench keys from a list, refusing one this runner does not know. */
export function checkBenches(list) {
  const unknown = list.filter((b) => !RUNNERS[b]);
  if (unknown.length) throw new Error(`Unknown bench: ${unknown.join(', ')}`);
  return list;
}

/**
 * Run the chosen benches and return the result object.
 *
 * @param {{ baseUrl: string, model: string, quant?: string|null, apiKey?: string, machine: object,
 *   chosen: string[], dataset: object, sha256: string, log: (s: string) => void,
 *   onStep?: (key: string, index: number, total: number) => void,
 *   fetchImpl?: typeof fetch, now: () => number }} o
 */
export async function runBenches(o) {
  const startedAt = new Date(o.now()).toISOString();
  const benches = {};
  const ctx = { baseUrl: o.baseUrl, model: o.model, apiKey: o.apiKey, dataset: o.dataset, log: o.log, fetchImpl: o.fetchImpl };
  for (const [i, key] of o.chosen.entries()) {
    o.onStep?.(key, i, o.chosen.length);
    o.log(`\n▶ ${BENCHES[key].title}`);
    benches[key] = await RUNNERS[key](ctx);
  }
  return {
    schema: SCHEMA_VERSION,
    runner: RUNNER_VERSION,
    dataset: { id: o.dataset.id, version: String(o.dataset.version), sha256: o.sha256 },
    startedAt,
    finishedAt: new Date(o.now()).toISOString(),
    machine: o.machine,
    engine: { server: serverName(o.baseUrl), model: publicModelName(o.model), quant: o.quant ? String(o.quant).slice(0, 40) : null },
    benches,
  };
}

/** Write the result as JSON in `dir` (created if missing); returns the file path. */
export async function saveResult(result, dir = 'community-bench-results') {
  const out = resolve(dir);
  await mkdir(out, { recursive: true });
  const slug = result.engine.model.replace(/[^a-z0-9.-]+/gi, '_').slice(0, 60);
  const file = join(out, `${result.startedAt.replace(/[:.]/g, '-')}-${slug}.json`);
  await writeFile(file, JSON.stringify(result, null, 2) + '\n', 'utf8');
  return file;
}

export const CUT_PROMPT_ADVICE =
  'The server seems to cut long prompts. In Ollama, raise the context (OLLAMA_CONTEXT_LENGTH=16384) and run again for a fair recall score.';
