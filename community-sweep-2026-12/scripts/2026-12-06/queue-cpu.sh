#!/usr/bin/env bash
# CPU speed (llama-server CPU build b12340, ctx 8192) for the fastest full-score small models of the
set -u
HERE="<campaign>"
BQ="node <bench-queue>/bin/benchq.mjs"
ID='[0-9]{8}-[0-9]{6}-[0-9a-f]{4}'
NOTE="06/12 sweep, CPU column: speed only on the Core Ultra 7 155H, same frozen runner d90bd4939."
M=<models>
p() { ls $M/$1/*/*.gguf | grep -vi mmproj | head -1; }
for m in "LFM3-1.7B LiquidAI__LFM3-1.7B-GGUF Q4_K_M" "Qwen3.5-0.8B unsloth__Qwen3.5-0.8B-GGUF Q4_K_M" "LFM3-Omni-2B LiquidAI__LFM3-Omni-2B-GGUF Q4_K_M" "WePocketModel1.0-2B tencent__WePocketModel1.0-2B-GGUF Q4_K_M" "MiniCPM5-2B openbmb__MiniCPM5-2B-GGUF Q4_K_M" "Spark-X2.5-1.7B XHToken__Spark-X2.5-1.7B-GGUF Q4_K_M" "gemma-4-E2B-it-qat-q4_0 google__gemma-4-E2B-it-qat-q4_0-gguf Q4_0" "LFM2.5-230M LiquidAI__LFM2.5-230M-GGUF Q4_K_M" "Ministral-3-3B-2512 mistralai__Ministral-3-3B-Instruct-2512-GGUF Q4_K_M"; do
  set -- $m
  J=$($BQ add --name "community sweep 06/12: $1 speed on CPU" --needs cpu,ram --measures --series community-sweep-speed-cpu --tag model="$1" --timeout 30m --note "$NOTE" -- bash "$HERE/run-other.sh" "$(p $2)" "$1" "$3" cpu | grep -oE "$ID" | tail -1)
  echo "$1 cpu: $J"; echo "$J" >> "$HERE/cpu-jobs.txt"
done
