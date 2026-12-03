/**
 * What the result says about the machine. Read-only, and deliberately short.
 *
 * NEVER here: hostname, username, home directory, any path, MAC or IP address,
 * serial numbers. A hostname is often the person's name ("PC-de-Marie"), and a
 * result is meant to be published.
 */
import os from 'node:os';
import { execFile } from 'node:child_process';

/** GPU names from `nvidia-smi`, when there is one. Empty list otherwise. */
export function nvidiaGpus(timeoutMs = 5000) {
  return new Promise((resolve) => {
    execFile('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader'], { timeout: timeoutMs }, (err, stdout) => {
      if (err) {
        resolve([]); // no NVIDIA driver here: the person types their GPU instead
        return;
      }
      resolve(
        String(stdout)
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(0, 8)
          .map((l) => l.slice(0, 120)),
      );
    });
  });
}

/** @param {{ gpus?: string[], gpuNote?: string | null }} [extra] */
export async function describeMachine(extra = {}) {
  const cpus = os.cpus();
  return {
    platform: process.platform,
    osRelease: os.release().slice(0, 60),
    arch: process.arch,
    cpu: (cpus[0]?.model ?? 'unknown').trim().slice(0, 120),
    cpuCores: cpus.length || null,
    ramGb: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
    gpus: extra.gpus ?? (await nvidiaGpus()),
    gpuNote: extra.gpuNote ? String(extra.gpuNote).slice(0, 200) : null,
  };
}
