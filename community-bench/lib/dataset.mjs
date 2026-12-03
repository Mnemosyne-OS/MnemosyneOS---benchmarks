/**
 * The dataset: fetched from GitHub, checked against a pinned sha256, and only
 * then used. A copy shipped next to the runner is the fallback when GitHub is
 * unreachable, with the SAME check.
 *
 * Why pinned: results are only comparable when every machine ran the same
 * questions. A file that changed on the server, by accident or not, is refused
 * by name instead of quietly producing numbers that sit beside the others.
 *
 * The dataset is DATA only. Its bench names map to runners shipped in this
 * tool; nothing in it is ever executed.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

/** Where the dataset is published. Change both lines together with a new version. */
export const DATASET_URL =
  'https://raw.githubusercontent.com/Mnemosyne-OS/MnemosyneOS---benchmarks/main/community-bench/dataset/v1/dataset.json';
export const DATASET_SHA256 = 'a7f8aa3164aa17c01c479689f99e998940ee6719300090b56d875e7404430f95';
export const LOCAL_DATASET = join(HERE, '..', 'dataset', 'v1', 'dataset.json');

/**
 * Hash of the text with line endings normalised: a git checkout on Windows may
 * turn the file's LF into CRLF, and that must not read as a different dataset.
 */
export function datasetHash(text) {
  return createHash('sha256').update(text.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
}

/**
 * Load the dataset. Returns `{ dataset, sha256, source }` or throws with a
 * sentence the person can act on.
 *
 * @param {{ url?: string, localPath?: string, fetchImpl?: typeof fetch, timeoutMs?: number, log?: (s: string) => void }} [opts]
 */
export async function loadDataset(opts = {}) {
  const url = opts.url ?? DATASET_URL;
  const localPath = opts.localPath ?? LOCAL_DATASET;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const log = opts.log ?? (() => {});
  let text = null;
  let source = url;
  if (url) {
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(opts.timeoutMs ?? 15000) });
      if (res.ok) text = await res.text();
      else log(`Dataset download answered HTTP ${res.status}; using the copy shipped with the runner.`);
    } catch (err) {
      log(`Dataset download failed (${err?.message ?? err}); using the copy shipped with the runner.`);
    }
  }
  if (text === null) {
    source = localPath;
    try {
      text = await readFile(localPath, 'utf8');
    } catch (err) {
      throw new Error(`No dataset: the download failed and ${localPath} cannot be read (${err?.message ?? err}).`);
    }
  }
  const sha256 = datasetHash(text);
  if (sha256 !== DATASET_SHA256) {
    throw new Error(
      `The dataset from ${source} is not the pinned one (sha256 ${sha256}, expected ${DATASET_SHA256}). ` +
        'Update the runner, or report this: results on a different dataset cannot be compared.',
    );
  }
  return { dataset: JSON.parse(text), sha256, source };
}
