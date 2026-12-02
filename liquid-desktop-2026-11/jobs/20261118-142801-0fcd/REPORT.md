LFM2.5-1.2B: splitting by layer kind across chips always loses, -63 to -85 % generation vs all on the RTX (108.9 tok/s).

pp512/tg128, mean of 3, llama-bench b12340 Vulkan. Each handoff between chips is paid on every token.
