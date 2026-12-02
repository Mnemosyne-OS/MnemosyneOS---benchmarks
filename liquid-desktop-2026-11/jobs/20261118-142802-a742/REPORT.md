LFM2.5-8B-A1B: when the 6 GB RTX overflows (6.4 tok/s), the whole model on the Arc iGPU writes 29.0 tok/s; experts on the Arc 17.5, experts on the CPU 10.8.

pp512/tg128, mean of 3, llama-bench b12340 Vulkan. Not comparable with the CUDA placement rule (43.5 tok/s, b11742).
