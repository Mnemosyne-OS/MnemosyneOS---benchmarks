#!/usr/bin/env bash
# Night sweep 2026-12-04, second pass: the same frozen community bench (speed only) on the Intel Arc
# iGPU (llama-server Vulkan b12340, device chosen by name) or on the CPU (b12340 CPU build).
# Usage: run-other.sh <gguf path> <alias> <quant> <arc|cpu>
set -u
MODEL="$1"; ALIAS="$2"; QUANT="$3"; DEV="$4"
HERE="<campaign>"
OUT="$HERE/out/$ALIAS/speed-$DEV"
PORT=18092
mkdir -p "$OUT"
if [ "$DEV" = "arc" ]; then
  SRV="<llama>/b12340-vulkan/llama-server.exe"
  # Vulkan0 is not always the Arc on this machine: pick the device whose name says Arc.
  VDEV=$("$SRV" --list-devices 2>&1 | grep -i "arc" | grep -oE "Vulkan[0-9]+" | head -1)
  [ -z "$VDEV" ] && { echo "FAIL: no Vulkan device named Arc"; "$SRV" --list-devices 2>&1 | tail -5; exit 4; }
  ARGS=(-ngl 99 --device "$VDEV")
  echo "device: $VDEV ($("$SRV" --list-devices 2>&1 | grep "$VDEV" | head -1))"
else
  SRV="<llama>/b12340-cpu/llama-server.exe"
  ARGS=(-ngl 0)
  echo "device: CPU"
fi

echo "runner: community bench 0.2.0, frozen copy of tools/community-bench at $(cat "$HERE/runner/SOURCE_SHA")"
echo "server: $("$SRV" --version 2>&1 | grep -i version | head -1)"
echo "model:  $MODEL ($QUANT), speed on $DEV"
powershell -NoProfile -Command "\$b=Get-CimInstance Win32_Battery; 'power: battery status ' + \$b.BatteryStatus + ' (2 = on AC), charge ' + \$b.EstimatedChargeRemaining + ' %'"

"$SRV" -m "$MODEL" --alias "$ALIAS" -c 8192 "${ARGS[@]}" --jinja --host 127.0.0.1 --port $PORT > "$OUT/server.log" 2>&1 &
PID=$!
cleanup() { kill $PID 2>/dev/null; sleep 2; taskkill //F //FI "PID eq $PID" >/dev/null 2>&1; }
trap cleanup EXIT

UP=0
for i in $(seq 1 300); do
  if curl -s --max-time 2 "http://127.0.0.1:$PORT/v1/models" | grep -q "$ALIAS"; then UP=1; echo "server up after ${i}x2s"; break; fi
  if ! kill -0 $PID 2>/dev/null; then break; fi
  sleep 2
done
if [ $UP -ne 1 ]; then echo "FAIL: server did not come up"; tail -30 "$OUT/server.log"; exit 2; fi
grep -iE "using device|Vulkan[0-9]|model buffer" "$OUT/server.log" | head -6

node "$HERE/runner/bench.mjs" --base-url "http://127.0.0.1:$PORT/v1" --model "$ALIAS" --quant "$QUANT" \
  --benches speed --send file --out "$OUT"
