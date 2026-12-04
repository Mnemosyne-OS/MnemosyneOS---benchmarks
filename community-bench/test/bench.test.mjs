/**
 * The runner end to end, against a fake OpenAI-compatible server and a fake
 * gate, both on 127.0.0.1. No model, no network.
 *
 *   node --test tools/community-bench/test/bench.test.mjs
 *
 * With WRITE_FIXTURE=1 it rewrites test/fixtures/sample-result.json, the
 * result the gate's own test parses (apps/license-gate/lib/benchResults.test.ts).
 * Without it, it checks that its output has exactly the fixture's fields, so a
 * field added on one side and not the other fails one of the two suites.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { main, parseArgs, publicModelName } from '../bench.mjs';
import { loadDataset, datasetHash, DATASET_SHA256, LOCAL_DATASET } from '../lib/dataset.mjs';
import { scoreRecall, scoreToolCall, callFromPrompted, firstJsonObject } from '../lib/score.mjs';
import { githubIssueUrl, MAX_ISSUE_URL } from '../lib/send.mjs';
import { startUi } from '../lib/ui-server.mjs';
import { normalizeBaseUrl } from '../lib/client.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const { dataset } = await loadDataset({ url: '' });

/** Answers the fake model gives: right for every recall question but q04, where it gives the stale room. */
function recallAnswer(userText) {
  const q = dataset.recall.questions.find((x) => userText.endsWith(`Question: ${x.question}`));
  if (!q) return 'I do not know.';
  if (q.id === 'q04') return 'Room 214.';
  return `<think>looking</think>It is ${q.expect[0]}.`;
}

/** A fake server. `nativeTools: false` makes it refuse the tools field, like an old server. */
function fakeModelServer({ nativeTools = true, cutRecall = false } = {}) {
  const seen = [];
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.end(JSON.stringify({ data: [{ id: 'fake-7b' }] }));
      return;
    }
    const body = JSON.parse(raw || '{}');
    seen.push(body);
    if (body.stream) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const w of ['Hello', ' quiet', ' lake']) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: w } }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 40, completion_tokens: 3 }, timings: { predicted_per_second: 42.5, prompt_per_second: 900.2, predicted_n: 3, prompt_n: 40 } })}\n\n`);
      res.end('data: [DONE]\n\n');
      return;
    }
    if (body.tools && !nativeTools) {
      res.writeHead(400);
      res.end('tools are not supported');
      return;
    }
    const user = body.messages.at(-1).content;
    const sys = body.messages[0].content;
    let message;
    const tc = dataset.tools.cases.find((c) => c.request === user);
    if (tc) {
      const args = Object.fromEntries(Object.entries(tc.args).map(([k, v]) => [k, typeof v === 'number' ? v : `x ${v} y`]));
      // Wrong on t05 (no call), right on the others.
      const name = tc.id === 't05' ? null : tc.tool;
      if (body.tools) {
        message = name ? { role: 'assistant', content: '', tool_calls: [{ type: 'function', function: { name, arguments: JSON.stringify(args) } }] } : { role: 'assistant', content: 'Done.' };
      } else {
        assert.match(sys, /ONE JSON object/);
        message = { role: 'assistant', content: `Sure:\n\`\`\`json\n${JSON.stringify(name ? { tool: name, arguments: args } : { tool: null, answer: 'ok' })}\n\`\`\`` };
      }
    } else {
      message = { role: 'assistant', content: user === 'Say OK.' ? 'OK' : recallAnswer(user) };
    }
    // A reasoning model that thought until the budget ran out: no visible answer.
    if (cutRecall && user.startsWith('My notes:')) {
      res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '', reasoning_content: 'We need to find…' }, finish_reason: 'length' }], usage: { prompt_tokens: Math.round(user.length / 4), completion_tokens: body.max_tokens } }));
      return;
    }
    res.end(JSON.stringify({ choices: [{ message, finish_reason: 'stop' }], usage: { prompt_tokens: Math.round(user.length / 4), completion_tokens: 5 } }));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, seen, url: `http://127.0.0.1:${server.address().port}` })));
}

function fakeGate(status = 200, answer = { ok: true, id: 'bench_1' }) {
  const got = [];
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    got.push(JSON.parse(raw));
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(answer));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, got, url: `http://127.0.0.1:${server.address().port}/api/bench/submit` })));
}

