# LFM3-1.7B-int4-cw-ov on NPU: 1 of 2 prompts token-for-token identical to CPU (32 greedy tokens, prompts 10 to 176 tokens)

model <models>/ov/LFM3-1.7B-int4-cw-ov; NPU config {}; MAX_PROMPT_LEN 512; load CPU 2.5 s, NPU 90.0 s (compile included)
| prompt tokens | verdict | NPU tok/s | CPU tok/s | NPU first token ms |
|---|---|---|---|---|
| 10 | IDENTICAL | 0.3 | 21.8 | 4295 |
| 176 | DIVERGES at token 29 | 0.3 | 22.5 | 4140 |

**176 tokens:** answers removed (the prompt quotes a private document)

