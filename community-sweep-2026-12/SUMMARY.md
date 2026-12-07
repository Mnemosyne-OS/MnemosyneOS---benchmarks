# 44 small local models through the community bench (December 2026)

**Fastest full score on an RTX 4050 Laptop: Qwen3.5-0.8B with reasoning off, 180 tok/s,
18/18 recall and 8/8 tool calls. With reasoning on, the same model scores 1/18.**

Two nights of runs, 4 and 6 December 2026. One laptop, 44 GGUF models from 65M to 8B
parameters, every one run with the public [community bench](../community-bench/) of this
repository. Every table row below is recomputed from the raw runner files by
[`verify.js`](verify.js), which fails if a row of this page differs.

**Not a memory score.** The recall test gives a bare model a notebook inside its prompt
and asks questions about it. No Mnemosyne OS memory engine is involved. Nothing here
compares with the LongMemEval or BEAM rows of this repository.

## Machine

- Laptop: Intel Core Ultra 7 155H (22 threads), 31.4 GB RAM, Windows 11, on AC power at 100 %.
- NVIDIA GeForce RTX 4050 Laptop GPU, 6 GB.
- Intel Arc integrated GPU (Vulkan).

## Method

- Runner: community bench 0.2.0, the copy in [`community-bench/`](../community-bench/)
  (frozen at source commit `d90bd4939`, published here as `2ce88da`). Dataset `mnemo-community-bench` v1, sha256
  `a7f8aa3164aa17c01c479689f99e998940ee6719300090b56d875e7404430f95`, fictional and CC0.
- **Speed**: generation tokens per second reported by the server, median of 3 runs on a
  short prompt. Each runner file also holds 3 runs on a prompt of about 2 300 tokens.
- **Recall**: 18 questions, 12 on a notebook of ~1 500 tokens and 6 on one of ~9 500.
  Answer budget 4 096 tokens. Scored by string match, no judge.
- **Tools**: 8 requests that need one tool call with the right arguments. Scored by
  checking the call, no judge.
- Server: `llama-server` with `--jinja`. One run per model and setting, except the
  4 models of the repeat table.
- Background load on the laptop was not held equal between the two nights. Compare
  speeds within one night.

| Config folder | Device | Server | Context | Reasoning |
|---|---|---|---|---|
| `speed`, `recall-tools` | RTX 4050 Laptop | llama.cpp b12774 CUDA, `-ngl 99` | 16 384 | model default |
| `speed-nothink`, `recall-tools-nothink` | RTX 4050 Laptop | b12774 CUDA, `--reasoning-budget 0` | 16 384 | off |
| `speed-run2`, `recall-tools-run2` | RTX 4050 Laptop | b12774 CUDA | 16 384 | model default, second run |
| `speed-b13007`, `speed-b11206` | RTX 4050 Laptop | b13007 or b11206 CUDA | 16 384 | model default |
| `speed-arc` | Intel Arc iGPU | b12340 Vulkan, `-ngl 99` | 8 192 | model default |
| `speed-cpu` | CPU | b12340 CPU, `-ngl 0` | 8 192 | model default |

Before each RTX run the script checks that the server took at least 90 % of the weights
in VRAM, otherwise it stops. Gemma 4 and Nemotron Bolt keep their per-layer embeddings in
RAM by design, so the check was lowered to 50 % for them. Nemotron-3.5-Bolt-E2B took
1 835 of 3 904 MiB and was rerun with the check at 40 %, a value set on the retry and not
in the scripts. Each job's `output.log` prints the VRAM before and after.

## Reading key

- `18/18 (12/12 short, 6/6 long)`: correct answers out of asked, then split by notebook.
- `8/8`: correct tool calls out of 8.
- `Night`: the night of the run shown. A model run on both nights shows its 6 December run.
- `-`: not run in that setting.
- One run is one sample. A gap of one question is within noise. Speed moved by up to 7 %
  between two runs of the same model, and by 19 % once (see Caveats).

## RTX 4050 Laptop, all models

Ordered by speed. "Reasoning off" columns exist for the models that think before they answer.

