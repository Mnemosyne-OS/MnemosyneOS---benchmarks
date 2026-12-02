#!/usr/bin/env python3
"""
layer-split.py: does placing each KIND of layer on a different chip pay off?

Liquid's LFM2 / LFM3 models are hybrid: short-convolution layers and attention layers
(plus the feed-forward of every layer). llama.cpp's --override-tensor can send chosen
tensors to a chosen device. This runs llama-bench once per placement, on one model,
and compares prompt reading (pp) and generation (tg) speed.

usage: python -I layer-split.py --bench <llama-bench.exe> --model <file.gguf>
       [--name LABEL] [--repeat 3] [--pp 512] [--tg 128] [--only cfg1,cfg2] [--smoke]

Device names are the Vulkan ones llama-bench prints: on this laptop Vulkan0 is the
Intel Arc iGPU and Vulkan1 the RTX. Writes metrics.json and REPORT.md into
$BENCHQ_JOB_DIR when run by benchq.
"""
import argparse
import json
import os
import subprocess
import sys
import time

p = argparse.ArgumentParser()
p.add_argument("--bench", required=True)
p.add_argument("--model", required=True)
p.add_argument("--name", default=None)
p.add_argument("--repeat", type=int, default=3)
p.add_argument("--pp", type=int, default=512)
p.add_argument("--tg", type=int, default=128)
p.add_argument("--rtx", default="Vulkan1")
p.add_argument("--arc", default="Vulkan0")
p.add_argument("--only", default=None)
p.add_argument("--layers", type=int, default=16, help="the model's layer count, for the contiguous splits")
p.add_argument("--smoke", action="store_true", help="1 repetition, tiny prompt: only checks that every placement runs")
a = p.parse_args()

job_dir = os.environ.get("BENCHQ_JOB_DIR")
label = a.name or os.path.basename(a.model)
if a.smoke:
    a.repeat, a.pp, a.tg = 1, 64, 16

# The attention tensors proper (not attn_norm, which every layer has, conv layers too).
ATTN = r"\.attn_(q|k|v|output|gate|q_norm|k_norm)\."
CONV = r"\.shortconv\."
FFN = r"\.ffn_"
EXPS = r"\.ffn_(up|down|gate)_exps\."

