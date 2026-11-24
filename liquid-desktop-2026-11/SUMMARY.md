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
