#!/usr/bin/env bash
# Queues the 06/12 sweep: the public community bench (same frozen runner, b12774 CUDA, ctx 16384,
# Q4_K_M, RTX only) on chat models never run through it, so they join the 04/12 table.
set -u
HERE="<campaign>"
BQ="node <bench-queue>/bin/benchq.mjs"
M="<models>"
NOTE="Sweep 06/12: models never run through the community bench, same protocol as the 04/12 table (runner d90bd4939, b12774 CUDA, RTX 4050, every layer on the card)."

# queue_model <alias> <quant> <path> [after-id] [extra --env]
queue_model() {
  local ALIAS="$1" QUANT="$2" P="$3" AFTER="${4:-}" ENVX="${5:-}"
  local A=(); [ -n "$AFTER" ] && A=(--after "$AFTER")
  local E=(); [ -n "$ENVX" ] && E=(--env "$ENVX")
  local SID
  SID=$($BQ add --name "community sweep 06/12: $ALIAS $QUANT speed" --needs nvidia,cpu --measures "${A[@]}" "${E[@]}" \
    --series community-sweep-speed --tag model="$ALIAS" --timeout 30m --note "$NOTE" \
    -- bash "$HERE/run-try.sh" "$P" "$ALIAS" "$QUANT" speed | grep -oE "[0-9]{8}-[0-9]{6}-[0-9a-f]{4}" | tail -1)
  echo "$ALIAS speed $SID"
  $BQ add --name "community sweep 06/12: $ALIAS $QUANT recall+tools" --needs nvidia,cpu --after "$SID" "${E[@]}" \
    --series community-sweep-quality --tag model="$ALIAS" --timeout 75m --note "$NOTE" \
    -- bash "$HERE/run-try.sh" "$P" "$ALIAS" "$QUANT" recall,tools | grep -oE "[0-9]{8}-[0-9]{6}-[0-9a-f]{4}" | tail -1 | sed "s/^/$ALIAS quality /"
}

# fetch <repo> <rev> <file> <sha> -> prints job id
fetch() {
  $BQ add --name "community sweep 06/12: download $1" --needs net --timeout 3h --note "$NOTE" \
    -- bash "$HERE/fetch.sh" "$1" "$2" "$3" "$4" | grep -oE "[0-9]{8}-[0-9]{6}-[0-9a-f]{4}" | tail -1
}

D1=$(fetch AngelSlim/Hy4-flash-GGUF c50d4dd30be42f2b91138e5731de0e2f32ad56b2 hy4-flash_dfly_Q8_0.gguf 609464e933b332657ca84be9ee8867a8940c388844514f7d0673b2e77a1c7e00)
D2=$(fetch KRAFTON/Raon-1-nano-gguf 67d566c2064079b67d0623c5a4acb981e13475cb raon-1-nano-Q4_K_M.gguf 90e9ea83613626457c1249bb85e8d8471dd8874e62b4fa707d40c96737d764b6)
D3=$(fetch nvidia/NVIDIA-Nemotron-3.5-Bolt-E4B-4GB f42033d1f1cbbb6c01610ee05d33644e7a611f49 Nemotron-3.5-Bolt-E4B-Q4_K_M.gguf 813360d24b7a366bd376f6ad479d4064d33c00568a9ca69eee514832f31f6514)
echo "downloads $D1 $D2 $D3"

# 2. Models already on disk, never through this bench.
queue_model Ministral-3-3B-2512 Q4_K_M "$M/mistralai__Ministral-3-3B-Instruct-2512-GGUF/eb599d408350/Ministral-3-3B-Instruct-2512-Q4_K_M.gguf"
queue_model LFM2-1.2B Q4_K_M "$M/LiquidAI__LFM2-1.2B-GGUF/5399e76c648f/LFM2-1.2B-Q4_K_M.gguf"
queue_model LFM2.5-230M Q4_K_M "$M/LiquidAI__LFM2.5-230M-GGUF/03502067c64c/LFM2.5-230M-Q4_K_M.gguf"
queue_model LFM3-VL-2B Q4_K_M "$M/LiquidAI__LFM3-VL-2B-GGUF/1add221a5ea6/LFM3-VL-2B-Q4_K_M.gguf"
# 5.2 GB: the VRAM guard decides whether it fits on 6 GB. A guard failure is the result.
queue_model Ministral-3-8B-2512 Q4_K_M "$M/mistralai__Ministral-3-8B-Instruct-2512-GGUF/0102285ad796/Ministral-3-8B-Instruct-2512-Q4_K_M.gguf"

# 3. New models, after their download.
queue_model Hy4-flash Q8_0 "$M/AngelSlim__Hy4-flash-GGUF/c50d4dd30be4/hy4-flash_dfly_Q8_0.gguf" "$D1"
queue_model Raon-1-nano Q4_K_M "$M/KRAFTON__Raon-1-nano-gguf/67d566c20640/raon-1-nano-Q4_K_M.gguf" "$D2"
# Gemma 4 architecture: per-layer embeddings stay in RAM by design, guard at 50 % as for Gemma on 04/12.
queue_model Nemotron-3.5-Bolt-E4B Q4_K_M "$M/nvidia__NVIDIA-Nemotron-3.5-Bolt-E4B-4GB/f42033d1f1cb/Nemotron-3.5-Bolt-E4B-Q4_K_M.gguf" "$D3" "MIN_PCT=50"
