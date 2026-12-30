'use strict';
const Cut = (() => {
  const Ink =
    typeof module === 'object' && module.exports
      ? require('../engine/paintcode.js')
      : globalThis.CutriftInk;
  const Sight =
    typeof module === 'object' && module.exports ? require('../engine/sight.js') : globalThis.CutriftSight;
  const AutoSpec =
    typeof module === 'object' && module.exports
      ? require('../engine/autospec.js')
      : globalThis.CutriftAutoSpec;
  const FPS = 30,
    MAX = 5400,
    LIMIT = 240;
  const tNames = { video: '画面', audio: '声音', text: '文字' },
    kinds = {
      effect: 'text',
      scene: 'video',
      graphics: 'text',
      text: 'text',
      media: 'video',
      audio: 'audio',
    };
  const letters = { text: 'T', audio: 'A', video: 'V' },
    keys = ['ask', 'reply', 'tension', 'answer', 'dual', 'title'],
    names = ['开口', '追问', '悬念', '回答', '双画面', '片尾卡'];
  const labels = {
    store: '署名',
    title: '片尾标题',
    chapter: '章节',
    date: '日期',
    content: '核心信息',
    note: '补充说明',
    invite: '邀请语',
    ask: '开场',
    reply: '追问',
    tension: '悬念',
    answer: '回答',
    dual: '双画面',
    accent: '主题色',
    paper: '纸张',
    ink: '文字色',
  };
  const caps = [24, 20, 12, 28, 34, 38, 34, 19, 16, 18, 13, 16, 7, 7, 7],
    fields = Object.keys(labels),
    colors = fields.slice(12),
    layout = [[0], [1], [2], [3], [0, 3], [1, 3]],
    cuts = [0, 92, 175, 241, 341, 441, 600];
  const step = (n, a, b) => Math.max(a, Math.min(b, n)),
    cp = (d) => JSON.parse(JSON.stringify(d)),
    ok = (v, s = '操作参数无效') => {
      if (!v) throw Error(s);
      return v;
    };
  const uid = (prefix) => prefix + Math.random().toString(36).slice(2, 11),
    end = (c) => c.at + c.len,
    sec = (f) => +(f / FPS).toFixed(3),
    fnum = (x) => Math.round(num(x) * FPS);
  function num(v) {
    ok(
      (typeof v === 'number' || (typeof v === 'string' && /^-?(?:\d+\.?\d*|\.\d+)$/.test(v.trim()))) &&
        Number.isFinite(+v),
      '需要填写有效数字',
    );
    return +v;
  }
  function bool(v) {
    ok(['true', 'false', true, false].includes(v), '开关需要明确开启或关闭');
    return v === 'true' || v === true;
  }
  const idOk = (x) =>
    typeof x === 'string' &&
    /^[A-Za-z][A-Za-z0-9_-]{0,30}$/.test(x) &&
    !Object.hasOwn(Object.prototype, x) &&
    x !== 'prototype';
  const finite = (v, low, high) => Number.isFinite(v) && v >= low && v <= high,
    fr = (v, min = 0) => Number.isSafeInteger(v) && finite(v, min, MAX);
  const txt = (v, l = 100) => typeof v === 'string' && v.length <= l && !/[\x00-\x08\x0B-\x1F]/.test(v);
  const hex = (x) => typeof x === 'string' && /^#[0-9A-Fa-f]{6}$/.test(x);
  function track(type, id, name, clips = []) {
    return { type, id, name, muted: false, locked: false, clips };
  }
  const all = (d) => d.tracks.flatMap((t) => t.clips);
  const lane = (d, c) => d.tracks.find((t) => t.clips.includes(c)),
    get = (d, id) => all(d).find((c) => c.id === id);
  const by = (d, id) => d.tracks.find((t) => t.id === id),
    media = (d, id) => d.lib.find((m) => m.id === id);
  const group = (d, c) => (c?.group ? all(d).filter((x) => x.group === c.group) : c ? [c] : []);
  const sort = (t) => t.clips.sort((a, b) => a.at - b.at);
  const active = (c, f) => c.at <= f && f < end(c);
  const source = (d, cell) => cell.src || d.slots[cell.slot],
    srcs = (d, c) => (c.cells ? c.cells.map((cell) => source(d, cell)) : c.src ? [c.src] : []);
  const total = (d) => Math.max(1, ...all(d).map(end)),
    visual = (d) =>
      Math.max(0, ...d.tracks.filter((t) => t.type !== 'audio').flatMap((t) => t.clips.map(end)));
  const can = (d, c) => {
    ok(c, '找不到这个片段');
    const t = lane(d, c);
    ok(t && !t.locked, (t?.name || '轨道') + ' 已锁定，请先解锁');
    return t;
  };
  const collision = (t, c, skip = []) =>
    t.clips.find((x) => x !== c && !skip.includes(x) && c.at < end(x) && end(c) > x.at);
  function fresh(k, p, lib) {
    const slots = lib
      .filter((a) => a.kind !== 'audio')
      .slice(0, 4)
      .map((m) => m.id);
    let video = [],
      graphics = [];
    for (let j = 0; j < 6; j++) {
      const core = {
        at: cuts[j],
        len: cuts[j + 1] - cuts[j],
        shot: j,
        group: 'link' + (j + 1),
        phase: 0,
        span: cuts[j + 1] - cuts[j],
        opacity: 100,
        fadeIn: 0,
        fadeOut: 0,
      };
      video.push({
        ...core,
        id: 'v' + (j + 1),
        role: 'scene',
        transition: j ? 'paper' : 'cut',
        cells: layout[j].map((slot, i) => ({
          slot,
          src: '',
          scale: 1,
          dx: 0,
          dy: 0,
          rate: 1,
          offset: k === 'A' ? (j === 0 ? 0.55 : j === 2 ? 0.23 : j === 4 && i === 0 ? 1.1 : 0) : 0,
        })),
      });
      graphics.push({ ...core, id: 'g' + (j + 1), role: 'graphics', x: 50, y: 50, zoom: 1 });
    }
    const score = { ...audioClip('score', 0, 600, 100), id: 'music', follow: true, loop: true };
    return {
      schema: 'cutrift.timeline/1',
      origin: k,
      p: { ...p },
      slots,
      lib: cp(lib),
      tracks: [
        track('text', 'T2', '自由字幕'),
        track('text', 'T1', '模板字', graphics),
        track('video', 'V2', '叠加画面'),
        track('video', 'V1', '主画面', video),
        track('audio', 'A1', '配乐', [score]),
      ],
    };
  }
  function soundOK(a) {
    return a && (a.kind === 'audio' || (a.kind === 'video' && a.audio === true));
  }
  function base(role, at, len) {
    return { id: uid('c'), role, at, len, opacity: 100, fadeIn: 0, fadeOut: 0, phase: 0, span: len };
  }
  const spatial = (x, y) => ({ x, y, angle: 0, pan: false, x2: x, y2: y });
  function mediaClip(src, at, len, x = 50, y = 50, w = 100, h = 100) {
    return {
      ...base('media', at, len),
      ...spatial(x, y),
      src,
      offset: 0,
      rate: 1,
      w,
      h,
      fit: 'cover',
      mask: 'rect',
      outline: 0,
      scale: 1,
      dx: 0,
      dy: 0,
    };
  }
  function textClip(text, at, len, x = 50, y = 78) {
    return {
      ...base('text', at, len),
      ...spatial(x, y),
      text,
      size: 72,
      color: '#FFFFFF',
      style: 'plate',
      animation: 'rise',
    };
  }
  function audioClip(src, at, len, volume = 100) {
    return {
      id: uid('a'),
      role: 'audio',
      at,
      len,
      src,
      volume,
      offset: 0,
      fadeIn: 0,
      fadeOut: 0,
      follow: false,
      loop: false,
    };
  }
  function smart(c, a) {
    return c.adapt ?? a?.ref === 'score';
  }
  function fitFrames(c, a) {
    if (!a || !smart(c, a)) return 0;
    const n = c.follow ? (!c.offset ? c.len : 0) : c.holdFit || 0;
    if (
      !fr(n, 1) ||
      n === Math.round(a.frames) ||
      a.frames < 30 ||
      a.frames > 1800 ||
      n < a.frames * 0.75 ||
      n > a.frames * 1.35
    )
      return 0;
    return n;
  }
  function pinFit(d, c) {
    if (c.role !== 'audio' || !c.follow) return;
    const n = fitFrames(c, media(d, c.src));
    if (n) c.holdFit = n;
    else delete c.holdFit;
  }
  function sync(d) {
    if (d.reel) {
      const last = Math.max(
        0,
        ...d.tracks.filter((t) => t.type === 'video').flatMap((t) => t.clips.map(end)),
      );
      for (const a of all(d))
        if (a.tail && a.role === 'text' && last > 0) {
          const dest = Math.max(0, last - a.len);
          if (dest !== a.at) can(d, a);
          a.at = dest;
          if (a.len > last) {
            can(d, a);
            setLen(a, last);
          }
        }
    }
    const L = visual(d);
    for (let t of d.tracks) {
      for (let c of t.clips)
        if (c.role === 'audio' && c.follow && L > 0) {
          if (t.locked && c.len !== L) throw Error(t.name + ' 已锁定，不能随画面调整长度');
          c.at = 0;
          c.len = L;
          c.fadeIn = Math.min(c.fadeIn, c.len);
          c.fadeOut = Math.min(c.fadeOut, c.len);
        }
      sort(t);
    }
    return d;
  }
  function validateTrace(o, req) {
    const n = req.seconds * 30,
      why = '导演记录不完整，请打开另存的原工程',
      list = o.versions;
    ok(
      o.v === 1 &&
        typeof o.id === 'string' &&
        /^[a-z0-9-]{18,44}$/.test(o.id) &&
        Array.isArray(list) &&
        list.length > 0 &&
        list.length <= 3,
      why,
    );
    ok(o.mix === undefined || ['off', 'fit', 'straight'].includes(o.mix), why);
    ok(
      Number.isInteger(o.chosen) && o.chosen >= 0 && o.chosen < list.length && finite(o.elapsedMs, 0, 1e10),
      why,
    );
    ok(
      Array.isArray(o.calls) &&
        o.calls.length === list.length + 1 &&
        o.calls.every(
          (c, i) => c?.stage === ['compose', 'revise', 'verify', 'final'][i] && finite(c.ms, 0, 1e9),
        ),
      why,
    );
    for (const u of [o.usage, ...o.calls.map((c) => c.usage).filter(Boolean)])
      ok(
        u && finite(u.input, 0, 1e10) && finite(u.output, 0, 1e10) && finite(u.cached ?? 0, 0, u.input),
        why,
      );
    for (let i = 0; i < list.length; i++) {
      const v = list[i],
        s = v?.scan,
        p = v?.plan;
      ok(
        s &&
          s.count === n &&
          finite(s.duration, req.seconds - 0.05, req.seconds + 0.05) &&
          typeof s.hash === 'string' &&
          /^[0-9a-f]{64}$/.test(s.hash),
        why,
      );
      ok(
        Array.isArray(s.frames) &&
          s.frames.length >= 4 &&
          s.frames.length <= 60 &&
          s.frames[0] === 0 &&
          s.frames.at(-1) === n - 1 &&
          s.frames.every((f, j) => Number.isInteger(f) && (!j || f > s.frames[j - 1])),
        why,
      );
      ok(
        s.audio &&
          finite(s.audio.peakDb, -1000, 100) &&
          finite(s.audio.last50msDb, -1000, 100) &&
          Array.isArray(s.warnings) &&
          s.warnings.every((z) => txt(z, 900)),
        why,
      );
      ok(
        v.render?.frames === n &&
          finite(v.render?.encodeMs, 0, 1e9) &&
          finite(v.render?.ms, 0, 1e9) &&
          p &&
          ['cuts', 'captions', 'effects', 'insets'].every((k) => Array.isArray(p[k])),
        why,
      );
      ok(
        typeof AutoSpec !== 'undefined' &&
          v.review &&
          AutoSpec.assess(v.review, n).verdict === v.review.verdict,
        why,
      );
      if (i < list.length - 1) ok(v.review.verdict === 'revise', why);
    }
    ok(list[o.chosen].review.verdict === o.status, why);
  }
  function valid(d) {
    ok(
      d &&
        d.schema === 'cutrift.timeline/1' &&
        Array.isArray(d.tracks) &&
        d.tracks.length <= 24 &&
        d.tracks.length &&
        d.p &&
        ['A', 'B', 'M', 'C'].includes(d.origin),
      '不支持此工程版本或轨道数量超限',
    );
    ok(
      Array.isArray(d.lib) &&
        d.lib.length <= 80 &&
        Array.isArray(d.slots) &&
        (d.slots.length === 4 || (!d.slots.length && !all(d).some((c) => c.role === 'scene'))),
      '素材库结构错误',
    );
    const unique = new Set(),
      reg = (x) => {
        ok(idOk(x) && !unique.has(x), '工程标识重复或错误');
        unique.add(x);
      };
    fields.forEach((k, i) =>
      ok(
        colors.includes(k) ? hex(d.p[k]) : txt(d.p[k], caps[i]),
        '请检查' + labels[k] + '，最多 ' + caps[i] + ' 个字符',
      ),
    );
    for (let a of d.lib) {
      reg(a.id);
      ok(
        ['image', 'video', 'audio'].includes(a.kind) && txt(a.name, 512) && finite(a.frames, 0, 10000000),
        '不支持的素材',
      );
      if (a.visualNote !== undefined) ok(txt(a.visualNote, 90), '素材描述过长');
      if (a.ref) ok(/^(?:M[0-3]|r0[1-6]|score)$/.test(a.ref), '无效示例素材');
    }
    const picture = (id) => ok(['video', 'image'].includes(media(d, id)?.kind), '找不到画面素材');
    d.slots.forEach(picture);
    if (d.reel) {
      const r = d.reel;
      ok(
        r.version === 1 &&
          typeof Sight !== 'undefined' &&
          Array.isArray(r.mapping) &&
          r.mapping.length <= 24 &&
          r.proposal,
        '无效的选镜记录',
      );
      const info = Sight.input(r.input);
      const plan = Sight.report(r.proposal, info);
      Sight.allocate(info, plan);
      if (r.director) validateTrace(r.director, info);
      ok(r.reused === undefined || typeof r.reused === 'boolean', '复用记录错误');
      for (let k of ['openMs', 'exportMs'])
        if (r[k] !== undefined) ok(finite(r[k], 0, 3e7), '耗时记录错误');
      ok(
        r.mapping.length === info.media.length &&
          r.mapping.every((m, j) => m.id === info.media[j].id && idOk(m.key) && txt(m.name, 512)),
        '选镜来源无效',
      );
      ok(
        [r.sampleMs, r.modelMs, r.count, r.checked].every((x) => finite(x, 0, 3e7)) &&
          (!r.usage ||
            [r.usage.input, r.usage.output, r.usage.cached ?? 0].every((x) => finite(x, 0, 1e9))),
        '选镜用量无效',
      );
    }
    const groups = new Map();
    let count = 0;
    const checkCrop = (k) =>
      ok(
        finite(k.offset, 0, 86400) &&
          finite(k.scale, 1, 4) &&
          finite(k.dx, -0.5, 0.5) &&
          finite(k.dy, -0.5, 0.5) &&
          finite(k.rate, 0.25, 4),
        '请检查媒体入点、缩放和速度',
      );
    for (let t of d.tracks) {
      reg(t.id);
      ok(
        Object.hasOwn(tNames, t.type) &&
          typeof t.locked === 'boolean' &&
          typeof t.muted === 'boolean' &&
          txt(t.name, 28) &&
          Array.isArray(t.clips),
        '轨道格式无效',
      );
      let last = 0;
      for (let c of t.clips) {
        reg(c.id);
        ok(++count <= LIMIT, '片段总数不能超过 ' + LIMIT);
        ok(Object.hasOwn(kinds, c.role) && t.type === kinds[c.role], '请拖到同类轨道');
        ok(fr(c.at) && fr(c.len, 1) && end(c) <= MAX, '片段须在 0 至 180 秒内，至少保留一帧');
        ok(c.at >= last, t.name + ' 有相撞的片段。请留出空位或换一条轨道');
        last = end(c);
        for (let k of ['fadeIn', 'fadeOut']) ok(fr(c[k]) && c[k] <= c.len, '淡入淡出不能长于片段');
        if (c.tail !== undefined)
          ok(
            c.role === 'text' && typeof c.tail === 'boolean' && !c.group,
            '跟随片尾的落款不能再与镜头联动',
          );
        if (c.group) {
          ok(idOk(c.group) && ['scene', 'graphics', 'media', 'text'].includes(c.role), '无效的联动组');
          if (!groups.has(c.group)) groups.set(c.group, []);
          groups.get(c.group).push(c);
        }
        if (c.role === 'audio') {
          const a = media(d, c.src);
          ok(soundOK(a), '没有可用的声音轨道');
          ok(
            finite(c.volume, 0, 200) &&
              finite(c.offset, 0, 86400) &&
              typeof c.loop === 'boolean' &&
              typeof c.follow === 'boolean' &&
              (c.adapt === undefined || typeof c.adapt === 'boolean') &&
              (c.holdFit === undefined || fr(c.holdFit, 1)) &&
              c.offset * 30 < (fitFrames(c, a) || a.frames) + 0.02,
            '请检查音量和音频入点',
          );
          continue;
        }
        ok(
          finite(c.opacity, 0, 100) &&
            Number.isSafeInteger(c.phase) &&
            c.phase >= 0 &&
            c.phase <= MAX * 2 &&
            Number.isSafeInteger(c.span) &&
            c.span >= 1 &&
            c.span <= MAX * 3,
          '请检查画面长度与透明度',
        );
        if (c.role === 'scene' || c.role === 'graphics') {
          ok(Number.isInteger(c.shot) && finite(c.shot, 0, 5), '模板镜头编号不正确');
          if (c.role === 'scene') {
            ok(
              Array.isArray(c.cells) &&
                c.cells.length === layout[c.shot].length &&
                ['cut', 'fade', 'paper'].includes(c.transition),
              '模板位置或转场无效',
            );
            c.cells.forEach((s, i) => {
              ok(s.slot === layout[c.shot][i], '模板位置不正确');
              picture(source(d, s));
              checkCrop(s);
            });
          } else ok(finite(c.x, 0, 100) && finite(c.y, 0, 100) && finite(c.zoom, 0.2, 3), '动效字位置无效');
        } else {
          for (let k of ['x', 'y', 'x2', 'y2']) ok(finite(c[k], 0, 100), '画面位置须在 0 到 100 之间');
          ok(typeof c.pan === 'boolean' && finite(c.angle, -180, 180), '位置或角度无效');
          if (c.role === 'effect') {
            Ink.valid(c.fx);
            ok(finite(c.w, 1, 100) && finite(c.h, 1, 100), '请检查动效选区');
            if (c.fx.kind === 'blender') {
              const a = c.bake;
              picture(c.src);
              ok(
                a &&
                  Number.isInteger(a.n) &&
                  a.n >= 2 &&
                  a.n <= 36 &&
                  a.cols === Math.min(a.n, 6) &&
                  a.edge === 384 &&
                  /^[a-f0-9]{64}$/.test(a.id),
                '三维缓存信息错误',
              );
            } else ok(!c.src, '绘图层不引用媒体');
          } else if (c.role === 'text')
            ok(
              txt(c.text, 100) &&
                finite(c.size, 24, 220) &&
                hex(c.color) &&
                [
                  'plain',
                  'plate',
                  'tag',
                  'ticket',
                  'film',
                  'studio',
                  'serif',
                  'bubble',
                  'reply',
                  'big',
                ].includes(c.style) &&
                ['none', 'rise', 'pop', 'track', 'ink'].includes(c.animation),
              '检查字幕样式，文字最多 100 字',
            );
          else {
            picture(c.src);
            checkCrop(c);
            ok(
              (c.transition === undefined ||
                ['cut', 'dissolve', 'slide', 'iris', 'diagonal', 'lift', 'shutters', 'flare'].includes(
                  c.transition,
                )) &&
                (c.joinFrames === undefined ||
                  (Number.isInteger(c.joinFrames) && finite(c.joinFrames, 0, 21))),
              '画面转场参数无效',
            );
            ok(
              (c.look === undefined || ['natural', 'warmth', 'dusk', 'cool', 'print'].includes(c.look)) &&
                (c.strength === undefined || finite(c.strength, 0, 100)),
              '影调参数无效',
            );
            ok(c.motion === undefined || ['hold', 'push', 'pull'].includes(c.motion), '请检查运镜方式');
            ok(
              finite(c.w, 5, 200) &&
                finite(c.h, 5, 200) &&
                finite(c.outline, 0, 30) &&
                ['cover', 'contain', 'frame'].includes(c.fit) &&
                ['rect', 'round', 'circle'].includes(c.mask),
              '画面尺寸、描边或形状无效',
            );
          }
        }
      }
    }
    for (let a of groups.values())
      ok(
        a.length === 2 &&
          a[0].at === a[1].at &&
          a[0].len === a[1].len &&
          ['graphics,scene', 'media,text'].includes(
            a
              .map((x) => x.role)
              .sort()
              .join(','),
          ),
        '联动镜头和动效字不对齐，请解除联动后单独处理',
      );
    return d;
  }
  function addTrack(d, type, name) {
    ok(Object.hasOwn(tNames, type), '轨道种类无效');
    ok(d.tracks.length < 24, '最多支持 24 条轨道');
    let n = 1;
    while (by(d, letters[type] + n)) n++;
    const t = track(type, letters[type] + n, (name || tNames[type] + n).slice(0, 28));
    let j = d.tracks.findIndex((t) => t.type === type);
    if (j < 0)
      j =
        type === 'audio'
          ? d.tracks.length
          : type === 'text'
            ? 0
            : d.tracks.filter((t) => t.type === 'text').length;
    d.tracks.splice(j, 0, t);
    return t;
  }
  function put(d, clip, tgt = 'auto') {
    const type = kinds[clip.role],
      auto = tgt === 'auto' || !tgt;
    let t = auto
      ? d.tracks.find((t) => t.type === type && !t.locked && !t.muted && !collision(t, clip))
      : by(d, tgt);
    if (auto && !t) t = addTrack(d, type);
    ok(t && t.type === type && !t.locked, '请选择一条未锁定的' + tNames[type] + '轨道');
    ok(!collision(t, clip), t.name + ' 这个时间已有片段，请换轨道或换时间');
    t.clips.push(clip);
    sort(t);
    return clip;
  }
  function freeSound(c) {
    if (c.role === 'audio') c.follow = false;
  }
  function setLen(c, n, stretch = true) {
    ok(fr(n, 1), '时长至少为一帧');
    freeSound(c);
    c.len = n;
    c.fadeIn = Math.min(c.fadeIn, n);
    c.fadeOut = Math.min(c.fadeOut, n);
    if (stretch && c.role !== 'audio') c.span = c.phase + n;
  }
  function shift(d, groupClips, after, delta) {
    const lanes = new Set(groupClips.map((c) => lane(d, c)));
    const adjust = new Set();
    for (let t of lanes)
      for (let other of t.clips)
        if (other.at >= after && !groupClips.includes(other)) for (let j of group(d, other)) adjust.add(j);
    for (let a of adjust) {
      can(d, a);
      pinFit(d, a);
      a.at += delta;
      freeSound(a);
    }
  }
  function duration(d, c, len, ripple = true) {
    can(d, c);
    const g = group(d, c);
    if (ripple) shift(d, g, end(c), len - c.len);
    for (const a of g) {
      can(d, a);
      pinFit(d, a);
      setLen(a, len);
    }
  }
  function advance(a, df) {
    if (a.role === 'audio') {
      a.offset += df / FPS;
      if (a.offset < -0.00001) throw Error('源音频已到开头');
      a.offset = Math.max(0, a.offset);
    } else {
      a.phase = Math.max(0, a.phase + df);
      const items = a.cells || (a.role === 'media' ? [a] : []);
      for (let k of items) k.offset = Math.max(0, k.offset + (df / FPS) * k.rate);
    }
  }
  function trim(d, c, at) {
    if (c.tail) delete c.tail;
    for (let a of group(d, c)) {
      can(d, a);
      const prev = end(a),
        df = at - a.at;
      ok(at >= 0 && at < prev, '请至少保留一帧');
      pinFit(d, a);
      advance(a, df);
      a.at = at;
      setLen(a, prev - at, false);
    }
  }
  function split(d, c, f) {
    can(d, c);
    ok(f > c.at && f < end(c), '请把播放头移到选中片段的内部');
    const g = group(d, c),
      link = g.length === 2 ? uid('l') : null;
    let first;
    for (const a of g) {
      pinFit(d, a);
      const t = can(d, a),
        z = cp(a),
        e = end(a);
      if (a.tail) delete a.tail;
      z.id = uid('s');
      advance(z, f - a.at);
      z.at = f;
      setLen(z, e - f, false);
      setLen(a, f - a.at, false);
      z.fadeIn = 0;
      a.fadeOut = 0;
      if (link) z.group = link;
      if (z.role === 'scene' || z.role === 'media') z.transition = 'cut';
      t.clips.push(z);
      sort(t);
      if (a === c) first = z;
    }
    return first;
  }
  function unlink(d, c) {
    ok(c?.group, '这个片段没有联动');
    for (let a of group(d, c)) {
      can(d, a);
      delete a.group;
    }
  }
  function relink(d, c) {
    ok(
      !c.group && !c.tail && ['scene', 'graphics', 'media', 'text'].includes(c.role),
      '请选择未联动的片段',
    );
    if (['media', 'text'].includes(c.role)) {
      const candidates = all(d).filter(
        (o) =>
          !o.group &&
          !o.tail &&
          o.role === (c.role === 'media' ? 'text' : 'media') &&
          o.at === c.at &&
          o.len === c.len,
      );
      ok(candidates.length === 1, '请对齐一段画面和一段字幕，保持开始时间、时长一致');
      can(d, c);
      can(d, candidates[0]);
      c.group = candidates[0].group = uid('l');
      return;
    }
    const a = all(d).find(
      (o) =>
        !o.group &&
        o.role === (c.role === 'scene' ? 'graphics' : 'scene') &&
        o.shot === c.shot &&
        o.at === c.at &&
        o.len === c.len,
    );
    ok(a, '请将同镜头的动效字和画面对齐，保证起点、时长相同');
    can(d, c);
    can(d, a);
    c.group = a.group = uid('l');
  }
  function move(d, c, at, to) {
    const t = can(d, c),
      dest = to ? by(d, to) : t,
      g = group(d, c);
    ok(dest && dest.type === t.type && !dest.locked, '请拖到同类、未锁定的轨道');
    if (c.tail) delete c.tail;
    let delta = at - c.at;
    for (let a of g) {
      can(d, a);
      pinFit(d, a);
      a.at += delta;
      freeSound(a);
    }
    if (dest !== t) {
      t.clips = t.clips.filter((x) => x !== c);
      dest.clips.push(c);
    }
  }
  function remove(d, c, ripple = true) {
    const g = group(d, c);
    can(d, c);
    if (ripple) shift(d, g, end(c), -c.len);
    for (let a of g) {
      let t = can(d, a);
      t.clips = t.clips.filter((x) => x !== a);
    }
  }
  function duplicate(d, c) {
    can(d, c);
    let g = group(d, c),
      link = uid('l'),
      created;
    shift(d, g, end(c), c.len);
    for (let a of g) {
      pinFit(d, a);
      let t = can(d, a),
        z = cp(a);
      freeSound(z);
      if (a.tail) delete a.tail;
      z.id = uid('c');
      z.at = end(a);
      if (a.group) z.group = link;
      t.clips.push(z);
      sort(t);
      if (a === c) created = z;
    }
    return created;
  }
  function before(d, c, id) {
    const t = can(d, c);
    if (c.id === id) return;
    const rest = t.clips.filter((a) => a !== c);
    let i = id === 'end' ? rest.length : rest.findIndex((a) => a.id === id);
    ok(i >= 0, '请选择同轨的目标片段');
    rest.splice(i, 0, c);
    let at = t.clips[0].at;
    for (let item of rest) {
      for (let a of group(d, item)) {
        can(d, a);
        a.at = at;
        freeSound(a);
      }
      at += item.len;
    }
    t.clips = rest;
  }
  function replace(d, c, slot, src) {
    can(d, c);
    const m = media(d, src);
    if (c.role === 'audio') {
      ok(soundOK(m), '素材没有可用的音频');
      c.src = src;
      c.offset = 0;
      delete c.holdFit;
      return;
    }
    ok(m && m.kind !== 'audio', '找不到画面素材');
    const cell = c.cells ? c.cells[slot] : c.role === 'media' ? c : null;
    ok(cell, '请选择对应的画面位置');
    Object.assign(cell, { src, offset: 0, dx: 0, dy: 0, scale: 1, rate: 1 });
  }
  function rename(d, c) {
    if (!c) return '';
    if (c.role === 'effect') return c.fx.name;
    if (c.role === 'scene') return names[c.shot];
    if (c.role === 'graphics') return d.p[keys[c.shot]] || names[c.shot];
    if (c.role === 'text') return c.text;
    return media(d, c.src)?.name || '素材';
  }
  function snapshot(d, f, selection) {
    const tracks = d.tracks.map((t) => ({
      id: t.id,
      type: t.type,
      muted: t.muted,
      locked: t.locked,
      clips: t.clips.map((c) => {
        let r = { id: c.id, role: c.role, at: sec(c.at), len: sec(c.len) };
        if (c.group) r.group = c.group;
        if (c.role === 'effect') r.effect = { kind: c.fx.kind, name: c.fx.name };
        if (Number.isInteger(c.shot)) r.field = keys[c.shot];
        if (c.src || c.cells) r.media = srcs(d, c);
        for (let k of [
          'transition',
          'joinFrames',
          'look',
          'strength',
          'text',
          'x',
          'y',
          'w',
          'h',
          'angle',
          'volume',
          'offset',
          'size',
          'style',
          'color',
          'mask',
          'fit',
          'opacity',
          'follow',
        ])
          if (c[k] !== undefined) r[k] = c[k];
        if (c.fadeIn) r.fadeIn = sec(c.fadeIn);
        if (c.fadeOut) r.fadeOut = sec(c.fadeOut);
        return r;
      }),
    }));
    return {
      seconds: sec(total(d)),
      playhead: sec(f),
      p: Object.fromEntries(fields.map((k) => [k, d.p[k]])),
      selection: selection ? [selection] : [],
      tracks,
      media: d.lib
        .filter((m) => !m.ref?.startsWith('M'))
        .map((m) => ({
          id: m.id,
          type: m.kind,
          ...(m.visualNote ? { visualNote: m.visualNote } : {}),
          slot: d.slots.indexOf(m.id) + 1,
          seconds: sec(m.frames),
        })),
    };
  }
  function op(d, o, last) {
    let { target, key: k, value: v } = o;
    if (target === 'last') target = last;
    let c = get(d, target),
      t = by(d, target),
      log,
      focus;
    const clip = () => can(d, c),
      nm = () => rename(d, c).slice(0, 16),
      secs = (f) => sec(f) + ' 秒';
    const coords = (n, defaults) => {
      let r = k.split(',').map((q) => q.trim());
      ok(r.length >= 2 && r.length <= n, '新片段需要起点和时长');
      return Array.from({ length: n }, (_, i) => (!r[i] ? defaults[i] : i < 2 ? fnum(r[i]) : num(r[i])));
    };
    switch (o.op) {
      case 'duration':
        clip();
        log = nm() + '时长 ' + secs(c.len) + ' → ' + secs(fnum(v));
        duration(d, c, fnum(v));
        break;
      case 'move':
        clip();
        log = nm() + ' 移到 ' + (k || lane(d, c).id) + ' · ' + secs(fnum(v));
        move(d, c, fnum(v), k);
        break;
      case 'before':
        clip();
        log = nm() + ' 调整顺序至 ' + (v === 'end' ? '末尾' : rename(d, get(d, v)) + '前');
        before(d, c, v);
        break;
      case 'split':
        clip();
        log = nm() + ' 在 ' + secs(fnum(v)) + ' 处分割';
        focus = split(d, c, fnum(v));
        break;
      case 'remove':
        clip();
        log = '删除 ' + nm();
        remove(d, c);
        break;
      case 'copy':
        clip();
        log = '复制 ' + nm();
        focus = duplicate(d, c);
        break;
      case 'unlink':
        clip();
        log = '解除 ' + nm() + ' 的联动';
        unlink(d, c);
        break;
      case 'replace':
        clip();
        log = '替换 ' + nm() + ' 的素材';
        replace(d, c, k ? num(k) : 0, v);
        break;
      case 'set': {
        clip();
        const attrs = {
          volume: '音量',
          fadeIn: '淡入秒数',
          fadeOut: '淡出秒数',
          offset: '素材入点',
          opacity: '不透明度',
          text: '文字',
          size: '字号',
          color: '文字颜色',
          style: '文字样式',
          x: '横向位置',
          y: '纵向位置',
          w: '宽度',
          h: '高度',
          angle: '角度',
          mask: '形状',
          fit: '填充',
          transition: '转场',
          joinFrames: '转场帧数',
          look: '影调',
          strength: '调色强度',
          rate: '速度',
          loop: '循环',
          animation: '动效',
        };
        ok(Object.hasOwn(attrs, k) && Object.hasOwn(c, k), '此片段不能修改这项属性');
        let next = ['text', 'color', 'style', 'transition', 'look', 'fit', 'mask', 'animation'].includes(k)
          ? v
          : ['fadeIn', 'fadeOut'].includes(k)
            ? fnum(v)
            : k === 'loop'
              ? bool(v)
              : num(v);
        log = nm() + ' ' + attrs[k] + ' → ' + v;
        c[k] = next;
        break;
      }
      case 'field': {
        ok(fields.includes(target), '未识别的模板字段');
        const related = hooked(d, target);
        ok(!related, '相关轨道已锁定');
        log = labels[target] + ' ' + (d.p[target] || '空') + ' → ' + (v || '清空');
        d.p[target] = v;
        break;
      }
      case 'new_track':
        t = addTrack(d, target, v);
        log = '新增 ' + t.id + ' ' + t.name;
        break;
      case 'add_text': {
        let a = coords(4, [0, 90, 50, 78]);
        ok(v.trim(), '字幕内容为空');
        focus = put(d, textClip(v, ...a), target);
        log = '加字幕「' + v + '」 ' + secs(focus.at) + ' – ' + secs(end(focus));
        break;
      }
      case 'add_media': {
        let a = coords(6, [0, 90, 50, 50, 100, 100]);
        focus = put(d, mediaClip(v, ...a), target);
        log = '加入 ' + rename(d, focus) + ' · ' + secs(focus.at) + ' – ' + secs(end(focus));
        break;
      }
      case 'add_audio': {
        let a = coords(3, [0, 90, 100]);
        focus = put(d, audioClip(v, ...a), target);
        log = '加入音频 ' + rename(d, focus) + ' · ' + secs(focus.at) + ' – ' + secs(end(focus));
        break;
      }
      case 'mute':
      case 'lock': {
        ok(t, '轨道不存在');
        let b = bool(v);
        if (o.op === 'mute') {
          ok(!t.locked, '请先解锁轨道');
          t.muted = b;
          log = t.name + (b ? ' 关闭' : ' 开启');
        } else {
          t.locked = b;
          log = t.name + (b ? ' 锁定' : ' 解锁');
        }
        break;
      }
      case 'fit_music':
        clip();
        ok(c.role === 'audio', '请选择声音');
        c.follow = bool(v);
        if (c.follow) c.loop = true;
        log = nm() + (c.follow ? ' 跟随画面' : ' 独立计时');
        break;
      default:
        throw Error('未支持的剪辑要求');
    }
    return { log, focus: focus?.id || null };
  }
  function luminance(color) {
    let l = [1, 3, 5]
      .map((k) => parseInt(color.slice(k, k + 2), 16) / 255)
      .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return l[0] * 0.2126 + l[1] * 0.7152 + l[2] * 0.0722;
  }
  function inkFor(d, c) {
    const bg = {
      plate: '#101713',
      tag: d.p.accent,
      ticket: d.p.paper,
      bubble: d.p.paper,
      reply: d.p.accent,
    }[c.style];
    if (!bg) return c.color;
    const y = luminance(bg) + 0.05,
      ratio = (v) => {
        let z = luminance(v) + 0.05;
        return Math.max(z / y, y / z);
      };
    if (ratio(c.color) >= 3.15) return c.color;
    if (c.style === 'ticket' && ratio(d.p.ink) >= 4.5) return d.p.ink;
    return ratio('#FFFFFF') >= ratio('#111111') ? '#FFFFFF' : '#111111';
  }
  function hooked(d, k) {
    return d.tracks.some(
      (t) =>
        t.locked &&
        t.clips.some((c) =>
          colors.includes(k)
            ? ['scene', 'graphics', 'text'].includes(c.role)
            : c.role === 'graphics' &&
              (keys[c.shot] === k ||
                (c.shot === 5 && fields.slice(0, 7).includes(k)) ||
                (k === 'store' && c.shot === 0)),
        ),
    );
  }
  function apply(d, edits) {
    let z = cp(d),
      logs = [],
      last = null;
    ok(Array.isArray(edits) && edits.length > 0 && edits.length <= 32, '没有可执行的剪辑操作');
    for (let i = 0; i < edits.length; i++) {
      try {
        const r = op(z, edits[i], last);
        logs.push(r.log);
        if (r.focus) last = r.focus;
        valid(sync(z));
      } catch (e) {
        throw Error('第 ' + (i + 1) + ' 步未通过 · ' + e.message);
      }
    }
    ok(JSON.stringify(d) !== JSON.stringify(z), '当前工程已经符合这些设置。');
    // Preview the affected clip, including updates to existing items and template fields.
    let focus = last,
      previewFrame;
    if (!focus)
      for (let o of edits) {
        let clip = get(z, o.target);
        if (!clip && o.op === 'field') {
          let j = keys.indexOf(o.target);
          if (j < 0) j = o.target === 'store' ? 0 : 5;
          clip = all(z).find((a) => a.role === 'graphics' && a.shot === j);
        }
        if (clip) {
          focus = clip.id;
          break;
        }
      }
    const hit = focus && get(z, focus);
    if (hit) {
      previewFrame = hit.at;
      if (edits.some((o) => o.target === hit.id && o.op === 'set' && o.key === 'fadeOut' && hit.fadeOut))
        previewFrame = Math.max(hit.at, end(hit) - hit.fadeOut - 24);
    }
    return { doc: z, logs, focus, previewFrame };
  }
  function joinAt(tr, c, f) {
    if (c?.role !== 'media' || !c.transition || c.transition === 'cut' || f < c.at) return null;
    const n = Math.min(c.joinFrames || 8, c.len, 21);
    if (n < 2 || f >= c.at + n) return null;
    const prev = tr.clips[tr.clips.indexOf(c) - 1];
    if (!prev || prev.role !== 'media' || end(prev) !== c.at || !prev.opacity) return null;
    const k = (f - c.at + 1) / (n + 1);
    return { prev, t: k * k * (3 - 2 * k), n };
  }
  return {
    joinAt,
    smart,
    fitFrames,
    pinFit,
    inkFor,
    FPS,
    MAX,
    LIMIT,
    tNames,
    kinds,
    keys,
    names,
    cuts,
    labels,
    fields,
    caps,
    colors,
    layout,
    step,
    cp,
    ok,
    uid,
    end,
    sec,
    fnum,
    num,
    fr,
    track,
    all,
    get,
    lane,
    by,
    media,
    sort,
    group,
    active,
    source,
    srcs,
    total,
    visual,
    can,
    collision,
    fresh,
    valid,
    sync,
    addTrack,
    put,
    trim,
    duration,
    move,
    split,
    remove,
    duplicate,
    before,
    unlink,
    relink,
    replace,
    snapshot,
    apply,
    rename,
    soundOK,
    mediaClip,
    textClip,
    audioClip,
    hooked,
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Cut;
else globalThis.CutriftTimeline = Cut;
