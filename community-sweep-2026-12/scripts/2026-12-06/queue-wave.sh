#!/usr/bin/env bash
# Queues one wave from a JSON-lines candidate file (scan.mjs / detail.mjs output):
# Usage: queue-wave.sh <cands.jsonl> <wave label>
set -u
HERE="<campaign>"
BQ="node <bench-queue>/bin/benchq.mjs"
NOTE="Continuous sweep 06/12 ($2): new small GGUFs from Hugging Face through the community bench, same protocol as the 04/12 table (runner d90bd4939, b12774 CUDA, falls back to b13007 for an unknown arch)."
ID='[0-9]{8}-[0-9]{6}-[0-9a-f]{4}'
while IFS= read -r L; do
  [ -z "$L" ] && continue
  eval "$(node -e '
    const o=JSON.parse(process.argv[1]);const b=o.file.split("/").pop().replace(//.gguf$/,"");
    const q=(b.match(/(Q4_K_M|Q4_K_S|Q4_0|Q5_K_M|Q8_0)/i)||["?"])[0].toUpperCase();
    let a=o.repo.split("/")[1].replace(/-GGUF$/i,"").replace(/^[A-Za-z]+_(?=[A-Z])/,"");
    const p="<models>/"+o.repo.replace("/","__")+"/"+o.rev.slice(0,12)+"/"+o.file.split("/").pop();
    const s=x=>"/x27"+String(x).replace(//x27/g,"")+"/x27";
    console.log(`REPO=${s(o.repo)} REV=${s(o.rev)} FILE=${s(o.file)} SHA=${s(o.sha)} ALIAS=${s(a)} QUANT=${s(q)} P=${s(p)} ARCH=${s(o.arch)}`)' "$L")"
  E=(); [ "$ARCH" = "gemma4" ] && E=(--env MIN_PCT=50)
  D=$($BQ add --name "community sweep 06/12: download $REPO" --needs net --timeout 3h --note "$NOTE" -- bash "$HERE/fetch.sh" "$REPO" "$REV" "$FILE" "$SHA" | grep -oE "$ID" | tail -1)
  S=$($BQ add --name "community sweep 06/12: $ALIAS $QUANT speed" --needs nvidia,cpu --measures --after "$D" "${E[@]}" \
    --series community-sweep-speed --tag model="$ALIAS" --timeout 30m --note "$NOTE" \
    -- bash "$HERE/run-try.sh" "$P" "$ALIAS" "$QUANT" speed | grep -oE "$ID" | tail -1)
  Q=$($BQ add --name "community sweep 06/12: $ALIAS $QUANT recall+tools" --needs nvidia,cpu --after "$S" "${E[@]}" \
    --series community-sweep-quality --tag model="$ALIAS" --timeout 75m --note "$NOTE" \
    -- bash "$HERE/run-try.sh" "$P" "$ALIAS" "$QUANT" recall,tools | grep -oE "$ID" | tail -1)
  echo "$ALIAS $QUANT ($ARCH): download $D speed $S quality $Q"
  echo "$Q" >> "$HERE/quality-jobs.txt"
done < "$1"
