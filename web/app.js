'use strict';
const $ = (id) => document.getElementById(id),
  each = (q, fn) => document.querySelectorAll(q).forEach(fn),
  C = Cut,
  root = $('studio'),
  canvas = $('canvas'),
  render = Film.painter(canvas);
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (q) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[q],
  );
const txt = (id, s) => ($(id).textContent = s);
const attr = (el, k, v) => el.setAttribute(k, String(v));
const obj = () => W.doc,
  sel = () => W && C.get(obj(), W.sel),
  track = () => W && C.by(obj(), W.track),
  stamp = (s = 0) => Number(s.toFixed(3)),
  pad = (n) => String(n).padStart(2, '0');
const clockText = (f) =>
  pad(Math.floor(f / 1800)) + ':' + pad(Math.floor((f % 1800) / 30)) + ':' + pad(f % 30);
const seconds = (f) => String(C.sec(f)),
  title = (c) => C.rename(obj(), c),
  mid = (c) => c.at + Math.min(c.len - 1, Math.floor(c.len * 0.5));
const data = {};
let W = null,
  night = null,
  busy = false,
  playing = false,
  muted = false,
  stopExport = false,
  snap = true,
  ripple = true,
  zoom = 1,
  firstPlay = true;
let jobCounter = 0,
  previewSeq = 0,
  playId = 0,
  playToken = 0,
  uiLock = 0,
  visibleDoc = null,
  insidePreview = false,
  editKey = '',
  tipTimer = 0,
  assetFocus = null,
  leftPane = 'media',
  rightPane = 'chat',
  workPB = null,
  downloadLink = null;
const uid = C.uid;
function tip(s, error = false, hold = 2800) {
  txt('hint', s);
  clearTimeout(tipTimer);
  if (error) {
    txt('toast', s);
    $('toast').hidden = false;
    tipTimer = setTimeout(() => ($('toast').hidden = true), hold);
  } else $('toast').hidden = true;
}
function bad(e) {
  if (e?.message === '已停止导出') return tip(e.message);
  tip(e?.message || String(e) || '操作没有完成', true, 4400);
}
const safe =
  (fn) =>
  (...a) => {
    try {
      let r = fn(...a);
      if (r?.catch) r.catch(bad);
      return r;
    } catch (e) {
      bad(e);
    }
  };
