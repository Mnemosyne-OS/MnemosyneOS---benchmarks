#!/usr/bin/env bash
# Wave 5: reasoning off (--reasoning-budget 0) on the reasoning models of the 04/12 table and of
# wave 2, after Qwen3.5-0.8B went from 1/18 to 18/18 with it. Same protocol otherwise.
set -u
HERE="<campaign>"
BQ="node <bench-queue>/bin/benchq.mjs"
ID='[0-9]{8}-[0-9]{6}-[0-9a-f]{4}'
NOTE="Continuous sweep 06/12 (wave 5): reasoning off on the reasoning models, after Qwen3.5-0.8B went 1/18 -> 18/18. Frozen runner d90bd4939, b12774 CUDA."
while IFS='|' read -r A Q P; do
  [ -z "$A" ] && continue
  E=(--env OUT_SUFFIX=-nothink --env "SRV_ARGS=--reasoning-budget 0")
  case "$A" in gemma*) E+=(--env MIN_PCT=50);; esac
  S=$($BQ add --name "community sweep 06/12: $A speed (-nothink)" --needs nvidia,cpu --measures "${E[@]}" --series community-sweep-speed --tag model="$A" --timeout 30m --note "$NOTE" -- bash "$HERE/run-one.sh" "$P" "$A" "$Q" speed | grep -oE "$ID" | tail -1)
  R=$($BQ add --name "community sweep 06/12: $A recall+tools (-nothink)" --needs nvidia,cpu --after "$S" "${E[@]}" --series community-sweep-quality --tag model="$A" --timeout 75m --note "$NOTE" -- bash "$HERE/run-one.sh" "$P" "$A" "$Q" recall,tools | grep -oE "$ID" | tail -1)
  echo "$A: $S $R"; echo "$R" >> "$HERE/wave5-jobs.txt"
done <<LIST
$(grep -E "^(Qwen3.5-2B|Qwen3-1.7B|Qwen3-4B|Qwen3.5-4B|LFM2.5-1.2B-Thinking|SmolLM3-3B)\|" ../community-sweep-2026-12-04/models.txt)
DR-Tulu2-4B|Q4_K_M|$(ls <models>/bartowski__allenai_DR-Tulu2-4B-GGUF/*/*.gguf)
OpenFrogNano-4B|Q4_K_M|$(ls <models>/bartowski__Tiiny_OpenFrogNano-4B-GGUF/*/*.gguf)
OCC-4B|Q4_K_M|$(ls <models>/occ-ai__OCC-4B-GGUF/*/*.gguf)
Spark-X2.5-1.7B|Q4_K_M|$(ls <models>/XHToken__Spark-X2.5-1.7B-GGUF/*/*.gguf)
MiniCPM5-2B|Q4_K_M|$(ls <models>/openbmb__MiniCPM5-2B-GGUF/*/*.gguf)
LIST
