"""d1-bench (Liquid4All/onnx-export#113) with the CUDA 13 DLLs of the pip wheels loaded first:
onnxruntime-gpu on Windows finds them only after onnxruntime.preload_dlls()."""
import sys

import onnxruntime

onnxruntime.preload_dlls()
from liquidonnx.d1.benchmark import main  # noqa: E402

sys.argv[0] = "d1-bench"
main()
