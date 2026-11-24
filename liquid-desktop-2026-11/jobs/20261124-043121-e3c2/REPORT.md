# LFM3-1.7B-int8-ov · NPU: 20.9 tok/s, 0.03 CPU cores used, +-1.4 % machine CPU

- device: Intel(R) AI Boost (openvino-genai 2026.5.1.0-3671-442ffd46d9b)
- generation: 64 tokens, median of 3 runs, 20.9 to 21.1 tok/s, first token after 9218 ms
- machine idle before the run: 14.2 % CPU over 10 s (the apps already open)
- during the run: 12.7 % CPU, so +-1.4 %; this process used 0.03 of 22 logical cores
- NVIDIA load: 38.8 % idle, 39.4 % during; RAM of the process 4751 MB
- load (and NPU compile on a first run): 7970 ms
