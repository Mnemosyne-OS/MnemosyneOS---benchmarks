# LFM3-1.7B-int4-cw-ov · NPU: 0.5 tok/s, 0.01 CPU cores used, +9.1 % machine CPU

- device: Intel(R) AI Boost (openvino-genai 2026.5.1.0-3671-442ffd46d9b)
- generation: 64 tokens, median of 3 runs, 0.4 to 0.5 tok/s, first token after 2512 ms
- machine idle before the run: 18.4 % CPU over 10 s (the apps already open)
- during the run: 27.5 % CPU, so +9.1 %; this process used 0.01 of 22 logical cores
- NVIDIA load: 36.8 % idle, 0 % during; RAM of the process 4255 MB
- load (and NPU compile on a first run): 17393 ms
