# LFM3-1.7B-int4-cw-ov · NPU: 0.5 tok/s, 0.01 CPU cores used, +-3.8 % machine CPU

- device: Intel(R) AI Boost (openvino-genai 2026.5.1.0-3671-442ffd46d9b)
- generation: 32 tokens, median of 1 runs, 0.5 to 0.5 tok/s, first token after 3400 ms
- machine idle before the run: 10.5 % CPU over 10 s (the apps already open)
- during the run: 6.7 % CPU, so +-3.8 %; this process used 0.01 of 22 logical cores
- NVIDIA load: 0.0 % idle, 0 % during; RAM of the process 4338 MB
- load (and NPU compile on a first run): 3840 ms
