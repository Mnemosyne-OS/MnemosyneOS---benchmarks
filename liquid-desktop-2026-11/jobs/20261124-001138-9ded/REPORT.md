# LFM3-1.7B-int4-cw-ov on NPU: 2 of 2 prompts token-for-token identical to CPU (32 greedy tokens, prompts 10 to 176 tokens)

model <models>/ov/LFM3-1.7B-int4-cw-ov; NPU config {"NPUW_LLM_OPTIMIZE_V_TENSORS":"NO","LOG_LEVEL":"LOG_INFO"}; MAX_PROMPT_LEN 512; load CPU 5.9 s, NPU 84.3 s (compile included)
| prompt tokens | verdict | NPU tok/s | CPU tok/s | NPU first token ms |
|---|---|---|---|---|
| 10 | IDENTICAL | 0.3 | 20.3 | 4571 |
| 176 | IDENTICAL | 0.3 | 21.7 | 4126 |

