"""Intelligibility of every generated WAV: Whisper large-v3-turbo transcribes it,
CER against the text it was asked to say. Run with the app's whisper-gpu venv
(read only, nothing installed in it). Runs AFTER generation, never alongside it.

Reads runs/*.json (tts rows) and runs/codec.json (round-trips), writes the
transcript and CER back into each item, in place.
"""
import glob, json, os, re, sys, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
SNAP = os.path.expandvars(r"<app-data>\whisper-gpu\models\local-large-v3-turbo")


def norm(s):
    s = unicodedata.normalize("NFC", s.lower())
    s = re.sub(r"[^\w\s']|_", " ", s).replace("'", " ")
    return re.sub(r"\s+", " ", s).strip()


def cer(ref, hyp):
    r, h = norm(ref), norm(hyp)
    if not r:
        return None
    prev = list(range(len(h) + 1))
    for i, rc in enumerate(r, 1):
        cur = [i]
        for j, hc in enumerate(h, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (rc != hc)))
        prev = cur
    return round(prev[-1] / len(r), 4)


def main():
    from faster_whisper import WhisperModel
    device = sys.argv[1] if len(sys.argv) > 1 else "cuda"
    model = WhisperModel(SNAP, device=device, compute_type="float16" if device == "cuda" else "int8")
    for path in sorted(glob.glob(os.path.join(HERE, "runs", "*.json"))):
        data = json.load(open(path, encoding="utf-8"))
        changed = False
        for it in data.get("items", []):
            wav = it.get("wav") or it.get("recon_wav")
            if not wav or not os.path.exists(wav) or "cer" in it:
                continue
            if not it.get("text") and it.get("orig_wav"):
                # No script for this clip: what Whisper hears in the original is the reference.
                o, _ = model.transcribe(it["orig_wav"], language=it["lang"], beam_size=5, vad_filter=False)
                it["text"] = " ".join(s.text.strip() for s in o)
                it["text_from"] = "whisper on the original"
            segs, _ = model.transcribe(wav, language=it["lang"], beam_size=5, vad_filter=False)
            it["heard"] = " ".join(s.text.strip() for s in segs)
            it["cer"] = cer(it["text"], it["heard"])
            changed = True
            print("%s %s %s cer %s | %s" % (os.path.basename(path), it["lang"], os.path.basename(wav), it["cer"], it["heard"][:80]))
        if changed:
            json.dump(data, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
