#!/usr/bin/env node
/**
 * Mnemosyne community bench: measure YOUR local model on YOUR machine with a
 * fictional dataset, then choose whether to share the result.
 *
 *   node bench.mjs                      # asks everything, step by step
 *   node bench.mjs --help
 *
 * Node 18 or newer. No dependency to install.
 *
 * What leaves this machine, and only these:
 *  1. a download of the dataset from GitHub (raw.githubusercontent.com);
 *  2. the requests to the model server address YOU give (usually 127.0.0.1);
 *  3. the result, ONLY if you choose to send it, after seeing it in full:
 *     to the Mnemosyne gate, or as a GitHub issue from your own account.
 */
import { createInterface } from 'node:readline/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataset } from './lib/dataset.mjs';
import { describeMachine } from './lib/machine.mjs';
import { normalizeBaseUrl, listModels, probeLocalServers } from './lib/client.mjs';
import { BENCHES, RUNNERS } from './lib/benches.mjs';
import { sendToGate, githubIssueUrl, openInBrowser, headline, GATE_URL } from './lib/send.mjs';

export const RUNNER_VERSION = '0.1.0';
export const SCHEMA_VERSION = 1;

const HELP = `Mnemosyne community bench ${RUNNER_VERSION}

  node bench.mjs [options]

Without options it asks each question in turn. With options it skips the
questions they answer; it never sends anything unless --send says where.

  --base-url <url>      OpenAI-compatible server, e.g. http://127.0.0.1:11434/v1
  --model <id>          model id as the server lists it
  --quant <text>        quantisation, as you know it (Q4_K_M, fp16...)
  --gpu <text>          your GPU, when it is not an NVIDIA card we can read
  --benches <list>      comma list among: ${Object.keys(BENCHES).join(', ')}
  --api-key-env <NAME>  read a server key from this environment variable
  --send <where>        gate | github | file   (file = keep it here only)
  --out <dir>           where to write the result (default ./community-bench-results)
  --help
`;

