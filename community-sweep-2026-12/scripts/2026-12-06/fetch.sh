#!/usr/bin/env bash
# Downloads one GGUF from Hugging Face into the benchq model cache layout, then checks its sha256.
# Not `benchq hf download`: that one prunes the cache to models.maxGB (120 GB) first, and the
# cache holds 184 GB, so it would delete models other benches use.
# Usage: fetch.sh <repo> <revision> <file> <sha256>
set -u
REPO="$1"; REV="$2"; FILE="$3"; SHA="$4"
DIR="<models>/${REPO//\//__}/${REV:0:12}"
DEST="$DIR/$(basename "$FILE")"
mkdir -p "$DIR"
if [ -f "$DEST" ] && [ "$(sha256sum "$DEST" | cut -d' ' -f1)" = "$SHA" ]; then echo "already there: $DEST"; exit 0; fi
for i in 1 2 3 4 5; do
  curl -L --fail --silent --show-error -C - --retry 3 --speed-limit 20000 --speed-time 120 \
    -o "$DEST.part" "https://huggingface.co/$REPO/resolve/$REV/$FILE" && break
  echo "attempt $i cut, resuming"; sleep 10
done
GOT=$(sha256sum "$DEST.part" | cut -d' ' -f1)
if [ "$GOT" != "$SHA" ]; then echo "FAIL: sha256 $GOT, expected $SHA"; exit 4; fi
mv "$DEST.part" "$DEST"
echo "downloaded and checked: $DEST ($(stat -c %s "$DEST") bytes)"
