# LFM3-1.7B-int8-ov on NPU: 4 of 6 prompts token-for-token identical to CPU (64 greedy tokens, prompts 10 to 1480 tokens)

model <models>/ov/LFM3-1.7B-int8-ov; NPU config {"NPUW_LLM_OPTIMIZE_V_TENSORS":"NO","NPUW_LLM_VOCAB_ASYM_SHARED":"NO","++NPUW_LLM_GENERATE_CONFIG":{"NPUW_DEVICES":"CPU","NPUW_FOLD":"NO"}}; MAX_PROMPT_LEN 1536; load CPU 7.6 s, NPU 48.0 s (compile included)
| prompt tokens | verdict | NPU tok/s | CPU tok/s | NPU first token ms |
|---|---|---|---|---|
| 10 | DIVERGES at token 35 | 7.4 | 16.6 | 11233 |
| 176 | IDENTICAL | 6.7 | 19.3 | 11264 |
| 366 | DIVERGES at token 20 | 8.9 | 18.4 | 12133 |
| 639 | IDENTICAL | 7.8 | 21.1 | 10837 |
| 1066 | IDENTICAL | 3.3 | 16.0 | 25407 |
| 1480 | IDENTICAL | 1.7 | 20.8 | 22941 |

**10 tokens, NPU:** 'We need to explain why the sky is blue in three sentences. The user asks: "Explain in three sentences why the sky is blue." So we need to provide a concise but accurate explanation. The key reason: Rayleigh scattering. Sunlight contains all colors; when it enters Earth\'s atmosphere, molecules scatter shorter wavelengths'
**CPU:** 'We need to explain why the sky is blue in three sentences. The user asks: "Explain in three sentences why the sky is blue." So we need to provide a concise, accurate explanation in exactly three sentences. The key reason: Rayleigh scattering. Sunlight contains all colors; when it enters Earth\'s atmosphere,'

**366 tokens:** answers removed (the prompt quotes a private document)