export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') out.help = true;
    else if (a.startsWith('--')) {
      const key = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value`);
      out[key] = v;
      i++;
    } else throw new Error(`Unknown argument: ${a}`);
  }
  return out;
}

/** The questions the CLI asks, behind one function so tests can answer them. */
function makeAsk() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return {
    ask: async (q, def) => {
      const a = (await rl.question(def ? `${q} [${def}] ` : `${q} `)).trim();
      return a || def || '';
    },
    close: () => rl.close(),
  };
}

const yes = (s) => /^(y|yes|o|oui)$/i.test(String(s).trim());

/**
 * Run the whole flow. `io` is injectable for tests:
 * { ask(question, default) → string, log(line), fetchImpl, now() }.
 */
export async function main(args, io) {
  const log = io.log;
  if (args.help) {
    log(HELP);
    return { status: 'help' };
  }
  log(`Mnemosyne community bench ${RUNNER_VERSION}`);
  log('Everything in the dataset is fictional. Nothing is sent unless you choose it at the end.\n');

  const { dataset, sha256 } = await loadDataset({ url: args.datasetUrl, fetchImpl: io.fetchImpl, log });
  log(`Dataset ${dataset.id} v${dataset.version} (sha256 ${sha256.slice(0, 12)}…) ready.\n`);

  // 1. The server: proposed from the usual local ports, chosen by the person.
  let baseUrl = args.baseUrl;
  if (!baseUrl) {
    const found = await probeLocalServers({ fetchImpl: io.fetchImpl });
    found.forEach((s, i) => log(`  ${i + 1}. ${s.name} at ${s.url} (${s.models.length} model${s.models.length === 1 ? '' : 's'})`));
    if (!found.length) log('  No local server found on the usual ports (Ollama, LM Studio, llama.cpp, vLLM, Jan, KoboldCpp).');
    const a = await io.ask('Server address, or the number of one above:', found.length ? '1' : '');
    baseUrl = /^\d+$/.test(a) && found[Number(a) - 1] ? found[Number(a) - 1].url : a;
  }
  baseUrl = normalizeBaseUrl(baseUrl);
  const apiKey = args.apiKeyEnv ? process.env[args.apiKeyEnv] : undefined;

  // 2. The model.
  let model = args.model;
  if (!model) {
    const models = await listModels(baseUrl, { apiKey, fetchImpl: io.fetchImpl });
    models.forEach((m, i) => log(`  ${i + 1}. ${m}`));
    const a = await io.ask('Model (number or id):', models.length ? '1' : '');
    model = /^\d+$/.test(a) && models[Number(a) - 1] ? models[Number(a) - 1] : a;
  }
  if (!model) throw new Error('No model chosen.');
  const quant = args.quant ?? (await io.ask('Quantisation, if you know it (Enter to skip):', ''));

  // 3. The machine, shown before anything runs.
  const machine = await describeMachine(args.gpu !== undefined ? { gpuNote: args.gpu } : {});
  if (!machine.gpus.length && args.gpu === undefined) {
    const g = await io.ask('Your GPU (e.g. "Radeon RX 7800 XT 16 GB", "Apple M2 Pro 32 GB", or "none"):', '');
    machine.gpuNote = g ? g.slice(0, 200) : null;
  }
  log(`\nMachine: ${machine.cpu}, ${machine.cpuCores} threads, ${machine.ramGb} GB RAM, ${machine.gpus.join(' + ') || machine.gpuNote || 'GPU not given'}`);

  // 4. Which benches: each one accepted by the person.
  let chosen;
  if (args.benches) {
    chosen = args.benches.split(',').map((s) => s.trim()).filter(Boolean);
    const unknown = chosen.filter((b) => !RUNNERS[b]);
    if (unknown.length) throw new Error(`Unknown bench: ${unknown.join(', ')}`);
  } else {
    chosen = [];
    log('');
    for (const [key, b] of Object.entries(BENCHES)) {
      log(`${b.title}: ${b.what} About ${b.minutes} minutes.`);
      if (yes(await io.ask(`  Run it? (y/n)`, 'y'))) chosen.push(key);
    }
  }
  if (!chosen.length) {
    log('No bench chosen. Nothing ran, nothing was sent.');
    return { status: 'nothing' };
  }

  // 5. Run.
  const startedAt = new Date(io.now()).toISOString();
  const benches = {};
  const ctx = { baseUrl, model, apiKey, dataset, log, fetchImpl: io.fetchImpl };
  for (const key of chosen) {
    log(`\n▶ ${BENCHES[key].title}`);
    benches[key] = await RUNNERS[key](ctx);
  }
  const result = {
    schema: SCHEMA_VERSION,
    runner: RUNNER_VERSION,
    dataset: { id: dataset.id, version: String(dataset.version), sha256 },
    startedAt,
    finishedAt: new Date(io.now()).toISOString(),
    machine,
    engine: { server: serverName(baseUrl), model: publicModelName(model), quant: quant ? quant.slice(0, 40) : null },
    benches,
  };
  if (benches.recall?.truncatedSuspected) {
    log('\n⚠ The server seems to cut long prompts. In Ollama, raise the context (OLLAMA_CONTEXT_LENGTH=16384) and run again for a fair recall score.');
  }

  // 6. Write it, show it, and only then ask where it goes.
  const dir = resolve(args.out ?? 'community-bench-results');
  await mkdir(dir, { recursive: true });
  const slug = model.replace(/[^a-z0-9.-]+/gi, '_').slice(0, 60);
  const file = join(dir, `${startedAt.replace(/[:.]/g, '-')}-${slug}.json`);
  await writeFile(file, JSON.stringify(result, null, 2) + '\n', 'utf8');
  log(`\n${headline(result)}`);
  log(`\nThis is the whole result, exactly as it would be sent:\n${JSON.stringify(result, null, 2)}\n`);
  log(`Saved to ${file}`);

  let where = args.send;
  if (!where) {
    log('\nShare it?');
    log(`  1. Send to Mnemosyne (${new URL(GATE_URL).host}, no account needed)`);
    log('  2. Open a GitHub issue from your own account (public)');
    log('  3. Keep it here only');
    const a = await io.ask('Your choice:', '3');
    where = { 1: 'gate', 2: 'github', 3: 'file' }[a] ?? 'file';
  }
  if (where === 'gate') {
    const r = await sendToGate(result, { url: args.gateUrl, fetchImpl: io.fetchImpl });
    log(r.ok ? `Sent. Thank you! (id ${r.id})` : `Not sent: ${r.why}. The file above is still yours to share.`);
    return { status: r.ok ? 'sent' : 'send_failed', result, file };
  }
  if (where === 'github') {
    const { url, inline } = githubIssueUrl(result, { filePath: file });
    if (!inline) log(`The result is too long for a link: attach ${file} in the issue.`);
    log(`Opening this link in your browser:
${url}`);
    if (!io.noBrowser) await openInBrowser(url);
    return { status: 'github', result, file, url };
  }
  log('Kept here only. Nothing was sent.');
  return { status: 'kept', result, file };
}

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

function serverName(baseUrl) {
  const port = new URL(baseUrl).port;
  return { 11434: 'ollama', 1234: 'lm-studio', 8080: 'llama.cpp', 8000: 'vllm', 1337: 'jan', 5001: 'koboldcpp' }[port] ?? 'openai-compatible';
}

// Run as a program (not when imported by the tests).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    console.error(HELP);
    process.exit(2);
  }
  const prompt = makeAsk();
  main(args, { ask: prompt.ask, log: (s) => console.log(s), fetchImpl: fetch, now: () => Date.now() })
    .then(() => prompt.close())
    .catch((err) => {
      prompt.close();
      console.error(`\n✖ ${err.message}`);
      process.exit(1);
    });
}
