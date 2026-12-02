#!/usr/bin/env node
// Recomputes data.json (the numbers on index.html) from the raw job files in jobs/.
// Rule, same as the page: for each model and chip, the latest successful run wins.
// The NPU runs of November 23-24 (series ov-npu-*) are the exception: each one tries
// a different OpenVINO build or setting, so every successful run is its own row.
// Their build, model and NPU settings are read from the job's command line.
// Added December 2026 from runs already on disk: layer-kind and block splits across
// chips (November 18), prefill on the NPU with decoding on the CPU (November 24),
// LFM3-Audio speech and LiquidCodec alone (November 13).
// Exit 0 when every published figure matches the logs, 1 otherwise.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const here = __dirname;
const jobsDir = path.join(here, 'jobs');
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

// The Python environment named in the command is the OpenVINO build under test.
const BUILDS = {
  'openvino': '2026.4.1',
  'openvino-nightly': 'nightly 20261119',
  'openvino-nightly-liquid': 'nightly 20261119 + Liquid AI NPU plugin',
  'openvino-5.1rc1': '2026.5.1rc1',
  'openvino-5.1rc1-liquid': '2026.5.1rc1 + Liquid AI NPU plugin',
};
function npuRun(command) {
  const venv = (command.match(/<venvs>\/([^/]+)\//) || [])[1];
  const model = (command.match(/<models>\/ov\/(\S+)/) || [])[1];
  const cfg = (command.match(/--config "(.*)"$/) || [])[1];
  return { build: BUILDS[venv] || venv, model, config: cfg ? cfg.replace(/\\"/g, '"') : '{}' };
}

const out = { speed: new Map(), prompt4k: new Map(), ov: new Map(), router: new Map(), longdoc: new Map(), npuSpeed: new Map(), npuParity: new Map(), layerSplit: new Map(), phaseSplit: new Map(), lfm3Audio: new Map(), codec: new Map() };
const status = {};
for (const id of fs.readdirSync(jobsDir).sort()) {
  const job = read(path.join(jobsDir, id, 'job.json'));
  const key0 = `${job.series} ${job.status}`;
  status[key0] = (status[key0] || 0) + 1;
  // LFM3-Audio speech and LiquidCodec (November 13): the raw rows are the per-run files
  // under artifacts/runs/, one per device and build, plus codec.json.
  const runsDir = path.join(jobsDir, id, 'artifacts', 'runs');
  if (job.status === 'done' && job.series === 'lfm3-audio-tts' && fs.existsSync(runsDir)) {
    const median = (xs) => { const a = [...xs].sort((x, y) => x - y); const n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; };
    const round = (x, d) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
    for (const f of fs.readdirSync(runsDir).sort()) {
      const r = read(path.join(runsDir, f));
      if (f === 'codec.json') {
        const rt = r.items.filter((i) => i.cer != null);
        out.codec.set(id, {
          paramsM: r.params_m, torch: r.torch,
          speed: r.speed.map((x) => ({ device: x.device, threads: x.threads, clipS: x.clip_s, encRtf: x.enc_rtf, encMin: x.enc_rtf_min, encMax: x.enc_rtf_max, decRtf: x.dec_rtf, decMin: x.dec_rtf_min, decMax: x.dec_rtf_max })),
          roundTrip: rt.length, roundTripExact: rt.filter((i) => i.cer === 0).length, job: id,
        });
        continue;
      }
      // Sentence 0 is one word: its time is the process's fixed cost, not speech speed.
      const ok = r.items.filter((x) => x.rtf);
      const sentences = ok.filter((x) => x.i > 0).map((x) => x.rtf);
      const scored = r.items.filter((x) => x.cer != null && x.i > 0);
      out.lfm3Audio.set(`${id}|${r.tag}`, {
        tag: r.tag, device: r.device, mmproj: r.mmproj, runs: r.items.length, ok: ok.length,
        rtf: round(median(sentences), 3), rtfMin: Math.min(...sentences), rtfMax: Math.max(...sentences),
        fixedCostS: round(median(ok.filter((x) => x.i === 0).map((x) => x.wall_s)), 2),
        intelligible: scored.filter((x) => x.cer <= 0.10).length, scored: scored.length, job: id,
      });
    }
    continue;
  }
  const mp = path.join(jobsDir, id, 'metrics.json');
  if (job.status !== 'done' || !fs.existsSync(mp)) continue;
  const m = read(mp);
  const t = job.tags || {};
  const s = job.series;
  if (s === 'gguf-speed-v2' || s === 'gguf-prompt-4k') {
    if (!((m.genTokPerSec || 0) > 0)) continue;
    const row = {
      model: t.model, chip: t.chip, repo: t.repo, quant: t.quant,
      sizeGB: m.sizeGB, gpuLayers: m.gpuLayers, loadMs: m.loadMs, vramMB: m.vramMB,
      gen: m.genTokPerSec, genMin: m.genTokPerSecMin, genMax: m.genTokPerSecMax,
      prompt: m.promptTokPerSec, promptMin: m.promptTokPerSecMin, promptMax: m.promptTokPerSecMax,
      promptTokens: m.promptTokens, firstTokenMs: m.firstTokenMs, job: id,
    };
    (s === 'gguf-speed-v2' ? out.speed : out.prompt4k).set(`${t.model}|${t.chip}`, row);
  } else if (s === 'ov-load') {
    out.ov.set(`${t.model}|${t.chip}`, { model: t.model, chip: t.chip, device: m.deviceName, gen: m.genTokPerSec, cores: m.procCores, rssMB: m.rssMB, job: id });
  } else if (s === 'ov-router') {
    out.router.set(`${t.model}|${t.chip}`, { model: t.model, chip: t.chip, score: m.score, of: m.of, medianMs: m.medianMs, cores: m.procCores, perLang: m.perLang, job: id });
  } else if (/scripts\/layer-split\.py/.test(job.command)) {
    if (m.smoke) continue;
    out.layerSplit.set(id, {
      model: m.model, pp: m.pp, tg: m.tg, repeat: m.repeat,
      rows: m.rows.map((r) => ({ key: r.key, what: r.what, ok: r.ok, pp: r.pp, ppStd: r.ppStd, tg: r.tg, tgStd: r.tgStd, devices: r.devices })),
      job: id,
    });
  } else if (s === 'ov-npu-phase-split') {
    if (!(m.rows || []).length) continue;
    out.phaseSplit.set(id, {
      ...npuRun(job.command), identical: m.identical, of: m.rows.length,
      rows: m.rows.map((r) => [r.promptTokens, r.npuTokPerSec, r.cpuTokPerSec, r.npuFirstTokenMs, r.verdict]),
      npuLoadS: m.npuLoadS, job: id,
    });
  } else if (/^ov-npu-/.test(s) && /scripts\/ov-speed\.py/.test(job.command)) {
    if (!((m.genTokPerSec || 0) > 0)) continue;
    out.npuSpeed.set(id, { ...npuRun(job.command), engine: m.engine, gen: m.genTokPerSec, genMin: m.genTokPerSecMin, genMax: m.genTokPerSecMax, firstTokenMs: m.firstTokenMs, loadMs: m.loadMs, cores: m.procCores, rssMB: m.rssMB, job: id });
  } else if (/^ov-npu-/.test(s) && /scripts\/ov-npu-parity\.py/.test(job.command)) {
    if (!(m.rows || []).length) continue;
    out.npuParity.set(id, { ...npuRun(job.command), identical: m.identical, of: m.rows.length, verdicts: m.rows.map((r) => [r.promptTokens, r.verdict]), npuLoadS: m.npuLoadS, job: id });
  } else if (s === 'ov-longdoc') {
    out.longdoc.set(m.device, { device: m.device, promptTokens: m.promptTokens, firstTokenMs: m.firstTokenMs, gen: m.genTokPerSec, cores: m.procCores, job: id });
  }
}

// Undefined fields are dropped, as JSON drops them; null stays null.
const norm = (v) => JSON.parse(JSON.stringify(v));
const published = read(path.join(here, 'data.json'));
let bad = 0;
for (const k of Object.keys(out)) {
  const mine = norm([...out[k].values()]);
  const theirs = published[k];
  if (JSON.stringify(mine) !== JSON.stringify(theirs)) {
    bad++;
    console.log(`MISMATCH ${k}: recomputed ${mine.length} rows, published ${theirs.length}`);
    for (let i = 0; i < Math.max(mine.length, theirs.length); i++) {
      if (JSON.stringify(mine[i]) !== JSON.stringify(theirs[i])) {
        console.log('  recomputed', JSON.stringify(mine[i]));
        console.log('  published ', JSON.stringify(theirs[i]));
        break;
      }
    }
  } else {
    console.log(`ok ${k.padEnd(9)} ${mine.length} rows`);
  }
}
// The page carries its own copy of the data: it must be the same as data.json.
const html = fs.readFileSync(path.join(here, 'index.html'), 'utf8');
const inline = html.match(/const DATA = (\{.*?\});\s*\n/s);
if (!inline) {
  bad++;
  console.log('MISMATCH index.html: no inline DATA found');
} else if (JSON.stringify(JSON.parse(inline[1])) !== JSON.stringify(published)) {
  bad++;
  console.log('MISMATCH index.html: its inline DATA differs from data.json');
} else {
  console.log('ok index.html carries the same data as data.json');
}

// The RSS feed quotes numbers too: it must be what feed.js builds from data.json.
const feedPath = path.join(here, 'feed.xml');
if (!fs.existsSync(feedPath)) {
  bad++;
  console.log('MISMATCH feed.xml: missing (node feed.js writes it)');
} else if (fs.readFileSync(feedPath, 'utf8').replace(/\r\n/g, '\n') !== require('./feed.js').build(published)) {
  bad++;
  console.log('MISMATCH feed.xml: differs from what feed.js builds from data.json');
} else {
  console.log('ok feed.xml is what feed.js builds from data.json');
}

console.log('\njobs by series and status (failed and cancelled runs are kept):');
for (const [k, n] of Object.entries(status).sort()) console.log(`  ${String(n).padStart(3)}  ${k}`);
process.exit(bad ? 1 : 0);
