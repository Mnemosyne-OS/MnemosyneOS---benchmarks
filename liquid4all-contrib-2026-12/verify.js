#!/usr/bin/env node
// Recomputes data.json (every figure quoted in SUMMARY.md and in the comments on
// Liquid4All/docs#130, onnx-export#113 and onnx-export#114) from the raw job files in jobs/.
// Exit 0 when data.json matches the logs, 1 otherwise. `node verify.js --write` rewrites it.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const here = __dirname;
const job = (id) => path.join(here, 'jobs', id);
const log = (id) => fs.readFileSync(path.join(job(id), 'output.log'), 'utf8');
const lines = (id, re) => [...log(id).matchAll(re)];
const num = (s) => Number(s);

function fisherOneSided(a, b, c, d) {
  // P(X >= a) for the table [[a, b], [c, d]] with fixed margins (hypergeometric).
  const lf = (n) => { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s; };
  const lc = (n, k) => lf(n) - lf(k) - lf(n - k);
  const r1 = a + b, c1 = a + c, n = a + b + c + d;
  let p = 0;
  for (let k = a; k <= Math.min(r1, c1); k++) p += Math.exp(lc(r1, k) + lc(n - r1, c1 - k) - lc(n, c1));
  return p;
}

// Whitespace between </think> and the next text, counted per call class. Generations
// without a </think> are counted apart.
function afterThink(gens) {
  const out = {};
  for (const g of gens) {
    const i = g.text.indexOf('</think>');
    let key = 'no </think>';
    if (i >= 0) {
      const ws = g.text.slice(i + '</think>'.length).match(/^[ \t\r\n]*/)[0];
      key = ws === '' ? 'nothing' : JSON.stringify(ws);
    }
    out[key] ??= {};
    out[key][g.class] = (out[key][g.class] ?? 0) + 1;
  }
  return out;
}

// --- docs#130: tool-call format, 20 samples per cell (job 21b8) ---
function toolcall() {
  const id = '20261203-053730-21b8';
  const metrics = JSON.parse(fs.readFileSync(path.join(job(id), 'artifacts', 'metrics.json'), 'utf8'));
  const gens = fs.readFileSync(path.join(job(id), 'artifacts', 'generations.jsonl'), 'utf8')
    .trim().split('\n').map((l) => JSON.parse(l));
  const out = { model: metrics.model, temperature: metrics.temperature, samplesPerCell: metrics.samples, maxTokens: metrics.maxTokens, variants: {} };
  for (const v of ['stock', 'directive']) {
    const tool = gens.filter((g) => g.variant === v && g.scenario !== 'no-tool-needed');
    const none = gens.filter((g) => g.variant === v && g.scenario === 'no-tool-needed');
    const count = (cls) => tool.filter((g) => g.class === cls).length;
    const cut = tool.filter((g) => g.stop === 'limit');
    const good = tool.filter((g) => g.class === 'pythonic');
    // Quoting of the string arguments inside well-formed calls.
    const quote = { double: 0, single: 0, mixedOrNone: 0 };
    for (const g of good) {
      const body = g.text.split('</think>').pop();
      const call = body.match(/<\|tool_call_start\|>([\s\S]*?)<\|tool_call_end\|>/)[1];
      const d = /=\s*"/.test(call), s = /=\s*'/.test(call);
      quote[d && !s ? 'double' : s && !d ? 'single' : 'mixedOrNone']++;
    }
    out.variants[v] = {
      wellFormed: `${good.length}/${tool.length}`,
      withoutSentinels: count('bare-pythonic'),
      json: count('json'),
      cutAtMaxTokens: cut.length,
      wellFormedExcludingCut: `${good.length}/${tool.length - cut.length}`,
      proseWhenNoToolNeeded: `${none.filter((g) => g.class === 'prose').length}/${none.length}`,
      quoting: quote,
      // What the model writes right after </think>, against the class of the call
      // (added 2026-12-10 for the question on LiquidAI/LFM2.5-8B-A1B discussion #36).
      afterThink: afterThink(tool),
      perScenario: Object.fromEntries(metrics.rows.filter((r) => r.variant === v).map((r) => [r.scenario, r.counts])),
    };
  }
  const s = out.variants.stock, d = out.variants.directive;
  const [sg, sn] = s.wellFormedExcludingCut.split('/').map(num);
  const [dg, dn] = d.wellFormedExcludingCut.split('/').map(num);
  out.fisherOneSidedP = Number(fisherOneSided(sg, sn - sg, dg, dn - dg).toPrecision(2));
  return out;
}

