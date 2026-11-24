# LFM3-1.7B-int8-ov on NPU: 4 of 6 prompts token-for-token identical to CPU (64 greedy tokens, prompts 10 to 1480 tokens)

model <models>/ov/LFM3-1.7B-int8-ov; NPU config {"NPUW_LLM_OPTIMIZE_V_TENSORS":"NO","NPUW_LLM_VOCAB_ASYM_SHARED":"NO","++NPUW_LLM_GENERATE_CONFIG":{"NPUW_FOLD":"NO"}}; MAX_PROMPT_LEN 1536; load CPU 1.6 s, NPU 89.8 s (compile included)
| prompt tokens | verdict | NPU tok/s | CPU tok/s | NPU first token ms |
|---|---|---|---|---|
| 10 | DIVERGES at token 45 | 18.2 | 30.5 | 10251 |
| 176 | IDENTICAL | 22.1 | 27.8 | 9472 |
| 366 | IDENTICAL | 21.9 | 30.7 | 9476 |
| 639 | DIVERGES at token 50 | 22.0 | 29.3 | 9478 |
| 1066 | IDENTICAL | 17.5 | 30.5 | 18927 |
| 1480 | IDENTICAL | 21.1 | 25.6 | 19002 |

**10 tokens, NPU:** 'We need to explain why the sky is blue in three sentences. The user asks: "Explain in three sentences why the sky is blue." So we need to provide a concise, accurate explanation in exactly three sentences. The key physics: Rayleigh scattering. Sunlight contains all colors; when it enters Earth\'s atmosphere,'
**CPU:** 'We need to explain why the sky is blue in three sentences. The user asks: "Explain in three sentences why the sky is blue." So we need to provide a concise, accurate explanation in exactly three sentences. The key reason: Rayleigh scattering. Sunlight contains all colors; when it enters Earth\'s atmosphere,'

**639 tokens:** answers removed (the prompt quotes a private document)

