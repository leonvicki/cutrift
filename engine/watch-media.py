"""Prepare ordered full-cadence proxy frames and real PCM for a single private review.
Only numbered files in the per-job directory are read. No paths come from project data.
"""

from pathlib import Path
import json, hashlib, os, math, wave, array, subprocess as sp, time
from PIL import Image, ImageOps, ImageDraw, ImageFont

Image.MAX_IMAGE_PIXELS = 48_000_000
FF = os.environ["CUTRIFT_FFMPEG"]
fonts = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
    "/System/Library/Fonts/Menlo.ttc",
    "/System/Library/Fonts/Monaco.ttf",
    "/System/Library/Fonts/Supplemental/Courier New.ttf",
]
font = next(
    (ImageFont.truetype(p, 13) for p in fonts if Path(p).exists()), ImageFont.load_default()
)


def check(v, msg):
    if not v:
        raise ValueError(msg)


def sha(b):
    return hashlib.sha256(b).hexdigest()


def ts(x, k="start_time"):
    return round(1000 * float(x.get(k, "0") if x.get(k) != "N/A" else "0"))


def probe(name, frames=False):
    a = (
        [
            "-select_streams",
            "v:0",
            "-show_frames",
            "-show_entries",
            "frame=best_effort_timestamp_time,duration_time",
        ]
        if frames
        else ["-show_streams", "-show_format"]
    )
    cmd = [
        os.environ["CUTRIFT_FFPROBE"],
        "-v",
        "error",
        "-protocol_whitelist",
        "file,pipe",
        "-format_whitelist",
        "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,ogg,aac,wav,flac",
        "-of",
        "json",
        *a,
        name,
    ]
    return json.loads(sp.check_output(cmd, timeout=25))


def command(name):
    return [
        FF,
        "-v",
        "error",
        "-nostdin",
        "-xerror",
        "-threads",
        "2",
        "-filter_threads",
        "1",
        "-protocol_whitelist",
        "file,pipe",
        "-format_whitelist",
        "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,ogg,aac,wav,flac",
        "-i",
        name,
    ]


def sound(name, key, astream, videoStart, limit):
    rate = 24000
    fn = key + ".wav"
    args = ["-t", str(limit / 1000)] if limit else []
    sp.run(
        command(name)
        + [
            "-map",
            "0:a:0",
            "-map_metadata",
            "-1",
            "-vn",
            *args,
            "-ar",
            str(rate),
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            "-fflags",
            "+bitexact",
            fn,
        ],
        check=True,
        timeout=32,
    )
    with wave.open(fn, "rb") as w:
        n = w.getnframes()
        check(
            0 < n <= rate * 95
            and w.getframerate() == rate
            and w.getnchannels() == 1
            and w.getsampwidth() == 2,
            "未能读全音轨。",
        )
        pcm = array.array("h", w.readframes(n))
        check(len(pcm) == n, "声音不完整。")
    ms = round(n * 1000 / rate)
    ref = ts(astream, "duration")
    if ref and abs(ms - (min(limit, ref) if limit else ref)) > 95:
        raise ValueError("声音时长与文件标记不符，请检查音轨。")
    info = dict(
        file=fn,
        hash=sha(Path(fn).read_bytes()),
        pcmHash=sha(pcm.tobytes()),
        ms=ms,
        rate=rate,
        samples=n,
        offsetMs=ts(astream) - videoStart,
        channels=int(astream.get("channels", 1)),
        sourceRate=int(astream.get("sample_rate", rate)),
        sourceMs=ref,
        peak=max(abs(x) for x in pcm),
        wave=[min(100, round(max(map(abs, pcm[j : j + 960])) / 327.68)) for j in range(0, n, 960)],
    )
    return info, pcm


def page(k, im, first, count, cols, cw, ch):
    im.save(k, "JPEG", quality=89, subsampling="4:2:0")
    b = Path(k).read_bytes()
    return dict(
        file=k,
        hash=sha(b),
        bytes=len(b),
        first=first,
        count=count,
        cols=cols,
        width=im.width,
        height=im.height,
        cw=cw,
        ch=ch,
    )


