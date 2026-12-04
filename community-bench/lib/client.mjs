/**
 * A minimal client for an OpenAI-compatible local server: Ollama, LM Studio,
 * llama.cpp's llama-server, vLLM, Jan, KoboldCpp... All of them speak
 * `/v1/models` and `/v1/chat/completions`.
 *
 * The address comes from the person, and from nowhere else. The runner only
 * PROPOSES the usual local ports it finds answering on 127.0.0.1.
 */

/** Usual local servers, probed on 127.0.0.1 only. */
export const KNOWN_LOCAL_SERVERS = [
  { name: 'ollama', url: 'http://127.0.0.1:11434/v1' },
  { name: 'lm-studio', url: 'http://127.0.0.1:1234/v1' },
  { name: 'llama.cpp', url: 'http://127.0.0.1:8080/v1' },
  { name: 'vllm', url: 'http://127.0.0.1:8000/v1' },
  { name: 'jan', url: 'http://127.0.0.1:1337/v1' },
  { name: 'koboldcpp', url: 'http://127.0.0.1:5001/v1' },
];

/** `http://localhost:11434` → `http://localhost:11434/v1`; a path ending in /vN is kept. */
export function normalizeBaseUrl(raw) {
  let s = String(raw ?? '').trim().replace(/\/+$/, '');
  // People type "localhost:11434": a bare host:port means http.
  if (/^[a-z0-9.-]+:\d+(\/|$)/i.test(s)) s = `http://${s}`;
  if (!/^https?:\/\//i.test(s)) throw new Error(`Not an http(s) address: "${raw}"`);
  return /\/v\d+$/.test(s) ? s : `${s}/v1`;
}

function headers(apiKey) {
  const h = { 'content-type': 'application/json' };
  if (apiKey) h.authorization = `Bearer ${apiKey}`;
  return h;
}

/** Model ids the server lists, or throws with the HTTP status. */
export async function listModels(baseUrl, { apiKey, timeoutMs = 5000, fetchImpl = fetch } = {}) {
  const res = await fetchImpl(`${baseUrl}/models`, { headers: headers(apiKey), signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`GET ${baseUrl}/models answered HTTP ${res.status}`);
  const body = await res.json();
  return (body?.data ?? []).map((m) => String(m.id)).filter(Boolean);
}

/** The known servers that answer right now, with their models. Never throws. */
export async function probeLocalServers({ fetchImpl = fetch, servers = KNOWN_LOCAL_SERVERS } = {}) {
  const found = await Promise.all(
    servers.map(async (s) => {
      try {
        return { ...s, models: await listModels(s.url, { timeoutMs: 1500, fetchImpl }) };
      } catch {
        return null; // nothing listening on that port: not an error, just not this server
      }
    }),
  );
  return found.filter(Boolean);
}

export class HttpError extends Error {
  constructor(status, body) {
    super(`HTTP ${status}: ${String(body).slice(0, 300)}`);
    this.status = status;
    this.body = String(body);
  }
}

/** One non-streamed chat completion. Returns the parsed body and the wall time. */
export async function chat(baseUrl, body, { apiKey, timeoutMs = 300000, fetchImpl = fetch } = {}) {
  const t0 = performance.now();
  const res = await fetchImpl(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: headers(apiKey),
    body: JSON.stringify({ ...body, stream: false }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  const ms = performance.now() - t0;
  if (!res.ok) throw new HttpError(res.status, text);
  return { body: JSON.parse(text), ms };
}

/**
 * One streamed chat completion, timed.
 *
 * Returns `{ ttftMs, totalMs, genMs, chunks, usage, timings }`:
 *  - `ttftMs`: until the first generated piece, thinking included (a reasoning
 *    model is generating even when it shows nothing);
 *  - `genMs`: from that first piece to the last one;
 *  - `chunks`: pieces received, the fallback token count when the server sends
 *    no usage;
 *  - `usage` / `timings`: what the server reported, when it did (`timings` is
 *    llama.cpp's own measurement).
 */
export async function chatStream(baseUrl, body, { apiKey, timeoutMs = 300000, fetchImpl = fetch, includeUsage = true } = {}) {
  const payload = { ...body, stream: true };
  if (includeUsage) payload.stream_options = { include_usage: true };
  const t0 = performance.now();
  const res = await fetchImpl(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: headers(apiKey),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const text = await res.text();
    // Some servers refuse `stream_options`: one retry without it.
    if (includeUsage && res.status === 400 && /stream_options/i.test(text)) {
      return chatStream(baseUrl, body, { apiKey, timeoutMs, fetchImpl, includeUsage: false });
    }
    throw new HttpError(res.status, text);
  }
  let first = null;
  let last = null;
  let chunks = 0;
  let usage = null;
  let timings = null;
  let buffer = '';
  const decoder = new TextDecoder();
  const handle = (line) => {
    const m = /^data:\s?(.*)$/.exec(line.trim());
    if (!m || m[1] === '[DONE]') return;
    let evt;
    try {
      evt = JSON.parse(m[1]);
    } catch {
      return; // a keep-alive or a partial line the server split oddly; the next one carries on
    }
    if (evt.usage) usage = evt.usage;
    if (evt.timings) timings = evt.timings;
    const d = evt.choices?.[0]?.delta ?? {};
    const piece = d.content || d.reasoning_content || d.reasoning || '';
    if (piece) {
      const now = performance.now();
      if (first === null) first = now;
      last = now;
      chunks++;
    }
  };
  for await (const part of res.body) {
    buffer += decoder.decode(part, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      handle(buffer.slice(0, nl));
      buffer = buffer.slice(nl + 1);
    }
  }
  if (buffer) handle(buffer);
  const end = performance.now();
  return {
    ttftMs: first === null ? null : first - t0,
    totalMs: end - t0,
    genMs: first === null || last === null ? null : last - first,
    chunks,
    usage,
    timings,
  };
}
