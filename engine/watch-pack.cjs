'use strict';
// One sealed block of consecutively decoded frames per input, plus a complete PCM track.
// Neither file names, browser object URLs nor user-supplied local paths cross the protocol.
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  crypto = require('node:crypto');
const { rt, proc, check, hash } = require('./vault.cjs');
const secret = crypto.randomBytes(32);
const seal = (a) =>
  crypto
    .createHmac('sha256', secret)
    .update(JSON.stringify(a, (k, v) => (k === 'data' || k === 'seal' ? undefined : v)))
    .digest('hex');
const maxBytes = 46 * 1024 * 1024;
const fmt = { photo: 'image/', video: 'video/', score: 'audio/', print: 'video/' };
async function pack(body, signal) {
  const t = Date.now();
  check(rt, '全片视听需要 Python 3、Pillow、FFmpeg 和 FFprobe。可关闭全片视听，改为样帧审片。');
  check(Array.isArray(body.items) && body.items.length && body.items.length <= 25);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cutrift-full-'));
  let size = 0;
  try {
    const list = body.items.map(({ id, kind, data, limit = 0 }, i) => {
      check(
        /^S(0[1-9]|1\d|2[0-4])$|^Mix$|^Out$/.test(id) &&
          Object.hasOwn(fmt, kind) &&
          (id === 'Mix') === (kind === 'score') &&
          (id === 'Out') === (kind === 'print'),
      );
      check(
        typeof data === 'string' &&
          data.startsWith('data:' + fmt[kind]) &&
          /^data:(image|video|audio)\/[a-zA-Z0-9.+-]{2,24};base64,/.test(data) &&
          data.length < 135000000,
        '请用本机视频、照片或独立配乐。',
      );
      check(
        Number.isInteger(limit) &&
          limit >= 0 &&
          limit <= 30000 &&
          (!limit || kind === 'score' || kind === 'print'),
      );
      const b = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
      check(b.length >= 24 && b.length <= 96 * 1024 * 1024, '单个素材超过 96 MB。');
      fs.writeFileSync(path.join(temp, i + '.bin'), b, { mode: 0o600, flag: 'wx' });
      return { id, kind, limit };
    });
    fs.writeFileSync(path.join(temp, 'list.json'), JSON.stringify(list), { mode: 0o600 });
    const out = await proc(
      require('./runtime.cjs').python,
      ['-B', path.join(__dirname, 'watch-media.py')],
      { signal, ms: 180000, cwd: temp, env: require('./runtime.cjs').mediaEnv },
    );
    const result = JSON.parse(out);
    check(!result.error, result.error);
    check(result.items.length === list.length);
    const emit = (v, prefix) => {
      check(/^\d+(-\d+)?\.(jpg|wav)$/.test(v.file));
      const bytes = fs.readFileSync(path.join(temp, v.file));
      size += bytes.length;
      delete v.file;
      check(hash(bytes) === v.hash && size <= maxBytes, '视听附件合计过大，请减少片段。');
      v.data = 'data:' + prefix + ';base64,' + bytes.toString('base64');
    };
    for (const x of result.items) {
      for (const page of x.pages) emit(page, 'image/jpeg');
      if (x.sound) emit(x.sound, 'audio/wav');
      x.seal = seal(x);
    }
    return { ...result, ms: Date.now() - t, bytes: size };
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
function validate(full, req, body) {
  const input = body.stage === 'compose',
    expected = input
      ? [
          ...req.media.map((m) => [m.id, m.ms ? 'video' : 'photo', m.ms]),
          ...(body.music ? [['Mix', 'score', 0]] : []),
        ]
      : [['Out', 'print', req.seconds * 1000]];
  check(Array.isArray(full) && full.length === expected.length, '完整视听的材料数不符。');
  const parts = [],
    manifest = [];
  let total = 0,
    frames = 0,
    photos = 0,
    pages = 0,
    msAudio = 0,
    sounds = 0;
  function attach(meta, kind) {
    const b = Buffer.from(meta.data.slice(meta.data.indexOf(',') + 1), 'base64');
    total += b.length;
    check(hash(b) === meta.hash && total <= maxBytes, '发送前校验不通过，请重新准备。');
    check(
      kind === 'image'
        ? b[0] === 255 && b[1] === 216
        : b.subarray(0, 4).toString() === 'RIFF' && b.length >= meta.samples * 2,
      '视听文件已损坏。',
    );
    parts.push({ kind, bytes: b, detail: 'high' });
  }
  for (let i = 0; i < expected.length; i++) {
    const [id, kind, duration] = expected[i],
      x = full[i];
    check(
      x && x.id === id && x.kind === kind && seal(x) === x.seal,
      '素材与本次解码记录不匹配，请回选片页重新准备。',
    );
    check(
      x.count === x.pts.length && (!duration || Math.abs(x.ms - duration) < 200),
      '时长或帧数不符，请重新准备。',
    );
    if (!input)
      check(
        x.hash === body.scan.hash &&
          x.count === req.seconds * 30 &&
          x.pts.every((t, i) => Math.abs(t - (i * 1000) / 30) < 2),
        '复核附件与实际 MP4 不同。',
      );
    if (!input && body.plan?.soundDesign?.enabled)
      check(x.sound && Math.abs(x.sound.ms - duration) < 45, '成片混音尾部缺失，未发出。');
    if (kind === 'score')
      check(
        x.sound && (!body.straight || Math.abs(x.sound.ms - req.seconds * 1000) < 40),
        '配乐长度不足。',
      );
    let cursor = 0;
    photos += +(kind === 'photo');
    frames += x.count;
    for (const p of x.pages) {
      check(p.first === cursor && p.count > 0 && p.count <= 30, '画面有跳帧或重叠。');
      const last = p.first + p.count - 1;
      pages++;
      parts.push(
        kind === 'photo'
          ? id + ' 静照'
          : id + ' 依次 F' + p.first + '–' + last + '，' + x.pts[cursor] + '–' + x.pts[last] + ' ms。',
      );
      attach(p, 'image');
      cursor += p.count;
    }
    check(cursor === (kind === 'photo' ? 1 : x.count), '画面未到最后一帧。');
    const a = x.sound;
    if (a) {
      msAudio += a.ms;
      sounds++;
      parts.push(
        id +
          (kind === 'print' ? ' 这次 MP4 内的实际混音' : kind === 'score' ? ' 所选配乐参考' : ' 片内原声') +
          '，从 ' +
          a.offsetMs +
          ' ms 起，连续 ' +
          a.ms +
          ' ms，全段 PCM。',
      );
      attach(a, 'audio');
    } else if (kind !== 'photo') parts.push(id + ' 明确没有音频流。');
    manifest.push({
      id,
      kind,
      hash: x.hash,
      frames: x.count,
      firstMs: x.pts[0] ?? null,
      lastMs: x.pts.at(-1) ?? null,
      sequence: x.sequence ?? null,
      pages: x.pages.length,
      ms: x.ms,
      audioMs: a?.ms || 0,
      pcmHash: a?.pcmHash || null,
      offsetMs: a?.offsetMs || 0,
      sourceRate: a?.sourceRate || 0,
    });
  }
  check(frames <= 1800 && msAudio <= 95000, '本次全片视听最多读 1800 帧和 95 秒声音。请选择更少的素材。');
  return { parts, coverage: { frames, photos, pages, sounds, msAudio, total, manifest } };
}
module.exports = { pack, validate };
