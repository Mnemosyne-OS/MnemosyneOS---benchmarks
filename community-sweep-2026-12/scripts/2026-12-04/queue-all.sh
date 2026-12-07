#!/usr/bin/env bash
# Queues the 04/12 night sweep: per model, one speed job (--measures) then one recall+tools job
# (deterministic scores, no --measures, so the other sessions' checks can run beside it).
set -u
HERE="<campaign>"
BQ="node <bench-queue>/bin/benchq.mjs"
M1="<models>"
M2="<models>"
NOTE="Night sweep 04/12: the public community bench (runner 0.2.0 frozen, llama-server b12774 CUDA, RTX 4050, every layer on the card) on every local GGUF that fits 6 GB, so LFM3/LFM2.5 can be compared with Qwen, Gemma, Phi, Granite, SmolLM at the same quant."

# Is the 113 vs 127 tok/s gap of LFM2.5-8B-A1B the build (b12774 vs b11206) or the machine?
$BQ add --name "community sweep: LFM2.5-8B-A1B speed on b11206 (build vs machine check)" \
  --needs nvidia,cpu --measures --series community-sweep-speed --tag model=LFM2.5-8B-A1B --tag build=b11206 \
  --timeout 30m --env "SRV=<llama>/b11206/llama-server.exe" --env OUT_SUFFIX=-b11206 \
  --note "Is the 04/12 anchor gap (113 tok/s on b12774 vs 127 on b11206 in 9e68) the build or the machine? Same model, same script, older build." \
  -- bash "$HERE/run-one.sh" "$M2/LiquidAI__LFM2.5-8B-A1B-GGUF/LFM2.5-8B-A1B-Q4_K_M.gguf" LFM2.5-8B-A1B Q4_K_M speed | grep -E "^folder|queued"

# alias|quant|path
while IFS='|' read -r ALIAS QUANT PATHM; do
  [ -z "$ALIAS" ] && continue
  OUTS=$($BQ add --name "community sweep: $ALIAS $QUANT speed" --needs nvidia,cpu --measures \
    --series community-sweep-speed --tag model="$ALIAS" --tag build=b12774 --timeout 30m --note "$NOTE" \
    -- bash "$HERE/run-one.sh" "$PATHM" "$ALIAS" "$QUANT" speed)
  SID=$(echo "$OUTS" | grep -oE "[0-9]{8}-[0-9]{6}-[0-9a-f]{4}" | tail -1)
  echo "$ALIAS speed $SID"
  $BQ add --name "community sweep: $ALIAS $QUANT recall+tools" --needs nvidia,cpu --after "$SID" \
    --series community-sweep-quality --tag model="$ALIAS" --tag build=b12774 --timeout 75m --note "$NOTE" \
    -- bash "$HERE/run-one.sh" "$PATHM" "$ALIAS" "$QUANT" recall,tools | grep -E "^folder" | sed "s/^/$ALIAS quality /"
done <<EOF
LFM2.5-8B-A1B|Q4_K_M|$M2/LiquidAI__LFM2.5-8B-A1B-GGUF/LFM2.5-8B-A1B-Q4_K_M.gguf
LFM3-1.7B|Q4_K_M|$M1/LiquidAI__LFM3-1.7B-GGUF/cd0c74c575b5/LFM3-1.7B-Q4_K_M.gguf
LFM2.5-1.2B-Instruct|Q4_K_M|$M1/LiquidAI__LFM2.5-1.2B-Instruct-GGUF/8ed288026e23/LFM2.5-1.2B-Instruct-Q4_K_M.gguf
LFM2.5-1.2B-Thinking|Q4_K_M|$M1/LiquidAI__LFM2.5-1.2B-Thinking-GGUF/b71945805f7d/LFM2.5-1.2B-Thinking-Q4_K_M.gguf
LFM2.5-2.6B|Q4_K_M|$M1/LiquidAI__LFM2.5-2.6B-GGUF/e7caca5d835a/LFM2.5-2.6B-Q4_K_M.gguf
LFM2.5-350M|Q4_K_M|$M1/LiquidAI__LFM2.5-350M-GGUF/657e078c9408/LFM2.5-350M-Q4_K_M.gguf
LFM2-2.6B|Q4_K_M|$M1/LiquidAI__LFM2-2.6B-GGUF/a759abdc5955/LFM2-2.6B-Q4_K_M.gguf
Qwen3.5-2B|Q4_K_M|$M2/unsloth__Qwen3.5-2B-GGUF/Qwen3.5-2B-Q4_K_M.gguf
Qwen3-1.7B|Q8_0|$M1/Qwen__Qwen3-1.7B-GGUF/90862c4b9d27/Qwen3-1.7B-Q8_0.gguf
Qwen3-4B|Q4_K_M|$M1/Qwen__Qwen3-4B-GGUF/bc640142c66e/Qwen3-4B-Q4_K_M.gguf
Qwen3.5-4B|Q4_K_M|$M1/unsloth__Qwen3.5-4B-GGUF/e87f176479d0/Qwen3.5-4B-Q4_K_M.gguf
gemma-4-E2B-it|Q4_K_M|$M1/unsloth__gemma-4-E2B-it-GGUF/0314792d7f1f/gemma-4-E2B-it-Q4_K_M.gguf
gemma-4-E4B-it|Q4_K_M|$M1/unsloth__gemma-4-E4B-it-GGUF/bfc15c382204/gemma-4-E4B-it-Q4_K_M.gguf
Phi-4-mini-instruct|Q4_K_M|$M1/unsloth__Phi-4-mini-instruct-GGUF/78eb92a46fc3/Phi-4-mini-instruct-Q4_K_M.gguf
granite-4.2-3b|Q4_K_M|$M1/ibm-granite__granite-4.2-3b-GGUF/c40945d71cd9/granite-4.2-3b-Q4_K_M.gguf
SmolLM3-3B|Q4_K_M|$M1/ggml-org__SmolLM3-3B-GGUF/4965cb60b150/SmolLM3-Q4_K_M.gguf
EOF
