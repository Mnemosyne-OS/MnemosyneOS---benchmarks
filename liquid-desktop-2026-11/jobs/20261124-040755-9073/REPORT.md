# LFM3-1.7B-int8-ov · NPU: 22.2 tok/s, 0.04 CPU cores used, +-0.2 % machine CPU

- device: Intel(R) AI Boost (openvino-genai 2026.5.1.0-3671-442ffd46d9b)
- generation: 64 tokens, median of 3 runs, 21.8 to 22.2 tok/s, first token after 8715 ms
- machine idle before the run: 6.6 % CPU over 10 s (the apps already open)
- during the run: 6.4 % CPU, so +-0.2 %; this process used 0.04 of 22 logical cores
- NVIDIA load: 0.0 % idle, 0 % during; RAM of the process 7031 MB
- load (and NPU compile on a first run): 31055 ms
