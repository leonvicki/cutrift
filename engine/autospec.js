'use strict';
// Versioned, inert editing data. Both ends enforce the same bounds before rendering or patching.
const AutoSpec = (() => {
  const host = typeof module === 'object' && module.exports,
    eye = host ? require('./sight.js') : Sight,
    pen = host ? require('./paintcode.js') : Ink,
    ok = eye.ok;
  const joins = ['cut', 'dissolve', 'slide', 'iris', 'diagonal', 'lift', 'shutters', 'flare'],
    looks = ['natural', 'warmth', 'dusk', 'cool', 'print'];
  const styles = ['plain', 'film', 'studio', 'tag', 'plate', 'ticket', 'serif', 'bubble', 'reply', 'big'],
    entries = ['none', 'pop', 'rise', 'track', 'ink'],
    motions = ['hold', 'push', 'pull'];
  const cp = (v) => JSON.parse(JSON.stringify(v)),
    num = (v, a, b) => {
      ok(Number.isSafeInteger(v), '需要整帧或整数参数');
      return Math.min(b, Math.max(a, v));
    };
  const txt = (s, n) => {
    ok(
      typeof s === 'string' && s.length <= n && !/[\u0000-\u0008\u000b-\u001f]/.test(s),
      '导演记录文字过长或包含控制字符',
    );
    return s.trim();
  };
  const hex = (v) => {
    ok(typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v), '色值应为 #RRGGBB');
    return v;
  };
  const opts = (v, L) => {
    ok(L.includes(v), '不支持此动效或构图');
    return v;
  };
  const list = (a, n) => {
    ok(Array.isArray(a) && a.length <= n, '层数超限');
    return a;
  };
  const position = (r) => ({ x: num(r.x, 0, 100), y: num(r.y, 0, 100) });
  function fxObject(b) {
    return pen.valid({
      kind: 'canvas',
      label: '',
      name: b.name,
      color: b.color,
      accent: b.accent,
      code: b.code,
      knobs: b.knobs,
    });
  }
  function check(raw, q) {
    const R = eye.input(q),
      N = R.seconds * 30,
      find = (id) => R.media.find((m) => m.id === id);
    const range = (x) => {
      const at = num(x.at, 0, N - 1),
        end = num(x.end, at + 1, N);
      ok(at < x.end && x.at < N, '动效或字幕时段不在片内');
      return { at, end };
    };
    const z = eye.report({ ...raw, cuts: list(raw.cuts, 14).map((c) => ({ ...c, line: '' })) }, R);
    ok(z.notes.length === R.media.length, '请检查是否已看全每份素材');
    ok(z.cuts.length, z.summary || '没有可用的镜头，请调整要求或素材');
    const all = z.cuts.map((cut, i) => {
      const a = raw.cuts[i],
        m = find(cut.id);
      delete cut.line;
      const r = {
        ...cut,
        zoom: num(a.zoom, 100, 230),
        join: opts(a.join, joins),
        joinFrames: num(a.joinFrames, 0, 21),
        look: opts(a.look, looks),
        strength: num(a.strength, 0, 100),
      };
      if (!i || r.join === 'cut') {
        r.join = 'cut';
        r.joinFrames = 0;
      } else r.joinFrames = Math.max(3, r.joinFrames);
      if (!m.ms) r.startMs = 0;
      if (
        !m.samples.includes(r.anchorMs) ||
        r.anchorMs < r.startMs ||
        r.anchorMs >= r.startMs + r.lengthMs
      ) {
        const valid = m.samples.filter((n) => n >= r.startMs && n < r.startMs + r.lengthMs);
        r.anchorMs = (valid.length ? valid : m.samples).reduce((a, b) =>
          Math.abs(b - r.anchorMs) < Math.abs(a - r.anchorMs) ? b : a,
        );
      }
      return r;
    });
    const rows = eye.allocate(R, { cuts: all });
    ok(rows.at(-1).at + rows.at(-1).length === N, '入选片段不足目标时长，未用停帧补齐。');
    const checkRows = new Map();
    for (const row of rows) {
      const prior = checkRows.get(row.id) || [];
      ok(
        !prior.some(
          (x) => row.still || (x.begin < row.begin + row.length && x.begin + x.length > row.begin),
        ),
        '主画面重复用了同一段原片。',
      );
      prior.push(row);
      checkRows.set(row.id, prior);
    }
    const captions = list(raw.captions, 24).map((c) => {
      const text = txt(c.text, 72).replaceAll('\\n', '\n');
      ok(text, '字幕内容为空');
      return {
        text,
        ...range(c),
        ...position(c),
        size: num(c.size, 32, 188),
        color: hex(c.color),
        style: opts(c.style, styles),
        entry: opts(c.entry, entries),
      };
    });
    if (R.credit)
      ok(
        captions.some(
          (x) => x.text.includes(R.credit) && x.end >= N - 12 && x.end - x.at >= Math.min(N, 27),
        ),
        '片尾需要清晰停留的署名。',
      );
    const insets = list(raw.insets, 10).map((x) => {
      const m = find(x.id);
      ok(m, '画中画引用了未知原片');
      let r = range(x),
        startMs = m.ms ? num(x.startMs, 0, m.ms - 1) : 0;
      const limit = m.ms ? Math.floor((m.ms + 0.999) * 0.03) - Math.round(startMs * 0.03) : N;
      ok(limit > 0, '叠加画面入点超出原片');
      r.end = Math.min(r.end, r.at + limit);
      return {
        id: m.id,
        startMs,
        ...r,
        ...position(x),
        w: num(x.w, 5, 120),
        h: num(x.h, 5, 120),
        focusX: num(x.focusX, 0, 100),
        focusY: num(x.focusY, 0, 100),
        outline: num(x.outline, 0, 30),
        mask: opts(x.mask, ['rect', 'round', 'circle']),
        motion: opts(x.motion, motions),
      };
    });
    const effects = list(raw.effects, 8).map((f) => {
      const a = {
        name: txt(f.name, 42),
        ...range(f),
        color: hex(f.color),
        accent: hex(f.accent),
        knobs: list(f.knobs, 6).map((k) => ({
          label: txt(k.label, 18),
          min: k.min,
          max: k.max,
          value: k.value,
        })),
        code: txt(f.code, 5800),
      };
      fxObject(a);
      return a;
    });
    const snd = raw.soundDesign,
      extra = snd
        ? {
            soundDesign: {
              enabled: snd.enabled === true,
              gain: num(snd.gain, 15, 100),
              fadeFrames: num(snd.fadeFrames, 4, Math.min(90, N - 1)),
            },
          }
        : {};
    if (raw.listening !== undefined) {
      const ids = new Set(),
        expected = R.media.filter((m) => m.ms).length + Number(!!snd?.enabled);
      extra.listening = list(raw.listening, 25).map((row) => {
        const m = find(row.id),
          score = row.id === 'Mix' && snd?.enabled;
        ok((score || m?.ms) && !ids.has(row.id), '原片听辨编号不全');
        ids.add(row.id);
        return {
          id: row.id,
          atMs: num(row.atMs, 0, score ? 30000 : m.ms + 300),
          heard: txt(row.heard, 360),
          movement: txt(row.movement, 360),
          choice: txt(row.choice, 360),
        };
      });
      ok(ids.size === expected, '必须逐条交代声音和选镜依据。');
    }
    return {
      ...extra,
      title: z.title,
      summary: z.summary,
      omitted: z.omitted,
      notes: z.notes,
      cuts: all,
      intent: txt(raw.intent, 460),
      accent: hex(raw.accent),
      paper: hex(raw.paper),
      ink: hex(raw.ink),
      captions,
      insets,
      effects,
    };
  }
  function proposal(a, r) {
    const rows = eye.allocate(r, a);
    return {
      title: a.title,
      summary: a.summary,
      omitted: a.omitted,
      notes: a.notes,
      cuts: a.cuts.map((c, i) => {
        const x = rows[i];
        return {
          ...c,
          line: a.captions
            .filter((b) => b.at >= x.at && b.at < x.at + x.length)
            .map((b) => b.text)
            .join(' · ')
            .slice(0, 32),
        };
      }),
    };
  }
  function assess(v, N) {
    const extra = {};
    if (v.sync !== undefined) {
      extra.sync = list(v.sync, 8).map((x) => ({
        frame: num(x.frame, 0, N - 1),
        visible: txt(x.visible, 320),
        audible: txt(x.audible, 320),
      }));
      ok(
        [0, 1, 2].every((b) => extra.sync.some((x) => Math.floor((3 * x.frame) / N) === b)),
        '复核需要覆盖开场、中段和结尾。',
      );
      extra.mixVerdict = txt(v.mixVerdict, 520);
    }
    return {
      ...extra,
      verdict: opts(v.verdict, ['approve', 'revise', 'hold']),
      finding: txt(v.finding, 850),
      keep: txt(v.keep, 480),
      changes: txt(v.changes, 620),
      watch: list(v.watch, 14).map((k) => num(k, 0, N - 1)),
    };
  }
  const props = {
    mix: 'gain fadeFrames',
    cut: 'startMs lengthMs anchorMs id x y layout motion zoom join joinFrames look strength',
    caption: 'at end text x y size color style entry remove',
    inset: 'id startMs at end x y w h focusX focusY outline mask motion remove',
    fx: 'at end color accent code p1 p2 p3 remove',
    palette: 'accent paper ink',
  };
  const groups = { cut: 'cuts', caption: 'captions', inset: 'insets', fx: 'effects' };
  function revise(before, v, req) {
    const a = cp(before),
      omit = new Set(),
      delta = [];
    for (let edit of list(v.edits, 52)) {
      const id = txt(edit.target, 28),
        match = id.match(/^(cut|caption|inset|fx)([1-9]\d?)$/);
      const g = id === 'mix' ? 'mix' : id === 'palette' ? 'palette' : match?.[1],
        k = edit.key;
      ok(g && Object.hasOwn(props, g) && props[g].split(' ').includes(k), '这个返工字段不能修改');
      const dest =
        g === 'mix'
          ? a.soundDesign?.enabled
            ? a.soundDesign
            : null
          : g === 'palette'
            ? a
            : a[groups[g]][Number(match[2]) - 1];
      ok(dest, '返工引用了未知图层');
      const raw = txt(edit.value, 5800);
      if (k === 'remove') {
        ok(raw === 'true', '删除指令应为 true');
        omit.add(dest);
      } else if (/^p[1-3]$/.test(k)) {
        const knob = dest.knobs[+k[1] - 1];
        ok(knob && raw && Number.isFinite(+raw));
        knob.value = +raw;
      } else {
        ok(Object.hasOwn(dest, k));
        if (typeof dest[k] === 'number') ok(raw && Number.isFinite(+raw));
        dest[k] = typeof dest[k] === 'number' ? +raw : raw;
      }
      delta.push({ target: id, key: k, value: raw });
    }
    for (let key of ['captions', 'insets', 'effects'])
      a[key] = a[key].filter((x) => !omit.has(x)).concat(list(v[key], 8));
    const fixed = check(a, req);
    ok(JSON.stringify(before) !== JSON.stringify(fixed), '返工方案没有实际改动');
    return { fixed, delta };
  }
  return { check, proposal, assess, fxObject, revise, joins, looks, entries, styles };
})();
if (typeof module === 'object' && module.exports) module.exports = AutoSpec;
