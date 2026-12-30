'use strict';
// The project file never supplies a path. All filenames are hashes over owned bytes.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  crypto = require('node:crypto');
const { spawn } = require('node:child_process'),
  H = os.homedir(),
  hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
const runtime = require('./runtime.cjs');
const home = path.resolve(process.env.CUTRIFT_HOME || path.join(H, '.cutrift'));
const bins = ['media', 'clips', 'notes', 'styles', 'works'];
const rt = runtime.tools;
const blender = runtime.blender;
const exists = (x) => !!x && fs.existsSync(x),
  j = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const check = (v, s = '本机资料格式不正确') => {
  if (!v) throw Error(s);
  return v;
};
const key = (k) => {
  check(typeof k === 'string' && /^[a-f0-9]{64}$/.test(k));
  return k;
};
function text(v, n) {
  check(
    typeof v === 'string' && v.length <= n && !/[\0-\x08\x0b\x0c\x0e-\x1f]/.test(v),
    '请检查文字长度和格式',
  );
  return v.trim();
}
function float(n, lo, hi) {
  check(Number.isFinite(n) && n >= lo && n <= hi);
  return n;
}
function init() {
  for (const dir of bins) fs.mkdirSync(path.join(home, dir), { recursive: true, mode: 0o700 });
}
function loc(kind, id) {
  check(bins.includes(kind));
  return path.join(
    home,
    kind,
    key(id) + (kind === 'media' ? '.bin' : kind === 'works' ? '.blend' : '.json'),
  );
}
function read(kind, id) {
  const f = loc(kind, id);
  check(exists(f), '索引条目已更改或未找到，请刷新。');
  const item = j(f);
  if (
    kind === 'clips' &&
    item.hearing?.speech?.some(
      (r) => !r.edited && r.b - r.a < 300 && /字幕志愿者|字幕志願者|字幕组|字幕組/.test(r.line),
    )
  ) {
    item.hearing.speech = item.hearing.speech.filter(
      (r) => r.edited || r.b - r.a >= 300 || !/字幕志愿者|字幕志願者|字幕组|字幕組/.test(r.line),
    );
  }
  return item;
}
function list(kind) {
  return fs
    .readdirSync(path.join(home, kind))
    .filter((x) => /^[a-f0-9]{64}\.json$/.test(x))
    .map((x) => read(kind, x.slice(0, -5)))
    .sort((a, b) => b.ts - a.ts);
}
function write(kind, id, obj) {
  const target = loc(kind, id),
    temp = target + '.' + crypto.randomBytes(12).toString('hex');
  fs.writeFileSync(temp, Buffer.isBuffer(obj) ? obj : JSON.stringify(obj), { flag: 'wx', mode: 0o600 });
  fs.renameSync(temp, target);
}
const save = (m) => {
  write('clips', m.hash, m);
  return m;
};
function proc(cmd, args, { signal, ms = 100000, cwd = home, env = {} } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Error('已停止'));
    const p = spawn(cmd, args, {
      cwd,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
      env: {
        HOME: H,
        LANG: 'en_US.UTF-8',
        TMPDIR: os.tmpdir(),
        PATH: runtime.bins.join(path.delimiter),
        PYTHONDONTWRITEBYTECODE: '1',
        PYTHONNOUSERSITE: '1',
        HF_HUB_OFFLINE: '1',
        ...env,
      },
    });
    let buf = '',
      reason = '',
      err = '',
      death;
    const stop = (why) => {
      if (reason) return;
      reason = why;
      try {
        if (p.pid) process.kill(-p.pid, 'SIGTERM');
      } catch {}
      death = setTimeout(() => {
        try {
          if (p.pid) process.kill(-p.pid, 'SIGKILL');
        } catch {}
      }, 1400);
    };
    const cancel = () => stop('已停止本机处理');
    signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(() => stop('本机处理超时，请减少片段后重试。'), ms);
    p.stdout.setEncoding('utf8');
    p.stderr.setEncoding('utf8');
    p.stdout.on('data', (x) => {
      buf += x;
      if (buf.length > 16000000) stop('结果太大，请分批操作');
    });
    p.stderr.on('data', (x) => {
      err = (err + x).slice(-3000);
    });
    p.once('error', () => stop('未找到本机工具'));
    p.once('close', (code) => {
      signal?.removeEventListener('abort', cancel);
      clearTimeout(timer);
      clearTimeout(death);
      if (reason) reject(Error(reason));
      else if (code !== 0) {
        reject(
          Error(
            /Metal device/.test(err)
              ? '无法调用本机 Metal。请从终端打开后重试。'
              : '本机处理没有完成，请检查素材和工具。',
          ),
        );
      } else resolve(buf);
    });
  });
}
function ingest(o) {
  const { name, store = '', seconds, thumb = '', data, audio } = o;
  check(
    typeof data === 'string' &&
      data.length < 135000000 &&
      /^data:(?:image\/(?:jpeg|png|webp|avif)|video\/(?:mp4|webm|quicktime)|audio\/(?:mp3|mpeg|x-m4a|m4a|mp4|aac|x-wav|wav|webm|ogg|flac|x-flac));base64,/.test(
        data,
      ),
    '文件格式或体积不支持',
  );
  const i = data.indexOf(','),
    prefix = data.slice(0, i + 1),
    raw = Buffer.from(data.slice(i + 1), 'base64');
  check(raw.length > 24 && raw.length <= 96 * 1024 * 1024);
  const kind = prefix.split(':')[1].split('/')[0],
    id = hash(raw),
    orig = loc('media', id);
  check(
    typeof thumb === 'string' &&
      thumb.length < 220000 &&
      (!thumb || /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(thumb)),
  );
  const credit = text(store, 40),
    filename = text(name, 512);
  float(seconds, 0, 601);
  const existing = exists(loc('clips', id)),
    m = existing
      ? read('clips', id)
      : {
          hash: id,
          kind,
          name: filename,
          credit,
          stores: [],
          prefix,
          thumb,
          bytes: raw.length,
          seconds,
          ts: Date.now(),
          note: '',
          tags: '',
          scenes: [],
          used: [],
          hearing: audio ? null : { audio: false },
        };
  if (credit && !m.stores.includes(credit) && m.stores.length < 60) m.stores.push(credit);
  if (!m.credit && credit) m.credit = credit;
  if (!exists(orig)) write('media', id, raw);
  return { entry: save(m), reused: existing };
}
async function hear(ids, speech, signal) {
  check(Array.isArray(ids) && ids.length <= 80);
  const items = [...new Set(ids)].map((id) => read('clips', id)),
    work = items.filter(
      (m) =>
        m.kind !== 'image' &&
        m.hearing?.audio !== false &&
        (!m.hearing || m.hearing.error || (speech && !['local', 'quiet'].includes(m.hearing.asr))),
    );
  if (!work.length) return { items, reused: items.length, seconds: 0 };
  check(rt, '声音分析需要 Python 3、NumPy、SciPy、FFmpeg 和 FFprobe。');
  const then = Date.now(),
    out = await proc(
      runtime.python,
      [
        '-B',
        path.join(__dirname, 'hearing.py'),
        speech ? 'speech' : 'beat',
        ...work.map((m) => loc('media', m.hash)),
      ],
      {
        env: runtime.mediaEnv,
        signal,
        ms: Math.min(900000, 110000 + work.reduce((s, m) => s + m.seconds * 1600, 0)),
      },
    );
  const info = out
    .split('\n')
    .filter((x) => x.startsWith('CUTRIFT_JSON '))
    .map((x) => JSON.parse(x.slice('CUTRIFT_JSON '.length)));
  check(info.length === work.length, '没有收到完整的声音分析');
  work.forEach((m, i) => {
    m.hearing = info[i];
    save(m);
  });
  return { items, seconds: (Date.now() - then) / 1000, reused: items.length - work.length };
}
function annotate(body) {
  check(Array.isArray(body.records) && body.records.length <= 80);
  const results = body.records.map((q) => {
    const m = read('clips', q.hash);
    if (q.tags !== undefined) m.tags = text(q.tags, 260);
    if (q.note !== undefined) m.note = text(q.note, 220);
    if (q.scenes !== undefined) {
      check(Array.isArray(q.scenes) && q.scenes.length <= 90);
      m.scenes = q.scenes.map((p) => ({ a: float(p.a, 0, m.seconds * 1000 + 5), line: text(p.line, 160) }));
    }
    if (q.corrections !== undefined) {
      const rows = m.hearing?.speech;
      check(rows && q.corrections.length === rows.length);
      rows.forEach((s, i) => {
        const line = text(q.corrections[i], 245);
        if (line !== s.line) {
          s.original ??= s.line;
          s.line = line;
          s.edited = true;
        }
      });
    }
    if (q.ranges !== undefined) {
      check(Array.isArray(q.ranges) && q.ranges.length <= 30);
      for (const r of q.ranges) {
        const a = float(r[0], 0, m.seconds + 0.1),
          b = float(r[1], a, m.kind === 'image' ? 181 : m.seconds + 0.12);
        const name = text(q.project, 55);
        if (!m.used.some((u) => u.name === name && u.a === a && u.b === b))
          m.used.push({ a, b, name, ts: Date.now() });
      }
      m.used = m.used.slice(-100);
    }
    return m;
  });
  results.forEach(save);
  return { items: results };
}
function catalog(body, signal) {
  init();
  const { act, id } = body;
  switch (act) {
    case 'list':
      return {
        entries: list('clips').map(({ thumb, hearing, ...m }) => ({
          ...m,
          speech: hearing?.speech?.map((v) => [v.a, v.line]) || [],
          asr: hearing?.asr || '',
          bpm: hearing?.bpm || null,
        })),
        blender: exists(blender),
        ears: !!rt,
      };
    case 'sheets':
      check(Array.isArray(body.ids) && body.ids.length <= 36);
      return { entries: body.ids.map((id) => read('clips', id)).map((m) => [m.hash, m.thumb]) };
    case 'details':
      return read('clips', id);
    case 'load': {
      const m = read('clips', id),
        b = fs.readFileSync(loc('media', id));
      check(hash(b) === id, '索引副本损坏，请移除该条目再导入原件');
      return { entry: m, data: m.prefix + b.toString('base64') };
    }
    case 'add':
      return ingest(body);
    case 'hear':
      return hear(body.ids, body.speech === true, signal);
    case 'mark':
      return annotate(body);
    case 'forget': {
      check(body.singleCopy === true);
      read('clips', id);
      fs.unlinkSync(loc('clips', id));
      if (exists(loc('media', id))) fs.unlinkSync(loc('media', id));
      return { ok: true };
    }
    default:
      throw Error('没有此素材操作');
  }
}
module.exports = {
  init,
  catalog,
  proc,
  check,
  key,
  text,
  float,
  blender,
  loc,
  list,
  write,
  read,
  exists,
  hash,
  rt,
  home,
};
