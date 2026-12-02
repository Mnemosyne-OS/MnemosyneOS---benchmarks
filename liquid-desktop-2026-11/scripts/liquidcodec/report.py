"""Builds REPORT.md (first line = the headline) and
metrics.json from runs/*.json, after score.py. Stdlib only."""
import glob, json, os, statistics

HERE = os.path.dirname(os.path.abspath(__file__))
INTELLIGIBLE = 0.10  # CER at or under this = the words are there


def med(xs):
    xs = [x for x in xs if x is not None]
    return round(statistics.median(xs), 3) if xs else None


def main():
    rows, codec = [], None
    for p in sorted(glob.glob(os.path.join(HERE, "runs", "*.json"))):
        d = json.load(open(p, encoding="utf-8"))
        if d.get("tag") == "codec":
            codec = d
        elif os.path.basename(p).startswith("srv-"):
            continue  # resident-server rows: report2.py
        else:
            rows.append(d)

    lines, metrics = [], {}
    table = ["| Row | Device | mmproj | OK | RTF median (min-max) | Fixed cost | Peak RTX | Intelligible (CER <= 0.10) | CER median EN / FR / ES | Valid |",
             "|---|---|---|---|---|---|---|---|---|---|"]
    best = None
    for r in rows:
        its = [i for i in r["items"] if i.get("cer") is not None and i["i"] > 0]
        good = sum(1 for i in its if i["cer"] <= INTELLIGIBLE)
        by = {l: med([i["cer"] for i in its if i["lang"] == l]) for l in ("en", "fr", "es")}
        peak = max([i.get("peak_used_mib", 0) for i in r["items"]] or [0]) or None
        table.append("| %s | %s | %s | %d/%d | %s (%s-%s) | %ss | %s | %d/%d | %s / %s / %s | %s |" % (
            r["tag"], r["device"], r["mmproj"], r["ok"], r["n"], r["rtf_median_sentences"], r["rtf_min"], r["rtf_max"],
            r["fixed_cost_s_median"], ("%d MiB" % peak) if peak else "-", good, len(its),
            by["en"], by["fr"], by["es"], "INVALID: " + r["invalid"] if r["invalid"] else "yes"))
        metrics[r["tag"] + ".rtf"] = r["rtf_median_sentences"]
        metrics[r["tag"] + ".intelligible"] = "%d/%d" % (good, len(its))
        if not r["invalid"] and its and (best is None or good / len(its) > best[1]):
            best = (r["tag"], good / len(its), good, len(its), r["rtf_median_sentences"])

    if best and best[1] >= 0.8:
        head = "LFM3-Audio-2B speaks: %d/%d sentences intelligible on %s, RTF %s (llama-tts, Q4_K_M)" % (best[2], best[3], best[0], best[4])
    elif best:
        head = "LFM3-Audio-2B still unclear: best row %s, %d/%d sentences intelligible (CER <= 0.10)" % (best[0], best[2], best[3])
    else:
        head = "LFM3-Audio-2B bench: no valid TTS row (see table)"

    lines += [head, "", "# LiquidCodec + LFM3-Audio-2B, night of 2026-11-13", "",
              "Model LFM3-Audio-2B-Q4_K_M, voice `female` (one row also `male`), 3 runs per sentence,",
              "sentence 0 is one word (its wall time = the process's fixed cost). RTF = wall / audio seconds,",
              "on sentences 1-2 only. Intelligibility = Whisper large-v3-turbo CER against the text asked.",
              "WER is not listening: the WAVs are in `out/<row>/`.", "", "## Speech synthesis (llama-tts)", ""] + table

    if codec:
        lines += ["", "## LiquidCodec alone (%sM params, torch %s, FP32)" % (codec["params_m"], codec["torch"]), "",
                  "Liquid's figure, one thread of an M4 Max: encode RTF 0.0028, decode RTF 0.0115.", "",
                  "| Device | Threads | Clip | Encode RTF (min-max) | Decode RTF (min-max) |", "|---|---|---|---|---|"]
        for s in codec["speed"]:
            if s.get("skipped"):
                lines.append("| %s | - | - | skipped: %s | |" % (s["device"], s["skipped"]))
                continue
            lines.append("| %s | %s | %ss | %s (%s-%s) | %s (%s-%s) |" % (
                s["device"], s["threads"], s["clip_s"], s["enc_rtf"], s["enc_rtf_min"], s["enc_rtf_max"],
                s["dec_rtf"], s["dec_rtf_min"], s["dec_rtf_max"]))
            metrics["codec.%s.t%s.enc_rtf" % (s["device"], s["threads"])] = s["enc_rtf"]
            metrics["codec.%s.t%s.dec_rtf" % (s["device"], s["threads"])] = s["dec_rtf"]
        rt = codec["items"]
        lines += ["", "Round-trip (encode then decode): CER of the reconstruction vs the text, log-mel L1.", "",
                  "| Clip | Lang | CER | log-mel L1 | Heard |", "|---|---|---|---|---|"]
        for i in rt:
            lines.append("| %s | %s | %s | %s | %s |" % (os.path.basename(i["wav"]), i["lang"], i.get("cer"),
                                                       i["log_mel_l1"], (i.get("heard") or "")[:70]))
        metrics["codec.roundtrip_cer_median"] = med([i.get("cer") for i in rt])

    open(os.path.join(HERE, "REPORT.md"), "w", encoding="utf-8").write("\n".join(lines) + "\n")
    json.dump(metrics, open(os.path.join(HERE, "metrics.json"), "w"), indent=1)
    print(head)


if __name__ == "__main__":
    main()
