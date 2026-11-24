"""Does a model on the NPU give the CPU's answer token for token, on prompts short and long,
and how fast is it there.

A one-prompt probe (ov-npu-probe.py) says a model loads and starts right. This goes further:
prompts from ~20 to ~1200 tokens, so past the 256-token sliding window where LFM3 used to
loop on the NPU, each answered greedily on the CPU and on the NPU, the answers compared as
token ids. For each prompt: identical or not, and the first token where they part.

Each device runs in its own process: a compiler crash takes down only that device's run.

usage: python -I ov-npu-parity.py --model <dir> --doc <txt> [--gen 64]
         [--max-prompt 1536] [--prompts 6] [--config '{"NPUW_LLM_OPTIMIZE_V_TENSORS": "NO"}']
Writes metrics.json and REPORT.md into $BENCHQ_JOB_DIR when run by benchq.
"""
import argparse
import json
import os
import subprocess
import sys
import time

sys.stdout.reconfigure(encoding="utf-8")

# Word counts cut from the frozen document; the short one is a plain question.
SIZES = [0, 100, 220, 380, 600, 850]
QUESTION = "Explain in three sentences why the sky is blue."


def prompts(doc_path):
    with open(doc_path, encoding="utf-8") as f:
        words = f.read().split()
    out = [QUESTION]
    for n in SIZES[1:]:
        out.append("Summarise this document in three sentences, in English.\n\n---\n"
                   + " ".join(words[:n]) + "\n---")
    return out


def child(model, device, cfg_json, gen, max_prompt, doc, n_prompts):
    """One device: load once, answer every prompt, print one JSON line."""
    import openvino_genai as ovg

    # The --config settings are NPU plugin properties: the CPU plugin refuses them.
    cfg = {}
    if device == "NPU":
        cfg = {"MAX_PROMPT_LEN": max_prompt, "MIN_RESPONSE_LEN": gen, **json.loads(cfg_json)}
    t = time.perf_counter()
    pipe = ovg.LLMPipeline(model, device, **cfg)
    load = time.perf_counter() - t
    tok = pipe.get_tokenizer()
    g = ovg.GenerationConfig()
    g.max_new_tokens = gen
    g.do_sample = False
    g.ignore_eos = True  # same length on both devices, so the comparison covers every token
    rows = []
    for p in prompts(doc)[:n_prompts]:
        n_in = int(tok.encode(p).input_ids.get_shape()[-1])
        try:
            res = pipe.generate([p], g)
        except Exception as err:  # one prompt failing is a result, the others still run
            rows.append({"promptTokens": n_in, "error": str(err).splitlines()[0][:300]})
            continue
        text = str(res.texts[0])
        ids = [int(x) for x in tok.encode(text, add_special_tokens=False).input_ids.data[0]]
        pm = res.perf_metrics
        rows.append({
            "promptTokens": n_in, "text": text, "ids": ids,
            "firstTokenMs": round(pm.get_ttft().mean), "tokPerSec": round(pm.get_throughput().mean, 1),
        })
    print("RESULT " + json.dumps({"ok": True, "loadS": round(load, 1), "rows": rows}, ensure_ascii=False))


