# LFM3-1.7B-int4-cw-ov on NPU: 2 of 2 prompts token-for-token identical to CPU (32 greedy tokens, prompts 10 to 176 tokens)

model <models>/ov/LFM3-1.7B-int4-cw-ov; NPU config {"NPUW_LLM_OPTIMIZE_V_TENSORS":"NO","NPUW_LLM_PREFILL_ATTENTION_HINT":"STATIC","NPUW_LLM_GENERATE_ATTENTION_HINT":"STATIC"}; MAX_PROMPT_LEN 512; load CPU 1.8 s, NPU 16.3 s (compile included)
| prompt tokens | verdict | NPU tok/s | CPU tok/s | NPU first token ms |
|---|---|---|---|---|
| 10 | IDENTICAL | 0.3 | 36.2 | 4880 |
| 176 | IDENTICAL | 0.3 | 28.9 | 4987 |