function io(answers = []) {
  const lines = [];
  const asked = [];
  return {
    lines,
    asked,
    ask: async (q, def) => {
      asked.push(q);
      return answers.length ? answers.shift() : def;
    },
    log: (s) => lines.push(String(s)),
    fetchImpl: fetch,
    now: () => Date.parse('2026-12-03T10:00:00Z'),
    noBrowser: true,
  };
}

const outDir = join(tmpdir(), `community-bench-test-${process.pid}`);

/** Every field path of a JSON value, array items folded into `[]`. */
function fieldPaths(v, prefix = '', out = new Set()) {
  if (Array.isArray(v)) v.forEach((x) => fieldPaths(x, `${prefix}[]`, out));
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      out.add(`${prefix}.${k}`);
      fieldPaths(x, `${prefix}.${k}`, out);
    }
  }
  return [...out].sort();
}

test('the pinned sha256 is the shipped dataset, CRLF or not', async () => {
  const text = await readFile(LOCAL_DATASET, 'utf8');
  assert.equal(datasetHash(text), DATASET_SHA256);
  assert.equal(datasetHash(text.replace(/\n/g, '\r\n')), DATASET_SHA256);
});

test('a dataset that is not the pinned one is refused by name', async () => {
  const fetchImpl = async () => new Response('{"id":"other"}', { status: 200 });
  await assert.rejects(loadDataset({ url: 'https://example.invalid/d.json', fetchImpl }), /not the pinned one/);
});

test('an unreachable GitHub falls back to the shipped copy', async () => {
  const fetchImpl = async () => { throw new Error('offline'); };
  const r = await loadDataset({ url: 'https://example.invalid/d.json', fetchImpl });
  assert.equal(r.source, LOCAL_DATASET);
});

test('recall scoring: the stale value alone is wrong; naming it next to the current one is fine', () => {
  const q04 = dataset.recall.questions.find((q) => q.id === 'q04');
  assert.equal(scoreRecall('Room 309.', q04), true);
  assert.equal(scoreRecall('Room 214.', q04), false);
  assert.equal(scoreRecall('It was 214, now 309.', q04), true);
  const q06 = dataset.recall.questions.find((q) => q.id === 'q06');
  assert.equal(scoreRecall('Hazelnuts, not almonds.', q06), true);
  const q12 = dataset.recall.questions.find((q) => q.id === 'q12');
  assert.equal(scoreRecall('On the 1st June.', q12), true);
  assert.equal(scoreRecall('<think>214?</think>Room 309', q04), true);
  assert.equal(scoreRecall('', q04), false);
});

test('tool scoring: right tool, right arguments, and "no tool" when none fits', () => {
  const t06 = dataset.tools.cases.find((c) => c.id === 't06');
  assert.deepEqual(scoreToolCall({ name: 'convert_currency', args: { amount: 250, from: 'USD', to: 'EUR' } }, t06).ok, true);
  assert.equal(scoreToolCall({ name: 'convert_currency', args: { amount: 25, from: 'USD', to: 'EUR' } }, t06).ok, false);
  const t08 = dataset.tools.cases.find((c) => c.id === 't08');
  assert.equal(scoreToolCall({ name: null, args: {} }, t08).ok, true);
  assert.equal(scoreToolCall({ name: 'add_todo', args: {} }, t08).ok, false);
  assert.deepEqual(callFromPrompted('ok {"tool":"set_timer","arguments":{"minutes":12}} done'), { name: 'set_timer', args: { minutes: 12 } });
  assert.equal(firstJsonObject('{ not json } then {"a":"}"}').a, '}');
});

