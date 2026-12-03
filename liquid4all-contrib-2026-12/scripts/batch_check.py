"""Batched rows against one row a forward on the real d1-2B export (what test_batching.py checks,
without its fp32 decoder.onnx requirement): the README's text requests (ticket, invoice, parcels) and the ticket state repeated 2 to 4 times, all in one call
under a 65536-token budget, compared with the same call one row a forward.
Usage: python batch_check.py <export> <samples/d1> <precision> [--cpu]"""
import json
import pathlib
import sys

import onnxruntime

onnxruntime.preload_dlls()
from liquidonnx.d1.session import load  # noqa: E402
from liquidonnx.lfm3.session import default_ep  # noqa: E402


def largest(a, b):
    if isinstance(a, dict):
        return max((largest(a[k], b[k]) for k in a), default=0.0)
    if isinstance(a, list):
        return max((largest(x, y) for x, y in zip(a, b, strict=True)), default=0.0)
    return abs(a - b) if isinstance(a, float) else 0.0


export, samples, precision = sys.argv[1], pathlib.Path(sys.argv[2]), sys.argv[3]
ep = default_ep("--cpu" in sys.argv)
sys.path[:0] = [str(samples.parents[1]), str(samples.parents[1] / "tests")]
from tests.test_d1.conftest import requests  # noqa: E402

reqs = []
for name, rows in requests("LiquidAI/d1-2B").items():
    if name in ("ticket", "invoice", "parcels"):
        reqs += [(f"{name}[{i}]", r) for i, r in enumerate(rows)]
# The ticket state repeated 1 to 4 times, as d1-bench: rows of four lengths in one forward.
t = next(r for n, r in reqs if n == "ticket[0]")
reqs += [(f"ticket x{k}", (chr(10).join([t[0]] * k), t[1], None)) for k in (2, 3, 4)]
single = load(export, precision, ep)
batched = load(export, precision, ep, token_budget=65536)
one = single.system_one_batch([r for _, r in reqs])
many = batched.system_one_batch([r for _, r in reqs])
worst = 0.0
for (name, _), a, b in zip(reqs, one, many, strict=True):
    d = largest(a["answers"], b["answers"])
    same = all((a["answers"][q].get("choice"), a["answers"][q].get("choices")) == (b["answers"][q].get("choice"), b["answers"][q].get("choices")) for q in a["answers"])
    worst = max(worst, d)
    print(f"{name}: largest difference {d:.2e}, same choices {same}, {a['usage']['input_tokens']} tokens")
print(f"{precision} on {ep}: {len(reqs)} text requests, batched vs one row a forward, largest difference {worst:.2e}")
