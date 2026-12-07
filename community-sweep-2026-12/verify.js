#!/usr/bin/env node
// Recomputes data.json (every figure in SUMMARY.md) from the raw runner files in results/.
// results/<night>/<model>/<config>/<file>.json is written by the public community bench
// (community-bench/ at the root of this repository, runner 0.2.0). The runner file does not
// record the server flags, so the config folder name carries them: see CONFIGS below and
// the job that wrote the folder in jobs/ (its output.log prints the server build and model).
// Every runner file is its own row: nothing is pooled across files.
// The default mode also checks that every table row of SUMMARY.md matches the raw files.
//
//   node verify.js            exit 0 when data.json matches the raw files, 1 otherwise
//   node verify.js --write    rewrite data.json from the raw files
//   node verify.js --tables   print the SUMMARY.md tables from the raw files
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const here = __dirname;
const CONFIGS = {
  'speed':                { device: 'RTX 4050 Laptop', server: 'llama-server b12774 CUDA', ctx: 16384, reasoning: 'default', run: 1 },
  'recall-tools':         { device: 'RTX 4050 Laptop', server: 'llama-server b12774 CUDA', ctx: 16384, reasoning: 'default', run: 1 },
  'speed-run2':           { device: 'RTX 4050 Laptop', server: 'llama-server b12774 CUDA', ctx: 16384, reasoning: 'default', run: 2 },
  'recall-tools-run2':    { device: 'RTX 4050 Laptop', server: 'llama-server b12774 CUDA', ctx: 16384, reasoning: 'default', run: 2 },
  'speed-nothink':        { device: 'RTX 4050 Laptop', server: 'llama-server b12774 CUDA', ctx: 16384, reasoning: 'off (--reasoning-budget 0)', run: 1 },
  'recall-tools-nothink': { device: 'RTX 4050 Laptop', server: 'llama-server b12774 CUDA', ctx: 16384, reasoning: 'off (--reasoning-budget 0)', run: 1 },
  'speed-b13007':         { device: 'RTX 4050 Laptop', server: 'llama-server b13007 CUDA', ctx: 16384, reasoning: 'default', run: 1 },
  'speed-b11206':         { device: 'RTX 4050 Laptop', server: 'llama-server b11206 CUDA', ctx: 16384, reasoning: 'default', run: 1 },
  'speed-arc':            { device: 'Intel Arc iGPU', server: 'llama-server b12340 Vulkan', ctx: 8192, reasoning: 'default', run: 1 },
  'speed-cpu':            { device: 'CPU (Core Ultra 7 155H)', server: 'llama-server b12340 CPU', ctx: 8192, reasoning: 'default', run: 1 },
};

const median = (xs) => { const a = [...xs].sort((x, y) => x - y); const n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; };
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);

function rows() {
  const out = [];
  const root = path.join(here, 'results');
  for (const night of fs.readdirSync(root).sort()) {
    for (const model of fs.readdirSync(path.join(root, night)).sort()) {
      for (const config of fs.readdirSync(path.join(root, night, model)).sort()) {
        if (!CONFIGS[config]) throw new Error(`unknown config folder ${night}/${model}/${config}`);
        for (const f of fs.readdirSync(path.join(root, night, model, config)).filter((x) => x.endsWith('.json')).sort()) {
          const j = JSON.parse(fs.readFileSync(path.join(root, night, model, config, f), 'utf8'));
          const b = j.benches;
          const row = { night, model, config, file: f, quant: j.engine.quant, runner: j.runner, dataset: j.dataset.sha256.slice(0, 8), ...CONFIGS[config] };
          if (b.speed) {
            const short = b.speed.runs.filter((x) => x.case === 'short');
            const long = b.speed.runs.filter((x) => x.case === 'long');
            row.speed = {
              genTokPerSecShort: r1(median(short.map((x) => x.genTokPerSec))),
              genTokPerSecLong: r1(median(long.map((x) => x.genTokPerSec))),
              ttftMsLong: median(long.map((x) => x.ttftMs)),
              longPromptTokens: long[0]?.promptTokens ?? null,
            };
          }
          if (b.recall) {
            const c = b.recall.cases;
            const part = (s) => `${c.filter((x) => x.size === s && x.ok).length}/${c.filter((x) => x.size === s).length}`;
            row.recall = { correct: b.recall.correct, asked: b.recall.asked, short: part('short'), long: part('long'), medianMs: median(c.map((x) => x.ms)) };
          }
          if (b.tools) row.tools = { correct: b.tools.correct, asked: b.tools.asked, mode: b.tools.mode };
          out.push(row);
        }
      }
    }
  }
  return out;
}

const data = { generatedFrom: 'results/', rule: 'one row per runner file; speed = median over the runs of each case in that file', rows: rows() };
const file = path.join(here, 'data.json');
const arg = process.argv[2];