RTX, ARC = a.rtx, a.arc
BOTH = ["-dev", f"{RTX}/{ARC}", "-ts", "1/0", "-ngl", "99"]
CONFIGS = [
    ("rtx", "everything on the RTX", ["-dev", RTX, "-ngl", "99"]),
    ("arc", "everything on the Arc iGPU", ["-dev", ARC, "-ngl", "99"]),
    ("cpu", "everything on the CPU", ["-ngl", "0"]),
    ("conv-arc", "convolution on the Arc, the rest on the RTX", BOTH + ["-ot", f"{CONV}={ARC}"]),
    ("attn-arc", "attention on the Arc, the rest on the RTX", BOTH + ["-ot", f"{ATTN}={ARC}"]),
    ("ffn-arc", "feed-forward on the Arc, the rest on the RTX", BOTH + ["-ot", f"{FFN}={ARC}"]),
    ("conv-cpu", "convolution on the CPU, the rest on the RTX", ["-dev", RTX, "-ngl", "99", "-ot", f"{CONV}=CPU"]),
    ("attn-cpu", "attention on the CPU, the rest on the RTX", ["-dev", RTX, "-ngl", "99", "-ot", f"{ATTN}=CPU"]),
    # Mixture-of-experts models only (LFM2.5-8B-A1B): the experts are most of the weights.
    ("exps-arc", "experts on the Arc, the rest on the RTX", BOTH + ["-ot", f"{EXPS}={ARC}"]),
    ("exps-cpu", "experts on the CPU, the rest on the RTX", ["-dev", RTX, "-ngl", "99", "-ot", f"{EXPS}=CPU"]),
    # Contiguous blocks: one handoff per token instead of one per alternating layer.
    ("block-1-1", "first half of the layers on the RTX, second half on the Arc", ["-dev", f"{RTX}/{ARC}", "-ts", "1/1", "-ngl", "99"]),
    ("block-3-1", "three quarters on the RTX, last quarter on the Arc", ["-dev", f"{RTX}/{ARC}", "-ts", "3/1", "-ngl", "99"]),
    ("block-1-2", "one third on the RTX, two thirds on the Arc", ["-dev", f"{RTX}/{ARC}", "-ts", "1/2", "-ngl", "99"]),
    ("block-cpu", "first half on the RTX, second half on the CPU", ["-dev", RTX, "-ngl", str(a.layers // 2)]),
]
if a.only:
    keep = set(a.only.split(","))
    CONFIGS = [c for c in CONFIGS if c[0] in keep]

rows = []
for key, what, extra in CONFIGS:
    cmd = [a.bench, "-m", a.model, "-p", str(a.pp), "-n", str(a.tg), "-r", str(a.repeat), "-o", "json"] + extra
    print(f"\n### {key}: {what}\n$ {' '.join(cmd)}", flush=True)
    t0 = time.time()
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=1800)
    except subprocess.TimeoutExpired:
        rows.append({"key": key, "what": what, "ok": False, "error": "timeout after 1800 s"})
        print("  timeout", flush=True)
        continue
    tail = (res.stderr or "")[-1500:]
    if res.returncode != 0:
        rows.append({"key": key, "what": what, "ok": False, "error": f"exit {res.returncode}", "stderr": tail})
        print(f"  failed (exit {res.returncode})\n{tail}", flush=True)
        continue
    try:
        data = json.loads(res.stdout)
    except json.JSONDecodeError as err:
        rows.append({"key": key, "what": what, "ok": False, "error": f"bad json: {err}", "stderr": tail})
        print(f"  bad json: {err}", flush=True)
        continue
    pp = next((d for d in data if d.get("n_prompt", 0) > 0 and d.get("n_gen", 0) == 0), None)
    tg = next((d for d in data if d.get("n_gen", 0) > 0 and d.get("n_prompt", 0) == 0), None)
    row = {
        "key": key,
        "what": what,
        "ok": bool(pp and tg),
        "pp": round(pp["avg_ts"], 1) if pp else None,
        "ppStd": round(pp["stddev_ts"], 1) if pp else None,
        "tg": round(tg["avg_ts"], 1) if tg else None,
        "tgStd": round(tg["stddev_ts"], 1) if tg else None,
        "wallS": round(time.time() - t0, 1),
        "backends": (pp or tg or {}).get("backends"),
        "devices": (pp or tg or {}).get("devices"),
    }
    rows.append(row)
    print(f"  pp{a.pp} {row['pp']} ± {row['ppStd']} tok/s · tg{a.tg} {row['tg']} ± {row['tgStd']} tok/s", flush=True)

base = next((r for r in rows if r["key"] == "rtx" and r["ok"]), None)
metrics = {"model": label, "pp": a.pp, "tg": a.tg, "repeat": a.repeat, "smoke": a.smoke, "rows": rows}
print("\n" + json.dumps(metrics, indent=2))

lines = [f"# Layer placement by kind: {label}", ""]
ok = [r for r in rows if r["ok"]]
if base and ok:
    best = max(ok, key=lambda r: r["tg"])
    lines.insert(1, f"Best generation: {best['key']} at {best['tg']} tok/s (all on the RTX: {base['tg']} tok/s).")
lines += [f"pp{a.pp} and tg{a.tg}, mean ± std of {a.repeat} runs, llama-bench Vulkan.", "",
          "| Placement | Prompt tok/s | Generation tok/s | vs all-RTX (gen) |", "|---|---|---|---|"]
for r in rows:
    if not r["ok"]:
        lines.append(f"| {r['what']} | failed | {r.get('error','')} | |")
        continue
    rel = f"{(r['tg'] / base['tg'] - 1) * 100:+.0f} %" if base else ""
    lines.append(f"| {r['what']} | {r['pp']} ± {r['ppStd']} | {r['tg']} ± {r['tgStd']} | {rel} |")

if job_dir:
    with open(os.path.join(job_dir, "metrics.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(metrics, f, indent=2)
    with open(os.path.join(job_dir, "REPORT.md"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")
sys.exit(0 if ok else 1)
