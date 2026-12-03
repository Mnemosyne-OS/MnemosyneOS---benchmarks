"""Review bench for Liquid4All/onnx-export#114: d1 on OpenVINO (CPU, GPU, NPU) against the float32
PyTorch reference, on the README's requests.

For each device: load an OvSystemOne on the d1-openvino-export folder, run every request once
(the first call compiles, on the NPU one shape at a time), then --repeat timed calls, and compare
every answer with the reference's using the PR's own test_answers.differences at the q8 bounds
(the export is int8). One device failing does not stop the others.

Usage:
  python d1_ov_compare.py --repo <onnx-export checkout> --export <d1-openvino-export folder>
      --devices CPU,GPU,NPU --repeat 5 --out metrics.json
"""
import argparse
import json
import os
import platform
import statistics
import sys
import time
import traceback


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", required=True)
    ap.add_argument("--export", required=True)
    ap.add_argument("--model", default="LiquidAI/d1-2B")
    ap.add_argument("--devices", default="CPU,GPU,NPU")
    ap.add_argument("--repeat", type=int, default=5)
    ap.add_argument("--names", default="ticket,invoice,parcels,picture")
    ap.add_argument("--out", default="metrics.json")
    a = ap.parse_args()

    sys.path.insert(0, a.repo)
    sys.path.insert(0, os.path.join(a.repo, "tests"))
    import openvino as ov
    import torch
    from huggingface_hub import snapshot_download
    from transformers import AutoModel

    from liquidonnx.d1.config import REVISIONS
    from liquidonnx.d1.export import CHECKPOINT_PATTERNS
    from liquidonnx.d1.session import load
    from tests.test_d1.conftest import requests
    from tests.test_d1.test_answers import EDGE, PROBABILITY, differences

    prob, edge = PROBABILITY["q8"], EDGE["q8"]
    core = ov.Core()
    out = {
        "model": a.model,
        "revision": REVISIONS.get(a.model),
        "openvino": ov.__version__,
        "torch": torch.__version__,
        "python": platform.python_version(),
        "devices": {d: core.get_property(d, "FULL_DEVICE_NAME") for d in core.available_devices},
        "bounds": {"probability": prob, "edge": edge, "as": "test_answers q8"},
        "reference": {},
        "runs": {},
    }
    names = a.names.split(",")
    batches = {n: requests(a.model)[n] for n in names}

    # The float32 reference: the checkpoint's own D1Model engine on the CPU, TF32 off.
    t = time.perf_counter()
    path = snapshot_download(a.model, revision=REVISIONS.get(a.model), allow_patterns=CHECKPOINT_PATTERNS)
    ref = AutoModel.from_pretrained(path, trust_remote_code=True, dtype=torch.float32).eval().engine
    out["reference"]["loadS"] = round(time.perf_counter() - t, 1)
    expected = {}
    with torch.inference_mode():
        for n, b in batches.items():
            t = time.perf_counter()
            expected[n] = ref.system_one_batch(b)
            out["reference"][n] = {"ms": round((time.perf_counter() - t) * 1000, 1), "answers": expected[n]}
    del ref

    for dev in a.devices.split(","):
        run = {"device": dev, "requests": {}}
        out["runs"][dev] = run
        try:
            t = time.perf_counter()
            eng = load(a.export, device=dev)
            run["loadS"] = round(time.perf_counter() - t, 1)
            for n, b in batches.items():
                r = {}
                t = time.perf_counter()
                got = eng.system_one_batch(b)
                r["firstMs"] = round((time.perf_counter() - t) * 1000, 1)
                times = []
                for _ in range(a.repeat):
                    t = time.perf_counter()
                    eng.system_one_batch(b)
                    times.append((time.perf_counter() - t) * 1000)
                r["medianMs"] = round(statistics.median(times), 1) if times else None
                r["minMs"] = round(min(times), 1) if times else None
                qs = {}
                for want, have in zip(expected[n], got, strict=True):
                    for q, ans in want["answers"].items():
                        mine = have["answers"][q]
                        diffs = [list(map(str, d)) for d in differences(ans, mine, prob, edge)]
                        drift = max(
                            (abs(x - y) for _, x, y in differences(ans, mine, 0.0, 0.0)
                             if isinstance(x, float) and isinstance(y, float)),
                            default=0.0,
                        )
                        key = q if q not in qs else f"{q}#{len(qs)}"
                        qs[key] = {"ok": not diffs, "maxDrift": drift, "diffs": diffs, "answer": mine}
                r["questions"] = qs
                r["ok"] = sum(1 for v in qs.values() if v["ok"])
                r["of"] = len(qs)
                run["requests"][n] = r
                print(f"{dev} {n}: {r['ok']}/{r['of']} within q8 bounds, first {r['firstMs']} ms, "
                      f"median {r['medianMs']} ms", flush=True)
            del eng
        except Exception as e:  # one device failing must not hide the others' results
            run["error"] = f"{type(e).__name__}: {e}"
            run["trace"] = traceback.format_exc()[-4000:]
            print(f"{dev} FAILED: {run['error']}", flush=True)
        run["ok"] = sum(r["ok"] for r in run["requests"].values())
        run["of"] = sum(r["of"] for r in run["requests"].values())

    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1, default=str)
    head = "; ".join(
        f"{d} {r['ok']}/{r['of']}" + (" (error)" if "error" in r else "") for d, r in out["runs"].items()
    )
    print(f"d1-2B int8 on OpenVINO {out['openvino']} vs float32 reference, answers within q8 bounds: {head}")


if __name__ == "__main__":
    main()
