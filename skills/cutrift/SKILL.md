---
name: cutrift
description: Assemble local vertical video, image, audio and caption tracks with CUTRIFT (裂帧), render an editable project or JSON recipe to MP4, or use its optional Codex director and review loop. Use for CUTRIFT jobs and local 9:16 multitrack deliverables.
---

# CUTRIFT

Use an installed `cutrift` binary or `node bin/cutrift.cjs` from a CUTRIFT checkout with dependencies. For a standalone skill installation, the pinned CLI prefix is `npx --yes https://github.com/leonvicki/cutrift/releases/download/v5.0.0/cutrift-5.0.0.tgz`. Downloading the CLI requires network access. Run `cutrift doctor` to check the local tools. Offline rendering needs a desktop Chrome with H.264 and AAC encoders.

## Local edit

Keep source files intact. Start with the requested output and available media. Write a UTF-8 recipe in a permitted working folder containing the input media or their subfolders. Use safe relative paths. For existing `.cutrift.json` projects, `render` also accepts the project directly. Choose new output names.

```json
{
  "version": 1,
  "title": "Light",
  "media": { "shot": "shot.mp4" },
  "tracks": [
    { "type": "text", "clips": [{ "at": 12, "len": 60, "text": "First light", "style": "serif", "size": 92 }] },
    { "type": "video", "clips": [{ "src": "shot", "at": 0, "len": 90, "offset": 0 }] },
    { "type": "audio", "clips": [{ "src": "shot", "at": 0, "len": 90, "offset": 0, "fadeOut": 9 }] }
  ]
}
```

```sh
cutrift render edit.json -o clip.mp4 --project clip.cutrift.json --srt clip.srt
```

- The canvas is 1080 × 1920 at 30 fps. Use whole output frames for `at`, `len`, fades and `joinFrames`. Source `offset` is in seconds. Do not overlap clips within a track. Put titles and overlays above the base video.
- Video clips contribute pictures. To preserve original sound, add an audio clip referencing the same source and align its offset and timing. Omit that track for silent sources. A speed change on video does not retime the audio track.
- Cuts can use `transition` of `cut`, `dissolve`, `iris`, `slide`, `lift`, `diagonal`, `shutters` or `flare` on the incoming shot. Omit `--srt` if the project has no visible independent text.
- Check CLI warnings, MP4 duration, important cuts, subtitle timing and sound using the available tools. Keep the editable file local unless the user authorizes sharing its embedded media, names and edit notes.

## Optional autonomous mode

Use `direct` only with the user's authorization for Codex processing of the named sources and usage of their account. Full mode sends ordered frame sheets, audio and review data. `--sampled` sends selected images and edit data instead. Do not start a second model run when the user just asked to render a known edit. Never silently switch to another mode or retry a potentially billed call.

```sh
cutrift direct shot.mp4 still.jpg --seconds 8 --brief "Reveal the destination at the end" --send-to-codex -o draft.mp4 --project draft.cutrift.json
```

Original audio guides full review. To put sound on the output of `direct`, supply a separate authorized audio file with `--sound` or edit the result locally. Exit 2 with a hold verdict means the generated media needs review. Report the actual verdict and usage if present. A local render does not imply model approval.
