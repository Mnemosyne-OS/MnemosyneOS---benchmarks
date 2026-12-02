# LFM3-1.7B-int8-ov on NPU: 3 of 6 prompts token-for-token identical to CPU (64 greedy tokens, prompts 10 to 1480 tokens)

model <models>/ov/LFM3-1.7B-int8-ov; NPU config {"NPUW_LLM_OPTIMIZE_V_TENSORS":"NO","NPUW_LLM_VOCAB_ASYM_SHARED":"NO","++NPUW_LLM_GENERATE_CONFIG":{"NPUW_DEVICES":"CPU"}}; MAX_PROMPT_LEN 1536; load CPU 2.5 s, NPU 34.1 s (compile included)
| prompt tokens | verdict | NPU tok/s | CPU tok/s | NPU first token ms |
|---|---|---|---|---|
| 10 | DIVERGES at token 45 | 3.2 | 17.1 | 10225 |
| 176 | IDENTICAL | 2.9 | 23.8 | 10587 |
| 366 | DIVERGES at token 23 | 2.7 | 21.6 | 11533 |
| 639 | DIVERGES at token 50 | 3.2 | 19.4 | 11383 |
| 1066 | IDENTICAL | 2.2 | 13.4 | 20994 |
| 1480 | IDENTICAL | 2.4 | 23.9 | 22195 |

**10 tokens, NPU:** 'We need to explain why the sky is blue in three sentences. The user asks: "Explain in three sentences why the sky is blue." So we need to provide a concise, accurate explanation in exactly three sentences. The key physics: Rayleigh scattering. Sunlight contains all colors; when it enters Earth\'s atmosphere,'
**CPU:** 'We need to explain why the sky is blue in three sentences. The user asks: "Explain in three sentences why the sky is blue." So we need to provide a concise, accurate explanation in exactly three sentences. The key reason: Rayleigh scattering. Sunlight contains all colors; when it enters Earth\'s atmosphere,'

**366 tokens:** answers removed (the prompt quotes a private document)

**639 tokens:** answers removed (the prompt quotes a private document)

