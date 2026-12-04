/**
 * The page: a small HTTP server on 127.0.0.1 that serves ui.html and runs the
 * same code as the terminal (lib/run.mjs). No dependency.
 *
 * Who can drive it: only the page this process opened.
 *  - It listens on 127.0.0.1, never on the network.
 *  - Every API call carries a random token that only the opened URL holds, so
 *    another website open in the same browser cannot start a run or send a
 *    result (it can reach 127.0.0.1, but it cannot guess the token).
 *  - The Host header must be this address, which refuses DNS rebinding.
 *
 * One run at a time. The run's events are kept, so a page reloaded mid-run
 * replays them instead of losing the progress.
 */
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataset } from './dataset.mjs';
import { describeMachine } from './machine.mjs';
import { normalizeBaseUrl, listModels, probeLocalServers } from './client.mjs';
import { BENCHES } from './benches.mjs';
import { RUNNER_VERSION, runBenches, saveResult, checkBenches, CUT_PROMPT_ADVICE } from './run.mjs';
import { sendToGate, githubIssueUrl, openInBrowser, headline, GATE_URL } from './send.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const BODY_MAX = 64 * 1024;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > BODY_MAX) {
        reject(new Error('body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        reject(new Error('body is not JSON'));
      }
    });
    req.on('error', reject);
  });
}

function json(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}

/**
 * Start the page server.
 *
 * @param {{ port?: number, openBrowser?: boolean, out?: string, apiKeyEnv?: string, datasetUrl?: string,
 *   gateUrl?: string, fetchImpl?: typeof fetch, now?: () => number, machine?: object, token?: string }} [o]
 * @returns {Promise<{ url: string, port: number, token: string, close: () => Promise<void> }>}
 */
