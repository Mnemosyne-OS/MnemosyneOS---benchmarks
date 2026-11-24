# LFM3-1.7B-int4-cw-ov · NPU: 0.3 tok/s, 0.01 CPU cores used, +-0.2 % machine CPU

- device: Intel(R) AI Boost (openvino-genai 2026.5.1.0-3671-442ffd46d9b)
- generation: 64 tokens, median of 3 runs, 0.3 to 0.3 tok/s, first token after 4783 ms
- machine idle before the run: 7.2 % CPU over 10 s (the apps already open)
- during the run: 7.0 % CPU, so +-0.2 %; this process used 0.01 of 22 logical cores
- NVIDIA load: 0.0 % idle, 0 % during; RAM of the process 4401 MB
- load (and NPU compile on a first run): 29816 ms