test('end to end: three benches, the result shown in full, sent to the gate only when chosen', async () => {
  const model = await fakeModelServer();
  const gate = await fakeGate();
  try {
    const r2 = await main(
      { baseUrl: model.url, model: 'fake-7b', quant: 'Q4_K_M', gpu: 'Test GPU 8 GB', benches: 'speed,recall,tools', send: 'gate', out: outDir, datasetUrl: '', gateUrl: gate.url },
      io(),
    );
    assert.equal(r2.status, 'sent');
    assert.equal(gate.got.length, 1);
    const sent = gate.got[0];
    assert.deepEqual(sent, r2.result);

    // Speed: the server's own timings win over the runner's clock.
    assert.equal(sent.benches.speed.runs.length, 6);
    assert.equal(sent.benches.speed.runs[0].genTokPerSec, 42.5);
    assert.equal(sent.benches.speed.runs[0].source, 'server');
    // Recall: every planned question, q04 wrong on both sizes (stale room).
    assert.equal(sent.benches.recall.asked, dataset.recall.plan.length);
    const wrong = sent.benches.recall.cases.filter((c) => !c.ok).map((c) => c.id);
    assert.deepEqual([...new Set(wrong)], ['q04']);
    assert.equal(sent.benches.recall.correct, dataset.recall.plan.length - wrong.length);
    // Tools: native mode, t05 wrong.
    assert.equal(sent.benches.tools.mode, 'native');
    assert.deepEqual(sent.benches.tools.cases.filter((c) => !c.ok).map((c) => c.id), ['t05']);

    // Nothing personal rides along.
    const text = JSON.stringify(sent);
    const os = await import('node:os');
    assert.ok(!text.includes(os.hostname()), 'hostname leaked');
    assert.ok(!text.includes(os.userInfo().username), 'username leaked');
    assert.ok(!text.includes(os.homedir().replace(/\\/g, '\\\\')), 'home path leaked');
    assert.equal(sent.machine.gpuNote, 'Test GPU 8 GB');

    // Each speed prompt starts with its own tag, so no run times a cached prefix.
    const speedPrompts = model.seen.filter((b) => b.stream).map((b) => b.messages[0].content);
    assert.equal(new Set(speedPrompts).size, speedPrompts.length);

    // The fixture the gate's test parses: same fields, or one side drifted.
    const fixturePath = join(HERE, 'fixtures', 'sample-result.json');
    if (process.env.WRITE_FIXTURE === '1') {
      await mkdir(dirname(fixturePath), { recursive: true });
      await writeFile(fixturePath, JSON.stringify({ ...sent, machine: { ...sent.machine, cpu: 'Fixture CPU', osRelease: '10.0', gpus: [] } }, null, 2) + '\n');
    }
    const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
    assert.deepEqual(fieldPaths(sent), fieldPaths(fixture));
  } finally {
    model.server.close();
    gate.server.close();
  }
});

test('a server that refuses the tools field is benched in prompted mode, and says so', async () => {
  const model = await fakeModelServer({ nativeTools: false });
  try {
    const r = await main({ baseUrl: model.url, model: 'fake-7b', quant: '', gpu: 'x', benches: 'tools', send: 'file', out: outDir, datasetUrl: '' }, io());
    assert.equal(r.status, 'kept');
    assert.equal(r.result.benches.tools.mode, 'prompted');
    assert.equal(r.result.benches.tools.asked, dataset.tools.cases.length);
    assert.equal(r.result.benches.tools.correct, dataset.tools.cases.length - 1);
  } finally {
    model.server.close();
  }
});

test('interactive: a bench refused is not run, and the default is to keep the file', async () => {
  const model = await fakeModelServer();
  try {
    // server, model (from the list), quant, then speed=y recall=n tools=n, then Enter at "share?".
    const t = io([model.url, '1', '', 'y', 'n', 'n', '']);
    const r = await main({ gpu: 'x', out: outDir, datasetUrl: '' }, t);
    assert.equal(r.status, 'kept');
    assert.deepEqual(Object.keys(r.result.benches), ['speed']);
    assert.equal(r.result.engine.model, 'fake-7b');
    assert.ok(model.seen.every((b) => !b.tools), 'tools bench ran although refused');
    assert.ok(t.lines.some((l) => l.includes('exactly as it would be sent')), 'the JSON was not shown before the choice');
  } finally {
    model.server.close();
  }
});

test('an answer cut by the token budget is said on screen, and the budget leaves room to think', async () => {
  const model = await fakeModelServer({ cutRecall: true });
  try {
    const t = io();
    const r = await main({ baseUrl: model.url, model: 'fake-7b', quant: '', gpu: 'x', benches: 'recall', send: 'file', out: outDir, datasetUrl: '' }, t);
    assert.equal(r.result.benches.recall.correct, 0);
    assert.ok(t.lines.some((l) => /stopped at the 4096-token budget/.test(l)), 'the cut was not said');
    // 1 024 was too small for a reasoning model on the long notebook (2026-12-03).
    assert.ok(model.seen.every((b) => b.max_tokens >= 4096));
  } finally {
    model.server.close();
  }
});