| Model | Quant | Night | Gen tok/s | Recall | Tools | Recall, reasoning off | Tools, reasoning off |
|---|---|---|---|---|---|---|---|
| Supra2.5-Pro-Instruct | Q4_K_M | 12-06 | 861.5 | 0/18 (0/12 short, 0/6 long) | 1/8 | - | - |
| LFM2.5-230M | Q4_K_M | 12-06 | 541.2 | 15/18 (10/12 short, 5/6 long) | 7/8 | - | - |
| LFM2.5-350M | Q4_K_M | 12-04 | 324 | 14/18 (9/12 short, 5/6 long) | 8/8 | - | - |
| LFM2.5-1.2B-Thinking | Q4_K_M | 12-04 | 201.9 | 13/18 (10/12 short, 3/6 long) | 8/8 | 12/18 | 8/8 |
| LFM2.5-1.2B-Instruct | Q4_K_M | 12-04 | 201.7 | 15/18 (9/12 short, 6/6 long) | 8/8 | - | - |
| MiniCPM5-1B | Q4_K_M | 12-06 | 189.7 | 8/18 (7/12 short, 1/6 long) | 7/8 | 8/18 | 7/8 |
| Qwen3.5-0.8B | Q4_K_M | 12-06 | 177.1 | 1/18 (1/12 short, 0/6 long) | 8/8 | 18/18 | 8/8 |
| LFM2-1.2B | Q4_K_M | 12-06 | 173.3 | 17/18 (11/12 short, 6/6 long) | 1/8 | - | - |
| LFM3-1.7B | Q4_K_M | 12-04 | 125.2 | 17/18 (11/12 short, 6/6 long) | 8/8 | - | - |
| LFM3-Omni-2B | Q4_K_M | 12-06 | 116.6 | 18/18 (12/12 short, 6/6 long) | 8/8 | - | - |
| LFM2.5-8B-A1B | Q4_K_M | 12-04 | 112.7 | 17/18 (12/12 short, 5/6 long) | 8/8 | - | - |
| LFM3-VL-2B | Q4_K_M | 12-06 | 112.2 | 16/18 (12/12 short, 4/6 long) | 7/8 | - | - |
| Qwen3.5-2B | Q4_K_M | 12-04 | 109.5 | 11/18 (8/12 short, 3/6 long) | 8/8 | 18/18 | 7/8 |
| Spark-X2.5-1.7B | Q4_K_M | 12-06 | 104.1 | 18/18 (12/12 short, 6/6 long) | 7/8 | 18/18 | 3/8 |
| OCC-RAG-2B | Q4_K_M | 12-06 | 102.4 | 14/18 (10/12 short, 4/6 long) | 1/8 | - | - |
| Qwen3.8-2B-Distill | Q4_K_M | 12-06 | 100.5 | 15/18 (12/12 short, 3/6 long) | 8/8 | 18/18 | 6/8 |
| LFM2-2.6B | Q4_K_M | 12-04 | 100.2 | 18/18 (12/12 short, 6/6 long) | 6/8 | - | - |
| WePocketModel1.0-2B | Q4_K_M | 12-06 | 97.5 | 18/18 (12/12 short, 6/6 long) | 8/8 | - | - |
| LFM2.5-2.6B | Q4_K_M | 12-04 | 94.1 | 17/18 (12/12 short, 5/6 long) | 8/8 | - | - |
| gemma-4-E2B-it-qat-q4_0 | Q4_0 | 12-06 | 88.3 | 18/18 (12/12 short, 6/6 long) | 8/8 | - | - |
| MiniCPM5-2B | Q4_K_M | 12-06 | 87.6 | 18/18 (12/12 short, 6/6 long) | 8/8 | 18/18 | 8/8 |
| Qwen3-1.7B | Q8_0 | 12-04 | 86.9 | 18/18 (12/12 short, 6/6 long) | 7/8 | 18/18 | 7/8 |
| gemma-4-E2B-it | Q4_K_M | 12-04 | 85.6 | 18/18 (12/12 short, 6/6 long) | 8/8 | - | - |
| TwIL-LM3 | Q4_K_M | 12-06 | 72.7 | 10/18 (6/12 short, 4/6 long) | 1/8 | - | - |
| NVIDIA-Nemotron-3.5-Bolt-E2B-2GB | Q4_K_M | 12-06 | 72.3 | 17/18 (12/12 short, 5/6 long) | 8/8 | - | - |
| Soma-1X-lite | Q8_0 | 12-06 | 72 | 0/18 (0/12 short, 0/6 long) | 8/8 | - | - |
| SmolLM3-3B | Q4_K_M | 12-04 | 69.3 | 14/18 (10/12 short, 4/6 long) | 1/8 | 17/18 | 1/8 |
| granite-4.2-3b | Q4_K_M | 12-04 | 64.9 | 18/18 (12/12 short, 6/6 long) | 8/8 | - | - |
| Ministral-3-3B-2512 | Q4_K_M | 12-06 | 62 | 18/18 (12/12 short, 6/6 long) | 8/8 | - | - |
| Qwen3-4B | Q4_K_M | 12-04 | 60.2 | 18/18 (12/12 short, 6/6 long) | 7/8 | 18/18 | 8/8 |
| Phi-4-mini-instruct | Q4_K_M | 12-04 | 56.9 | 18/18 (12/12 short, 6/6 long) | 1/8 | - | - |
| Jan-v3.5-4B | Q4_K_M | 12-06 | 55.8 | 18/18 (12/12 short, 6/6 long) | 8/8 | - | - |
| Qwen3.5-4B | Q4_K_M | 12-04 | 53.4 | 18/18 (12/12 short, 6/6 long) | 8/8 | 18/18 | 8/8 |
| NVIDIA-Nemotron-3-Nano-4B | Q4_K_M | 12-06 | 50.8 | 17/18 (12/12 short, 5/6 long) | 8/8 | - | - |
| Spark-X2.5-4B | Q4_K_M | 12-06 | 50.5 | 18/18 (12/12 short, 6/6 long) | 8/8 | - | - |
| OCC-4B | Q4_K_M | 12-06 | 49 | 17/18 (11/12 short, 6/6 long) | 8/8 | 18/18 | 8/8 |
| WePocketModel1.0-4B | Q4_K_M | 12-06 | 48.1 | 18/18 (12/12 short, 6/6 long) | 8/8 | - | - |
| OpenFrogNano-4B | Q4_K_M | 12-06 | 48 | 17/18 (11/12 short, 6/6 long) | 8/8 | 18/18 | 8/8 |
| gemma-4-E4B-it | Q4_K_M | 12-04 | 47.7 | 18/18 (12/12 short, 6/6 long) | 8/8 | - | - |
| DR-Tulu2-4B | Q4_K_M | 12-06 | 47.6 | 16/18 (11/12 short, 5/6 long) | 8/8 | 18/18 | 8/8 |
| Qwen3.8-4B-Distill | Q4_K_M | 12-06 | 47.5 | 18/18 (12/12 short, 6/6 long) | 8/8 | 18/18 | 8/8 |
| Spark-X2.6-4B | Q4_K_M | 12-06 | 45.8 | 18/18 (12/12 short, 6/6 long) | 8/8 | - | - |
| Nemotron-3.5-Bolt-E4B | Q4_K_M | 12-06 | 42.4 | 18/18 (12/12 short, 6/6 long) | 8/8 | - | - |
| Ministral-3-8B-2512 | Q4_K_M | 12-06 | 6.3 | 18/18 (12/12 short, 6/6 long) | 8/8 | - | - |

