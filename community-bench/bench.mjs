#!/usr/bin/env node
/**
 * Mnemosyne community bench: measure YOUR local model on YOUR machine with a
 * fictional dataset, then choose whether to share the result.
 *
 *   node bench.mjs                      # opens a page in your browser
 *   node bench.mjs --cli                # the same, as questions in the terminal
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
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataset } from './lib/dataset.mjs';
import { describeMachine } from './lib/machine.mjs';
import { normalizeBaseUrl, listModels, probeLocalServers } from './lib/client.mjs';
import { BENCHES } from './lib/benches.mjs';
import { sendToGate, githubIssueUrl, openInBrowser, headline, GATE_URL } from './lib/send.mjs';
import { RUNNER_VERSION, runBenches, saveResult, checkBenches, publicModelName, CUT_PROMPT_ADVICE } from './lib/run.mjs';
import { startUi } from './lib/ui-server.mjs';

export { RUNNER_VERSION, publicModelName };

const HELP = `Mnemosyne community bench ${RUNNER_VERSION}

  node bench.mjs              opens a page in your browser
  node bench.mjs --cli        asks each question in the terminal
  node bench.mjs [options]    terminal, skipping the questions the options answer

Nothing is sent unless you choose it (in the page, or with --send).

  --base-url <url>      OpenAI-compatible server, e.g. http://127.0.0.1:11434/v1
  --model <id>          model id as the server lists it
  --quant <text>        quantisation, as you know it (Q4_K_M, fp16...)
  --gpu <text>          your GPU, when it is not an NVIDIA card we can read
  --benches <list>      comma list among: ${Object.keys(BENCHES).join(', ')}
  --api-key-env <NAME>  read a server key from this environment variable
  --send <where>        gate | github | file   (file = keep it here only)
  --out <dir>           where to write the result (default ./community-bench-results)
  --port <n>            port of the page (default: a free one)
  --no-browser          print the page address instead of opening it
  --help
`;

export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--cli') out.cli = true;
    else if (a === '--no-browser') out.noBrowser = true;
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
    chosen = checkBenches(args.benches.split(',').map((s) => s.trim()).filter(Boolean));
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
  const result = await runBenches({
    baseUrl, model, quant, apiKey, machine, chosen, dataset, sha256, log, fetchImpl: io.fetchImpl, now: io.now,
  });
  if (result.benches.recall?.truncatedSuspected) log(`
⚠ ${CUT_PROMPT_ADVICE}`);

  // 6. Write it, show it, and only then ask where it goes.
  const file = await saveResult(result, args.out);
  log(`
${headline(result)}`);
  log(`
This is the whole result, exactly as it would be sent:
${JSON.stringify(result, null, 2)}
`);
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
  // No option at all, or only page options: the page. Anything else: the terminal.
  const pageOnly = Object.keys(args).every((k) => ['port', 'noBrowser', 'out', 'apiKeyEnv'].includes(k));
  if (pageOnly && !args.help) {
    startUi({ port: args.port ? Number(args.port) : 0, openBrowser: !args.noBrowser, out: args.out, apiKeyEnv: args.apiKeyEnv })
      .then(({ url }) => {
        console.log(`Mnemosyne community bench ${RUNNER_VERSION}`);
        console.log(`The page: ${url}`);
        if (!args.noBrowser) console.log('If no browser tab opened, copy that address into your browser.');
        console.log('Keep this window open while you use it. Ctrl+C to stop.');
      })
      .catch((err) => {
        console.error(`\n✖ ${err.message}`);
        process.exit(1);
      });
  } else runCli(args);
}

function runCli(args) {
  const prompt = makeAsk();
  main(args, { ask: prompt.ask, log: (s) => console.log(s), fetchImpl: fetch, now: () => Date.now() })
    .then(() => prompt.close())
    .catch((err) => {
      prompt.close();
      console.error(`\n✖ ${err.message}`);
      process.exit(1);
    });
}
