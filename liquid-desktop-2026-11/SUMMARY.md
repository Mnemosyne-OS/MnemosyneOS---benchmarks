# Liquid models on one laptop, November 2026

**What this is:** speed measurements of small language models on one consumer
laptop, across four chips. **It is not a memory score** and nothing here compares
with the LongMemEval or BEAM numbers in this repository.

**Live page:** [index.html](https://mnemosyne-os.github.io/MnemosyneOS---benchmarks/liquid-desktop-2026-11/)
**Recompute every figure on it:** `node verify.js` (exit 0 = every published row
matches the raw job files in `jobs/`).

## Machine

HP laptop, Intel Core Ultra 7 155H (Arc iGPU, AI Boost NPU), NVIDIA RTX 4050
Laptop 6 GB capped at 25 W by the laptop's power profile, 32 GB RAM, Windows 11.
All runs on 2026-11-12.

## Method

- A bench queue runs **one measurement at a time** and reserves the chips it
  uses, so two runs never share the machine.
- GGUF models run through real llama.cpp (node-llama-cpp 3.22.3), on CUDA,
  Vulkan on the RTX, Vulkan on the Arc iGPU, and the CPU. 512-token prompt,
  128 tokens written, one warm-up run thrown away, **median of 3**, min and max
  kept. A second series uses a 4,096-token prompt.
- OpenVINO GenAI 2026.4.1 runs int4 exports on the NPU, the Arc and the CPU.
  The CPU share is measured on the process, in cores.
- Scripts: [`scripts/`](scripts/). Paths to models and private files are
  replaced by `<models>`, `<private>` and similar markers.

## Reading key

| Series | Script | What it measures | Published rows |
|---|---|---|---|
| `gguf-speed-v2` | `gguf-speed.mjs` | tok/s written and read, load time, VRAM | 80 (20 models × 4 chips) |
| `gguf-prompt-4k` | `gguf-speed.mjs --prompt-tokens 4096` | the same with a long prompt | 60 |
| `ov-load` | `ov-speed.py` | OpenVINO tok/s and CPU cores used | 13 |
| `ov-router` | `ov-router.py` | 140 voice commands in 7 languages, intent picked by the model | 6 |
| `ov-longdoc` | `ov-longdoc.py` | first word after a 3,399-token document | 3 |

When a model and chip were run more than once, **the latest successful run is
the one published**. The earlier runs stay in `jobs/`, so the choice can be
checked.

## Runs that did not produce a number

All kept in `jobs/`, never deleted:

- **8 failed with `InsufficientMemoryError`**: LFM2.5-8B-A1B with every layer on
  the 6 GB RTX. Rerun with 20 layers on the GPU; those reruns are the published rows.
- **3 failed with `No sequences left`**: LFM2.5-1.2B-Thinking, 4k prompt, on the
  three GPU paths. A known node-llama-cpp 3.22.3 behaviour (a sequence is
  released asynchronously). Rerun and published.
- **53 cancelled** before they started: none of them wrote any output.

## What is not published, and why

- The **140 router sentences**: the French ones are real spoken commands from
  one person's use of the app. Only per-language scores are published.
- The **3,399-token document** of the long-document test: an internal design
  document. Its token count is in the logs.
- The router test's per-sentence answers, for the same reason as the sentences.

## Caveats

- One machine, one day. A laptop GPU capped at 25 W is slower than the same GPU
  on a desktop.
- Speed only. A fast model can still answer badly; the router series is the only
  one that checks answers, on 140 sentences with labels written by us.
- The Qwen3-1.7B export made for the NPU ran with no error and got 0 of 140
  right on the NPU (61 of 140 on the CPU). We report it as measured; we do not
  know yet whether the export or the NPU path is at fault.

## Added November 24, 2026: LFM3 on the Intel NPU

On November 12, LFM3-1.7B did not compile on the Intel NPU. On November 23
and 24 we tried again with newer OpenVINO builds, NPU driver 32.0.100.5600,
and NPU plugins built by Liquid AI's fork of OpenVINO. The 2026.5.1rc1
plugin carries one fix from the OpenVINO team, PR #39793 (LFM3's
sliding-window attention), through Liquid AI's backport PR #40095. The
nightly plugin also carries PR #39939, which is not needed on 2026.5.1.

Results, all on the NPU, 64 tokens, median of 3:

| Model | OpenVINO build | tok/s | Prompts identical to the CPU | Jobs |
|---|---|---|---|---|
| LFM3-1.7B int8 | 2026.5.1rc1 + Liquid AI plugin | 22.2 | 4 of 6 | `9073`, `640a` |
| LFM3-1.7B int8 | 2026.5.1rc1 | 20.9 | 0 of 6 | `e3c2`, `4291` |
| LFM2.5-1.2B int4 | 2026.4.1, defaults | 24.7 | | `5cfa` |
| LFM2.5-1.2B int4 | 2026.5.1rc1, defaults | 1.4 | | `c5ac` |
| LFM2.5-1.2B int4 | 2026.5.1rc1, `VOCAB_ASYM_SHARED=NO` | 31.4 | | `f931` |

