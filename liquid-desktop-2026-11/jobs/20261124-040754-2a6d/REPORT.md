# LFM3-1.7B-int4-cw-ov on NPU: 4 of 6 prompts token-for-token identical to CPU (64 greedy tokens, prompts 10 to 1480 tokens)

model <models>/ov/LFM3-1.7B-int4-cw-ov; NPU config {"NPUW_LLM_OPTIMIZE_V_TENSORS":"NO","NPUW_LLM_VOCAB_ASYM_SHARED":"NO","++NPUW_LLM_GENERATE_CONFIG":{"NPUW_FOLD":"NO"}}; MAX_PROMPT_LEN 1536; load CPU 1.6 s, NPU 127.1 s (compile included)
| prompt tokens | verdict | NPU tok/s | CPU tok/s | NPU first token ms |
|---|---|---|---|---|
| 10 | IDENTICAL | 11.6 | 39.4 | 4791 |
| 176 | DIVERGES at token 29 | 14.3 | 38.9 | 4190 |
| 366 | IDENTICAL | 14.3 | 36.8 | 4177 |
| 639 | IDENTICAL | 14.2 | 38.8 | 4173 |
| 1066 | IDENTICAL | 11.5 | 36.5 | 8352 |
| 1480 | DIVERGES at token 27 | 13.9 | 33.8 | 8358 |

**176 tokens:** answers removed (the prompt quotes a private document)

**1480 tokens:** answers removed (the prompt quotes a private document)

