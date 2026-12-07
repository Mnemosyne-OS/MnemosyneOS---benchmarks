#!/usr/bin/env bash
# run-one.sh on b12774 (the build of the 04/12 table). If the server refuses the model because the
# build does not know its architecture or tokenizer, run again on b13007 and say so.
# Usage: same as run-one.sh
set -u
HERE="<campaign>"
bash "$HERE/run-one.sh" "$@"
RC=$?
[ $RC -ne 2 ] && exit $RC
LOG="$HERE/out/$2/${4//,/-}/server.log"
if grep -qiE "unknown (model )?architecture|unknown pre-tokenizer|failed to load model" "$LOG"; then
  echo "b12774 refused the model ($(grep -oiE "unknown (model )?architecture[^/r]*|unknown pre-tokenizer[^/r]*" "$LOG" | head -1)): retrying on b13007"
  SRV="<llama>/b13007-cuda/llama-server.exe" OUT_SUFFIX=-b13007 bash "$HERE/run-one.sh" "$@"
  exit $?
fi
exit $RC
