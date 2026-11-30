"""Voix Pocket TTS (Kyutai) : voix françaises prédéfinies, sur processeur, sans compte ni clé.

Licences : programme MIT ; modèle et voix « kyutai/pocket-tts-without-voice-cloning » CC BY 4.0 (crédit dans la
description) ; enregistrement d'Estelle (unmute-prod-website/developpeuse-3.wav) CC0, Marius et Javert (dons de voix)
CC0, Fantine (VCTK) CC BY 4.0. Aucune voix sous licence non commerciale (EARS, Expresso) n'est proposée.

Chaque scène est dite, réécoutée (faster-whisper) et refaite jusqu'à 3 fois si un mot est mal dit ; la meilleure prise
est gardée. Usage : python voice_pocket.py tts job.json  (résultat JSON sur la dernière ligne de la sortie).
"""
import json
import math
import os
import re
import sys
import time
import unicodedata

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

BRAND = re.compile(r"syst[eè]me\s*(?:point\s*|\.\s*)?(?:i\s*o|io)\b", re.I)


def words(text):
    t = BRAND.sub(" ", text.lower())
    t = unicodedata.normalize("NFD", t)
    t = "".join(c for c in t if unicodedata.category(c) != "Mn")
    return [w for w in re.sub(r"[^a-z0-9]+", " ", t).split() if w not in {"systeme", "system", "io", "i", "o", "point"}]


def distance(a, b):
    prev = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        cur = [i] + [0] * len(b)
        for j in range(1, len(b) + 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] != b[j - 1]))
        prev = cur
    return prev[-1]


def trim(audio, sr, np):
    """Silence trimmed at both ends (keeps 60 ms), so the timeline controls the pauses."""
    if not len(audio):
        return audio
    level = np.abs(audio)
    thr = max(1e-4, float(level.max()) * 0.02)
    idx = np.where(level > thr)[0]
    if not len(idx):
        return audio
    pad = int(sr * 0.06)
    return audio[max(0, idx[0] - pad): min(len(audio), idx[-1] + pad)]


def tts(job):
    import numpy as np
    import torch
    import scipy.io.wavfile as wavfile
    from scipy.signal import resample_poly
    from faster_whisper import WhisperModel
    from pocket_tts import TTSModel
    from pocket_tts.utils.utils import get_predefined_voice

    torch.set_num_threads(int(job.get("threads", 4)))
    language = job.get("model", "french")
    model = TTSModel.load_model(language=language)
    sr = model.sample_rate
    state = model.get_state_for_audio_prompt(get_predefined_voice(language, job["voice"]))
    asr = WhisperModel(job["whisperModel"], device="cpu", compute_type="int8")
    max_takes = int(job.get("maxTakes", 3))
    accept = float(job.get("accept", 0.1))
    gap = np.zeros(int(sr * job.get("sceneBreakMs", 300) / 1000), dtype=np.float32)
    chunks, part_seconds, report = [], [], []
    t0 = time.time()
    for p, text in enumerate(job["parts"]):
        best = None
        for take in range(max_takes):
            torch.manual_seed(int(job.get("seed", 1)) * 10007 + p * 101 + take)
            audio = model.generate_audio(state, text)
            a = audio.reshape(-1).numpy().astype(np.float32)
            a = trim(a, sr, np)
            if len(a) < sr * 0.15:
                continue
            g = math.gcd(16000, sr)
            a16 = resample_poly(a, 16000 // g, sr // g).astype(np.float32)  # for the transcriber only
            segs, _ = asr.transcribe(a16, language=job.get("language", "fr"), beam_size=5, condition_on_previous_text=False)
            heard = " ".join(s.text.strip() for s in segs)
            ref, hyp = words(text), words(heard)
            error = distance(ref, hyp) / max(1, len(ref)) + (0.5 if len(hyp) > len(ref) + 2 else 0)
            if best is None or error < best[0]:
                best = (error, a, heard, take + 1)
            if error <= accept:
                break
        if best is None:
            raise SystemExit(f"Synthèse impossible pour : {text!r}")
        report.append({"scene": p, "takes": best[3], "error": round(best[0], 3), "heard": best[2]})
        chunks.append(best[1])
        part_seconds.append(len(best[1]) / sr)
        if p < len(job["parts"]) - 1:
            chunks.append(gap)
    full = np.concatenate(chunks) if chunks else np.zeros(1, dtype=np.float32)
    peak = float(np.max(np.abs(full))) or 1.0
    full = (full / peak * 0.89 * 32767).astype(np.int16)
    wavfile.write(job["out"], sr, full)
    return {
        "seconds": len(full) / sr,
        "partSeconds": part_seconds,
        "gapSeconds": len(gap) / sr,
        "sampleRate": sr,
        "elapsedSec": round(time.time() - t0, 1),
        "worstError": max((r["error"] for r in report), default=0),
        "report": report,
    }


if __name__ == "__main__":
    command, job_file = sys.argv[1], sys.argv[2]
    with open(job_file, encoding="utf-8") as f:
        job = json.load(f)
    result = {"tts": tts}[command](job)
    sys.stdout.write("\n" + json.dumps(result, ensure_ascii=False) + "\n")