def run(model, device, a):
    try:
        r = subprocess.run(
            [sys.executable, "-I", __file__, "--child", device, "--model", model, "--doc", a.doc,
             "--gen", str(a.gen), "--max-prompt", str(a.max_prompt), "--config", a.config,
             "--prompts", str(a.prompts)],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=3600,
        )
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "timeout after 3600 s"}
    job = os.environ.get("BENCHQ_JOB_DIR")
    if job and r.stderr:
        # The plugin's own log (LOG_LEVEL) goes to stderr: keep it, it says what ran where.
        with open(os.path.join(job, f"stderr-{device}.log"), "w", encoding="utf-8", newline="\n") as f:
            f.write(r.stderr)
    for line in r.stdout.splitlines():
        if line.startswith("RESULT "):
            return json.loads(line[7:])
    err = (r.stderr or r.stdout).strip().splitlines()
    # Keep the whole error, not just its first line: OpenVINO puts the cause further down.
    return {"ok": False, "error": f"exit {r.returncode}: " + " | ".join(err[-12:])[:1500]}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--model", required=True)
    p.add_argument("--doc", required=True)
    p.add_argument("--gen", type=int, default=64)
    p.add_argument("--max-prompt", type=int, default=1536)
    p.add_argument("--config", default="{}")
    p.add_argument("--prompts", type=int, default=len(SIZES), help="only the first N prompts (shortest first)")
    p.add_argument("--child", default=None)
    a = p.parse_args()
    if a.child:
        child(a.model, a.child, a.config, a.gen, a.max_prompt, a.doc, a.prompts)
        return

    name = os.path.basename(a.model.rstrip("\\/"))
    cpu = run(a.model, "CPU", a)
    if not cpu.get("ok"):
        print(f"CPU reference failed: {cpu['error']}")
        sys.exit(1)
    npu = run(a.model, "NPU", a)
    lines, rows, same = [], [], 0
    if not npu.get("ok"):
        head = f"{name} on NPU: REFUSED ({npu['error'][:200]})"
        lines.append(f"error: {npu['error']}")
    else:
        for c, n in zip(cpu["rows"], npu["rows"]):
            row = {"promptTokens": c["promptTokens"], "cpuTokPerSec": c.get("tokPerSec")}
            if "error" in n:
                row.update({"verdict": "FAILED", "error": n["error"]})
            else:
                k = 0
                while k < min(len(c["ids"]), len(n["ids"])) and c["ids"][k] == n["ids"][k]:
                    k += 1
                identical = k == len(c["ids"]) == len(n["ids"])
                same += identical
                row.update({
                    "verdict": "IDENTICAL" if identical else f"DIVERGES at token {k}",
                    "npuTokPerSec": n["tokPerSec"], "npuFirstTokenMs": n["firstTokenMs"],
                    "cpuFirstTokenMs": c["firstTokenMs"], "npuText": n["text"], "cpuText": c["text"],
                })
            rows.append(row)
        head = (f"{name} on NPU: {same} of {len(rows)} prompts token-for-token identical to CPU "
                f"({a.gen} greedy tokens, prompts {rows[0]['promptTokens']} to {rows[-1]['promptTokens']} tokens)")
        lines += ["| prompt tokens | verdict | NPU tok/s | CPU tok/s | NPU first token ms |", "|---|---|---|---|---|"]
        for r in rows:
            lines.append(f"| {r['promptTokens']} | {r['verdict']} | {r.get('npuTokPerSec', '')} | "
                         f"{r.get('cpuTokPerSec', '')} | {r.get('npuFirstTokenMs', '')} |")
        lines.append("")
        for r in rows:
            if r["verdict"] != "IDENTICAL" and "npuText" in r:
                lines += [f"**{r['promptTokens']} tokens, NPU:** {r['npuText']!r}", f"**CPU:** {r['cpuText']!r}", ""]
    lines.insert(0, f"model {a.model}; NPU config {a.config}; MAX_PROMPT_LEN {a.max_prompt}; "
                    f"load CPU {cpu['loadS']} s, NPU {npu.get('loadS', '-')} s (compile included)")
    print(head)
    print("\n".join(lines))
    job = os.environ.get("BENCHQ_JOB_DIR")
    if job:
        with open(os.path.join(job, "REPORT.md"), "w", encoding="utf-8", newline="\n") as f:
            f.write(f"# {head}\n\n" + "\n".join(lines) + "\n")
        with open(os.path.join(job, "metrics.json"), "w", encoding="utf-8", newline="\n") as f:
            json.dump({"head": head, "identical": same, "rows": rows, "npuLoadS": npu.get("loadS"),
                       "cpuLoadS": cpu["loadS"], "npuError": npu.get("error")}, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
