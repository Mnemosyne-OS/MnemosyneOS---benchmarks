# LFM2.5-1.2B-Instruct-int4-gq-ov on NPU: 0 of 2 prompts token-for-token identical to CPU (32 greedy tokens, prompts 12 to 180 tokens)

model <models>/ov/LFM2.5-1.2B-Instruct-int4-gq-ov; NPU config {"NPUW_LLM_VOCAB_ASYM_SHARED":"NO"}; MAX_PROMPT_LEN 512; load CPU 1.2 s, NPU 7.1 s (compile included)
| prompt tokens | verdict | NPU tok/s | CPU tok/s | NPU first token ms |
|---|---|---|---|---|
| 12 | DIVERGES at token 19 | 29.6 | 66.3 | 871 |
| 180 | DIVERGES at token 7 | 31.0 | 65.4 | 618 |

**12 tokens:** answers removed (the prompt quotes a private document)

**180 tokens:** answers removed (the prompt quotes a private document)

