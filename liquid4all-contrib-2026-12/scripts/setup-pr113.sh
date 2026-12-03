#!/bin/sh
# Venv and model for reviewing Liquid4All/onnx-export#113 (d1 batched rows, d1-bench) on a
# laptop: RTX 4050 6 GB (CUDA EP) and Core Ultra 7 155H (CPU EP).
# The PR's lock pins onnxruntime 1.32.0.dev; here onnxruntime-gpu 1.32.0 (CUDA 13 wheels from
# pip, loaded with onnxruntime.preload_dlls()). transformers/tokenizers/hub as the PR's lock.
# Skips every step already done.
set -e
V=<venvs>/d1-pr113
R=<work>/onnx-export-pr113
H=<work>/onnx-export-pr113-bench
[ -x $V/Scripts/python.exe ] || py -3.13 -m venv $V
P=$V/Scripts/python.exe
$P -m pip install -q --upgrade pip
$P -c "import torch" 2>/dev/null || $P -m pip install -q torch torchvision --index-url https://download.pytorch.org/whl/cpu
$P -m pip install -q -r $H/base-reqs.txt
$P -m pip install -q --no-deps -e "$R"
$P -m pip uninstall -y -q onnxruntime 2>/dev/null || true
$P -m pip install -q "onnxruntime-gpu[cuda,cudnn]==1.32.0" nvidia-cublas
$P -m pip install -q --no-deps onnxruntime-genai==0.20.0 || true
$P -c "import onnxruntime as ort; ort.preload_dlls(); print('ort', ort.__version__, ort.get_available_providers())"
# d1-2B ONNX: the q4 bundle (CPU) and the q4f16 bundle (CUDA), plus the host code and tokenizer.
$V/Scripts/hf.exe download LiquidAI/d1-2B-ONNX --local-dir $H/exports/d1-2B-ONNX \
  --exclude "onnx/*" \
  || $P -c "from huggingface_hub import snapshot_download as s; s('LiquidAI/d1-2B-ONNX', local_dir='$H/exports/d1-2B-ONNX', ignore_patterns=['onnx/*'])"
$P -c "
from huggingface_hub import snapshot_download as s, HfApi
pat = ['onnx/decoder_q4.onnx*', 'onnx/decoder_q4f16.onnx*', 'onnx/vision_encoder_q8.onnx*', 'onnx/vision_encoder_fp16.onnx*']
s('LiquidAI/d1-2B-ONNX', local_dir='$H/exports/d1-2B-ONNX', allow_patterns=pat)
print('d1-2B-ONNX at', HfApi().model_info('LiquidAI/d1-2B-ONNX').sha)
"
# The PR's CI test of batched rows on the tiny export, on CPU.
cd $R && $P -m pytest -q tests/test_d1/test_tiny_session.py 2>&1 | tail -3
