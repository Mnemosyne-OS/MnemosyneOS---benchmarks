# LFM3-1.7B-int4-cw-ov · NPU: 0.3 tok/s, 0.01 CPU cores used, +-0.5 % machine CPU

- device: Intel(R) AI Boost (openvino-genai 2027.0.0.0-3689-459f251b487)
- generation: 64 tokens, median of 3 runs, 0.3 to 0.3 tok/s, first token after 4753 ms
- machine idle before the run: 8.0 % CPU over 10 s (the apps already open)
- during the run: 7.5 % CPU, so +-0.5 %; this process used 0.01 of 22 logical cores
- NVIDIA load: 0.0 % idle, 0 % during; RAM of the process 4364 MB
- load (and NPU compile on a first run): 52275 ms