// --- docs#130: format_arg_value round trip (job 1d73) ---
function escape() {
  const id = '20261203-112043-1d73';
  const rows = JSON.parse(fs.readFileSync(path.join(job(id), 'artifacts', 'escape.json'), 'utf8'));
  const out = {};
  for (const v of ['stock', 'issue', 'tojson']) {
    const mine = rows.filter((r) => r.variant === v);
    out[v] = { roundTrip: `${mine.filter((r) => r.verdict === 'ok').length}/${mine.length}`, fails: mine.filter((r) => r.verdict !== 'ok').map((r) => `${r.case}: ${r.verdict}`) };
  }
  return out;
}

// --- onnx-export#114: d1-2B int8 on OpenVINO ---
function openvino() {
  const rx = /^(\S+) (\w+): (\d+)\/(\d+) within q8 bounds, first ([\d.]+) ms, median ([\d.]+) ms/gm;
  const read = (id) => {
    const o = {};
    for (const m of lines(id, rx)) {
      (o[m[1]] ??= {})[m[2]] = { within: `${m[3]}/${m[4]}`, firstMs: num(m[5]), medianMs: num(m[6]) };
    }
    return o;
  };
  const metrics = JSON.parse(fs.readFileSync(path.join(job('20261203-031826-b38e'), 'artifacts', 'metrics.json'), 'utf8'));
  const cli = {};
  for (const block of log('20261203-053353-86a5').split(/^== /m).slice(1)) {
    const dev = block.split('\n')[0].trim();
    const first = block.match(/first call: ([\d.]+) ms/), more = block.match(/(\d+) more calls: ([\d.]+) ms each/);
    if (first && more) cli[dev] = { firstMs: num(first[1]), repeats: num(more[1]), meanAfterFirstMs: num(more[2]) };
  }
  return {
    model: metrics.model, revision: metrics.revision, openvino: metrics.openvino, devices: metrics.devices,
    referenceTicketMsFloat32: metrics.reference.ticket.ms,
    coldProcess: read('20261203-031826-b38e'),
    warmCacheNpu: read('20261203-034418-aeb8'),
    cliTicket: cli,
  };
}

// --- onnx-export#113: batched rows ---
function batching() {
  const rate = (id) => {
    const o = {};
    for (const m of lines(id, /(batch\s+\d+|budget\s+\d+(?: \(\d+ forwards\))?):\s+([\d.]+) requests\/s/g)) o[m[1].replace(/\s+/g, ' ')] = num(m[2]);
    return o;
  };
  const diff = (id) => {
    const o = {};
    for (const m of lines(id, /^(\w+) on (\w+): (\d+) text requests, batched vs one row a forward, largest difference ([\d.e+-]+)/gm)) o[`${m[1]} ${m[2]}`] = { requests: num(m[3]), largest: num(m[4]) };
    const same = lines(id, /same choices (True|False)/g).map((m) => m[1]);
    return { ...o, sameChoices: `${same.filter((s) => s === 'True').length}/${same.length}` };
  };
  return {
    cudaQ4f16: { requestsPerSecond: rate('20261203-054919-5e68'), batchedVsOneRow: diff('20261203-054919-5e68') },
    cpuQ4: { requestsPerSecond: rate('20261203-053503-ab67'), batchedVsOneRow: diff('20261203-053503-ab67') },
  };
}

const data = { toolCallFormat: toolcall(), formatArgValue: escape(), openvinoD1: openvino(), batchingD1: batching() };
const file = path.join(here, 'data.json');
const text = JSON.stringify(data, null, 1) + '\n';
if (process.argv.includes('--write')) {
  fs.writeFileSync(file, text);
  console.log('data.json written');
  process.exit(0);
}
const published = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(String.fromCharCode(13)).join('') : ''; // a Windows checkout may hold CRLF
if (published === text) {
  console.log('OK: every figure in data.json is recomputed from jobs/');
  process.exit(0);
}
console.error('MISMATCH: data.json differs from what jobs/ gives (run with --write to see the recomputed file)');
process.exit(1);
