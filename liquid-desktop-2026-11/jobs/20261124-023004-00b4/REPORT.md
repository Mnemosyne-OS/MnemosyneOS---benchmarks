# LFM3-1.7B-int4-cw-ov · NPU: 0.5 tok/s, 0.01 CPU cores used, +-28.6 % machine CPU

- device: Intel(R) AI Boost (openvino-genai 2026.5.1.0-3671-442ffd46d9b)
- generation: 64 tokens, median of 3 runs, 0.5 to 0.5 tok/s, first token after 3653 ms
- machine idle before the run: 61.9 % CPU over 10 s (the apps already open)
- during the run: 33.3 % CPU, so +-28.6 %; this process used 0.01 of 22 logical cores
- NVIDIA load: 0.0 % idle, 0 % during; RAM of the process 4331 MB
- load (and NPU compile on a first run): 11741 ms