test('a gate refusal is told in words and the file stays', async () => {
  const model = await fakeModelServer();
  const gate = await fakeGate(429, { error: 'daily_full' });
  try {
    const t = io();
    const r = await main({ baseUrl: model.url, model: 'fake-7b', quant: '', gpu: 'x', benches: 'tools', send: 'gate', out: outDir, datasetUrl: '', gateUrl: gate.url }, t);
    assert.equal(r.status, 'send_failed');
    assert.ok(t.lines.some((l) => /all the results it accepts today/.test(l)));
  } finally {
    model.server.close();
    gate.server.close();
    await rm(outDir, { recursive: true, force: true });
  }
});

test('a model id that is a file path keeps only its file name', () => {
  assert.equal(publicModelName('C:\\Users\\marie\\models\\qwen3-8b-Q4_K_M.gguf'), 'qwen3-8b-Q4_K_M.gguf');
  assert.equal(publicModelName('/home/marie/models/x.gguf'), 'x.gguf');
  assert.equal(publicModelName('~/m/x.gguf'), 'x.gguf');
  assert.equal(publicModelName('unsloth/Qwen3-30B-A3B-GGUF'), 'unsloth/Qwen3-30B-A3B-GGUF');
  assert.equal(publicModelName('qwen3:8b'), 'qwen3:8b');
});

test('flags: --kebab-case maps to camelCase, a flag without value is refused', () => {
  assert.deepEqual(parseArgs(['--base-url', 'http://x', '--api-key-env', 'K']), { baseUrl: 'http://x', apiKeyEnv: 'K' });
  assert.throws(() => parseArgs(['--model']), /needs a value/);
  assert.throws(() => parseArgs(['stray']), /Unknown argument/);
});

test('server address: a bare host:port means http, /v1 is added, other schemes are refused', () => {
  assert.equal(normalizeBaseUrl('localhost:11434'), 'http://localhost:11434/v1');
  assert.equal(normalizeBaseUrl('127.0.0.1:1234/v1/'), 'http://127.0.0.1:1234/v1');
  assert.equal(normalizeBaseUrl('https://box.lan:8000'), 'https://box.lan:8000/v1');
  assert.throws(() => normalizeBaseUrl('file:///etc/passwd'), /Not an http/);
  assert.throws(() => normalizeBaseUrl('ollama'), /Not an http/);
});

test('GitHub link: the JSON inline when it fits, a request to attach the file when not', () => {
  const small = { engine: { model: 'm' }, machine: { gpus: ['g'], cpu: 'c' }, benches: {} };
  assert.equal(githubIssueUrl(small).inline, true);
  const big = { ...small, pad: 'x'.repeat(MAX_ISSUE_URL) };
  const r = githubIssueUrl(big, { filePath: 'r.json' });
  assert.equal(r.inline, false);
  assert.ok(r.url.length < MAX_ISSUE_URL);
  assert.ok(decodeURIComponent(r.url.replace(/\+/g, ' ')).includes('r.json'));
});

// ---- The page server (lib/ui-server.mjs) ----

const MACHINE = { platform: 'linux', osRelease: '6.0', arch: 'x64', cpu: 'Fake CPU', cpuCores: 8, ramGb: 16, gpus: [], gpuNote: null };

async function page(opts = {}) {
  const ui = await startUi({ port: 0, openBrowser: false, out: outDir, datasetUrl: '', machine: MACHINE, now: () => Date.parse('2026-12-03T10:00:00Z'), ...opts });
  const call = (path, body, headers = {}) =>
    fetch(`http://127.0.0.1:${ui.port}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-bench-token': ui.token, 'content-type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  return { ui, call };
}

/** Read the event stream until `done` or `failed`; returns every event in order. */
async function readEvents(ui) {
  const res = await fetch(`http://127.0.0.1:${ui.port}/api/events?t=${ui.token}`);
  const events = [];
  let buf = '';
  const dec = new TextDecoder();
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const event = /^event: (.*)$/m.exec(block)?.[1];
      const data = JSON.parse(/^data: (.*)$/m.exec(block)?.[1] ?? 'null');
      events.push({ event, data });
      // Returning from inside `for await` cancels the stream.
      if (event === 'done' || event === 'failed') return events;
    }
  }
  return events;
}

