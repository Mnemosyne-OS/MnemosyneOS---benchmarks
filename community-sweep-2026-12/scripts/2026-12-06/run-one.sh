#!/usr/bin/env bash
# Night sweep 2026-12-04: the community bench (frozen copy in ./runner) against one local GGUF,
# served by llama-server b12774 CUDA on the RTX 4050, every layer on the card or the run fails.
# Usage: run-one.sh <gguf path> <alias> <quant> <benches: speed | recall,tools>
set -u
MODEL="$1"; ALIAS="$2"; QUANT="$3"; BENCHES="$4"
HERE="<campaign>"
SRV="${SRV:-<llama>/b12774-cuda/llama-server.exe}"
OUT="$HERE/out/$ALIAS/${BENCHES//,/-}${OUT_SUFFIX:-}"
PORT=18091
mkdir -p "$OUT"

echo "runner: community bench 0.2.0, frozen copy of tools/community-bench at $(cat "$HERE/runner/SOURCE_SHA")"
echo "server: $("$SRV" --version 2>&1 | grep -i version | head -1)"
echo "model:  $MODEL ($QUANT), benches: $BENCHES"
powershell -NoProfile -Command "\$b=Get-CimInstance Win32_Battery; 'power: battery status ' + \$b.BatteryStatus + ' (2 = on AC), charge ' + \$b.EstimatedChargeRemaining + ' %'"

VRAM_BEFORE=$(nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits | head -1 | tr -d ' ')
"$SRV" -m "$MODEL" --alias "$ALIAS" -c 16384 -ngl 99 --jinja ${SRV_ARGS:-} --host 127.0.0.1 --port $PORT > "$OUT/server.log" 2>&1 &
PID=$!
cleanup() { kill $PID 2>/dev/null; sleep 2; taskkill //F //FI "PID eq $PID" >/dev/null 2>&1; }
trap cleanup EXIT

UP=0
for i in $(seq 1 150); do
  if curl -s --max-time 2 "http://127.0.0.1:$PORT/v1/models" | grep -q "$ALIAS"; then UP=1; echo "server up after ${i}x2s"; break; fi
  if ! kill -0 $PID 2>/dev/null; then break; fi
  sleep 2
done
if [ $UP -ne 1 ]; then echo "FAIL: server did not come up"; tail -30 "$OUT/server.log"; exit 2; fi

# Every layer must sit on the card, otherwise the numbers are CPU numbers labelled RTX.
# b12774 no longer logs "offloaded N/N layers": the VRAM the server took must cover the weights.
VRAM_AFTER=$(nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits | head -1 | tr -d ' ')
MODEL_MB=$(( $(stat -c %s "$MODEL") / 1048576 ))
DELTA=$(( VRAM_AFTER - VRAM_BEFORE ))
echo "offload check: VRAM ${VRAM_BEFORE} -> ${VRAM_AFTER} MiB (+${DELTA}), weights ${MODEL_MB} MiB"
if [ $(( DELTA * 100 )) -lt $(( MODEL_MB * ${MIN_PCT:-90} )) ]; then
  echo "FAIL: the server took less VRAM than 90 % of the weights, not every layer is on the GPU"
  grep -iE "cuda|fit|ggml_|error" "$OUT/server.log" | head -20; exit 3
fi

nvidia-smi --query-gpu=name,driver_version,power.draw,power.limit,memory.used,memory.total,utilization.gpu --format=csv
node "$HERE/runner/bench.mjs" --base-url "http://127.0.0.1:$PORT/v1" --model "$ALIAS" --quant "$QUANT" \
  --benches "$BENCHES" --send file --out "$OUT"
RC=$?
nvidia-smi --query-gpu=power.draw,memory.used,utilization.gpu --format=csv,noheader
exit $RC
