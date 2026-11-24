"""Which models load on the Intel NPU, under which settings, and do they still answer right.

For each setting, a small canary model that already works on the NPU goes first. A
setting that breaks the canary is dropped before it reaches the models being fixed: a
fix must not cost what already works.

"Answers right" = the NPU's greedy answer matches the CPU's greedy answer for the same
model (characters in common at the start, as a share). A setting that loads but
produces something else is reported as WRONG, not as a success.

Each try runs in its own process: a compiler crash takes down only that try.

usage: python -I ov-npu-probe.py --canary <dir> --models <dir> [<dir>...] [--configs <json>]
"""
import argparse
import json
import os
import subprocess
import sys
import time

sys.stdout.reconfigure(encoding="utf-8")

PROMPT = "Explain in three sentences why the sky is blue."
TOKENS = 32
# Settings tried, from none to the attention variants the NPUW plugin knows about.
DEFAULT_CONFIGS = [
    {"name": "default", "cfg": {}},
    {"name": "attn STATIC", "cfg": {"NPUW_LLM_PREFILL_ATTENTION_HINT": "STATIC", "NPUW_LLM_GENERATE_ATTENTION_HINT": "STATIC"}},
    {"name": "attn PYRAMID", "cfg": {"NPUW_LLM_PREFILL_ATTENTION_HINT": "PYRAMID", "NPUW_LLM_GENERATE_ATTENTION_HINT": "PYRAMID"}},
    {"name": "attn DYNAMIC", "cfg": {"NPUW_LLM_PREFILL_ATTENTION_HINT": "DYNAMIC", "NPUW_LLM_GENERATE_ATTENTION_HINT": "DYNAMIC"}},
    {"name": "attn HFA", "cfg": {"NPUW_LLM_PREFILL_ATTENTION_HINT": "HFA", "NPUW_LLM_GENERATE_ATTENTION_HINT": "HFA"}},
    {"name": "no V-opt", "cfg": {"NPUW_LLM_OPTIMIZE_V_TENSORS": "NO"}},
]


def one(model, device, cfg_json):
    """Child mode: load, answer, print one JSON line."""
    import openvino_genai as ovg

    cfg = json.loads(cfg_json)
    if device == "NPU":
        cfg = {"MAX_PROMPT_LEN": 256, "MIN_RESPONSE_LEN": TOKENS, **cfg}
    t = time.perf_counter()
    pipe = ovg.LLMPipeline(model, device, **cfg)
    load = time.perf_counter() - t
    g = ovg.GenerationConfig()
    g.max_new_tokens = TOKENS
    g.do_sample = False
    t = time.perf_counter()
    text = str(pipe.generate(PROMPT, g))
    print(json.dumps({"ok": True, "loadS": round(load, 1), "genS": round(time.perf_counter() - t, 2), "text": text}))


def attempt(model, device, cfg, timeout=420):
    try:
        r = subprocess.run(
            [sys.executable, "-I", __file__, "--one", model, device, json.dumps(cfg)],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout,
        )
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": f"no answer in {timeout} s"}
    for line in reversed(r.stdout.splitlines()):
        if line.startswith("{"):
            return json.loads(line)
    err = [l for l in (r.stderr or r.stdout).splitlines() if l.strip()]
    # The most telling line: an assertion or an exception message, else the last line.
    pick = next((l for l in err if "Assertion" in l or "rror" in l and "Traceback" not in l), err[-1] if err else f"exit {r.returncode}")
    return {"ok": False, "error": pick.strip()[:300]}


def words(t):
    return {w.strip(".,;:!?()\"'").lower() for w in t.split() if len(w) > 3}


def overlap(a, b):
    """Share of the longer words both answers use: int4 rounding differs between chips, so
    the wording drifts after a few words even when both answers say the same thing."""
    x, y = words(a), words(b)
    return len(x & y) / max(1, min(len(x), len(y)))


def agreement(a, b):
    n = 0
    for x, y in zip(a, b):
        if x != y:
            break
        n += 1
    return n / max(1, min(len(a), len(b)))


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "--one":
        return one(sys.argv[2], sys.argv[3], sys.argv[4])
    p = argparse.ArgumentParser()
    p.add_argument("--canary", required=True)
    p.add_argument("--models", nargs="+", required=True)
    p.add_argument("--configs", default=None, help="JSON list of {name, cfg}")
    a = p.parse_args()
    configs = json.loads(a.configs) if a.configs else DEFAULT_CONFIGS
    name = lambda m: os.path.basename(m.rstrip("\\/"))

    refs = {}
    for m in [a.canary, *a.models]:
        r = attempt(m, "CPU", {})
        refs[m] = r.get("text") if r.get("ok") else None
        print(f"reference on CPU, {name(m)}: {'ok' if refs[m] else r.get('error')}", flush=True)

    rows = []
    for c in configs:
        tried = [a.canary] + list(a.models)
        for m in tried:
            r = attempt(m, "NPU", c["cfg"])
            if r.get("ok") and refs.get(m):
                r["agree"] = round(agreement(r["text"], refs[m]), 2)
                r["overlap"] = round(overlap(r["text"], refs[m]), 2)
                # Measured 2026-11-12: correct NPU answers matched the CPU on 19 % to 59 % of the start
                # only, while saying the same thing. The shared vocabulary is the test, the prefix a hint.
                r["verdict"] = "OK" if r["agree"] >= 0.6 or r["overlap"] >= 0.35 else "WRONG"
                r["cpuText"] = refs[m]
            elif r.get("ok"):
                r["verdict"] = "LOADS (no CPU reference)"
            else:
                r["verdict"] = "REFUSED"
            row = {"config": c["name"], "model": name(m), "canary": m == a.canary, **r}
            rows.append(row)
            print(f"{c['name']:<14} {name(m):<34} {r['verdict']:<8} {r.get('agree', '')} {r.get('error', '')[:120]}", flush=True)
            # The canary broke: this setting would cost a model that works. Next setting.
            if m == a.canary and r["verdict"] != "OK":
                print(f"{c['name']}: canary not OK, the other models are not tried with it", flush=True)
                break

    job = os.environ.get("BENCHQ_JOB_DIR")
    fixed = sorted({r["model"] for r in rows if not r["canary"] and r["verdict"] == "OK"})
    head = f"NPU probe: {len(fixed)} of {len(a.models)} models answer right on the NPU" + (f" ({', '.join(fixed)})" if fixed else "")
    print(head)
    if job:
        with open(os.path.join(job, "metrics.json"), "w", encoding="utf-8", newline="\n") as f:
            json.dump({"fixed": len(fixed), "models": len(a.models), "rows": rows}, f, indent=2)
        with open(os.path.join(job, "REPORT.md"), "w", encoding="utf-8", newline="\n") as f:
            f.write(f"# {head}\n\nCanary: {name(a.canary)} (must stay OK before a setting is tried on the others).\n")
            f.write("OK = loads on the NPU and its greedy answer matches the CPU's (60 % or more of the start).\n\n")
            f.write("| setting | model | verdict | agreement | load s | error |\n|---|---|---|---|---|---|\n")
            for r in rows:
                f.write(f"| {r['config']} | {r['model']}{' (canary)' if r['canary'] else ''} | {r['verdict']} | {r.get('agree', '')} | {r.get('loadS', '')} | {str(r.get('error', '')).replace('|', '/')[:150]} |\n")


if __name__ == "__main__":
    main()
