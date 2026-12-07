#!/usr/bin/env bash
# Wave 4 of the 06/12 sweep, on models already downloaded:
#  a) second run (speed + recall/tools) of the fastest full-score small models: is the ranking noise?
#  b) the small models that reason until the 4 096-token budget, rerun with reasoning off
#     (--reasoning-budget 0): does the 1/18 measure the model or its thinking loop?
#  c) speed on the Intel Arc iGPU for the full-score small models (people without an NVIDIA card).
set -u
HERE="<campaign>"
BQ="node <bench-queue>/bin/benchq.mjs"
ID='[0-9]{8}-[0-9]{6}-[0-9a-f]{4}'
NOTE="Continuous sweep 06/12 (wave 4): repeat runs, reasoning-off reruns and Arc speed on the new small models, same frozen runner d90bd4939."
p() { ls <models>/$1/*/*.gguf | grep -vi mmproj | head -1; }

pair() { # alias quant path suffix [extra env...]
  local A="$1" Q="$2" P="$3" SFX="$4"; shift 4
  local E=(--env "OUT_SUFFIX=$SFX"); for e in "$@"; do E+=(--env "$e"); done
  local S Qid
  S=$($BQ add --name "community sweep 06/12: $A speed ($SFX)" --needs nvidia,cpu --measures "${E[@]}" \
    --series community-sweep-speed --tag model="$A" --timeout 30m --note "$NOTE" \
    -- bash "$HERE/run-one.sh" "$P" "$A" "$Q" speed | grep -oE "$ID" | tail -1)
  Qid=$($BQ add --name "community sweep 06/12: $A recall+tools ($SFX)" --needs nvidia,cpu --after "$S" "${E[@]}" \
    --series community-sweep-quality --tag model="$A" --timeout 75m --note "$NOTE" \
    -- bash "$HERE/run-one.sh" "$P" "$A" "$Q" recall,tools | grep -oE "$ID" | tail -1)
  echo "$A $SFX: $S $Qid"; echo "$Qid" >> "$HERE/wave4-jobs.txt"
}

# a) second run
pair LFM3-Omni-2B Q4_K_M "$(p LiquidAI__LFM3-Omni-2B-GGUF)" -run2
pair WePocketModel1.0-2B Q4_K_M "$(p tencent__WePocketModel1.0-2B-GGUF)" -run2
pair MiniCPM5-2B Q4_K_M "$(p openbmb__MiniCPM5-2B-GGUF)" -run2
pair Spark-X2.5-1.7B Q4_K_M "$(p XHToken__Spark-X2.5-1.7B-GGUF)" -run2

# b) reasoning off
for m in "Qwen3.5-0.8B unsloth__Qwen3.5-0.8B-GGUF" "MiniCPM5-1B openbmb__MiniCPM5-1B-GGUF" "Qwen3.8-2B-Distill empero-ai__Qwen3.8-2B-Distill-GGUF" "Qwen3.8-4B-Distill empero-ai__Qwen3.8-4B-Distill-GGUF"; do
  set -- $m
  pair "$1" Q4_K_M "$(p $2)" -nothink "SRV_ARGS=--reasoning-budget 0"
done

# c) Arc speed
for m in "LFM3-Omni-2B LiquidAI__LFM3-Omni-2B-GGUF" "WePocketModel1.0-2B tencent__WePocketModel1.0-2B-GGUF" "MiniCPM5-2B openbmb__MiniCPM5-2B-GGUF" "Spark-X2.5-1.7B XHToken__Spark-X2.5-1.7B-GGUF" "LFM3-1.7B LiquidAI__LFM3-1.7B-GGUF"; do
  set -- $m
  J=$($BQ add --name "community sweep 06/12: $1 speed on Arc" --needs arc,ram,cpu --measures \
    --series community-sweep-speed-arc --tag model="$1" --timeout 30m --note "$NOTE" \
    -- bash "$HERE/run-other.sh" "$(p $2)" "$1" Q4_K_M arc | grep -oE "$ID" | tail -1)
  echo "$1 arc: $J"; echo "$J" >> "$HERE/wave4-jobs.txt"
done
