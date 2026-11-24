# LFM3-1.7B-int4-cw-ov on NPU: 5 of 6 prompts token-for-token identical to CPU (64 greedy tokens, prompts 10 to 1480 tokens)

model <models>/ov/LFM3-1.7B-int4-cw-ov; NPU config {"NPUW_LLM_OPTIMIZE_V_TENSORS":"NO"}; MAX_PROMPT_LEN 1536; load CPU 1.5 s, NPU 8.0 s (compile included)
| prompt tokens | verdict | NPU tok/s | CPU tok/s | NPU first token ms |
|---|---|---|---|---|
| 10 | IDENTICAL | 0.3 | 36.3 | 5673 |
| 176 | IDENTICAL | 0.3 | 39.7 | 5469 |
| 366 | IDENTICAL | 0.3 | 40.8 | 5507 |
| 639 | IDENTICAL | 0.3 | 40.9 | 5510 |
| 1066 | IDENTICAL | 0.3 | 38.7 | 9734 |
| 1480 | DIVERGES at token 27 | 0.3 | 39.3 | 10196 |

**1480 tokens:** answers removed (the prompt quotes a private document)

