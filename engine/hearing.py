"""Offline mono analysis. No external process accepts a path from a model."""

import sys, json, os, re, subprocess as sp, time, math
from pathlib import Path
import numpy as np

os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", TOKENIZERS_PARALLELISM="false")
ff = os.environ["CUTRIFT_FFMPEG"]
rate = 16000


def audio(file):
    b = sp.check_output(
        [
            ff,
            "-hide_banner",
            "-v",
            "error",
            "-nostdin",
            "-threads",
            "2",
            "-protocol_whitelist",
            "file,pipe",
            "-format_whitelist",
            "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,ogg,aac,wav,flac",
            "-i",
            str(file),
            "-map",
            "0:a:0",
            "-t",
            "600",
            "-ac",
            "1",
            "-ar",
            str(rate),
            "-f",
            "f32le",
            "-",
        ],
        timeout=65,
    )
    return np.frombuffer(b, dtype="<f4").copy()


def db(n):
    return round(20 * math.log10(max(1e-6, float(n))), 1)


def features(y):
    N = len(y)
    if not N:
        return {"audio": False}
    h = 160
    size = 512
    pad = np.pad(y, (256, 256))
    r = np.lib.stride_tricks.sliding_window_view(pad, size)[::h]
    e = np.concatenate(
        [np.sqrt(np.mean(a * a, axis=1) + 1e-12) for a in np.array_split(r, 1 + len(r) // 4096)]
    )
    levels = np.round(np.maximum(-90, 20 * np.log10(e))).astype(int)
    shape = [int(i.max()) for i in np.array_split(levels, min(len(levels), 250))]
    obj = {
        "audio": True,
        "length": round(N / rate, 3),
        "db": db(np.sqrt(np.mean(y * y))),
        "peak": db(np.max(np.abs(y))),
        "wave": shape,
        "beats": [],
        "bpm": None,
        "onsets": [],
        "quiet": [],
    }
    if obj["peak"] < -52:
        return obj
    gate = levels < min(-38, max(-55, obj["db"] - 17))
    pos = np.flatnonzero(np.diff(np.r_[0, gate, 0])).reshape(-1, 2)
    obj["quiet"] = [[int(a) * 10, min(int(b) * 10, round(N / 16))] for a, b in pos if b - a >= 26][
        :240
    ]
    window = np.hanning(size).astype("f")
    spectra = np.vstack(
        [
            np.log1p(np.abs(np.fft.rfft(x * window, axis=1))[:, :190] * 4).astype("f")
            for x in np.array_split(r, 1 + len(r) // 1024)
        ]
    )
    flux = np.r_[0, np.mean(np.maximum(0, np.diff(spectra, axis=0)), axis=1)]
    z = np.maximum(flux - np.convolve(flux, np.ones(31) / 31, "full")[15 : 15 + len(flux)], 0.0)
    from scipy.signal import find_peaks, correlate

    picks, _ = find_peaks(
        z, distance=13, prominence=max(0.015, np.percentile(z, 80) * 0.8, float(z.max()) * 0.05)
    )
    obj["onsets"] = [int(i) * 10 for i in picks if i * 10 < obj["length"] * 1000][:800]
    if obj["length"] >= 4 and len(picks) > 5:
        r = correlate(z, z, mode="full", method="fft")[len(z) - 1 :]
        r = r / max(1e-8, r[0])
        periods = np.arange(32, 101)
        scores = np.array(
            [
                np.max(r[k - 1 : k + 2]) * 0.28
                + r[k]
                + 0.48 * max(r[2 * k - 1 : 2 * k + 2])
                + 0.28 * max(r[3 * k - 2 : 3 * k + 3])
                for k in periods
            ]
        )
        lag = periods[np.argmax(scores)]
        if max(scores) > 0.14:
            variants = np.arange(max(31, lag - 1), lag + 1.05, 0.1)

            def beats(k, ph):
                return np.arange(ph, len(z) - 0.55, k).round().astype(int)

            filt = np.convolve(z, [0.32, 0.68, 1, 0.68, 0.32], mode="same")
            _, k, ph = max(
                (float(filt[p].sum() / math.sqrt(len(p))), float(k), int(ph))
                for k in variants
                for ph in range(round(k))
                for p in [beats(k, ph)]
                if len(p)
            )
            obj["bpm"] = round(6000 / k, 1)
            obj["beats"] = [int(i) * 10 for i in beats(k, ph) if i * 10 < obj["length"] * 1000][
                :1600
            ]
    return obj


def transcribe(y):
    import mlx_whisper

    model = Path(os.environ.get("CUTRIFT_WHISPER", ""))
    if not model.is_absolute() or not (model / "config.json").is_file():
        raise RuntimeError("Set CUTRIFT_WHISPER to a local MLX Whisper model directory")
    o = mlx_whisper.transcribe(
        y,
        path_or_hf_repo=str(model),
        language="zh",
        verbose=None,
        condition_on_previous_text=False,
        word_timestamps=True,
        temperature=0.0,
        fp16=True,
    )
    out = []
    end = int(len(y) * 1000 / rate)
    for seg in o["segments"]:
        a = max(0, round(seg["start"] * 1000))
        b = min(end, round(seg["end"] * 1000))
        if a >= b or seg.get("no_speech_prob", 0) > 0.70 or seg.get("avg_logprob", 0) < -1.2:
            continue
        line = re.sub(r"\s+", "", seg["text"]).strip()
        if len(line) < 1 or re.search(
            "订阅|字幕组|字幕志愿者|字幕志願者|字幕由|点赞关注|感谢观看|请不吝|謝謝觀看|明镜与点点|明鏡與點點",
            line,
        ):
            continue
        words = [
            {
                "w": str(w["word"])[:30],
                "a": max(a, round(w["start"] * 1000)),
                "b": min(b, round(w["end"] * 1000)),
            }
            for w in seg.get("words", [])
            if w.get("end", 0) > w.get("start", 0)
        ]
        out.append(
            {
                "a": a,
                "b": b,
                "line": line[:245],
                "words": [w for w in words if w["a"] < w["b"]][:160],
            }
        )
    return out[:500]


def one(x, asr):
    t = time.monotonic()
    y = audio(x)
    o = features(y)
    o["speech"] = []
    o["asr"] = "off"
    if asr:
        if not o["audio"] or o["peak"] < -52:
            o["asr"] = "quiet"
        else:
            try:
                o.update(asr="local", speech=transcribe(y))
            except Exception as e:
                o.update(asr="unavailable", failure=type(e).__name__)
    o["elapsedMs"] = round((time.monotonic() - t) * 1000)
    return o


if __name__ == "__main__":
    for x in sys.argv[2:]:
        try:
            obj = one(x, sys.argv[1] == "speech")
        except Exception as err:
            obj = {"error": type(err).__name__}
        print("CUTRIFT_JSON " + json.dumps(obj, ensure_ascii=False, allow_nan=False), flush=True)
