# Measurements behind three Liquid4All reviews, December 2026

**What this is:** the runs behind three comments on Liquid AI's repositories, made on
one laptop on 2026-12-03. **It is not a memory score**, and nothing here compares with
the LongMemEval or BEAM numbers in this repository.

**Recompute every figure:** `node verify.js` (exit 0 = [`data.json`](data.json) matches the
raw job files in [`jobs/`](jobs/)).

| Where it was reported | Question | Jobs |
|---|---|---|
| [Liquid4All/docs#130](https://github.com/Liquid4All/docs/issues/130) | Does the proposed format directive fix LFM2.5-8B-A1B's tool calls, and does the proposed escaping fix round-trip? | `21b8`, `1d73` |
| [Liquid4All/onnx-export#114](https://github.com/Liquid4All/onnx-export/pull/114) | Does d1-2B on OpenVINO answer within the q8 bounds on a real Intel NPU, Arc iGPU and CPU? | `6072`, `b38e`, `aeb8`, `7fe6`, `86a5` |
| [Liquid4All/onnx-export#113](https://github.com/Liquid4All/onnx-export/pull/113) | Do batched d1 rows give the same answers, and how much faster are they on a laptop GPU and CPU? | `d51a`, `ab67`, `5e68` |

## Machine

HP laptop, Intel Core Ultra 7 155H (Arc iGPU, AI Boost NPU, driver 32.0.100.5600),
NVIDIA RTX 4050 Laptop 6 GB (driver 592.82), 32 GB RAM, Windows 11, Python 3.13.

A bench queue runs one measurement at a time and reserves the chips it uses, so two
timed runs never share the machine. Paths to models, environments and work folders
are replaced by `<models>`, `<venvs>`, `<work>` and similar markers.

## 1. LFM2.5-8B-A1B tool-call format (docs#130)

Script: [`scripts/toolcall_drift.py`](scripts/toolcall_drift.py), job `21b8`.

- The template is LiquidAI/LFM2.5-8B-A1B's `chat_template.jinja` at revision dd83f5c,
  rendered with jinja2 as transformers renders it, once as published and once with the
  directive the issue proposes.
- The model is the Q4_K_M GGUF on llama.cpp b12774 (CUDA). Requests go to the raw
  `/completion` endpoint, so no server-side parser touches the output. llama.cpp
  leaves special tokens out of `content`, so the sentinels are rebuilt from the
  returned token ids.
- Sampling: temperature 0.8, top_p 1, top_k 0, min_p 0, seeds 1000 to 1019, at most 2048
  new tokens.
- There are six fresh conversations, five that need a tool and one that does not,
  with 20 samples each.

| | published template | with the directive |
|---|---|---|
| well-formed `<\|tool_call_start\|>[...]<\|tool_call_end\|>` | **98/100** | **85/100** |
| pythonic call without the sentinels | 0 | 7 |
| JSON call | 0 | 3 |
| thinking cut at 2048 tokens | 2 | 5 |
| prose when no tool is needed | 20/20 | 20/20 |

- Without the cut-off runs: 98/98 against 85/95. Fisher exact, one-sided, p = 0.00065.
- Five of the directive's 85 well-formed calls are written inside an unclosed `<think>`. The
  classifier counts them as well-formed, but a server that splits reasoning from content would
  likely drop them.
- What follows `</think>` (`afterThink` in `data.json`, added 2026-12-10): with the published
  template all 98 calls start right after it, with no whitespace. With the directive, 30
  generations put a newline first, and all 10 failed calls that closed their thinking are
  among them.
- Not tested: a provider that matches the sentinels as plain text. The issue names it
  as the worst case.

Round trip of the template's `format_arg_value`: [`scripts/escape_roundtrip.py`](scripts/escape_roundtrip.py),
job `1d73`. 17 argument values rendered into an assistant tool call, parsed back with
Python's `ast`:

| published | issue's patch | `arg_value \| tojson` |
|---|---|---|
| 10/17 | 14/17 | 16/17 |

The failing cases of each version are listed in `data.json`.

## 2. d1-2B on OpenVINO (onnx-export#114)

Export with the PR's `d1-openvino-export` (job `6072`). Answers through `OvSystemOne`
against the PyTorch float32 checkpoint, using the PR's `test_answers.differences` at
the q8 bounds: [`scripts/d1_ov_compare.py`](scripts/d1_ov_compare.py).

| Device | within q8 bounds | ticket | invoice | parcels | picture |
|---|---|---|---|---|---|
| CPU | 13/13 | 816 ms | 639 ms | 603 ms | 2635 ms |
| Arc iGPU (GPU.0) | 13/13 | 458 ms | 456 ms | 320 ms | 2352 ms |
| NPU | 13/13 | 456 ms | 488 ms | 925 ms | 3746 ms |
| RTX 4050 through OpenCL (GPU.1) | 13/13 | 2530 ms | 2524 ms | 4113 ms | 11234 ms |

- Each time is the median of 5 calls after a first one (job `b38e`).
- The NPU's first call compiles: 65 s for ticket in a fresh process, 7.2 s in a second
  process with the compile cache (job `aeb8`).
- The PR's own CLI, `d1-infer --repeat 10` (job `86a5`), gives per call after the first:
  CPU 934 ms, Arc 391 ms, NPU 423 ms.
- Job `7fe6` is the same CLI without `--repeat`, so it logs the first call only.

## 3. d1-2B batched rows (onnx-export#113)

Environment: [`scripts/setup-pr113.sh`](scripts/setup-pr113.sh) (job `d51a`, the PR's
`test_tiny_session.py` passes).

Answers, from [`scripts/batch_check.py`](scripts/batch_check.py):
- The test suite's text requests plus the ticket state repeated 2 to 4 times, all in
  one call under a 65536-token budget, against the same call one row a forward.
- q4f16 on CUDA: largest difference 2.0e-3.
- q4 on the CPU EP: 0.
- Same choices in 7/7 for both.

Throughput, from the PR's `d1-bench` (through [`scripts/run_bench.py`](scripts/run_bench.py)), in requests per second:

| | 1 row a forward | 8 rows | 16 rows | budget 2048 | budget 8192 |
|---|---|---|---|---|---|
| RTX 4050, q4f16 (256 requests, best of 3, job `5e68`) | 12.72 | 19.71 | 20.17 | 21.85 | 22.42 |
| 155H CPU EP, q4 (16 requests, 1 round, job `ab67`) | 0.42 | 0.39 | | 0.42 | |

In job `ab67` the CUDA half printed nothing readable (grep took ORT's output for
binary), so it was rerun as job `5e68`. Both jobs are kept.