function gate(flag, label = '读取本地素材…') {
  busy = flag;
  root.inert = flag;
  root.dataset.busy = flag ? 'yes' : 'no';
  $('startup').hidden = !flag || !label;
  if (label) $('startup').firstElementChild.textContent = label;
  if (!flag && W) buttons();
}
function resetLast() {
  if (downloadLink) URL.revokeObjectURL(downloadLink);
  downloadLink = null;
  $('last').hidden = true;
  $('last').removeAttribute('href');
}
function safeName(s) {
  return (s || '项目').replace(/[\x00-\x1F<>:"\\/?*|]/g, '-').slice(0, 42);
}
function download(blob, name, show = false) {
  const a = show ? $('last') : document.createElement('a');
  if (show) resetLast();
  let href = URL.createObjectURL(blob);
  a.href = href;
  a.download = name;
  a.hidden = !show;
  if (!show) document.body.append(a);
  else downloadLink = href;
  a.click();
  if (!show) {
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
  }
}
function pop(title, html, callback, ok = '确定', cancel = '取消') {
  pause();
  const el = $('popup');
  if (el.open) el.close();
  txt('popupTitle', title);
  $('popupBody').innerHTML = html;
  $('cancel').parentElement.hidden = !callback;
  $('ok').hidden = !ok;
  txt('ok', ok || '');
  txt('cancel', cancel);
  $('dismiss').onclick = $('cancel').onclick = () => el.close();
  $('ok').onclick = safe(() => {
    el.close();
    return callback?.();
  });
  el.onkeydown = (e) => {
    if (e.key === 'Enter' && e.target.matches('input') && !e.isComposing && callback) {
      e.preventDefault();
      $('ok').click();
    }
  };
  el.showModal();
}
function ask(title, s, fn, yes = '确定') {
  pop(title, '<p>' + esc(s) + '</p>', fn, yes);
}
function menu(title, rows, after = '') {
  pop(
    title,
    '<div class="menu">' +
      rows
        .map(
          ([mark, name, note, fn, active], j) =>
            '<button id="opt' +
            j +
            '" class="' +
            (active ? 'current' : '') +
            '"><strong>' +
            esc(mark) +
            '</strong>' +
            esc(name) +
            '<span>' +
            esc(note) +
            '</span></button>',
        )
        .join('') +
      '</div>' +
      after,
  );
  rows.forEach(
    (r, i) =>
      ($('opt' + i).onclick = safe(() => {
        $('popup').close();
        return r[3]();
      })),
  );
}
function create(key, doc, chat = [], dirty = false) {
  const frame = Math.min(key === 'A' ? 35 : doc.reel ? 12 : 0, C.total(doc) - 1);
  return {
    key,
    doc,
    f: frame,
    sel: C.by(doc, 'V1')?.clips.find((c) => C.active(c, frame))?.id || null,
    label: doc.reel?.proposal.title || '',
    track: 'V1',
    past: [],
    future: [],
    rev: 0,
    dirty,
    chat,
    draft: '',
    pending: null,
    original: doc,
  };
}
function nextId() {
  let id = 3;
  while (data['P' + id]) id++;
  return 'P' + id;
}
function currentCopy() {
  return { doc: W.doc, f: W.f, sel: W.sel, track: W.track };
}
function trackOf(c) {
  return c ? C.lane(obj(), c) : track();
}
async function openWork(key, doc = null, history = [], dirty = false) {
  if (busy || pendingRequest) return tip('请先结束当前操作。', true);
  if (W?.key === key && !doc) return;
  saveDraft();
  pause();
  exitReview(false);
  gate(true);
  try {
    const fresh = doc ? create(key, doc, history, dirty) : data[key] || create(key, await Bank.built(key));
    C.valid(fresh.doc);
    Bank.release();
    resetLast();
    SoundBus.reset();
    W = data[key] = fresh;
    editKey = '';
    zoom = 1;
    firstPlay = true;
    if (fresh.doc.reel) await Reel.posters(fresh.doc);
    $('ask').value = W.draft;
    root.dataset.loaded = key;
    delete root.dataset.demo;
    activeCell = 0;
    switchPane(doc?.reel ? 'chat' : 'prop');
    switchPane('media');
    renderAll();
    $('timelineBody').scrollLeft = 0;
    $('timelineBody').scrollTop = 0;
    await seekTo(W.f, false);
    tip(W.doc.reel ? '已打开剪辑副本' : '就绪');
  } catch (e) {
    bad(e);
  } finally {
    gate(false);
  }
}
function selectProject() {
  const rows = Object.values(data).map((x) => [
    x.key,
    x.doc.p.store || x.label || '未命名',
    x.dirty ? '未保存' : '已打开',
    () => openWork(x.key),
    W === x,
  ]);
  rows.push(
    ['＋', '新建项目', '空时间线', newProject],
    ['⧉', '复制当前工程', '新副本', () => openWork(nextId(), C.cp(obj()), [], true)],
    ['▷', '示例与模板', '打开副本', demoChooser],
  );
  menu('项目切换', rows, '<p class="quiet">本页可同时打开多个项目。请在关闭前保存需要保留的工程。</p>');
}
function switchPane(k) {
  let left = ['media', 'store', 'text'].includes(k);
  if (left) leftPane = k;
  else rightPane = k;
  root.dataset.left = leftPane;
  root.dataset.right = rightPane;
  $('panes').dataset.mobile = k;
  each('button[data-panel]', (b) =>
    attr(
      b,
      'aria-pressed',
      b.closest('#mobile') ? b.dataset.panel === k : [leftPane, rightPane].includes(b.dataset.panel),
    ),
  );
  for (let a of ['media', 'store', 'text', 'chat', 'prop'])
    $(a + 'Panel').hidden = ![leftPane, rightPane].includes(a);
  if (W) {
    if (k === 'prop') properties();
    if (k === 'chat') renderChat();
    if (k === 'store') fillForm();
  }
}
function buttons() {
  if (!W) return;
  const d = obj(),
    c = sel(),
    tr = trackOf(c),
    locked = !c || C.group(d, c).some((a) => C.lane(d, a).locked);
  $('undo').disabled = !W.past.length || insidePreview;
  $('redo').disabled = !W.future.length || insidePreview;
  $('split').disabled = locked || W.f <= c?.at || W.f >= C.end(c || {}) || insidePreview;
  $('remove').disabled = $('duplicate').disabled = locked || insidePreview;
  $('link').disabled =
    locked ||
    (!['scene', 'graphics'].includes(c?.role) &&
      !(d.reel && ['text', 'media'].includes(c?.role) && !c.tail)) ||
    insidePreview;
  $('link').querySelector('span').textContent = c?.group ? '解除联动' : '恢复联动';
  $('export').disabled = insidePreview || busy || !C.visual(d) || !!Film.inspect(d).errors.length;
  $('save').disabled = insidePreview || busy;
  $('prev').disabled = W.f === 0;
  $('next').disabled = W.f >= C.total(shown()) - 1;
  $('zoomIn').disabled = zoom >= 10;
  $('zoomOut').disabled = zoom <= 1;
  $('zoom').value = zoom;
  attr($('snap'), 'aria-pressed', snap);
  attr($('ripple'), 'aria-pressed', ripple);
  root.dataset.selected = c?.id || '';
  root.dataset.track = tr?.id || '';
  root.dataset.edit = W.rev;
  root.dataset.frames = C.total(shown());
  root.dataset.review = insidePreview ? 'yes' : 'no';
  updateWorkspace();
  const errors = Film.inspect(d);
  $('issue').hidden = !(errors.warn.length || errors.errors.length);
  txt('issue', errors.errors.length ? '待补全' : '时间线提示');
}
function header() {
  const d = shown();
  root.dataset.reel = d.reel ? 'yes' : 'no';
  txt('projectTag', W.key);
  txt(
    'projectName',
    d.reel
      ? (d.p.store && !d.reel.proposal.title.startsWith(d.p.store) ? d.p.store + ' · ' : '') +
          d.reel.proposal.title
      : d.p.store || '未命名工程',
  );
  $('saved').dataset.dirty = W.dirty ? 'yes' : 'no';
  txt(
    'saved',
    insidePreview ? '试播方案' : W.dirty ? '未保存' : ['A', 'B'].includes(W.key) ? '示例工程' : '已载入',
  );
  txt('length', clockText(C.total(shown())));
  root.style.setProperty('--accent', d.p.accent);
  root.style.setProperty('--ink', d.p.ink);
  root.style.setProperty('--paper', d.p.paper);
  attr($('ruler'), 'aria-valuemax', C.total(d) - 1);
  buttons();
}
function renderAll(keep = false) {
  if (!W) return;
  const d = obj();
  W.f = C.step(W.f, 0, C.total(d) - 1);
  if (!sel()) {
    W.sel = null;
    if (!track()) W.track = d.tracks[0].id;
  }
  header();
  if (!keep) {
    mediaView();
    fillForm();
    properties();
  }
  drawTimeline();
  updateReadout();
  if (!keep) renderChat();
  refreshScope();
}
function select(id, open = true, reach = true) {
  const c = C.get(obj(), id);
  if (!c) return;
  if (c.id !== W.sel) {
    activeCell = 0;
    editKey = '';
  }
  W.sel = c.id;
  W.track = C.lane(obj(), c).id;
  if (open) {
    switchPane('prop');
    $('propPanel').scrollTop = 0;
  } else if (rightPane === 'prop') properties();
  styleSelection();
  buttons();
  refreshScope();
  if (reach && !C.active(c, W.f)) seekTo(mid(c));
  else drawBox();
}
function selectLane(id) {
  W.sel = null;
  W.track = id;
  activeCell = 0;
  styleSelection();
  buttons();
  switchPane('prop');
  refreshScope();
  drawBox();
}
function invalidate() {
  if (W.pending) {
    W.pending.state = 'expired';
    W.pending = null;
    renderChat();
  }
  if (W.chat.length && W.chat.at(-1).justApplied) W.chat.at(-1).justApplied = false;
}
function checkpoint() {
  W.past.push(currentCopy());
  if (W.past.length > 65) W.past.shift();
  W.future.length = 0;
}
function commit(
  z,
  { focus, keep = false, key = '', message = '', go, trackId = null, allowReview = false } = {},
) {
  if (busy || (insidePreview && !allowReview)) throw Error('请先采用方案或退出试播。');
  C.valid(C.sync(z));
  pause();
  invalidate();
  if (!key || editKey !== key) checkpoint();
  editKey = key;
  W.doc = z;
  W.rev++;
  W.dirty = true;
  resetLast();
  if (focus !== undefined) W.sel = focus;
  const c = sel();
  W.track = trackId || C.lane(z, c)?.id || W.track;
  if (go !== undefined) {
    W.f = go;
    firstPlay = false;
  }
  renderAll(keep);
  seekTo(W.f, false);
  if (message) tip(message + ' · 可撤销');
  else tip('已修改，离开前请保存工程。');
}
function edit(fn, opt = {}) {
  if (busy || insidePreview) return tip('请先采用方案或退出试播。', true);
  try {
    const z = C.cp(obj()),
      r = fn(z, C.get(z, W.sel));
    commit(z, { ...opt, ...r });
    return true;
  } catch (e) {
    bad(e);
    if (!opt.keep) {
      fillForm();
      properties();
    }
    return false;
  }
}
function stepHistory(dir) {
  if (insidePreview) return;
  const a = dir > 0 ? W.future : W.past,
    b = dir > 0 ? W.past : W.future;
  if (!a.length) return;
  pause();
  invalidate();
  b.push(currentCopy());
  Object.assign(W, a.pop());
  W.rev++;
  W.dirty = true;
  activeCell = 0;
  editKey = '';
  resetLast();
  renderAll();
  seekTo(W.f, false);
  tip(dir > 0 ? '已重做' : '已撤销，其他工程未改动。');
}
function exportIssue() {
  let r = Film.inspect(obj());
  pop('时间线检查', '<p>' + esc([...r.errors, ...r.warn].join('\n') || '没有发现缺项') + '</p>');
}
function save() {
  if (insidePreview || busy) return;
  pause();
  try {
    const z = Bank.packageDoc(obj());
    const blob = new Blob([JSON.stringify(z)], { type: 'application/json' });
    download(blob, safeName(obj().p.store) + '.cutrift.json');
    W.dirty = false;
    header();
    txt('saved', '已生成工程');
    tip('已下载工程，含素材及剪辑记录，分享前请核对内容。');
  } catch (e) {
    bad(e);
  }
}
async function openFile(f) {
  if (!f) return;
  pause();
  gate(true, '打开工程并验证素材…');
  let z;
  try {
    if (f.size > 490 * 1024 * 1024) throw Error('文件过大，请使用较小的工程');
    z = await Bank.readProject(JSON.parse(await f.text()));
  } catch (e) {
    bad(e instanceof SyntaxError ? Error('工程无法解析，请选择保存的 JSON') : e);
  } finally {
    gate(false);
  }
  if (z) {
    await openWork(nextId(), z.doc, z.history, false);
    tip('已在独立副本打开，原工程仍保留。');
  }
}
async function doExport() {
  if (busy || insidePreview) return;
  const d = obj(),
    report = Film.inspect(d);
  if (report.errors.length) return exportIssue();
  if (report.warn.length)
    return ask(
      '导出前先看一下',
      report.warn.join('\n') + '\n仍可按当前时间线导出。',
      () => renderFile(d),
      '继续导出',
    );
  return renderFile(d);
}
async function renderFile(d) {
  pause();
  resetLast();
  gate(true, '');
  stopExport = false;
  let ds = root.dataset;
  ds.export = 'busy';
  ds.fallback = '';
  $('abort').disabled = false;
  txt('renderName', d.p.store || '未命名工程');
  $('progress').showModal();
  const engineStart = performance.now(),
    onProgress = (n, total, label, cv) => {
      if (cv) $('smallFrame').getContext('2d').drawImage(cv, 0, 0, 144, 256);
      $('percent').value = (100 * n) / total;
      txt('exportPct', Math.floor((n / total) * 100) + '%');
      txt('job', label + '　' + n + ' / ' + total + ' 帧');
    };
  onProgress(0, C.total(d), '正在准备', canvas);
  try {
    let r;
    try {
      r = await Film.exportMP4(d, onProgress, () => stopExport);
    } catch (e) {
      if (stopExport || !/encod|硬件|stale|codec|配置|帧不完整/i.test(e.message)) throw e;
      ds.fallback = 'software';
      r = await Film.exportMP4(d, onProgress, () => stopExport, 'sw');
    }
    if (stopExport) throw Error('已停止导出');
    const ms = Math.round(performance.now() - engineStart);
    ds.exportMs = ms;
    ds.exportFrames = r.frames;
    ds.priming = r.skip;
    ds.exportMode = r.preset;
    ds.exportBytes = r.file.size;
    download(r.file, safeName(d.p.store) + '-' + safeName(d.p.title || '多轨剪辑') + '.mp4', true);
    ds.export = 'ok';
    tip(
      '已生成 MP4 · ' +
        seconds(r.frames) +
        ' 秒 · ' +
        r.frames +
        ' 帧 · 用时 ' +
        (ms / 1000).toFixed(2) +
        ' 秒',
    );
  } catch (e) {
    ds.export = stopExport ? 'cancel' : 'error';
    bad(e);
  } finally {
    $('progress').close();
    gate(false);
    await seekTo(W.f, false);
  }
}
function shown() {
  return visibleDoc || obj();
}
function updateReadout(scroll = false) {
  syncMonitor();
  if (!W) return;
  let d = shown(),
    f = W.f,
    L = C.total(d);
  txt('clock', clockText(f));
  $('clock').title = '分:秒:帧 · ' + seconds(f) + ' 秒 · 点击输入秒数定位';
  txt('frameRead', 'F ' + String(f).padStart(3, '0'));
  txt('length', clockText(L));
  let card = C.by(d, 'V1')?.clips.find((a) => C.active(a, f));
  txt(
    'shot',
    insidePreview
      ? '方案试播'
      : card
        ? (card.shot !== undefined ? pad(card.shot + 1) + '　' : '') + C.rename(d, card)
        : '预览',
  );
  root.dataset.frame = f;
  $('prev').disabled = !f;
  $('next').disabled = f >= L - 1;
  $('split').disabled =
    busy ||
    insidePreview ||
    !sel() ||
    W.f <= sel().at ||
    W.f >= C.end(sel()) ||
    C.group(obj(), sel()).some((c) => C.lane(obj(), c).locked);
  attr($('ruler'), 'aria-valuenow', f);
  attr($('ruler'), 'aria-valuetext', seconds(f) + ' 秒');
  positionCursor(scroll);
  refreshScope();
}
function playStyle() {
  root.dataset.playing = playing ? 'yes' : 'no';
  $('play').innerHTML = icon(playing ? 'pause' : 'play');
  attr(
    $('play'),
    'aria-label',
    playing ? '暂停' : firstPlay || W?.f >= C.total(shown()) - 1 ? '从头播放' : '继续播放',
  );
  $('play').title = playing ? '暂停 · 空格' : '播放 · 空格';
}
function pause() {
  playToken++;
  playing = false;
  previewSeq++;
  cancelAnimationFrame(playId);
  SoundBus.halt();
  Bank.stop();
  playStyle();
}
async function seekTo(n, byUser = true, scroll = false) {
  pause();
  if (!W) return;
  if (byUser) firstPlay = false;
  const d = shown(),
    f = C.step(Math.round(n), 0, C.total(d) - 1),
    seq = previewSeq;
  W.f = f;
  delete root.dataset.drawn;
  updateReadout(scroll);
  playStyle();
  try {
    let res = await Bank.prepare(d, f, 'still');
    if (seq === previewSeq) {
      render(d, f, res);
      root.dataset.drawn = f;
      drawBox();
    }
  } catch (e) {
    if (seq === previewSeq) bad(e);
  }
}
async function toggle() {
  if (playing) {
    pause();
    seekTo(W.f, false);
    return;
  }
  if (busy) return;
  const d = shown(),
    last = C.total(d) - 1;
  if (firstPlay || W.f >= last) W.f = 0;
  firstPlay = false;
  const mine = ++playToken;
  previewSeq++;
  playing = true;
  playStyle();
  $('focusbox').hidden = true;
  try {
    const data = await Bank.prepare(d, W.f, 'still');
    if (playToken !== mine) return;
    render(d, W.f, data);
    updateReadout(true);
    root.dataset.drawn = W.f;
    const time = await SoundBus.play(d, Bank, W.f, muted);
    if (playToken !== mine) {
      SoundBus.halt();
      return;
    }
    let prev = -1;
    async function tick() {
      if (!playing || playToken !== mine) return;
      let f = time();
      if (f > last) {
        pause();
        seekTo(last, false, true);
        return;
      }
      if (f !== prev) {
        try {
          const z = await Bank.prepare(d, f, 'run');
          if (!playing || playToken !== mine) return;
          render(d, f, z);
          root.dataset.drawn = W.f = prev = f;
          updateReadout(true);
        } catch (e) {
          pause();
          bad(e);
          return;
        }
      }
      playId = requestAnimationFrame(tick);
    }
    tick();
  } catch (e) {
    if (playToken === mine) {
      pause();
      bad(e);
    }
  }
}
function drawBox() {
  const c = sel(),
    box = $('focusbox');
  box.hidden = true;
  $('stage').style.cursor = 'pointer';
  if (
    !c ||
    insidePreview ||
    playing ||
    !C.active(c, W.f) ||
    !['graphics', 'text', 'media', 'effect'].includes(c.role) ||
    C.lane(obj(), c).muted ||
    C.lane(obj(), c).locked
  )
    return;
  $('stage').style.cursor = 'move';
  if (c.role === 'graphics' || rightPane !== 'prop') return;
  let [x, y] = Film.atXY(c, W.f),
    w = c.w || Math.min(97, ((Array.from(c.text).length + 1) * c.size) / 10.8),
    h = c.h || ((c.text.split('\n').length * 1.24 + 0.36) * c.size) / 19.2;
  Object.assign(box.style, {
    left: x + '%',
    top: y + '%',
    width: w + '%',
    height: h + '%',
    transform: 'translate(-50%,-50%) rotate(' + c.angle + 'deg)',
  });
  box.hidden = false;
}
function goPosition() {
  pop(
    '跳到指定时间',
    '<label class="control">从开头算起的秒数<input id="goSecond" type="number" step=".001" value="' +
      seconds(W.f) +
      '"></label><p class="quiet">当前第 ' +
      W.f +
      ' 帧，每秒 30 帧。播放区时间码的末两位显示帧号。</p>',
    () => seekTo(C.fnum($('goSecond').value), true, true),
    '定位',
  );
  $('goSecond').select();
}
function help() {
  pop(
    'CUTRIFT  /  使用说明',
    '<h3>本机编辑</h3><p>从左上角新建项目，拖入图片、视频或音频。点击时间线片段以调整时长、构图和转场，拖动两端裁剪。拖动画面调整位置。时间码最后两位是帧号。试听静音不影响导出。</p><h3>键盘</h3><p>空格播放或暂停，方向键逐帧，Shift 加方向键跳一秒，S 分割。⌘ / Ctrl 搭配 K 打开操作面板，D 复制，Z 撤销，Shift Z 重做，S 保存工程。</p><h3>自主导演</h3><p>用命令 cutrift 启动并通过本机 Codex 登录。先核对原片和声音，再决定是否发送。全片视听发送逐帧缩图、原声与选用的配乐。样帧模式发送缩图，可另选转写。模型检查实际导出并可改片，最多四轮调用。</p><h3>保存与分享</h3><p>竖屏 1080 × 1920，30 fps。导入单件上限 96 MB，时间线最长 180 秒。关闭前保存各版本的工程。工程包含导入的媒体、文件名和审片记录，独立对话留在本页。对外分享建议只发导出的 MP4。</p><div id="endLocal"></div>',
  );
  if (sessionCode) {
    $('endLocal').innerHTML = '<button class="line" id="shutdown">关闭本机 Codex 连接</button>';
    $('shutdown').onclick = safe(async () => {
      if (pendingRequest) return tip('请先停止当前对话请求。', true);
      await api('/close', {});
      $('popup').close();
      setOffline('本机连接已关闭，仍可离线编辑。');
    });
  }
}