## Reasoning on and off

15 models that think before they answer, run again on 6 December with
`--reasoning-budget 0`. The "on" side is the model's own run in the default setting.
Read speed within a night: the pairs measured on the same night move by 0 to 8 %, the
pairs whose "on" run is from 4 December by up to 14 %.

| Model | Night on → off | Gen tok/s on → off | Recall on → off | Tools on → off | Median time per recall answer on → off |
|---|---|---|---|---|---|
| LFM2.5-1.2B-Thinking | 12-04 → 12-06 | 201.9 → 174.6 | 13/18 → 12/18 | 8/8 → 8/8 | 3.6 s → 2.0 s |
| MiniCPM5-1B | 12-06 → 12-06 | 189.7 → 197.6 | 8/18 → 8/18 | 7/8 → 7/8 | 2.4 s → 2.2 s |
| Qwen3.5-0.8B | 12-06 → 12-06 | 177.1 → 179.9 | 1/18 → 18/18 | 8/8 → 8/8 | 24.2 s → 0.21 s |
| Qwen3.5-2B | 12-04 → 12-06 | 109.5 → 99.9 | 11/18 → 18/18 | 8/8 → 7/8 | 13.9 s → 0.27 s |
| Spark-X2.5-1.7B | 12-06 → 12-06 | 104.1 → 103.3 | 18/18 → 18/18 | 7/8 → 3/8 | 1.2 s → 0.19 s |
| Qwen3.8-2B-Distill | 12-06 → 12-06 | 100.5 → 101.9 | 15/18 → 18/18 | 8/8 → 6/8 | 1.4 s → 0.37 s |
| MiniCPM5-2B | 12-06 → 12-06 | 87.6 → 94.1 | 18/18 → 18/18 | 8/8 → 8/8 | 1.2 s → 1.2 s |
| Qwen3-1.7B | 12-04 → 12-06 | 86.9 → 81.2 | 18/18 → 18/18 | 7/8 → 7/8 | 2.4 s → 0.35 s |
| SmolLM3-3B | 12-04 → 12-06 | 69.3 → 72.4 | 14/18 → 17/18 | 1/8 → 1/8 | 4.5 s → 0.38 s |
| Qwen3-4B | 12-04 → 12-06 | 60.2 → 54.1 | 18/18 → 18/18 | 7/8 → 8/8 | 3.8 s → 3.9 s |
| Qwen3.5-4B | 12-04 → 12-06 | 53.4 → 50.2 | 18/18 → 18/18 | 8/8 → 8/8 | 13.8 s → 0.55 s |
| OCC-4B | 12-06 → 12-06 | 49 → 49 | 17/18 → 18/18 | 8/8 → 8/8 | 15.5 s → 0.58 s |
| OpenFrogNano-4B | 12-06 → 12-06 | 48 → 49.9 | 17/18 → 18/18 | 8/8 → 8/8 | 13.9 s → 0.52 s |
| DR-Tulu2-4B | 12-06 → 12-06 | 47.6 → 50.2 | 16/18 → 18/18 | 8/8 → 8/8 | 15.7 s → 0.51 s |
| Qwen3.8-4B-Distill | 12-06 → 12-06 | 47.5 → 50.6 | 18/18 → 18/18 | 8/8 → 8/8 | 2.6 s → 0.56 s |

