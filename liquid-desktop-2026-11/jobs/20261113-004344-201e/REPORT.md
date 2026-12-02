LFM3-Audio-2B parle en EN/FR/ES via llama-tts : 18/18 phrases intelligibles sur RTX, RTF 0,74-0,86 (Vulkan), 1,29 sur Arc, 1,61 sur CPU

## Lecture (13/11, à la main, au-dessus du rapport généré)

- Le titre généré nommait l'Arc (égalité 18/18, premier par ordre alphabétique) : la plus rapide est la RTX.
- Les CER > 0 sont surtout des chiffres (« 14h » pour « quatorze heures », « 12 plus 30 ») : pas des mots perdus. Vrais ratés : 2/81 un-mot (« Oui, oui », « Seed » pour « Sí »), RTX q8.
- b12080 = b12340 (RTF 0,74 contre 0,86, dans la variance de 30 %). mmproj Q4 = Q8 en qualité (17/18 contre 18/18), même vitesse.
- Coût fixe ~4 s par appel (rechargement du modèle) : un serveur résident l'enlèverait. Pic RTX 4,7-5,1 Go, dont le contexte par défaut de llama-tts (17 920 jetons, ~2 Go de KV, cf. banc Qwen3 du 26/10) : non réglé ici, -c 2048 à essayer.
- Comparaison Qwen3-TTS Q8 Vulkan (26/10, même machine) : RTF 0,72 FR / 0,97 ES. Même ordre de grandeur. Mais LFM3-Audio n'a que female/male, pas de clonage.
- Codec seul, 1 cœur du 155H FP32, torch 2.6 CPU : encodage RTF 0,015 (67x temps réel), décodage RTF 0,131 (7,6x). Liquid sur M4 Max : 361x / 87x. Décodage 11x plus lent ici. 🪤 La 2e ligne « threads » est aussi à 1 thread (set_num_threads(1) resté actif) : pas de mesure multi-cœurs.
- Aller-retour codec : 8/8 phrases EN relues (seul écart : chiffres). [A line on a private voice sample was removed before publication.]


# LiquidCodec + LFM3-Audio-2B, night of 2026-11-13

Model LFM3-Audio-2B-Q4_K_M, voice `female` (one row also `male`), 3 runs per sentence,
sentence 0 is one word (its wall time = the process's fixed cost). RTF = wall / audio seconds,
on sentences 1-2 only. Intelligibility = Whisper large-v3-turbo CER against the text asked.
WER is not listening: the WAVs are in `out/<row>/`.

## Speech synthesis (llama-tts)

| Row | Device | mmproj | OK | RTF median (min-max) | Fixed cost | Peak RTX | Intelligible (CER <= 0.10) | CER median EN / FR / ES | Valid |
|---|---|---|---|---|---|---|---|---|---|
| arc-b12340-q8 | Vulkan0 | q8 | 27/27 | 1.288 (1.137-1.541) | 3.93s | - | 18/18 | 0.017 / 0.026 / 0.0 | yes |
| cpu-b12340-q8 | cpu | q8 | 27/27 | 1.61 (1.139-2.111) | 3.32s | - | 17/18 | 0.0 / 0.045 / 0.0 | yes |
| rtx-b12080-q8 | Vulkan1 | q8 | 27/27 | 0.74 (0.572-1.294) | 3.88s | 5140 MiB | 18/18 | 0.0 / 0.026 / 0.0 | yes |
| rtx-b12340-q4 | Vulkan1 | q4 | 27/27 | 0.75 (0.542-1.11) | 3.9s | 4734 MiB | 17/18 | 0.017 / 0.048 / 0.0 | yes |
| rtx-b12340-q8-male | Vulkan1 | q8 | 9/9 | 0.722 (0.628-0.927) | 4.04s | 4846 MiB | 6/6 | 0.017 / 0.05 / 0.0 | yes |
| rtx-b12340-q8 | Vulkan1 | q8 | 27/27 | 0.86 (0.636-1.297) | 4.44s | 4834 MiB | 18/18 | 0.0 / 0.026 / 0.0 | yes |

## LiquidCodec alone (73.6M params, torch 2.6.0+cpu, FP32)

Liquid's figure, one thread of an M4 Max: encode RTF 0.0028, decode RTF 0.0115.

| Device | Threads | Clip | Encode RTF (min-max) | Decode RTF (min-max) |
|---|---|---|---|---|
| cpu | 1 | 44.85s | 0.01491 (0.0134-0.02497) | 0.13111 (0.1246-0.14663) |
| cpu | 1 | 44.85s | 0.0168 (0.01283-0.02764) | 0.13173 (0.12145-0.15452) |

Round-trip (encode then decode): CER of the reconstruction vs the text, log-mel L1.

| Clip | Lang | CER | log-mel L1 | Heard |
|---|---|---|---|---|
| 01-hello-recon.wav | en | 0.0 | 0.4208 | Hello, how are you today? |
| 02-weather-recon.wav | en | 0.0 | 0.6052 | What should I wear if it is cold and raining outside? |
| 03-timer-recon.wav | en | 0.0 | 0.65 | Can you tell me a quick tip to remember my keys? |
| 04-capital-recon.wav | en | 0.0 | 0.5296 | What is the capital of Spain? |
| 05-math-recon.wav | en | 0.4 | 0.5525 | How much is 12 plus 30? |
| 06-joke-recon.wav | en | 0.0 | 0.496 | Tell me a short joke, please. |
| 07-explain-recon.wav | en | 0.0 | 0.6727 | Explain in one sentence what a computer memory is |
| 08-goodbye-recon.wav | en | 0.0 | 0.3946 | Thank you, that is all for now. Goodbye. |
removed: a private voice sample
