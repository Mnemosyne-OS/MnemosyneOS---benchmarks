"""LFM3-Audio-2B speech synthesis through llama.cpp's one-shot `llama-tts`.

One row = one build x one device x one mmproj quant. Each sentence is spoken
`--runs` times by a fresh llama-tts process (the CLI loads the model every
time, which is exactly what a per-sentence call costs). Sentence 0 is a single
word, so its wall time is close to the fixed load cost of the process.

Writes runs/<tag>.json and out/<tag>/<lang>-<i>-<voice>-run<r>.wav (+ .log).
Stdlib only, system python.
"""
import argparse, json, os, statistics, subprocess, threading, time, wave

HERE = os.path.dirname(os.path.abspath(__file__))
GGUF = os.path.join(HERE, "gguf", "LFM3-Audio-2B-Q4_K_M.gguf")
MMPROJ = {"q8": os.path.join(HERE, "gguf", "mmproj-LFM3-Audio-2B-Q8_0.gguf"),
          "q4": os.path.join(HERE, "gguf", "mmproj-LFM3-Audio-2B-Q4_0.gguf")}
TEXTS = json.load(open(os.path.join(HERE, "texts.json"), encoding="utf-8"))


def nvidia_used_mib():
    try:
        out = subprocess.run(["nvidia-smi", "--query-gpu=memory.used,memory.free", "--format=csv,noheader,nounits"],
                             capture_output=True, text=True, timeout=10).stdout.strip().split(",")
        return int(out[0]), int(out[1])
    except Exception as e:  # nvidia-smi missing or busy: the row says so
        print("nvidia-smi failed:", e)
        return None, None


class PeakWatch(threading.Thread):
    """Samples RTX memory every 200 ms while a process runs."""
    def __init__(self):
        super().__init__(daemon=True)
        self.peak, self.stop = 0, False

    def run(self):
        while not self.stop:
            used, _ = nvidia_used_mib()
            if used is not None:
                self.peak = max(self.peak, used)
            time.sleep(0.2)


def wav_seconds(path):
    with wave.open(path) as w:
        return w.getnframes() / float(w.getframerate()), w.getframerate()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", required=True)
    ap.add_argument("--bin", required=True, help="folder holding llama-tts.exe")
    ap.add_argument("--dev", default="", help="Vulkan device NAME substring (RTX / Arc); empty = CPU")
    ap.add_argument("--mmproj", default="q8", choices=list(MMPROJ))
    ap.add_argument("--langs", default="en,fr,es")
    ap.add_argument("--voices", default="female")
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--max-items", type=int, default=99)
    ap.add_argument("--min-free-mib", type=int, default=2500)
    ap.add_argument("--timeout", type=int, default=300)
    ap.add_argument("--ctx", type=int, default=0, help="-c for llama-tts; 0 = its default (17 920 tokens)")
    a = ap.parse_args()

    exe = os.path.join(a.bin, "llama-tts.exe")
    dev_args, dev_name, watch_nvidia = ["-ngl", "0"], "cpu", False
    free_at_start, invalid = None, None
    if a.dev:
        lst = subprocess.run([exe, "--list-devices"], capture_output=True, text=True, timeout=60)
        lines = [l.strip() for l in (lst.stdout + lst.stderr).splitlines() if l.strip().startswith("Vulkan")]
        hit = [l for l in lines if a.dev.lower() in l.lower()]
        if not hit:
            raise SystemExit("no Vulkan device matching %r in %s" % (a.dev, lines))
        dev_name = hit[0].split(":")[0]
        dev_args = ["-dev", dev_name, "-ngl", "99"]
        print("device:", hit[0])
        if "nvidia" in hit[0].lower() or "rtx" in hit[0].lower():
            watch_nvidia = True
            _, free_at_start = nvidia_used_mib()
            if free_at_start is not None and free_at_start < a.min_free_mib:
                invalid = "RTX had %d MiB free at start (< %d): numbers taken on a shared card" % (free_at_start, a.min_free_mib)
                print("INVALID:", invalid)

    outdir = os.path.join(HERE, "out", a.tag)
    os.makedirs(outdir, exist_ok=True)
    items = []
    for lang in a.langs.split(","):
        for voice in a.voices.split(","):
            for i, text in enumerate(TEXTS[lang][: a.max_items]):
                for r in range(1, a.runs + 1):
                    wav = os.path.join(outdir, "%s-%d-%s-run%d.wav" % (lang, i, voice, r))
                    cmd = [exe, "-m", GGUF, "-mm", MMPROJ[a.mmproj], "-p", text, "--tts-lang", lang,
                           "--tts-voice", voice, "-o", wav] + dev_args + (["-c", str(a.ctx)] if a.ctx else [])
                    watch = PeakWatch() if watch_nvidia else None
                    if watch:
                        watch.start()
                    t0 = time.perf_counter()
                    try:
                        p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8",
                                           errors="replace", timeout=a.timeout)
                        rc, log = p.returncode, p.stdout + p.stderr
                    except subprocess.TimeoutExpired as e:
                        rc, log = "timeout", str(e)
                    wall = time.perf_counter() - t0
                    if watch:
                        watch.stop = True
                        watch.join()
                    open(wav + ".log", "w", encoding="utf-8").write(log)
                    item = {"lang": lang, "i": i, "voice": voice, "run": r, "text": text, "wav": wav,
                            "rc": rc, "wall_s": round(wall, 3)}
                    if rc == 0 and os.path.exists(wav):
                        secs, sr = wav_seconds(wav)
                        item.update(audio_s=round(secs, 3), sr=sr, rtf=round(wall / secs, 3) if secs else None)
                    if watch:
                        item["peak_used_mib"] = watch.peak
                    items.append(item)
                    print("[%s] %s %d %s run%d rc=%s wall %.1fs audio %ss rtf %s" % (
                        a.tag, lang, i, voice, r, rc, wall, item.get("audio_s"), item.get("rtf")))

    ok = [x for x in items if x.get("rtf")]
    long_ok = [x["rtf"] for x in ok if x["i"] > 0]
    summary = {"tag": a.tag, "bin": a.bin, "device": dev_name, "mmproj": a.mmproj, "invalid": invalid,
               "free_mib_at_start": free_at_start, "n": len(items), "ok": len(ok),
               "rtf_median_sentences": round(statistics.median(long_ok), 3) if long_ok else None,
               "rtf_min": min(long_ok) if long_ok else None, "rtf_max": max(long_ok) if long_ok else None,
               "fixed_cost_s_median": round(statistics.median([x["wall_s"] for x in ok if x["i"] == 0]), 2)
               if any(x["i"] == 0 for x in ok) else None,
               "items": items}
    os.makedirs(os.path.join(HERE, "runs"), exist_ok=True)
    json.dump(summary, open(os.path.join(HERE, "runs", a.tag + ".json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("SUMMARY %s ok %d/%d rtf median %s (min %s max %s) fixed cost %ss" % (
        a.tag, len(ok), len(items), summary["rtf_median_sentences"], summary["rtf_min"], summary["rtf_max"],
        summary["fixed_cost_s_median"]))


if __name__ == "__main__":
    main()