What the rows show:

- Qwen3.5-0.8B with reasoning on missed 17 of 18. Each miss took 23 to 27 s, about the
  time this model needs to generate the whole 4 096-token answer budget. With reasoning
  off it answers all 18 in about 0.2 s each.
- Same pattern for Qwen3.5-2B (misses of 39 to 43 s) and for the three 4B models whose
  model cards name Qwen3.5-4B as their base (OCC-4B, OpenFrogNano-4B, DR-Tulu2-4B, misses
  of 83 to 100 s). With reasoning off all of them reach 18/18.
- Turning reasoning off cost tool calls on two models: Spark-X2.5-1.7B (7/8 → 3/8) and
  Qwen3.8-2B-Distill (8/8 → 6/8). Measure both settings before choosing one.
- The flag has no visible effect on MiniCPM5 and Qwen3-4B: same scores, same time per
  answer. Why was not probed.

## Repeat runs

The four fastest full-score models of 6 December, run a second time.

| Model | Run 1 tok/s | Run 2 tok/s | Run 1 recall, tools | Run 2 recall, tools |
|---|---|---|---|---|
| LFM3-Omni-2B | 116.6 | 115.9 | 18/18, 8/8 | 18/18, 8/8 |
| MiniCPM5-2B | 87.6 | 93.8 | 18/18, 8/8 | 18/18, 8/8 |
| Spark-X2.5-1.7B | 104.1 | 103 | 18/18, 7/8 | 18/18, 7/8 |
| WePocketModel1.0-2B | 97.5 | 102.3 | 18/18, 8/8 | 18/18, 8/8 |

