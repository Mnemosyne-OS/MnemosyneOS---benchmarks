#!/usr/bin/env node
// Builds feed.xml, the RSS feed of this page: one item per update, newest first.
// Every number in an item is read from data.json, never typed, so verify.js can check that
// feed.xml is exactly what data.json gives (node verify.js), and a stranger can rebuild it:
//   node feed.js        writes feed.xml
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const PAGE = 'https://mnemosyne-os.github.io/MnemosyneOS---benchmarks/liquid-desktop-2026-11/';
const REPO = 'https://github.com/Mnemosyne-OS/MnemosyneOS---benchmarks';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f1 = (x) => Number(x).toFixed(1);
const f2 = (x) => Number(x).toFixed(2);
const byJob = (rows, id) => {
  const r = rows.find((x) => x.job.endsWith(id));
  if (!r) throw new Error(`feed: no row for job ${id}`);
  return r;
};

// Each update: when it went live (the commit that published it), where it is on the page,
// and its text built from data.json.
function items(d) {
  // November 13: 20 models on 4 chips.
  const models = new Set(d.speed.map((r) => r.model)).size;
  const chips = new Set(d.speed.map((r) => r.chip)).size;
  const lfm3 = (chip) => d.speed.find((r) => r.model === 'LFM3-1.7B' && r.chip === chip).gen;
  const npu = d.ov.filter((r) => r.chip === 'npu');
  const npuBest = npu.reduce((a, b) => (b.gen > a.gen ? b : a));

  // November 24: LFM3 on the Intel NPU.
  const ok = byJob(d.npuSpeed, '9073'), okp = byJob(d.npuParity, '640a');
  const stock = byJob(d.npuSpeed, 'e3c2'), stockp = byJob(d.npuParity, '4291');

  // December 1: splits and speech.
  const kind = d.layerSplit.find((r) => /^LFM3/.test(r.model) && !/blocks/.test(r.model));
  const base = kind.rows[0].tg;
  const loss = kind.rows.slice(3).filter((r) => r.ok).map((r) => Math.round((1 - r.tg / base) * 100));
  const phase = d.phaseSplit.flatMap((r) => r.rows.map((x) => x[1]));
  const rtx = d.lfm3Audio.filter((r) => r.device === 'Vulkan1' && !/male$/.test(r.tag)).map((r) => r.rtf);
  const arc = d.lfm3Audio.find((r) => r.device === 'Vulkan0').rtf;
  const cpu = d.lfm3Audio.find((r) => r.device === 'cpu').rtf;
  const codec = d.codec[0].speed;
  const enc = codec.map((s) => Math.round(1 / s.encRtf));
  const dec = codec.map((s) => f1(1 / s.decRtf));

  return [
    {
      date: '2026-12-01T20:34:53-04:00',
      anchor: 's-split',
      title: 'Splitting one model across chips loses speed; LFM3-Audio speaks faster than real time on the RTX',
      text: [
        `LFM3-1.7B with one kind of layer moved off the RTX writes ${Math.min(...loss)} to ${Math.max(...loss)} % slower than with every layer on the RTX (${f1(base)} tok/s in the same run).`,
        `Reading the prompt on the Intel NPU and writing on the CPU gives ${f1(Math.min(...phase))} to ${f1(Math.max(...phase))} tok/s, against ${f1(ok.gen)} with everything on the NPU.`,
        `LFM3-Audio-2B through llama-tts needs ${f2(Math.min(...rtx))} to ${f2(Math.max(...rtx))} s per second of speech on the RTX, ${f2(arc)} on the Arc iGPU and ${f2(cpu)} on the CPU.`,
        `LiquidCodec on one CPU thread encodes ${Math.min(...enc)} to ${Math.max(...enc)} times and decodes ${dec[0]} times faster than real time.`,
        'Also a correction: the unintelligible LFM3-Audio speech in our November 6 lab notes came from the /v1/realtime endpoint, not from the model.',
      ],
    },
    {
      date: '2026-11-24T11:32:50-04:00',
      anchor: 's-npu-lfm3',
      title: `LFM3-1.7B runs on the Intel NPU: ${f1(ok.gen)} tok/s, ${okp.identical} of ${okp.of} prompts identical to the CPU`,
      text: [
        `LFM3-1.7B int8 writes ${f1(ok.gen)} tok/s on the Meteor Lake NPU with ${f2(ok.cores)} CPU core busy, using an OpenVINO NPU plugin built by Liquid AI's fork with PR #39793 and three NPU settings.`,
        `${okp.identical} of ${okp.of} prompts give the same tokens as the CPU. Intel's 2026.5.1rc1 plugin reaches ${f1(stock.gen)} tok/s with ${stockp.identical} of ${stockp.of}: the answer loops.`,
      ],
    },
    {
      date: '2026-11-13T00:35:23-04:00',
      anchor: 's-speed',
      title: `Speed of ${models} small models on one laptop: RTX, Arc iGPU, CPU and NPU`,
      text: [
        `${models} small language models, Liquid AI's and others, timed with llama.cpp in ${chips} ways (CUDA and Vulkan on the NVIDIA RTX, Vulkan on the Intel Arc iGPU, the CPU): ${d.speed.length} generation runs, each a median of 3, plus OpenVINO runs on the Intel NPU.`,
        `LFM3-1.7B writes ${f1(lfm3('cuda'))} tok/s on CUDA, ${f1(lfm3('vulkan-arc'))} on the Arc and ${f1(lfm3('cpu'))} on the CPU. ${npuBest.model} writes ${f1(npuBest.gen)} tok/s on the NPU.`,
      ],
    },
  ];
}

function build(d) {
  const it = items(d);
  const rfc822 = (iso) => new Date(iso).toUTCString();
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '<channel>',
    '  <title>Liquid Desktop Bench: Liquid AI models on one laptop</title>',
    `  <link>${PAGE}</link>`,
    `  <atom:link href="${PAGE}feed.xml" rel="self" type="application/rss+xml"/>`,
    '  <description>Measured runs of Liquid AI models (LFM2.5, LFM3, d1) on one laptop: NVIDIA RTX, Intel Arc iGPU, CPU and Intel NPU. Every number is recomputable from the raw jobs with verify.js.</description>',
    '  <language>en</language>',
    `  <lastBuildDate>${rfc822(it[0].date)}</lastBuildDate>`,
  ];
  for (const i of it) {
    lines.push(
      '  <item>',
      `    <title>${esc(i.title)}</title>`,
      `    <link>${PAGE}#${i.anchor}</link>`,
      `    <guid isPermaLink="false">liquid-desktop-2026-11/${i.date.slice(0, 10)}</guid>`,
      `    <pubDate>${rfc822(i.date)}</pubDate>`,
      `    <description>${esc(i.text.join(' ') + ` Raw jobs and scripts: ${REPO}/tree/main/liquid-desktop-2026-11`)}</description>`,
      '  </item>',
    );
  }
  lines.push('</channel>', '</rss>', '');
  return lines.join('\n');
}

module.exports = { build };

if (require.main === module) {
  const here = __dirname;
  const data = JSON.parse(fs.readFileSync(path.join(here, 'data.json'), 'utf8'));
  fs.writeFileSync(path.join(here, 'feed.xml'), build(data));
  console.log('feed.xml written');
}