The LFM3 rows use three NPU settings:
`{"NPUW_LLM_OPTIMIZE_V_TENSORS": "NO", "NPUW_LLM_VOCAB_ASYM_SHARED": "NO",
"++NPUW_LLM_GENERATE_CONFIG": {"NPUW_FOLD": "NO"}}`. The first one lets LFM3
compile. `NPUW_LLM_VOCAB_ASYM_SHARED` is on by default since PR #38233, and
on this NPU it makes writing about 20 times slower. `NPUW_FOLD=NO` stops the
compiler from folding LFM3's repeated layers into one function; with folding
on, LFM3 writes under 1 token per second.

The same-answer test gives each model six prompts, from 10 to 1,480 tokens,
and 64 greedy tokens per prompt. It compares the NPU's tokens with the CPU's.
With the Liquid AI plugin, the two other prompts depart from the CPU at
tokens 45 and 50. With Intel's plugin, the answer loops on the question.

`verify.js` recomputes every NPU row (`npuSpeed`, `npuParity`) from the logs
in `jobs/`, with the build, model and settings read from each job's command
line. The scripts are `scripts/ov-speed.py`, `scripts/ov-npu-parity.py` and
`scripts/ov-npu-probe.py`.

Not published: the five long prompts are cut from the same internal document
as the long-document test. Their NPU and CPU answers quote it, so they are
removed from the logs. The answers to the short question stay. The NPU
plugin build is not in this repo: it comes from the CI of Liquid AI's fork.

## Added December 1, 2026: splitting one model across chips, and speech

These runs were made on November 13, 18 and 24 on the same machine and were
not on this page yet. Nothing was rerun for this update.

**Splitting by layer kind** (November 18, `scripts/layer-split.py`, llama-bench
b12340 on Vulkan, pp512 / tg128, mean of 3). LFM2 and LFM3 mix short
convolutions and attention. We gave one kind of layer to another chip with
`--override-tensor` and kept the rest on the RTX. Writing speed always drops:
-70 to -77 % for LFM2.5-1.2B and -65 to -83 % for LFM3-1.7B, against the same
model with every layer on the RTX in the same run. The handoff between chips
is paid on every token. In this first run the app kept part of the RTX busy,
so its numbers compare within a model only. In the same run LFM2.5-8B-A1B did
not fit the RTX (6.4 tok/s), and the whole model on the Arc iGPU wrote 29.0.

**Contiguous blocks** (November 18, same script, RTX free). One handoff per
token instead of one per alternating layer loses less, and still loses:
three quarters on the RTX and one quarter on the Arc is -15 % for LFM2.5-1.2B,
-49 % for LFM3-1.7B and -51 % for LFM2.5-8B-A1B. On a free RTX, LFM2.5-8B-A1B
writes 110.9 tok/s with every layer on the card.

**Prefill on the NPU, decoding on the CPU** (November 24, series
`ov-npu-phase-split`, the setup of the NPU section above with
`"++NPUW_LLM_GENERATE_CONFIG": {"NPUW_DEVICES": "CPU"}`). LFM3-1.7B int8
writes 1.7 to 8.9 tok/s, against 22.2 with everything on the NPU and 13 to 24
on the CPU alone. On this NPU the split by phase does not pay either.

**LFM3-Audio-2B speech** (November 13, series `lfm3-audio-tts`,
`scripts/liquidcodec/`). `llama-tts` with LFM3-Audio-2B Q4_K_M speaks 3
sentences in English, French and Spanish, 3 runs each. Real-time factor on the
two longer sentences: 0.74 to 0.86 on the RTX, 1.29 on the Arc, 1.61 on the
CPU. Whisper large-v3-turbo reads back 17 or 18 of 18 sentences per row (6 of 6
for the one male-voice row) with a character error rate of 10 % or less. About 4 s per call are the process
loading the model.

**LiquidCodec alone** (same job). FP32, PyTorch 2.6, one thread of the Core
Ultra 7 155H, one 44.85 s clip, two passes: encoding 60 to 67 times real
time, decoding 7.6 times. The LiquidCodec model card gives 361 and 87 times
on one thread of an Apple M4 Max.

**A correction.** Our lab notes of November 6 said the speech we got back
from LFM3-Audio was not intelligible. That came from the `/v1/realtime`
endpoint we used, not from the model.

`verify.js` recomputes these rows (`layerSplit`, `phaseSplit`, `lfm3Audio`,
`codec`) from `jobs/`. The speech rows come from the per-run files in
`jobs/20261113-004344-201e/artifacts/runs/`. The layer-split smoke run
(`20261118-142657-c211`) is kept in `jobs/` and not published as a row.

Not published: the audio files, and a private French voice sample that is part
of the codec's speed clip and of its round-trip test. Its round-trip row is
removed and the round-trip median is computed on the 8 English lines. The
phase-split answers to the five long prompts are removed for the same reason
as above.

## RSS feed

Updates to this page are in [`feed.xml`](feed.xml), one item per update. `feed.js`
builds it from `data.json`, so its numbers are the page's, and `verify.js` checks
that `feed.xml` is exactly what `feed.js` builds.
