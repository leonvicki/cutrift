'use strict';
const Studio = (() => {
  const ok = C.ok,
    ceil = (n) => +n.toFixed(3),
    clamp = C.step,
    box = () => $('fx'),
    clip = () => C.get(obj(), W.sel);
  const note = (s, b = false) => {
    txt('fxStatus', s);
    $('fxStatus').classList.toggle('warning', b);
  };
  const handle =
    (fn) =>
    async (...args) => {
      try {
        await fn(...args);
      } catch (e) {
        pauseFx();
        note(e?.name === 'AbortError' ? '已停止，原工程保留。' : e.message || '没有完成这个动作', true);
      }
    };
  const on = (id, fn) => {
      $(id).onclick = handle(fn);
    },
    original = () => ({ x: 7, y: 27, w: 86, h: 45 });
  const kit = (name, label, color, accent, code, knobs = [], kind = 'canvas') => ({
    kind,
    name,
    label,
    color,
    accent,
    code,
    knobs,
    target: '',
  });
  const knob = (label, value, min, max) => ({ label, min, value, max });
  const builtins = [
    kit(
      '把目光留在这儿',
      '',
      '#FFE6A9',
      '#FFFFFF',
      'shade(p1*smooth(min(1,u*6))*smooth(min(1,(1-u)*6)));',
      [knob('暗度', 0.52, 0.1, 0.84)],
    ),
    kit('局部方格', '', '#FFFFFF', '#FFFFFF', 'mosaic(p1);', [knob('像素尺寸', 32, 8, 95)]),
    kit(
      '手绘光圈',
      '',
      '#FFE9B2',
      '#FFFDF0',
      'translate(w/2,h/2); scale(1,h/w); let end=ease(min(u*2,1)); alpha(min(1,(1-u)*5)); arc(0,0,w*.456,-PI*.8,-PI*.8+end*TAU*.963,p1,C); let a=end*TAU*.963-PI*.8;dot(w*.456*cos(a),w*.456*sin(a),p1*.82,A);',
      [knob('线条粗细', 7, 1, 18)],
    ),
    kit(
      '星光',
      '',
      '#FFDF83',
      '#FFFBDE',
      'for(let i=0;i<18;i++){let q=(u*p2+i*.173)%1; let x=(.09+.82*rand(i*31))*w;let y=(.15+.76*rand(i*73)-.08*q)*h;let r=sin(PI*q)*p1;alpha(sin(PI*q));line(x-r,y,x+r,y,2.5,C);line(x,y-r*1.27,x,y+r*1.27,2.5,A);dot(x,y,r*.18,A);}',
      [knob('星芒大小', 20, 3, 68), knob('闪烁次数', 2, 1, 8)],
    ),
    kit(
      '纸片标题',
      '下一站',
      '#FFEDCC',
      '#913622',
      'let e=ease(min(u*4,1));translate(w/2,h/2+(1-e)*h*.23);alpha(min(e,6*(1-u)));rotate(-.05);scale(.92+.08*e);let r=min(w,h)*.035;rect(-w*.44,-h*.16,w*.88,h*.32,r,C);rect(-w*.425,-h*.146,w*.85,h*.292,r,A,3);label(L,0,0,min(p1,h*.19),A);',
      [knob('字号', 84, 36, 144)],
    ),
    kit(
      '三维 · 转动的金环',
      '',
      '#E78A21',
      '#207357',
      'ring(0,0,0,1.58,1.58,1.58,PI/2,.14,TAU*u,C,.78,.26); ball(.91*cos(u*TAU),-.28,.91*sin(u*TAU),p1,p1,p1,0,0,0,A,.63,.22);',
      [knob('珠子半径', 0.5, 0.26, 0.7)],
      'blender',
    ),
  ];
  let state = null,
    dragRect = null,
    controller = null,
    animation = 0,
    seenOrig = false,
    epoch = 0;
  const current = () => state?.work === W && state?.revision === W.rev;
  const canvasEl = () => $('fxPicture'),
    frameCanvas = () => document.createElement('canvas');
  function range() {
    const at = Math.round(+$('fxAt').value * 30),
      len = Math.round(+$('fxLen').value * 30);
    ok(
      Number.isInteger(at) && Number.isInteger(len) && len >= 1 && at >= 0 && at + len <= C.total(obj()),
      '请把开始和时长设在本片范围内。',
    );
    return { at, len };
  }
  function bindRange(at, len) {
    $('fxAt').value = seconds(at);
    $('fxLen').value = seconds(len);
  }
  function setShot() {
    const sel = clip(),
      hit =
        sel && sel.role !== 'audio' && C.active(sel, W.f)
          ? sel
          : obj()
              .tracks.filter((t) => t.type === 'video' && !t.muted)
              .flatMap((t) => t.clips)
              .find((c) => C.active(c, W.f));
    const at = hit?.at ?? W.f,
      len = hit?.len ?? Math.max(1, Math.min(90, C.total(obj()) - at));
    bindRange(at, len);
  }
  function rect(r) {
    ok([r.x, r.y, r.w, r.h].every(Number.isFinite));
    let x = ceil(clamp(r.x, 0, 99)),
      y = ceil(clamp(r.y, 0, 99));
    state.rect = { x, y, w: ceil(clamp(r.w, 1, 100 - x)), h: ceil(clamp(r.h, 1, 100 - y)) };
    const a = state.rect;
    Object.assign($('rectBox').style, { left: x + '%', top: y + '%', width: a.w + '%', height: a.h + '%' });
    txt(
      'markInfo',
      seconds(state.frame) +
        ' s · ' +
        Math.round(a.w * 10.8) +
        ' × ' +
        Math.round(a.h * 19.2) +
        ' px　' +
        Math.round(x * 10.8) +
        ', ' +
        Math.round(y * 19.2),
    );
    each('#coordBox input', (e) => (e.value = a[e.dataset.r]));
    state.marked = true;
  }
  function checkView(call) {
    if (call.kind === 'copy') {
      ok(
        state.labels.some((x) => x.id === call.target) &&
          typeof call.label === 'string' &&
          call.label.trim() &&
          call.label.length <= 100,
        '没有可修改的独立文字',
      );
      return;
    }
    Ink.valid(call);
    if (call.kind === 'blender') return;
    const cv = frameCanvas();
    cv.width = 136;
    cv.height = 240;
    const g = cv.getContext('2d');
    g.scale(0.125, 0.125);
    const r = state.rect,
      dt = range().len / 30;
    let painted = false;
    for (let u of [0, 0.1, 0.24, 0.52, 0.85, 1])
      painted = !!Ink.paint(g, call, u, dt, r.w * 10.8, r.h * 19.2, true) || painted;
    ok(painted, '这段程序没有绘制内容');
  }
  function paint() {
    if (!state) return;
    const cv = canvasEl(),
      g = cv.getContext('2d'),
      u = +$('fxTime').value / 1000,
      r = state.rect,
      w = r.w * 10.8,
      h = r.h * 19.2;
    g.resetTransform();
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(seenOrig ? state.source : state.base, 0, 0);
    if (seenOrig) return;
    if (state.copyFrame) g.drawImage(state.copyFrame, 0, 0);
    for (const entry of state.layers) {
      const f = entry.fx;
      if (f.kind === 'copy') continue;
      g.save();
      try {
        g.scale(0.5, 0.5);
        g.translate(r.x * 10.8, r.y * 19.2);
        if (f.kind === 'blender') {
          if (entry.image) {
            const { n, cols, edge } = entry.bake,
              i = Math.round(u * (n - 1)),
              side = Math.min(w, h);
            g.drawImage(
              entry.image,
              (i % cols) * edge,
              Math.floor(i / cols) * edge,
              edge,
              edge,
              (w - side) / 2,
              (h - side) / 2,
              side,
              side,
            );
          }
        } else {
          if (!/\bshade\s*\(/.test(f.code)) {
            g.beginPath();
            g.rect(0, 0, w, h);
            g.clip();
          }
          Ink.paint(g, f, u, range().len / 30, w, h);
        }
      } finally {
        g.restore();
      }
    }
  }
  function pauseFx() {
    if (animation) cancelAnimationFrame(animation);
    animation = 0;
    txt('fxPlay', '播放');
  }
  function playFx() {
    if (animation) return pauseFx();
    const t = performance.now(),
      dt = (range().len / 30) * 1000;
    const start = +$('fxTime').value;
    function loop() {
      if (!state || !box().open) return;
      $('fxTime').value = (start + (1000 * (performance.now() - t)) / dt) % 1000;
      try {
        paint();
        animation = requestAnimationFrame(loop);
      } catch (e) {
        pauseFx();
        note(e.message, true);
      }
    }
    txt('fxPlay', '暂停');
    loop();
  }
  function action() {
    const ok =
      state?.layers.length &&
      state.layers.every((a) => a.fx.kind !== 'blender' || (a.bake && !a.stale)) &&
      !controller &&
      !state.error;
    $('fxApply').disabled = !ok;
    $('fxStore').disabled = !ok || state.layers.length !== 1 || state.layers[0]?.fx.kind === 'copy';
    $('fxPlay').disabled = !state?.layers.length || !!controller || !!state.error;
    $('fxDesign').disabled = !!controller || !connected;
    $('fxStop').hidden = !controller;
    $('fxClose').disabled = !!controller;
    document.querySelector('#fx .fbody').inert = !!controller;
    box().dataset.busy = controller ? 'yes' : 'no';
  }
  async function job(message, fn) {
    ok(!controller, '已有任务在运行');
    controller = new AbortController();
    pauseFx();
    const signal = controller.signal;
    action();
    note(message);
    try {
      await fn(signal);
    } catch (e) {
      if (signal.aborted) throw Error('已停止，时间线不变。');
      throw e;
    } finally {
      controller = null;
      if (state) action();
    }
  }
  function values(f) {
    if (f.kind === 'copy')
      return (
        '<label class="control">更新文字<input data-key="label" value="' +
        esc(f.label) +
        '" maxlength="100"></label>'
      );
    return (
      '<div class="timeRanges"><label>主色<input type="color" data-key="color" value="' +
      f.color +
      '"></label><label>辅助色<input type="color" data-key="accent" value="' +
      f.accent +
      '"></label></div>' +
      (/\bL\b/.test(f.code)
        ? '<label class="control">文字<input data-key="label" value="' +
          esc(f.label) +
          '" maxlength="80"></label>'
        : '') +
      f.knobs
        .map(
          (k, i) =>
            '<label class="sliding">' +
            esc(k.label) +
            '<input type="range" aria-label="' +
            esc(k.label) +
            '" data-knob="' +
            i +
            '" min="' +
            k.min +
            '" max="' +
            k.max +
            '" step="' +
            Math.max(0.001, (k.max - k.min) / 200) +
            '" value="' +
            k.value +
            '"><output>' +
            ceil(k.value) +
            '</output></label>',
        )
        .join('')
    );
  }
  function show() {
    const box = $('fxResult');
    box.innerHTML = state.layers
      .map(
        ({ fx: f, bake }, i) =>
          '<section class="fxItem" data-ink="' +
          i +
          '"><h3>' +
          esc(f.name || '改字') +
          '</h3><small>' +
          esc(
            f.kind === 'copy'
              ? '修改原文字层'
              : f.kind === 'canvas'
                ? '逐帧绘图 · 本机实时渲染'
                : bake
                  ? 'Blender · ' +
                    bake.n +
                    ' 帧 · ' +
                    (bake.reused ? '已复用' : (bake.ms / 1000).toFixed(1) + ' 秒')
                  : 'Blender · 待渲染',
          ) +
          '</small>' +
          values(f) +
          (f.kind === 'copy'
            ? ''
            : '<details><summary>查看或调整绘图程序</summary><textarea spellcheck="false" class="codeText" maxlength="5800">' +
              esc(f.code) +
              '</textarea><p class="sNote">只识别动效指令。u 是进度，C、A 是两种颜色。可调整后预览。</p></details><button class="line refreshInk">' +
              (f.kind === 'blender' ? '重新渲染' : '更新程序预览') +
              '</button>' +
              (bake ? '<button class="line fetchInk">保存 .blend</button>' : '')) +
          '</section>',
      )
      .join('');
    each('.fxItem', (e) => {
      const i = +e.dataset.ink,
        entry = state.layers[i],
        f = entry.fx,
        editor = e.querySelector('.codeText');
      e.querySelectorAll('input').forEach(
        (b) =>
          (b.oninput = handle(async () => {
            if (b.dataset.key) f[b.dataset.key] = b.value;
            else {
              f.knobs[+b.dataset.knob].value = +b.value;
              b.nextElementSibling.value = ceil(+b.value);
            }
            if (f.kind === 'blender') {
              entry.stale = true;
              note('三维参数已变，请点重新渲染。');
              action();
              return;
            }
            if (f.kind === 'copy') await copyProof();
            redraw();
          })),
      );
      if (editor) {
        editor.oninput = () => {
          state.error = true;
          entry.stale = true;
          note('程序已更改，预览通过后可采用。');
          action();
        };
        e.querySelector('.refreshInk').onclick = handle(() =>
          job('核对绘图程序…', async (signal) => {
            f.code = editor.value;
            checkView(f);
            if (f.kind === 'blender') await bakeInto(entry, signal);
            entry.stale = false;
            redraw();
            show();
            note('已更新，检查画面后采用。');
          }),
        );
        if (entry.bake) e.querySelector('.fetchInk').onclick = handle(() => blend(entry.bake.id, f.name));
      }
    });
    action();
  }
  function redraw() {
    try {
      for (let e of state.layers) checkView(e.fx);
      paint();
      state.error = state.layers.some((a) => a.stale);
    } catch (e) {
      state.error = true;
      throw e;
    } finally {
      action();
    }
  }
  async function blend(id, name) {
    const a = await api('/styles', { act: 'download', id });
    const b = Uint8Array.from(atob(a.file), (c) => c.charCodeAt(0));
    download(new Blob([b]), safeName(name) + '.blend');
  }
  async function bakeInto(entry, signal) {
    note('Blender 正在本机渲染透明图层…');
    const t = range().len / 30,
      meta = await api('/sculpt', { effect: entry.fx, seconds: t }, signal);
    const image = new Image();
    image.src = meta.sprite;
    await image.decode();
    entry.image = image;
    entry.bake = meta;
    entry.stale = false;
  }
  async function frameInto(d, f, cv) {
    cv.width = 540;
    cv.height = 960;
    const map = await Bank.prepare(d, f, 'still');
    Film.painter(cv)(d, f, map);
  }
  function copyEdit(d, o) {
    const c = C.get(d, o.target);
    ok(c?.role === 'text' && C.active(c, state.frame), '所选文字不在当前帧');
    C.can(d, c);
    c.text = o.label;
  }
  async function copyProof() {
    const d = C.cp(obj()),
      q = ++epoch;
    let needs = false;
    for (let e of state.layers)
      if (e.fx.kind === 'copy') {
        copyEdit(d, e.fx);
        needs = true;
      }
    if (needs) {
      const cv = frameCanvas();
      await frameInto(d, state.frame, cv);
      if (q === epoch && state) state.copyFrame = cv;
    } else state.copyFrame = null;
  }
  async function prepare(calls, signal) {
    const layers = [];
    let exp = false;
    for (const fx of calls) {
      checkView(fx);
      const entry = { fx: C.cp(fx), stale: false };
      if (fx.kind === 'blender') {
        await bakeInto(entry, signal);
        exp = true;
      }
      layers.push(entry);
    }
    ok(!signal.aborted && current(), '项目已更改，丢弃过期结果');
    state.layers = layers;
    state.error = false;
    state.copyFrame = null;
    await copyProof();
    redraw();
    show();
    $('fxResult').scrollIntoView({ block: 'nearest' });
    return exp;
  }
  async function design() {
    const instruction = $('fxAsk').value.trim();
    ok(instruction, '先写下希望看到的变化');
    const b = {
      instruction,
      tool: $('fxTool').value,
      rect: state.rect,
      duration: range().len / 30,
      shot: state.frame / 30,
      frame: state.source.toDataURL('image/jpeg', 0.89),
      editable: state.labels,
      effect: state.layers[0]?.fx.kind !== 'copy' ? state.layers[0]?.fx : undefined,
    };
    await job('Codex 正在阅读这一帧并设计程序…', async (signal) => {
      const r = await api('/design', b, signal);
      if (r.usage) pageUsage.push({ usage: r.usage, ms: r.ms, via: 'design' });
      ok(!r.invalid, r.invalid);
      ok(current(), '原工程已变更，请重新取帧');
      state.receipt = r;
      await prepare(r.calls, signal);
      note(r.answer + ' · ' + usageText(r));
    });
  }
  function setTab(k) {
    const lib = k === 'kits';
    $('kitPanel').hidden = !lib;
    $('createTab').hidden = lib;
    $('fxTab').setAttribute('aria-pressed', String(!lib));
    $('kitTab').setAttribute('aria-pressed', String(lib));
    $('fFields').scrollTop = 0;
    txt('fxTitle', lib ? '动效与组件库' : '圈选精修');
  }
  async function use(item, library = false) {
    const f = Ink.valid(item.effect);
    if (!sessionCode && f.kind === 'blender')
      return note('三维渲染需要本机服务、Blender 和 FFmpeg。当前可直接选用二维动效。', true);
    setTab('edit');
    if (library) {
      rect(item.rect);
      bindRange(state.at, Math.max(1, Math.min(C.total(obj()) - state.at, Math.round(item.duration * 30))));
    }
    $('fxTool').value = f.kind;
    await job('准备组件…', async (signal) => {
      await prepare([f], signal);
      note(
        f.kind === 'blender'
          ? '三维图层已就绪 · 可保存工程或直接入轨'
          : '已预览，拖动范围或调整参数，再点采用。',
      );
    });
  }
  async function library() {
    setTab('kits');
    const k = $('kits');
    let stored = [];
    if (sessionCode) stored = (await api('/styles', { act: 'list' })).styles;
    const tab = (title, rows, prefix) =>
      '<h3>' +
      title +
      '</h3>' +
      rows
        .map(
          (v, i) =>
            '<article class="kitItem"><button class="kitUse" data-set="' +
            prefix +
            '" data-index="' +
            i +
            '"><span class="kitIcon" style="--tint:' +
            v.effect.color +
            '">' +
            (prefix === 'u' ? '✶' : ['◉', '▥', '◌', '✦', '约', '◍'][i]) +
            '</span><span><b>' +
            esc(v.name) +
            '</b><small>' +
            (v.effect.kind === 'blender'
              ? 'Blender · 透明三维'
              : '二维绘图 · ' + v.effect.knobs.length + ' 个参数') +
            '</small></span></button>' +
            (prefix === 'u'
              ? '<button class="kitOut" data-k="' +
                i +
                '">导出</button><button class="kitDrop" data-k="' +
                i +
                '">移除</button>'
              : '') +
            '</article>',
        )
        .join('');
    const presets = builtins.map((effect) => ({ effect, name: effect.name }));
    k.innerHTML =
      (stored.length
        ? tab('我的组件', stored, 'u')
        : sessionCode
          ? '<p class="sNote">创作后点「存为组件」，下次打开即可复用。</p>'
          : '<p class="sNote">离线可预览和导出二维组件。三维组件需要本机服务与 Blender。</p>') +
      tab('随版动效', presets, 'p');
    each(
      '.kitUse',
      (e) =>
        (e.onclick = handle(() =>
          use({ u: stored, p: presets }[e.dataset.set][+e.dataset.index], e.dataset.set !== 'p'),
        )),
    );
    each(
      '.kitOut',
      (e) =>
        (e.onclick = () => {
          const z = stored[+e.dataset.k];
          download(
            new Blob([JSON.stringify(z, null, 2)], { type: 'application/json' }),
            safeName(z.name) + '.effect.json',
          );
        }),
    );
    each(
      '.kitDrop',
      (e) =>
        (e.onclick = handle(async () => {
          const x = stored[+e.dataset.k];
          if (!confirm('从本机组件库移除「' + x.name + '」？已放入时间线的副本将保留。')) return;
          await api('/styles', { act: 'drop', id: x.id, singleCopy: true });
          await library();
          note('已移除库中副本');
        })),
    );
  }
  function store(f, r, s) {
    if (!sessionCode) {
      const item = { effect: f, rect: r, duration: s, name: f.name };
      download(
        new Blob([JSON.stringify(item, null, 2)], { type: 'application/json' }),
        safeName(f.name) + '.effect.json',
      );
      return item;
    }
    return api('/styles', { act: 'save', effect: f, name: f.name, rect: r, duration: s });
  }
  function displayRect(c) {
    return {
      x: clamp(ceil(c.x - c.w / 2), 0, 100 - c.w),
      y: clamp(ceil(c.y - c.h / 2), 0, 100 - c.h),
      w: c.w,
      h: c.h,
    };
  }
  async function saveLayer() {
    const a = state.layers[0]?.fx;
    ok(a && a.kind !== 'copy' && !state.error);
    const s = await store(a, state.rect, range().len / 30);
    note((sessionCode ? '已收进组件库 · ' : '已导出组件文件 · ') + s.name);
  }
  function controls(c) {
    const f = c.fx;
    return (
      '<div class="fxProps"><h3>' +
      esc(f.name) +
      '</h3><p class="sNote">' +
      (f.kind === 'blender'
        ? 'Blender · ' + c.bake.n + ' 帧 · 已嵌入工程'
        : '绘图程序 · 在画布内拖动位置') +
      '</p><div class="sbar"><button id="rework" class="line">修改动效</button><button id="stash" class="line">存为组件</button></div>' +
      (f.kind === 'blender' ? '<button class="line" id="takeBlend">保存 .blend</button>' : '') +
      '</div>'
    );
  }
  function bindControls(c) {
    if (!sessionCode) {
      txt('stash', '导出组件');
      if (c.fx.kind === 'blender') {
        $('rework').disabled = true;
        if ($('takeBlend')) $('takeBlend').disabled = true;
      }
    }
    $('rework').onclick = safe(() => open('edit', '', c));
    $('stash').onclick = safe(async () => {
      await store(c.fx, displayRect(c), c.len / 30);
      tip(sessionCode ? '已存入本机组件库' : '已导出组件文件');
    });
    if ($('takeBlend')) $('takeBlend').onclick = safe(() => blend(c.bake.id, c.fx.name));
  }

  async function apply() {
    ok(current(), '原工程发生变化，请重新打开。');
    ok(state.layers.length && !state.error);
    const pos = range(),
      r = state.rect,
      d = C.cp(obj());
    let focus,
      go = state.frame;
    if (state.old) {
      const old = C.get(d, state.old);
      C.can(d, old);
      const tr = C.lane(d, old);
      tr.clips = tr.clips.filter((a) => a.id !== old.id);
    }
    for (let [i, entry] of state.layers.entries()) {
      const f = entry.fx;
      checkView(f);
      if (f.kind === 'copy') {
        copyEdit(d, f);
        focus = f.target;
        continue;
      }
      let x = ceil(r.x + r.w / 2),
        y = ceil(r.y + r.h / 2);
      const c = {
        ...C.textClip('fx', pos.at, pos.len, x, y),
        w: r.w,
        h: r.h,
        role: 'effect',
        fx: f,
        fadeIn: 0,
        fadeOut: 0,
      };
      for (const k of ['text', 'size', 'style', 'animation', 'color']) delete c[k];
      if (f.kind === 'blender') {
        const { id, n, edge, cols, sprite } = entry.bake;
        ok(!entry.stale && sprite, '请先渲染三维图层');
        let m = d.lib.find((a) => a.baked === id && inBankSafe(a)?.data === sprite);
        if (!m) {
          m = await Bank.add({ id: uid('m'), name: f.name + '.png', baked: id }, sprite);
          d.lib.push(m);
        }
        c.src = m.id;
        c.bake = { id, n, edge, cols };
      }
      let lane;
      if (i === 0 && state.old) {
        c.id = state.old;
        lane = state.lane;
      } else lane = C.addTrack(d, 'text', f.kind === 'blender' ? '三维动效' : '局部动效').id;
      C.put(d, c, lane);
      focus = c.id;
      if (!C.active(c, go)) go = mid(c);
    }
    ok(current(), '工程已变更');
    C.valid(C.sync(d));
    const rcp = state.receipt;
    if (rcp)
      W.chat.push({
        user: $('fxAsk').value.slice(0, 520),
        answer: rcp.answer,
        usage: rcp.usage,
        ms: rcp.ms,
        applied: true,
        state: 'answered',
      });
    const closeNow = box();
    closeNow.close();
    commit(d, { focus, go, message: '已采用本次修改' });
    switchPane('prop');
    $('timelineBody').scrollTop = 0;
  }
  function inBankSafe(m) {
    return Bank.item({ lib: [m] }, m.id);
  }
  async function open(mode = 'create', prompt = '', c = null) {
    if (!W || busy || insidePreview || pendingRequest) return tip('请先结束当前操作。', true);
    pause();
    await seekTo(W.f, false);
    const source = frameCanvas(),
      ctx = source.getContext('2d');
    source.width = 540;
    source.height = 960;
    ctx.drawImage(canvas, 0, 0);
    const base = frameCanvas();
    base.width = 540;
    base.height = 960;
    if (c) {
      const d = C.cp(obj()),
        t = C.lane(d, C.get(d, c.id));
      t.clips = t.clips.filter((a) => a.id !== c.id);
      await frameInto(d, W.f, base);
    } else base.getContext('2d').drawImage(source, 0, 0);
    const labels = C.all(obj())
      .filter(
        (c) => c.role === 'text' && C.active(c, W.f) && !C.lane(obj(), c).locked && !C.lane(obj(), c).muted,
      )
      .map((c) => ({ id: c.id, value: c.text, x: c.x, y: c.y }));
    state = {
      source,
      base,
      work: W,
      revision: W.rev,
      old: c?.id,
      lane: c ? C.lane(obj(), c).id : null,
      frame: W.f,
      at: W.f,
      rect: original(),
      layers: [],
      labels,
      copyFrame: null,
    };
    seenOrig = false;
    txt('fxStore', sessionCode ? '存为组件' : '导出组件');
    box().showModal();
    setTab('edit');
    $('fxAsk').value = prompt;
    $('fxTool').value = /blender|三维|3d/i.test(prompt) ? 'blender' : 'auto';
    $('fxTime').value = 450;
    $('coordBox').open = false;
    setShot();
    if (c) bindRange(c.at, c.len);
    rect(c ? displayRect(c) : original());
    paint();
    show();
    note(
      connected
        ? '框选区域，或直接用「突出选区」「局部打码」「描边点亮」。'
        : '可用本机预设和绘图参数。连接 Codex 后可用文字设计动效。',
    );
    if (mode === 'kits') await library();
    if (c) await use({ effect: c.fx });
  }
  function install() {
    $('markFrame').onclick = safe(() => open());
    $('openFX').onclick = safe(() => open('kits'));
    on('fxClose', () => box().close());
    box().onclose = () => {
      pauseFx();
      state = null;
      dragRect = null;
      epoch++;
    };
    box().oncancel = (e) => {
      if (controller) {
        e.preventDefault();
        controller.abort();
      }
    };
    on('fxStop', () => controller?.abort());
    on('fxPlay', playFx);
    on('fxDesign', design);
    on('fxStore', saveLayer);
    on('fxApply', apply);
    on('fxTab', () => setTab('edit'));
    on('kitTab', library);
    on('rectShot', () => {
      setShot();
      redraw();
    });
    on('rectReset', () => {
      rect({ x: 0, y: 0, w: 100, h: 100 });
      redraw();
    });
    ['quickLight', 'quickMask', 'quickLine'].forEach((id, i) => on(id, () => use({ effect: builtins[i] })));
    on('fxLoad', () => {
      $('fxFile').value = '';
      $('fxFile').click();
    });
    $('fxFile').onchange = handle(async () => {
      const file = $('fxFile').files[0];
      if (!file) return;
      ok(file.size < 50000, '组件文件太大');
      const m = JSON.parse(await file.text());
      Ink.valid(m.effect);
      ok(m.rect && Number.isFinite(m.duration));
      await use(m, true);
    });
    $('fxTime').oninput = handle(() => {
      pauseFx();
      paint();
    });
    for (const id of ['fxAt', 'fxLen'])
      $(id).onchange = handle(() => {
        range();
        for (const e of state.layers)
          if (e.fx.kind === 'blender' && id === 'fxLen') {
            e.stale = true;
            note('时间已变化，请重新渲染。');
          }
        redraw();
      });
    $('fxOriginal').onclick = () => {
      seenOrig = !seenOrig;
      txt('fxOriginal', seenOrig ? '看修改' : '看原画');
      $('rectBox').hidden = seenOrig;
      paint();
    };
    box().addEventListener('close', () => {
      txt('fxOriginal', '看原画');
      $('rectBox').hidden = false;
    });
    each(
      '#coordBox input',
      (b) =>
        (b.onchange = handle(() => {
          const r = state.rect;
          rect({ ...r, [b.dataset.r]: +b.value });
          redraw();
        })),
    );
    const el = canvasEl(),
      xy = (e) => {
        const m = el.getBoundingClientRect();
        return [
          clamp(((e.clientX - m.x) / m.width) * 100, 0, 100),
          clamp(((e.clientY - m.y) / m.height) * 100, 0, 100),
        ];
      };
    el.onpointerdown = (e) => {
      if (e.button !== 0 || controller || !state || dragRect) return;
      e.preventDefault();
      pauseFx();
      el.setPointerCapture(e.pointerId);
      dragRect = { id: e.pointerId, from: xy(e), old: state.rect };
      $('rectBox').classList.add('in');
    };
    el.onpointermove = (e) => {
      if (!dragRect || dragRect.id !== e.pointerId) return;
      const [x, y] = dragRect.from,
        [X, Y] = xy(e);
      rect({ x: Math.min(x, X), y: Math.min(y, Y), w: Math.abs(X - x), h: Math.abs(Y - y) });
    };
    const end = (e, cancel = false) => {
      if (!dragRect || e.pointerId !== dragRect.id) return;
      if (cancel || state.rect.w < 1.8 || state.rect.h < 1.8) rect(dragRect.old);
      dragRect = null;
      $('rectBox').classList.remove('in');
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      try {
        redraw();
        note('已定位区域 · 仅选定时间段生效，可在下方精调。');
      } catch (e) {
        note(e.message, true);
      }
    };
    el.onpointerup = (e) => end(e);
    el.onpointercancel = (e) => end(e, true);
    el.onlostpointercapture = (e) => end(e, true);
  }
  return { install, open, controls, bindControls };
})();
