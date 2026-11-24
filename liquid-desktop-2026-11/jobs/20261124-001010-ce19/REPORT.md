# LFM3-1.7B-int4-cw-ov on NPU: 0 of 2 prompts token-for-token identical to CPU (32 greedy tokens, prompts 10 to 176 tokens)

model <models>/ov/LFM3-1.7B-int4-cw-ov; NPU config {"NPUW_LLM_OPTIMIZE_V_TENSORS":"NO","NPUW_LLM_SHARED_HEAD":"NO"}; MAX_PROMPT_LEN 512; load CPU 5.1 s, NPU 35.9 s (compile included)
| prompt tokens | verdict | NPU tok/s | CPU tok/s | NPU first token ms |
|---|---|---|---|---|
| 10 | FAILED |  | 19.1 |  |
| 176 | FAILED |  | 20.7 |  |

