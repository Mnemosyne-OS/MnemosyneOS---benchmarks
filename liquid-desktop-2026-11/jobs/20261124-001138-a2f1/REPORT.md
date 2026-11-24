# LFM3-1.7B-int4-cw-ov on NPU: 1 of 2 prompts token-for-token identical to CPU (32 greedy tokens, prompts 10 to 176 tokens)

model <models>/ov/LFM3-1.7B-int4-cw-ov; NPU config {"NPUW_LLM_OPTIMIZE_V_TENSORS":"NO","NPUW_DEVICES":"NPU","NPUW_FALLBACK_EXEC":"NO"}; MAX_PROMPT_LEN 512; load CPU 2.1 s, NPU 3.6 s (compile included)
| prompt tokens | verdict | NPU tok/s | CPU tok/s | NPU first token ms |
|---|---|---|---|---|
| 10 | IDENTICAL | 0.3 | 29.6 | 4411 |
| 176 | FAILED |  | 32.6 |  |

