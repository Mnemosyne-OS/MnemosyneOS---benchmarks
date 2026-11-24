# LFM3-1.7B-int4-cw-ov on NPU: 5 of 6 prompts token-for-token identical to CPU (64 greedy tokens, prompts 10 to 1480 tokens)

model <models>/ov/LFM3-1.7B-int4-cw-ov; NPU config {"NPUW_LLM_OPTIMIZE_V_TENSORS":"NO"}; MAX_PROMPT_LEN 1536; load CPU 4.0 s, NPU 129.8 s (compile included)
| prompt tokens | verdict | NPU tok/s | CPU tok/s | NPU first token ms |
|---|---|---|---|---|
| 10 | IDENTICAL | 0.3 | 14.2 | 6599 |
| 176 | IDENTICAL | 0.3 | 19.7 | 6561 |
| 366 | IDENTICAL | 0.3 | 18.3 | 6024 |
| 639 | IDENTICAL | 0.3 | 22.0 | 5947 |
| 1066 | IDENTICAL | 0.3 | 19.3 | 10720 |
| 1480 | DIVERGES at token 27 | 0.3 | 22.4 | 12244 |

**1480 tokens:** answers removed (the prompt quotes a private document)

