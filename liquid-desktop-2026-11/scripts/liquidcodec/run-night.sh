#!/bin/sh
# Night bench: LFM3-Audio-2B speech via llama-tts + LiquidCodec alone.
# Queued through benchq (needs cpu,nvidia,arc). Every row continues on failure;
# the report says which rows are missing.
D=<liquidcodec>
PY=python
# Own venv (torch CPU 2.6 + transformers from git): the codec's remote code needs
# transformers >= 5.19 and the app's venvs have 5.12 at most. CPU only, so no CUDA row.
VENV_TORCH=$D/venv/Scripts/python.exe
VENV_WHISPER="<app-data>/whisper-gpu/venv/Scripts/python.exe"
cd $D || exit 1
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1

row() { echo "=== row $1 $(date +%H:%M:%S)"; $PY tts_bench.py --tag "$@" || echo "ROW FAILED $1"; }

row rtx-b12340-q8 --bin $D/bin/vk12340 --dev RTX --mmproj q8
row rtx-b12340-q4 --bin $D/bin/vk12340 --dev RTX --mmproj q4
row rtx-b12080-q8 --bin <lfm3-test>/vk12080 --dev RTX --mmproj q8
row rtx-b12340-q8-male --bin $D/bin/vk12340 --dev RTX --mmproj q8 --voices male --runs 1
row arc-b12340-q8 --bin $D/bin/vk12340 --dev Arc --mmproj q8
row cpu-b12340-q8 --bin $D/bin/cpu12340 --mmproj q8

echo "=== codec $(date +%H:%M:%S)"
"$VENV_TORCH" codec_bench.py || echo "CODEC FAILED"
echo "=== score $(date +%H:%M:%S)"
"$VENV_WHISPER" score.py cuda || "$VENV_WHISPER" score.py cpu || echo "SCORE FAILED"
echo "=== report $(date +%H:%M:%S)"
$PY report.py
