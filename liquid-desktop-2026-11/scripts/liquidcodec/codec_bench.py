"""LiquidCodec alone: encode/decode speed and round-trip, from the BF16 weights
in codec/ (repo pinned at b5abfac, remote code). Run with an existing venv that
has torch + torchaudio + transformers (read only, nothing installed in it).

Speed: FP32, ONE CPU thread (Liquid's own setup, M4 Max: enc RTF 0.0028,
dec RTF 0.0115), then all threads, then CUDA if the card has room.
Each figure = median of 5 runs after 1 warm-up, on the same 24 kHz clip.

Round-trip: every input clip -> codes -> audio, saved to out/codec/ for
listening; score.py then transcribes original and reconstruction.
Inputs: the 8 English SAPI lines of the audio bench (known text) and a private
20 s French voice sample (read only, not published; text = Whisper on the original).
"""
import glob, json, os, statistics, sys, time

import torch, torchaudio
from transformers import AutoModel

HERE = os.path.dirname(os.path.abspath(__file__))
CODEC = os.path.join(HERE, "codec")
OUT = os.path.join(HERE, "out", "codec")
ZIRA = r"<lfm3-test>\audio"
PRIVATE_VOICE = r"<private voice sample, not published>"


def load24(path):
    wav, sr = torchaudio.load(path)
    wav = wav.mean(0, keepdim=True)
    return torchaudio.functional.resample(wav, sr, 24000) if sr != 24000 else wav


def timed(fn, n=5):
    fn()
    ts = []
    for _ in range(n):
        t0 = time.perf_counter()
        fn()
        ts.append(time.perf_counter() - t0)
    return statistics.median(ts), min(ts), max(ts)


def speed(codec, wav, device, threads):
    # 0 = every core. Must be set explicitly: a previous call's 1 would stay.
    torch.set_num_threads(threads or os.cpu_count())
    x = wav.to(device)
    secs = x.shape[-1] / 24000.0
    with torch.inference_mode():
        codes = codec.encode(x).audio_codes
        sync = (lambda: torch.cuda.synchronize()) if device == "cuda" else (lambda: None)
        enc = timed(lambda: (codec.encode(x).audio_codes, sync()))
        dec = timed(lambda: (codec.decode(codes).audio_values, sync()))
    return {"device": device, "threads": threads or torch.get_num_threads(), "clip_s": round(secs, 2),
            "codes_shape": list(codes.shape),
            "enc_rtf": round(enc[0] / secs, 5), "enc_rtf_min": round(enc[1] / secs, 5), "enc_rtf_max": round(enc[2] / secs, 5),
            "dec_rtf": round(dec[0] / secs, 5), "dec_rtf_min": round(dec[1] / secs, 5), "dec_rtf_max": round(dec[2] / secs, 5)}


def main():
    os.makedirs(OUT, exist_ok=True)
    codec = AutoModel.from_pretrained(CODEC, trust_remote_code=True, dtype=torch.float32).eval()
    n_params = sum(p.numel() for p in codec.parameters())
    print("params %.1fM" % (n_params / 1e6))

    prompts = {p["id"]: p["text"] for p in json.load(open(os.path.join(ZIRA, "prompts.json"), encoding="utf-8"))}
    clips = [(os.path.join(ZIRA, "wav-zira", k + ".wav"), "en", v) for k, v in prompts.items()]
    if os.path.exists(PRIVATE_VOICE):
        clips.append((PRIVATE_VOICE, "fr", None))

    # Speed on one long clip: the 8 English lines + the private voice sample, joined (~40 s).
    joined = torch.cat([load24(c[0]) for c in clips], dim=-1)
    rows = [speed(codec, joined, "cpu", 1), speed(codec, joined, "cpu", 0)]
    if torch.cuda.is_available():
        free = torch.cuda.mem_get_info()[0] / 2**20
        if free > 1500:
            rows.append(speed(codec.to("cuda"), joined, "cuda", 0))
            codec.to("cpu")
        else:
            rows.append({"device": "cuda", "skipped": "only %d MiB free" % free})
    for r in rows:
        print("SPEED", json.dumps(r))

    # Round-trips, one file per clip.
    items = []
    torch.set_num_threads(4)
    with torch.inference_mode():
        for path, lang, text in clips:
            x = load24(path)
            codes = codec.encode(x).audio_codes
            y = codec.decode(codes).audio_values.float().reshape(1, -1)
            name = os.path.splitext(os.path.basename(path))[0]
            orig = os.path.join(OUT, name + "-orig24k.wav")
            rec = os.path.join(OUT, name + "-recon.wav")
            torchaudio.save(orig, x, 24000)
            torchaudio.save(rec, y, 24000)
            n = min(x.shape[-1], y.shape[-1])
            mel = torchaudio.transforms.MelSpectrogram(24000, n_fft=1024, hop_length=256, n_mels=80)
            m1, m2 = (torch.log(mel(t[..., :n]) + 1e-5) for t in (x, y))
            items.append({"lang": lang, "text": text, "orig_wav": orig, "wav": rec,
                          "codes_shape": list(codes.shape), "log_mel_l1": round((m1 - m2).abs().mean().item(), 4)})
            print("RT", name, items[-1]["codes_shape"], "log-mel L1", items[-1]["log_mel_l1"])

    os.makedirs(os.path.join(HERE, "runs"), exist_ok=True)
    json.dump({"tag": "codec", "params_m": round(n_params / 1e6, 1), "torch": torch.__version__,
               "speed": rows, "items": items},
              open(os.path.join(HERE, "runs", "codec.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
