# LFM3-1.7B-int4-cw-ov · NPU: 0.5 tok/s, 0.01 CPU cores used, +-1.6 % machine CPU

- device: Intel(R) AI Boost (openvino-genai 2026.5.1.0-3671-442ffd46d9b)
- generation: 32 tokens, median of 1 runs, 0.5 to 0.5 tok/s, first token after 3405 ms
- machine idle before the run: 8.5 % CPU over 10 s (the apps already open)
- during the run: 6.8 % CPU, so +-1.6 %; this process used 0.01 of 22 logical cores
- NVIDIA load: 0.0 % idle, 0 % during; RAM of the process 4339 MB
- load (and NPU compile on a first run): 3655 ms