function tables() {
  const lines = [];
  const log = (x) => lines.push(...x.split('\n'));
  const R = data.rows;
  const find = (night, model, config) => R.find((r) => r.night === night && r.model === model && r.config === config);
  const frac = (x) => (x ? `${x.correct}/${x.asked}` : '-');
  const sec = (ms) => (ms == null ? '-' : ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${(ms / 1000).toFixed(2)} s`);
  // Main RTX table: the first run of each model in default mode, latest night first.
  const models = [...new Set(R.map((r) => r.model))];
  const main = [];
  for (const m of models) {
    const night = find('2026-12-06', m, 'speed') ? '2026-12-06' : '2026-12-04';
    const s = find(night, m, 'speed'); const q = find(night, m, 'recall-tools');
    if (!s && !q) continue;
    const off = find('2026-12-06', m, 'recall-tools-nothink'); const offS = find('2026-12-06', m, 'speed-nothink');
    main.push({ m, night, quant: (s || q).quant, tok: s?.speed.genTokPerSecShort ?? null, s, q, off, offS });
  }
  main.sort((a, b) => (b.tok ?? -1) - (a.tok ?? -1));
  log('| Model | Quant | Night | Gen tok/s | Recall | Tools | Recall, reasoning off | Tools, reasoning off |');
  log('|---|---|---|---|---|---|---|---|');
  for (const x of main) {
    log(`| ${x.m} | ${x.quant} | ${x.night.slice(5)} | ${x.tok ?? '-'} | ${x.q ? `${frac(x.q.recall)} (${x.q.recall.short} short, ${x.q.recall.long} long)` : '-'} | ${frac(x.q?.tools)} | ${frac(x.off?.recall)} | ${frac(x.off?.tools)} |`);
  }
  // Speed differs between nights on this machine: each side of a pair names its night.
  log('\n| Model | Night on → off | Gen tok/s on → off | Recall on → off | Tools on → off | Median time per recall answer on → off |');
  log('|---|---|---|---|---|---|');
  for (const x of main.filter((y) => y.off)) {
    const on = find('2026-12-06', x.m, 'recall-tools') || find('2026-12-04', x.m, 'recall-tools');
    const onS = find('2026-12-06', x.m, 'speed') || find('2026-12-04', x.m, 'speed');
    log(`| ${x.m} | ${(onS || on).night.slice(5)} → 12-06 | ${onS?.speed.genTokPerSecShort ?? '-'} → ${x.offS?.speed.genTokPerSecShort ?? '-'} | ${frac(on?.recall)} → ${frac(x.off.recall)} | ${frac(on?.tools)} → ${frac(x.off.tools)} | ${sec(on?.recall.medianMs)} → ${sec(x.off.recall.medianMs)} |`);
  }
  log('\n| Model | Run 1 tok/s | Run 2 tok/s | Run 1 recall, tools | Run 2 recall, tools |');
  log('|---|---|---|---|---|');
  for (const r of R.filter((y) => y.config === 'speed-run2')) {
    const a = find(r.night, r.model, 'speed'); const qa = find(r.night, r.model, 'recall-tools'); const qb = find(r.night, r.model, 'recall-tools-run2');
    log(`| ${r.model} | ${a.speed.genTokPerSecShort} | ${r.speed.genTokPerSecShort} | ${frac(qa.recall)}, ${frac(qa.tools)} | ${frac(qb.recall)}, ${frac(qb.tools)} |`);
  }
  for (const cfg of ['speed-arc', 'speed-cpu']) {
    log(`\n| Model | Night | ${CONFIGS[cfg].device} gen tok/s |`);
    log('|---|---|---|');
    for (const r of R.filter((y) => y.config === cfg).sort((a, b) => b.speed.genTokPerSecShort - a.speed.genTokPerSecShort)) {
      log(`| ${r.model} | ${r.night.slice(5)} | ${r.speed.genTokPerSecShort} |`);
    }
  }
  log('\n| Model | Night | Build | Gen tok/s | File |');
  log('|---|---|---|---|---|');
  for (const r of R.filter((y) => /^speed(-b\d+)?$/.test(y.config) && (y.config !== 'speed' || R.filter((z) => z.model === y.model && z.config === 'speed' && z.night === y.night).length > 1 || R.some((z) => z.model === y.model && /^speed-b\d+$/.test(z.config))))) {
    log(`| ${r.model} | ${r.night.slice(5)} | ${r.server} | ${r.speed.genTokPerSecShort} | ${r.file} |`);
  }
  return lines;
  return lines;
}

if (arg === '--write') {
  fs.writeFileSync(file, JSON.stringify(data, null, 1) + '\n');
  console.log(`data.json written, ${data.rows.length} rows`);
} else if (arg === '--tables') {
  console.log(tables().join('\n'));
} else {
  if (!fs.existsSync(file)) { console.error('data.json missing: run node verify.js --write'); process.exit(1); }
  const want = JSON.stringify(data); const have = JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8')));
  if (want !== have) { console.error('MISMATCH: data.json does not match the raw files in results/'); process.exit(1); }
  // Every data row of every table must appear, character for character, in SUMMARY.md.
  const summary = fs.readFileSync(path.join(here, 'SUMMARY.md'), 'utf8').replace(/\r\n/g, '\n').split('\n');
  const rowsOut = tables().filter((l) => l.startsWith('| ') && !/^\| Model \|/.test(l));
  const missing = rowsOut.filter((l) => !summary.includes(l));
  if (missing.length) { console.error(`MISMATCH: ${missing.length} table rows of SUMMARY.md differ from the raw files, first: ${missing[0]}`); process.exit(1); }
  console.log(`OK: ${data.rows.length} rows of data.json recomputed from ${data.rows.length} raw runner files; ${rowsOut.length} table rows of SUMMARY.md match`);
}
