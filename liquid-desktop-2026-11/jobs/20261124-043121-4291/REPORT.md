# LFM3-1.7B-int8-ov on NPU: 0 of 6 prompts token-for-token identical to CPU (64 greedy tokens, prompts 10 to 1480 tokens)

model <models>/ov/LFM3-1.7B-int8-ov; NPU config {"NPUW_LLM_OPTIMIZE_V_TENSORS":"NO","NPUW_LLM_VOCAB_ASYM_SHARED":"NO","++NPUW_LLM_GENERATE_CONFIG":{"NPUW_FOLD":"NO"}}; MAX_PROMPT_LEN 1536; load CPU 1.9 s, NPU 92.7 s (compile included)
| prompt tokens | verdict | NPU tok/s | CPU tok/s | NPU first token ms |
|---|---|---|---|---|
| 10 | DIVERGES at token 4 | 17.2 | 24.8 | 10586 |
| 176 | DIVERGES at token 12 | 21.3 | 26.2 | 9969 |
| 366 | DIVERGES at token 12 | 21.2 | 19.4 | 9899 |
| 639 | DIVERGES at token 3 | 21.2 | 24.4 | 9893 |
| 1066 | DIVERGES at token 12 | 16.7 | 22.0 | 19732 |
| 1480 | DIVERGES at token 12 | 20.0 | 24.1 | 19917 |

**10 tokens, NPU:** 'We need to explain in three sentences why the sky is blue. The question: "Explain in three sentences why the sky is blue. Explain in three sentences why the sky is blue. The user asks: "Explain in three sentences why the sky is blue. Why is the sky blue? The sky appears blue because the'
**CPU:** 'We need to explain why the sky is blue in three sentences. The user asks: "Explain in three sentences why the sky is blue." So we need to provide a concise, accurate explanation in exactly three sentences. The key reason: Rayleigh scattering. Sunlight contains all colors; when it enters Earth\'s atmosphere,'

**176 tokens:** answers removed (the prompt quotes a private document)

**366 tokens:** answers removed (the prompt quotes a private document)

**639 tokens:** answers removed (the prompt quotes a private document)

**1066 tokens:** answers removed (the prompt quotes a private document)

**1480 tokens:** answers removed (the prompt quotes a private document)