test('page: the HTML is served with a CSP, and every API call needs the token', async () => {
  const { ui, call } = await page();
  try {
    const home = await fetch(`http://127.0.0.1:${ui.port}/`);
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-security-policy'), /connect-src 'self'/);
    assert.match(await home.text(), /Mnemosyne community bench/);
    assert.equal((await call('/api/state', null, { 'x-bench-token': 'wrong' })).status, 401);
    assert.equal((await fetch(`http://127.0.0.1:${ui.port}/api/state`)).status, 401);
    const state = await (await call('/api/state')).json();
    assert.equal(state.dataset.sha256, DATASET_SHA256);
    assert.deepEqual(Object.keys(state.benches), ['speed', 'recall', 'tools']);
  } finally {
    await ui.close();
  }
});

test('page: a request carrying another Host is refused (DNS rebinding)', async () => {
  const { ui } = await page();
  try {
    const status = await new Promise((ok, fail) => {
      const req = http.request({ host: '127.0.0.1', port: ui.port, path: `/api/state?t=${ui.token}`, headers: { host: `evil.example:${ui.port}` } }, (res) => {
        res.resume();
        ok(res.statusCode);
      });
      req.on('error', fail);
      req.end();
    });
    assert.equal(status, 403);
  } finally {
    await ui.close();
  }
});

test('page: a full run streams its steps, the result matches the terminal one, then goes to the gate', async () => {
  const model = await fakeModelServer();
  const gate = await fakeGate();
  const { ui, call } = await page({ gateUrl: gate.url });
  try {
    const models = await (await call('/api/models', { baseUrl: model.url })).json();
    assert.deepEqual(models.models, ['fake-7b']);
    assert.equal((await call('/api/send', { where: 'gate' })).status, 409, 'nothing to send before a run');
    const started = await call('/api/run', { baseUrl: model.url, model: 'fake-7b', quant: 'Q4_K_M', gpuNote: 'Radeon 16 GB', benches: ['speed', 'recall', 'tools'] });
    assert.equal(started.status, 202);
    assert.equal((await call('/api/run', { baseUrl: model.url, model: 'fake-7b', benches: ['speed'] })).status, 409, 'one run at a time');
    const events = await readEvents(ui);
    assert.deepEqual(events[0], { event: 'start', data: { benches: ['speed', 'recall', 'tools'] } });
    assert.deepEqual(events.filter((e) => e.event === 'step').map((e) => e.data.index), [0, 1, 2]);
    const done = events.at(-1);
    assert.equal(done.event, 'done');
    const { result } = done.data;
    assert.equal(result.machine.gpuNote, 'Radeon 16 GB');
    assert.equal(result.engine.quant, 'Q4_K_M');
    assert.equal(result.benches.recall.correct, result.benches.recall.asked - 2);
    const fixture = JSON.parse(await readFile(join(HERE, 'fixtures', 'sample-result.json'), 'utf8'));
    assert.deepEqual(fieldPaths(result), fieldPaths(fixture), 'the page and the terminal build the same result');
    // A page reloaded after the run sees it.
    assert.equal((await (await call('/api/state')).json()).last.file, done.data.file);
    const sent = await (await call('/api/send', { where: 'gate' })).json();
    assert.equal(sent.ok, true);
    assert.equal(gate.got.length, 1);
    assert.deepEqual(gate.got[0], result);
    assert.equal((await call('/api/send', { where: 'gate' })).status, 409, 'the same result is not sent twice');
    assert.equal((await (await call('/api/state')).json()).sent, 'bench_1', 'a reloaded page knows it was sent');
    const gh = await (await call('/api/send', { where: 'github' })).json();
    assert.match(gh.url, /^https:\/\/github\.com\/Mnemosyne-OS\/MnemosyneOS---benchmarks\/issues\/new\?/);
    assert.equal(gate.got.length, 1, 'the GitHub link sends nothing');
  } finally {
    await ui.close();
    model.server.close();
    gate.server.close();
  }
});

test('page: a run without model or test, or with an unknown test, is refused', async () => {
  const { ui, call } = await page();
  try {
    assert.equal((await call('/api/run', { baseUrl: 'http://127.0.0.1:1/v1', model: '', benches: ['speed'] })).status, 400);
    assert.equal((await call('/api/run', { baseUrl: 'http://127.0.0.1:1/v1', model: 'm', benches: [] })).status, 400);
    assert.equal((await call('/api/run', { baseUrl: 'http://127.0.0.1:1/v1', model: 'm', benches: ['steal'] })).status, 400);
  } finally {
    await ui.close();
  }
});