def make(i, p, budget):
    t = time.monotonic()
    key = str(i)
    name = key + ".bin"
    kind = p["kind"]
    ident = p["id"]
    info = dict(
        id=ident,
        kind=kind,
        hash=sha(Path(name).read_bytes()),
        pages=[],
        pts=[],
        ms=0,
        count=0,
        sound=None,
    )
    if kind == "photo":
        with Image.open(name, formats=["JPEG", "PNG", "WEBP", "AVIF"]) as img:
            check(getattr(img, "n_frames", 1) == 1, "动态图请先转成视频。")
            img = ImageOps.exif_transpose(img).convert("RGB")
            img.info.clear()
            img.thumbnail((720, 760), Image.Resampling.LANCZOS)
            vi = Image.new("RGB", (max(img.width, 110), img.height + 23), "#0c1722")
            vi.paste(img, (0, 0))
            ImageDraw.Draw(vi).text(
                (6, img.height + 3), ident + "  PHOTO", font=font, fill="#e1fff6"
            )
            info["pages"].append(page(key + ".jpg", vi, 0, 1, 1, vi.width, vi.height))
    else:
        meta = probe(name)
        streams = meta["streams"]
        vids = [
            s
            for s in streams
            if s["codec_type"] == "video" and not s.get("disposition", {}).get("attached_pic")
        ]
        audios = [s for s in streams if s["codec_type"] == "audio"]
        check(len(audios) <= 1 and len(vids) <= 1, "有多路音轨或画面，请先选定一路。")
        check(
            kind == "score"
            or (
                len(vids) == 1
                and int(vids[0].get("width", 0)) * int(vids[0].get("height", 0)) <= 36_000_000
            ),
            "无法确认视频画面。",
        )
        check(kind != "score" or (audios and not vids), "配乐应为独立音频。")
        videoStart = ts(vids[0]) if vids else 0
        length = ts(meta["format"], "duration")
        check(
            0 < length <= 95000 or (kind == "score" and length > 0 and p.get("limit")),
            "单段过长，请缩短后使用全片视听。",
        )
        pcm = None
        if audios:
            info["sound"], pcm = sound(name, key, audios[0], videoStart, p.get("limit") or 0)
        if vids:
            vs = vids[0]
            dur = ts(vs, "duration") or length
            fps = vs.get("avg_frame_rate", "0/1")
            if vs.get("nb_frames", "N/A") != "N/A":
                check(int(vs["nb_frames"]) <= budget, "本次视听上限 1800 帧，请减少片段。")
            frames = probe(name, True)["frames"]
            pts = [ts(r, "best_effort_timestamp_time") - videoStart for r in frames]
            check(0 < len(pts) <= budget, "本次视听上限 1800 帧，请减少片段。")
            check(
                all(a <= b for a, b in zip(pts, pts[1:]))
                and abs(pts[0]) < 150
                and pts[-1] < dur + 150,
                "时间戳有跳变，请先整理原片。",
            )
            if vs.get("nb_frames", "N/A") != "N/A":
                check(int(vs["nb_frames"]) == len(pts), "实解帧数与文件声明不一致。")
            info.update(ms=dur, count=len(pts), pts=pts, fps=fps)
            angle = next(
                (
                    int(r.get("rotation", 0))
                    for r in vs.get("side_data_list", [])
                    if "rotation" in r
                ),
                0,
            )
            w, h = vs["width"], vs["height"]
            if angle % 180:
                w, h = h, w
            if w / h < 0.8:
                cw, vh, cols = 180, 320, 6
            elif w / h > 1.24:
                cw, vh, cols = 304, 172, 5
            else:
                cw, vh, cols = 224, 224, 6
            cell = vh + 25
            sz = cw * vh * 3
            combined = hashlib.sha256()
            vf = f"scale={cw}:{vh}:flags=lanczos:force_original_aspect_ratio=decrease,pad={cw}:{vh}:(ow-iw)/2:(oh-ih)/2:#0e151b,setsar=1"
            cmd = command(name) + [
                "-map",
                "0:v:0",
                "-an",
                "-vf",
                vf,
                "-fps_mode",
                "passthrough",
                "-pix_fmt",
                "rgb24",
                "-f",
                "rawvideo",
                "-",
            ]
            proc = sp.Popen(cmd, stdout=sp.PIPE)
            try:
                for start in range(0, len(pts), 30):
                    n = min(len(pts) - start, 30)
                    im = Image.new(
                        "RGB", (cw * min(n, cols), cell * math.ceil(n / cols)), "#0f1b27"
                    )
                    draw = ImageDraw.Draw(im)
                    for at in range(start, start + n):
                        data = proc.stdout.read(sz)
                        check(len(data) == sz, "帧序列有缺失。")
                        combined.update(data)
                        x, y = ((at - start) % cols) * cw, ((at - start) // cols) * cell
                        im.paste(Image.frombytes("RGB", (cw, vh), data), (x, y))
                        draw.text(
                            (x + 4, y + vh + 2),
                            f"{ident} F{at:04d} {pts[at] / 1000:06.3f}s",
                            fill="#f8f2df",
                            font=font,
                        )
                        if pcm is not None:
                            offset = info["sound"]["offsetMs"]
                            lo = max(0, round((pts[at] - offset) * 24))
                            hi = round(((pts[at + 1] if at + 1 < len(pts) else dur) - offset) * 24)
                            peak = max(map(abs, pcm[lo : max(lo, hi)]), default=0)
                            if peak > 0:
                                draw.rectangle(
                                    (
                                        x + 2,
                                        y + vh + 20,
                                        x + 2 + round((cw - 5) * min(1, (peak / 32768) ** 0.55)),
                                        y + vh + 22,
                                    ),
                                    fill="#65cebe",
                                )
                    info["pages"].append(page(f"{key}-{start}.jpg", im, start, n, cols, cw, cell))
                check(
                    not proc.stdout.read(1) and proc.wait(timeout=9) == 0,
                    "解码结果没有覆盖全部帧。",
                )
            finally:
                if proc.poll() is None:
                    proc.kill()
                    proc.wait()
            info["sequence"] = combined.hexdigest()
    info["elapsedMs"] = round((time.monotonic() - t) * 1000)
    return info


def main():
    inputs = json.loads(Path("list.json").read_text())
    results = []
    budget = 1800
    audio = 0
    for i, j in enumerate(inputs):
        x = make(i, j, budget)
        budget -= x["count"]
        audio += (x["sound"] or {}).get("ms", 0)
        check(audio <= 95000, "本次总音轨超过 95 秒，请减少素材。")
        results.append(x)
    print(json.dumps(dict(items=results), ensure_ascii=False))


try:
    main()
except ValueError as exc:
    print(json.dumps(dict(error=str(exc)[:120]), ensure_ascii=False))
