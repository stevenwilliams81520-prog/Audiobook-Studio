"""
Chatterbox worker for Audiobook Studio (Windows). Runs in the "venv" environment.
The desktop app starts it and sends one JSON request per line on stdin; it answers
with one JSON line on stdout.

  {"op": "clone", "text": ..., "ref_audio": path, "language": "en",
   "exaggeration": 0.5, "cfg_weight": 0.5, "temperature": 0.8, "out": path}
  {"op": "vc", "source": path, "target": path, "out": path}   (voice conversion: source speech -> target voice)
  {"op": "warm", "language": "en"}                             (load the model ahead of time)

Response: {"ok": true, "seconds": 3.2, "sr": 24000}  or  {"ok": false, "error": "..."}
"""

import json
import sys

import numpy as np
import soundfile as sf
import torch


def reply(obj):
    sys.__stdout__.write(json.dumps(obj) + "\n")
    sys.__stdout__.flush()


def to_numpy(wav):
    if hasattr(wav, "detach"):
        wav = wav.detach().cpu().numpy()
    return np.asarray(wav, dtype=np.float32).squeeze()


def main():
    # Library chatter goes to stderr so stdout stays clean for replies.
    sys.stdout = sys.stderr
    device = "cuda" if torch.cuda.is_available() else "cpu"
    models = {}

    def tts(language):
        key = "en" if (language or "en") == "en" else "multi"
        if key not in models:
            if key == "en":
                from chatterbox.tts import ChatterboxTTS
                models[key] = ChatterboxTTS.from_pretrained(device=device)
            else:
                from chatterbox.mtl_tts import ChatterboxMultilingualTTS
                models[key] = ChatterboxMultilingualTTS.from_pretrained(device=device)
        return key, models[key]

    def vc():
        if "vc" not in models:
            from chatterbox.vc import ChatterboxVC
            models["vc"] = ChatterboxVC.from_pretrained(device)
        return models["vc"]

    reply({"ok": True, "ready": True, "device": device})

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            op = req.get("op")
            if op == "warm":
                tts(req.get("language", "en"))
                reply({"ok": True})
                continue
            if op == "clone":
                key, m = tts(req.get("language", "en"))
                kwargs = dict(audio_prompt_path=req["ref_audio"],
                              exaggeration=float(req.get("exaggeration", 0.5)),
                              cfg_weight=float(req.get("cfg_weight", 0.5)),
                              temperature=float(req.get("temperature", 0.8)))
                if key == "multi":
                    kwargs["language_id"] = req.get("language", "en")
                try:
                    wav = m.generate(req["text"], **kwargs)
                except TypeError:
                    wav = m.generate(req["text"], audio_prompt_path=req["ref_audio"])
                sr = m.sr
            elif op == "vc":
                m = vc()
                wav = m.generate(req["source"], target_voice_path=req["target"])
                sr = m.sr
            else:
                raise ValueError(f"unknown op {op}")
            wav = to_numpy(wav)
            sf.write(req["out"], wav, sr, subtype="PCM_16")
            reply({"ok": True, "seconds": len(wav) / sr, "sr": sr})
        except Exception as e:  # keep the worker alive for the next request
            reply({"ok": False, "error": f"{type(e).__name__}: {e}"})


if __name__ == "__main__":
    main()