export async function startUi(o = {}) {
  const fetchImpl = o.fetchImpl ?? fetch;
  const now = o.now ?? (() => Date.now());
  const token = o.token ?? randomBytes(18).toString('hex');
  const apiKey = o.apiKeyEnv ? process.env[o.apiKeyEnv] : undefined;
  const page = await readFile(join(HERE, 'ui.html'), 'utf8');

  // Loaded once; an error is shown in the page instead of killing the server.
  const startup = { log: [] };
  let data = null;
  try {
    data = await loadDataset({ url: o.datasetUrl, fetchImpl, log: (s) => startup.log.push(s) });
  } catch (err) {
    startup.datasetError = err.message;
  }
  const machine = o.machine ?? (await describeMachine({ gpuNote: null }));

  /** The current or last run. */
  let run = null;
  const listeners = new Set();
  const emit = (event, payload) => {
    run.events.push({ event, payload });
    const line = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of listeners) res.write(line);
  };

  let port = 0;
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    // DNS rebinding: a name that resolves to 127.0.0.1 still carries its own Host.
    const host = req.headers.host ?? '';
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
      json(res, 403, { error: 'wrong_host' });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        // The page talks only to this server; nothing else may load or run.
        'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        'referrer-policy': 'no-referrer',
      });
      res.end(page);
      return;
    }
    if (!url.pathname.startsWith('/api/')) {
      json(res, 404, { error: 'not_found' });
      return;
    }
    const given = req.headers['x-bench-token'] ?? url.searchParams.get('t');
    if (given !== token) {
      json(res, 401, { error: 'bad_token' });
      return;
    }
    try {
      await route(req, res, url);
    } catch (err) {
      json(res, 400, { error: err.message });
    }
  });

  async function route(req, res, url) {
    const p = url.pathname;
    if (req.method === 'GET' && p === '/api/state') {
      json(res, 200, {
        version: RUNNER_VERSION,
        dataset: data ? { id: data.dataset.id, version: data.dataset.version, sha256: data.sha256, source: data.source } : null,
        datasetError: startup.datasetError ?? null,
        notes: startup.log,
        machine,
        benches: BENCHES,
        gateHost: new URL(o.gateUrl ?? GATE_URL).host,
        // Any run, even a failed one, so a reloaded page replays its events.
        hasRun: run !== null,
        running: run?.status === 'running',
        last: run?.status === 'done' ? run.done : null,
        sent: run?.sentId ?? null,
      });
      return;
    }
    if (req.method === 'GET' && p === '/api/servers') {
      json(res, 200, { servers: await probeLocalServers({ fetchImpl }) });
      return;
    }
    if (req.method === 'POST' && p === '/api/models') {
      const body = await readBody(req);
      const baseUrl = normalizeBaseUrl(body.baseUrl);
      try {
        json(res, 200, { baseUrl, models: await listModels(baseUrl, { apiKey, fetchImpl }) });
      } catch (err) {
        json(res, 502, { error: `No answer from ${baseUrl}: ${err.message}` });
      }
      return;
    }
    if (req.method === 'POST' && p === '/api/run') {
      if (run?.status === 'running') {
        json(res, 409, { error: 'A run is already going.' });
        return;
      }
      if (!data) {
        json(res, 409, { error: startup.datasetError ?? 'No dataset.' });
        return;
      }
      const body = await readBody(req);
      const baseUrl = normalizeBaseUrl(body.baseUrl);
      const model = String(body.model ?? '').trim().slice(0, 300);
      if (!model) throw new Error('No model chosen.');
      const chosen = checkBenches(Array.isArray(body.benches) ? body.benches.map(String) : []);
      if (!chosen.length) throw new Error('No test chosen.');
      const runMachine = { ...machine, gpuNote: body.gpuNote ? String(body.gpuNote).slice(0, 200) : machine.gpuNote ?? null };
      run = { status: 'running', events: [], done: null };
      json(res, 202, { ok: true });
      // The chosen list goes first, so a page reloaded mid-run draws the right steps.
      emit('start', { benches: chosen });
      runBenches({
        baseUrl, model, quant: body.quant ? String(body.quant) : null, apiKey, machine: runMachine, chosen,
        dataset: data.dataset, sha256: data.sha256, fetchImpl, now,
        log: (line) => emit('log', { line }),
        onStep: (key, index, total) => emit('step', { key, index, total }),
      })
        .then(async (result) => {
          const file = await saveResult(result, o.out);
          run.done = {
            result, file, headline: headline(result),
            advice: result.benches.recall?.truncatedSuspected ? CUT_PROMPT_ADVICE : null,
          };
          run.status = 'done';
          emit('done', run.done);
        })
        .catch((err) => {
          run.status = 'failed';
          emit('failed', { message: err.message });
        });
      return;
    }
    if (req.method === 'GET' && p === '/api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      for (const e of run?.events ?? []) res.write(`event: ${e.event}\ndata: ${JSON.stringify(e.payload)}\n\n`);
      listeners.add(res);
      req.on('close', () => listeners.delete(res));
      return;
    }
    if (req.method === 'POST' && p === '/api/send') {
      if (run?.status !== 'done') {
        json(res, 409, { error: 'No finished result to send.' });
        return;
      }
      const body = await readBody(req);
      const { result, file } = run.done;
      if (body.where === 'gate') {
        // One result, one row at the gate: a reloaded page cannot send it twice.
        if (run.sentId) {
          json(res, 409, { error: `Already sent (id ${run.sentId}).` });
          return;
        }
        const r = await sendToGate(result, { url: o.gateUrl, fetchImpl });
        if (r.ok) run.sentId = r.id ?? 'sent';
        json(res, 200, r);
        return;
      }
      if (body.where === 'github') {
        json(res, 200, { ok: true, ...githubIssueUrl(result, { filePath: file }), file });
        return;
      }
      throw new Error('where must be gate or github');
    }
    json(res, 404, { error: 'not_found' });
  }

  await new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(o.port ?? 0, '127.0.0.1', ok);
  });
  port = server.address().port;
  const pageUrl = `http://127.0.0.1:${port}/?t=${token}`;
  // Not awaited: an opener that hangs (xdg-open on a headless box) must not hide the address.
  if (o.openBrowser) openInBrowser(pageUrl);
  return {
    url: pageUrl,
    port,
    token,
    close: () =>
      new Promise((ok) => {
        for (const r of listeners) r.end();
        server.close(() => ok());
      }),
  };
}
