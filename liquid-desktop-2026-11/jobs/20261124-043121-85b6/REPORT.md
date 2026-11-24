# LFM3-1.7B-int8-ov · NPU: 20.7 tok/s, 0.07 CPU cores used, +-11.8 % machine CPU

- device: Intel(R) AI Boost (openvino-genai 2026.5.1.0-3671-442ffd46d9b)
- generation: 64 tokens, median of 3 runs, 19.3 to 20.7 tok/s, first token after 1582 ms
- machine idle before the run: 29.3 % CPU over 10 s (the apps already open)
- during the run: 17.5 % CPU, so +-11.8 %; this process used 0.07 of 22 logical cores
- NVIDIA load: 39.3 % idle, 39.1 % during; RAM of the process 12608 MB
- load (and NPU compile on a first run): 236208 ms
