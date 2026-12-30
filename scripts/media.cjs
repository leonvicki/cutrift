// Regenerate all sample footage. Uses only orbit.cpp, raw samples, and the local toolchain.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { spawn, execFileSync } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { once } = require('node:events');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cutrift-art-'));
const base = path.join(__dirname, '..', 'media');
const exe = path.join(tmp, 'orbit');
const shotNames = ['relay', 'ice', 'eclipse', 'rose', 'tide', 'home'];
const plate = (i) => [2, 3, 5].includes(i);
const ff = process.env.CUTRIFT_FFMPEG || 'ffmpeg';
// Wind and three passing jets. Filtered noise only.
function ambience() {
  const rate = 24000,
    n = rate * 20;
  const samples = Buffer.alloc(n * 2);
  let seed = 19293,
    lo = 0,
    mid = 0,
    swell = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const x = seed / 2147483648 - 1;
    lo += 0.027 * (x - lo);
    mid += 0.14 * (x - mid);
    swell += 0.008 * (x - swell);
    let body = 0,
      air = 0;
    for (const start of [1.8, 4.9, 7.4, 10.8, 13.1, 16.4, 18.1]) {
      const s = t - start;
      body += Math.exp(-Math.abs(s) * (s < 0 ? 2.3 : 1.45));
      air += Math.exp(-Math.abs(s) * 7.6);
    }
    const y =
      lo * (0.26 + 0.67 * body) +
      swell * (0.42 + 0.6 * body) +
      mid * (0.013 + 0.11 * air) +
      x * 0.021 * air;
    const fade = Math.min(1, t * 4, (20 - t) * 2);
    samples.writeInt16LE(Math.round(Math.tanh(y * 1.18) * fade * 28800), 2 * i);
  }
  execFileSync(
    ff,
    [
      '-y',
      '-loglevel',
      'error',
      '-f',
      's16le',
      '-ar',
      String(rate),
      '-ac',
      '1',
      '-i',
      'pipe:0',
      '-bitexact',
      '-map_metadata',
      '-1',
      path.join(base, 'air.wav'),
    ],
    { input: samples },
  );
}
async function shot(i) {
  const width = plate(i) ? 1080 : 630,
    n = plate(i) ? 1 : 108;
  const target = path.join(base, shotNames[i] + (plate(i) ? '.jpg' : '.mp4'));
  const art = spawn(exe, [i, width, n].map(String), { stdio: ['ignore', 'pipe', 'inherit'] });
  const opts = plate(i)
    ? ['-frames:v', '1', '-q:v', '2', '-pix_fmt', 'yuvj444p', '-update', '1']
    : [
        '-ss',
        String(i * 2),
        '-t',
        '3.6',
        '-i',
        path.join(base, 'air.wav'),
        '-map',
        '0:v',
        '-map',
        '1:a',
        '-c:a',
        'aac',
        '-b:a',
        '64k',
        '-c:v',
        'libx264',
        '-crf',
        '19',
        '-threads',
        '3',
        '-preset',
        'medium',
        '-pix_fmt',
        'yuv420p',
        '-g',
        '24',
        '-bf',
        '0',
        '-movflags',
        '+faststart',
      ];
  const enc = spawn(
    ff,
    [
      '-y',
      '-v',
      'error',
      '-f',
      'rawvideo',
      '-pixel_format',
      'rgb24',
      '-framerate',
      '30',
      '-video_size',
      width + 'x' + (width * 16) / 9,
      '-i',
      'pipe:0',
      ...opts,
      '-metadata',
      'title=Dayline / ' + shotNames[i],
      '-map_metadata',
      '-1',
      target,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  );
  const [a, b] = await Promise.all([
    once(art, 'close'),
    once(enc, 'close'),
    pipeline(art.stdout, enc.stdin),
  ]);
  if (a[0] !== 0 || b[0] !== 0) throw Error('Could not render ' + shotNames[i]);
  console.log(shotNames[i], fs.statSync(target).size);
}
async function main() {
  fs.mkdirSync(base, { recursive: true });
  execFileSync(
    process.env.CXX || 'c++',
    ['-std=c++17', '-O3', '-ffast-math', '-pthread', path.join(__dirname, 'orbit.cpp'), '-o', exe],
    { stdio: 'inherit' },
  );
  ambience();
  for (const i of [2, 3, 5, 0, 1, 4]) await shot(i);
}
main().finally(() => fs.rmSync(tmp, { recursive: true, force: true }));