Scores repeat exactly. Speed moves by up to 7 %.

## Intel Arc iGPU and CPU

Speed only, short prompt. On the Arc the 1.7B to 2B models run between 25 and 36 tok/s,
where the RTX spreads them from 85 to 125.

| Model | Night | Intel Arc iGPU gen tok/s |
|---|---|---|
| LFM2.5-350M | 12-04 | 137.6 |
| LFM2.5-1.2B-Thinking | 12-04 | 60.2 |
| LFM2.5-1.2B-Instruct | 12-04 | 59.9 |
| LFM3-Omni-2B | 12-06 | 35.6 |
| LFM2.5-8B-A1B | 12-04 | 35.2 |
| LFM3-1.7B | 12-04 | 35.2 |
| Spark-X2.5-1.7B | 12-06 | 35.2 |
| LFM3-1.7B | 12-06 | 34.8 |
| WePocketModel1.0-2B | 12-06 | 32.5 |
| Qwen3.5-2B | 12-04 | 32.4 |
| LFM2.5-2.6B | 12-04 | 30.5 |
| LFM2-2.6B | 12-04 | 30.3 |
| MiniCPM5-2B | 12-06 | 29.3 |
| gemma-4-E2B-it | 12-04 | 27.4 |
| Qwen3-1.7B | 12-04 | 25.1 |
| SmolLM3-3B | 12-04 | 24.4 |
| granite-4.2-3b | 12-04 | 21.6 |
| Phi-4-mini-instruct | 12-04 | 20.8 |
| Qwen3-4B | 12-04 | 19.2 |
| Qwen3.5-4B | 12-04 | 17.6 |
| gemma-4-E4B-it | 12-04 | 16.9 |

| Model | Night | CPU gen tok/s |
|---|---|---|
| LFM2.5-230M | 12-06 | 214.3 |
| LFM2.5-350M | 12-04 | 153.4 |
| Qwen3.5-0.8B | 12-06 | 58.9 |
| LFM2.5-1.2B-Instruct | 12-04 | 51.1 |
| LFM2.5-1.2B-Thinking | 12-04 | 50.9 |
| LFM3-Omni-2B | 12-06 | 37.8 |
| LFM3-1.7B | 12-06 | 36 |
| Spark-X2.5-1.7B | 12-06 | 34.6 |
| LFM2.5-8B-A1B | 12-04 | 33.7 |
| Qwen3-1.7B | 12-04 | 33.3 |
| LFM3-1.7B | 12-04 | 32 |
| gemma-4-E2B-it-qat-q4_0 | 12-06 | 32 |
| Qwen3.5-2B | 12-04 | 31.7 |
| WePocketModel1.0-2B | 12-06 | 30.9 |
| MiniCPM5-2B | 12-06 | 28.6 |
| LFM2-2.6B | 12-04 | 27 |
| LFM2.5-2.6B | 12-04 | 24.9 |
| gemma-4-E2B-it | 12-04 | 20.3 |
| SmolLM3-3B | 12-04 | 19.9 |
| granite-4.2-3b | 12-04 | 18.7 |
| Ministral-3-3B-2512 | 12-06 | 18.3 |
| Qwen3-4B | 12-04 | 16.6 |
| Phi-4-mini-instruct | 12-04 | 16.1 |
| gemma-4-E4B-it | 12-04 | 12.5 |
| Qwen3.5-4B | 12-04 | 11.8 |

## Builds and run-to-run spread

| Model | Night | Build | Gen tok/s | File |
|---|---|---|---|---|
| LFM2.5-8B-A1B | 12-04 | llama-server b12774 CUDA | 112.7 | 2026-12-04T06-14-56-701Z-LFM2.5-8B-A1B.json |
| LFM2.5-8B-A1B | 12-04 | llama-server b12774 CUDA | 134 | 2026-12-04T06-16-28-673Z-LFM2.5-8B-A1B.json |
| LFM2.5-8B-A1B | 12-04 | llama-server b11206 CUDA | 134.4 | 2026-12-04T06-19-11-544Z-LFM2.5-8B-A1B.json |
| LFM3-1.7B | 12-04 | llama-server b12774 CUDA | 125.2 | 2026-12-04T06-17-37-484Z-LFM3-1.7B.json |
| LFM3-1.7B | 12-06 | llama-server b13007 CUDA | 116.6 | 2026-12-06T17-14-55-551Z-LFM3-1.7B.json |

