# LFM3-1.7B-int4-cw-ov on NPU: 5 of 6 prompts token-for-token identical to CPU (64 greedy tokens, prompts 10 to 1480 tokens)

model <models>/ov/LFM3-1.7B-int4-cw-ov; NPU config {"NPUW_LLM_OPTIMIZE_V_TENSORS":"NO","NPUW_LLM_VOCAB_ASYM_SHARED":"NO"}; MAX_PROMPT_LEN 1536; load CPU 1.8 s, NPU 3.7 s (compile included)
| prompt tokens | verdict | NPU tok/s | CPU tok/s | NPU first token ms |
|---|---|---|---|---|
| 10 | IDENTICAL | 0.5 | 35.1 | 4411 |
| 176 | IDENTICAL | 0.5 | 37.5 | 4241 |
| 366 | IDENTICAL | 0.5 | 33.0 | 4092 |
| 639 | IDENTICAL | 0.5 | 34.8 | 4083 |
| 1066 | IDENTICAL | 0.5 | 39.8 | 8203 |
| 1480 | DIVERGES at token 27 | 0.5 | 36.8 | 8250 |

**1480 tokens:** answers removed (the prompt quotes a private document)

