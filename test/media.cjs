'use strict';
// Uses the public SDK and an independent decoder. No Codex or network is required.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { render, doctor } = require('..');
const { ffmpeg, ffprobe } = require('../engine/runtime.cjs');
const { pack, validate } = require('../engine/watch-pack.cjs');
const sample = path.resolve(__dirname, '../examples/dayline.json');
const digest = (b) => crypto.createHash('sha256').update(b).digest('hex');
const read = (file) => fs.readFileSync(file);
const input = (file, id, kind, type) => ({
  id,
  kind,
  data: 'data:' + type + ';base64,' + read(file).toString('base64'),
});
function inspect(file) {
  const meta = JSON.parse(
    execFileSync(ffprobe, ['-v', 'error', '-count_frames', '-show_streams', '-of', 'json', file]),
  );
  const [video, audio] = ['video', 'audio'].map((t) => meta.streams.find((s) => s.codec_type === t));
  assert.deepEqual(
    [
      video.codec_name,
      video.width,
      video.height,
      video.r_frame_rate,
      +video.nb_read_frames,
      +video.duration,
    ],
    ['h264', 1080, 1920, '30/1', 450, 15],
  );
  assert.deepEqual(
    [audio.codec_name, +audio.sample_rate, audio.channels, +audio.duration],
    ['aac', 48000, 2, 15],
  );
  const extract = (args) =>
    execFileSync(ffmpeg, ['-nostdin', '-loglevel', 'error', '-i', file, ...args, 'pipe:1'], {
      maxBuffer: 8 * 1024 * 1024,
    });
  const pcm = extract(['-vn', '-ac', '1', '-ar', '16000', '-f', 's16le']);
  const blocks = Array.from({ length: 15 }, (_, i) => pcm.subarray(i * 32000, (i + 1) * 32000));
  assert(
    blocks.every(
      (b) => b.length > 31000 && b.some((_, i) => i % 2 === 0 && Math.abs(b.readInt16LE(i)) > 150),
    ),
    'missing sound',
  );
  const step = 36 * 64;
  const gray = extract(['-an', '-vf', 'scale=36:64,format=gray', '-pix_fmt', 'gray', '-f', 'rawvideo']);
  assert.equal(gray.length, step * 450);
  const frames = Array.from({ length: 450 }, (_, i) => gray.subarray(step * i, step * (i + 1)));
  assert(
    frames.every((f) => f.some((x) => x > 30)),
    'unexpected black frames',
  );
  assert(new Set(frames.map(digest)).size > 100, 'motion missing');
  return { gray, pcm };
}
async function coverage(file) {
  const signal = new AbortController().signal;
  const { items } = await pack({ items: [input(file, 'Out', 'print', 'video/mp4')] }, signal);
  const [print] = items;
  const verify = () =>
    validate(
      items,
      { seconds: 15 },
      { stage: 'revise', scan: { hash: digest(read(file)) }, plan: { soundDesign: { enabled: true } } },
    );
  const r = verify().coverage;
  assert.equal(r.frames, 450);
  assert.equal(r.sounds, 1);
  assert(Math.abs(r.msAudio - 15000) < 45);
  print.pts[20] += 1;
  assert.throws(verify);
  const src = path.resolve(__dirname, '../media');
  const original = await pack(
    {
      items: [
        input(path.join(src, 'ice.mp4'), 'S01', 'video', 'video/mp4'),
        input(path.join(src, 'rose.jpg'), 'S02', 'photo', 'image/jpeg'),
        input(path.join(src, 'air.wav'), 'Mix', 'score', 'audio/wav'),
      ],
    },
    signal,
  );
  const { coverage: c } = validate(
    original.items,
    {
      seconds: 15,
      media: [
        { id: 'S01', ms: 3600 },
        { id: 'S02', ms: 0 },
      ],
    },
    { stage: 'compose', music: true },
  );
  assert.deepEqual([c.frames, c.photos, c.sounds], [108, 1, 2]);
  console.log(
    'Full sequence verified locally:',
    c.frames,
    'source frames, 1 photo, 2 audio inputs,',
    r.frames,
    'output frames,',
    r.msAudio,
    'ms output audio.',
  );
}
async function main() {
  if (!ffmpeg || !ffprobe) throw Error('Install FFmpeg and FFprobe for media checks.');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cutrift-render-'));
  try {
    const dest = (name) => path.join(tmp, name);
    const project = dest('movie.json'),
      srt = dest('movie.srt');
    const one = await render(sample, dest('one.mp4'), { project, srt });
    const saved = JSON.parse(read(project));
    assert.equal(saved.schema, 'cutrift.project/1');
    assert.equal(Object.keys(saved.files).length, 7);
    assert.equal(saved.timeline.tracks.length, 4);
    assert.equal(read(srt).toString().match(/ --> /g).length, 7);
    assert.deepEqual(one.warnings, []);
    const two = await render(project, dest('two.mp4'));
    const a = inspect(one.files.film),
      b = inspect(two.files.film);
    const delta = a.gray.reduce((n, x, i) => n + Math.abs(x - b.gray[i]), 0) / a.gray.length;
    assert(delta < 1, 'the saved project changed its pictures');
    assert.equal(a.pcm.length, b.pcm.length);
    const soundDelta =
      a.pcm.reduce(
        (n, x, i) => n + (i % 2 === 0 ? Math.abs(a.pcm.readInt16LE(i) - b.pcm.readInt16LE(i)) : 0),
        0,
      ) /
      (a.pcm.length / 2);
    assert(soundDelta < 15, 'the saved project changed its audio');
    console.log(
      'MP4 -> JSON round trip',
      JSON.stringify({
        frames: one.frames,
        exportMs: one.elapsedMs,
        reopenedMs: two.elapsedMs,
        delta,
        soundDelta,
      }),
    );
    if (doctor().fullSequenceDecoding) await coverage(one.files.film);
    else if (process.env.CUTRIFT_REQUIRE_AV === '1')
      throw Error('Pillow is required to verify full-sequence decoding.');
    else console.log('Pillow unavailable. Skipped optional full-sequence analysis.');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e.message.slice(0, 430), e.stack.split('\n').find((x) => x.includes('media.cjs')) || '');
  process.exitCode = 1;
});