The first run of the night on LFM2.5-8B-A1B gave 112.7 tok/s, a second one 90 s later
gave 134 on the same build, and the older b11206 build gave 134.4. The build does not
explain the gap: it is run-to-run spread on this machine. The main table keeps the first run.

## What did not run

- **Hy4-flash** (AngelSlim, Q8_0) and **Raon-1-nano** (KRAFTON, Q4_K_M): their
  architectures (`hy_v4_next_dfly`, `raon1nano`) are unknown to llama.cpp b12774 and
  b13007. The server exits at load. Jobs kept in `jobs/`.
- **MobileLLM-R2-2.5B** (Meta): gated repository, download refused (HTTP 401). Not run.
- **gemma-4-E2B-it, gemma-4-E4B-it, NVIDIA-Nemotron-3.5-Bolt-E2B-2GB**: first attempt
  stopped by the VRAM check (per-layer embeddings in RAM), rerun with the lower threshold.
- **LFM2.5-8B-A1B**, two failed attempts on 4 December before the runs above: the first
  looked for a log line b12774 no longer prints (the script then switched to the VRAM
  check), the second used a b11206 copy without the CUDA runtime (0 MiB taken). The
  b11206 row comes from a third copy that has it.
- Failed and cancelled jobs are kept in `jobs/` with their logs.

## Caveats

- **Ministral-3-8B-2512**: the VRAM check passed, but 6.3 tok/s and 27.7 s to the first
  token on the long prompt show part of it runs off the 6 GB card. Its scores stand; its
  speed is not a GPU number.
- **Supra2.5-Pro-Instruct** (65M parameters) and **Soma-1X-lite** score 0/18. Supra's
  recall calls return no timing and the runner flags a suspected cut answer. Soma answers
  every question in about 2 s and none matches; the runner does not store answers, so
  this page does not show why. Soma's 8/8 tool calls show the model itself runs.
- **LFM2-1.2B, OCC-RAG-2B, TwIL-LM3, SmolLM3-3B, Phi-4-mini-instruct** score 1/8 on tools:
  on 7 of 8 requests they do not call the right tool. The chat template may play a part;
  this was not probed further here.
- A model that reasons is measured with its own default and with reasoning off. Neither
  setting is tuned.

## Files

- [`results/`](results/): the 175 raw runner files, `results/<night>/<model>/<config>/`.
  The runner file does not record server flags; the config folder does (see Method).
- [`jobs/`](jobs/): the 215 benchq jobs of the two nights, each with `job.json`,
  `exit.json` and `output.log`. Failed and cancelled jobs are kept. Downloads are jobs
  too. Local paths are replaced by `<models>`, `<llama>`, `<campaign>`, `<bench-queue>`
  and `<private>`.
- [`scripts/`](scripts/): the shell scripts that queued and ran the jobs, same masking.
  Environment values passed to a job (`SRV_ARGS`, `OUT_SUFFIX`, `MIN_PCT`) are set in
  these scripts; `job.json` lists their names only.
- [`models.json`](models.json): for each model, the Hugging Face repository, revision,
  file, sha256 and licence. Two files were downloaded before revisions were recorded
  (Qwen3.5-2B, LFM2.5-8B-A1B); their sha256 was computed from the tested file.
- [`data.json`](data.json) and [`verify.js`](verify.js): `node verify.js` recomputes every
  figure from `results/` and exits 0 when they match. `node verify.js --tables` prints the
  tables of this page.

Model licences differ. Most are Apache 2.0; the Liquid AI models use the LFM Open License
v1.0; TwIL-LM3 is non-commercial; NVIDIA-Nemotron-3-Nano-4B uses the NVIDIA Nemotron Open
Model License and the Nemotron Bolt models OpenMDW 1.1. See
`models.json` and each model card before reusing a model.
