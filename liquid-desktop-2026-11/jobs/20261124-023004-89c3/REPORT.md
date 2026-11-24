# LFM3-1.7B-int4-cw-ov · NPU: 0.5 tok/s, 0.01 CPU cores used, +-8.9 % machine CPU

- device: Intel(R) AI Boost (openvino-genai 2026.5.1.0-3671-442ffd46d9b)
- generation: 64 tokens, median of 3 runs, 0.5 to 0.5 tok/s, first token after 3959 ms
- machine idle before the run: 32.0 % CPU over 10 s (the apps already open)
- during the run: 23.1 % CPU, so +-8.9 %; this process used 0.01 of 22 logical cores
- NVIDIA load: 38.8 % idle, 38.0 % during; RAM of the process 4336 MB
- load (and NPU compile on a first run): 5842 ms
