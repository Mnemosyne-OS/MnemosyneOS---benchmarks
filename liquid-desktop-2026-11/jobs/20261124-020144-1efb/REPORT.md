# LFM3-1.7B-int8-ov · NPU: 0.1 tok/s, 0.01 CPU cores used, +-16.9 % machine CPU

- device: Intel(R) AI Boost (openvino-genai 2026.5.1.0-3671-442ffd46d9b)
- generation: 64 tokens, median of 3 runs, 0.1 to 0.1 tok/s, first token after 9991 ms
- machine idle before the run: 42.5 % CPU over 10 s (the apps already open)
- during the run: 25.6 % CPU, so +-16.9 %; this process used 0.01 of 22 logical cores
- NVIDIA load: 45.1 % idle, 35.6 % during; RAM of the process 4392 MB
- load (and NPU compile on a first run): 61097 ms
