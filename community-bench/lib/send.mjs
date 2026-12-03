/**
 * Where a result can go, always on the person's explicit choice, after they
 * have seen the exact JSON:
 *
 *  - `gate`: POST to the Mnemosyne gate (no account, no key);
 *  - `github`: a prefilled issue on the public benchmarks repository, opened in
 *    their browser and sent from THEIR GitHub account. No token in this tool;
 *  - `file`: nothing leaves; the JSON stays on disk.
 */
import { execFile } from 'node:child_process';

export const GATE_URL = 'https://gate.mnemosyne-os.com/api/bench/submit';
export const RESULTS_REPO = 'Mnemosyne-OS/MnemosyneOS---benchmarks';
/** Browsers and GitHub start refusing long URLs past ~8 KB. */
export const MAX_ISSUE_URL = 8000;

const median = (xs) => {
  const v = xs.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  return v.length ? v[Math.floor((v.length - 1) / 2)] : null;
};

/** One line a person can read: model, hardware, the headline numbers. */
export function headline(result) {
  const b = result.benches;
  const parts = [];
  if (b.speed?.runs.length) {
    const gen = median(b.speed.runs.filter((r) => r.case === 'short').map((r) => r.genTokPerSec));
    if (gen !== null) parts.push(`${gen} tok/s`);
  }
  if (b.recall) parts.push(`recall ${b.recall.correct}/${b.recall.asked}`);
  if (b.tools) parts.push(`tools ${b.tools.correct}/${b.tools.asked}`);
  const hw = result.machine.gpus[0] ?? result.machine.gpuNote ?? result.machine.cpu;
  return `${result.engine.model} on ${hw}${parts.length ? ` — ${parts.join(', ')}` : ''}`;
}

export async function sendToGate(result, { url = GATE_URL, fetchImpl = fetch, timeoutMs = 20000 } = {}) {
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(result),
    signal: AbortSignal.timeout(timeoutMs),
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null; // a proxy's HTML error page: the status below says enough
  }
  if (res.ok) return { ok: true, id: body?.id ?? null };
  const why = {
    bad_request: 'the gate does not accept this result format (update the runner)',
    empty: 'no bench was run',
    rate_limited: `too many results from this address; retry in ${body?.retryAfterSeconds ?? '?'} s`,
    daily_full: 'the gate has taken all the results it accepts today; retry tomorrow or use GitHub',
  }[body?.error] ?? `HTTP ${res.status}`;
  return { ok: false, why };
}

/** The prefilled issue URL, and whether the JSON fitted in it. */
export function githubIssueUrl(result, { repo = RESULTS_REPO, filePath } = {}) {
  const title = `[bench] ${headline(result)}`.slice(0, 200);
  const base = `https://github.com/${repo}/issues/new`;
  const make = (body) =>
    `${base}?${new URLSearchParams({ title, labels: 'community-bench', body }).toString()}`;
  const full = make(`Result from the community bench runner.\n\n\`\`\`json\n${JSON.stringify(result)}\n\`\`\`\n`);
  if (full.length <= MAX_ISSUE_URL) return { url: full, inline: true };
  return {
    url: make(
      `Result from the community bench runner: ${headline(result)}\n\n` +
        `The JSON is too long for a link. Please drag the file ${filePath ?? 'written by the runner'} into this box before submitting.\n`,
    ),
    inline: false,
  };
}

/** Open a URL in the default browser, without a shell. */
export function openInBrowser(url) {
  const [cmd, args] =
    process.platform === 'win32' ? ['explorer.exe', [url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  return new Promise((resolve) => {
    execFile(cmd, args, (err) => resolve(!err || process.platform === 'win32')); // explorer exits 1 even when it opened the page
  });
}
