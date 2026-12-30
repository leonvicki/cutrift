'use strict';
let activeCell = 0,
  newStyle = 'plate',
  importAction = null;
const fieldNames = (id) => C.labels[id];
const exampleRoles = ['第一组开场', '第一组近景', '第二组特写', '第二组全貌'];
function mediaView() {
  const d = obj();
  const sorted = d.reel
    ? [...d.lib].sort((a, b) => {
        const list = C.all(d)
          .filter((c) => c.role === 'media' || c.role === 'audio')
          .map((c) => c.src);
        return (
          (list.includes(a.id) ? list.indexOf(a.id) : 1e4) -
          (list.includes(b.id) ? list.indexOf(b.id) : 1e4)
        );
      })
    : d.lib;
  buildLibrary(d, sorted);
  each('[data-drag]', (a) => {
    a.ondragstart = (e) => {
      pause();
      assetFocus = a.dataset.drag;
      e.dataTransfer.setData('application/x-cutrift-item', assetFocus);
      e.dataTransfer.effectAllowed = 'copy';
    };
    a.ondragend = () => {
      assetFocus = null;
      each('.lane.hover', (el) => el.classList.remove('hover'));
    };
  });
  each('[data-slot]', (b) => (b.onclick = () => chooseFiles('slot', +b.dataset.slot)));
  each('[data-add]', (b) => (b.onclick = () => addMedia(b.dataset.add)));
  each('[data-audio]', (b) => (b.onclick = () => addMedia(b.dataset.audio, null, W.f, true)));
  each('[data-detail]', (b) => (b.onclick = () => mediaMenu(b.dataset.detail)));
  each(
    '.thumb',
    (b) =>
      (b.onclick = () => {
        const id = b.dataset.drag;
        const clips = C.all(d).filter((c) => C.srcs(d, c).includes(id) && c.role !== 'audio');
        if (!clips.length) return mediaMenu(id);
        let j = clips.findIndex((c) => c.id === W.sel);
        let c = clips[(j + 1) % clips.length];
        select(c.id, false, false);
        seekTo(mid(c), true, true);
        tip(C.media(d, id).name + ' 在 ' + clips.length + ' 处使用。再次点击查看下一处。');
      }),
  );
}
function mediaMenu(id) {
  let d = obj(),
    m = C.media(d, id),
    links = C.all(d).filter((c) => C.srcs(d, c).includes(id)),
    rows = [['＋', '加入到播放头', '', '']];
  rows[0][3] = () => addMedia(id);
  if (m.audio && m.kind === 'video')
    rows.push(['♫', '加入这段视频的声音', '', () => addMedia(id, null, W.f, true)]);
  links.forEach((c) => rows.push([C.lane(d, c).id, title(c), seconds(c.at) + ' 秒', () => select(c.id)]));
  if (!d.slots.includes(id) && !links.length && !d.reel?.mapping.some((q) => q.key === id))
    rows.push([
      '−',
      '从当前工程移除',
      '保留原文件',
      () =>
        edit((z) => {
          z.lib = z.lib.filter((a) => a.id !== id);
        }),
    ]);
  menu(m.name, rows);
}
function addMedia(id, laneId = null, f = W.f, sound = false) {
  const a = C.media(obj(), id),
    audio = sound || a.kind === 'audio',
    t = laneId ? C.by(obj(), laneId) : null;
  const wantVideo = !audio;
  if (t && ((t.type !== 'video' && wantVideo) || (t.type !== 'audio' && audio)))
    return tip('请拖到相同类型的轨道。', true);
  let len = audio ? Math.round(a.frames) : a.kind === 'image' ? 90 : Math.max(1, Math.floor(a.frames));
  len = Math.min(len, C.MAX - f);
  if (t) {
    const next = t.clips.find((c) => c.at > f);
    if (next) len = Math.min(len, next.at - f);
  }
  let overlay =
    wantVideo &&
    obj().tracks.some((t) => t.type === 'video' && t.clips.some((c) => C.active(c, f))) &&
    laneId !== 'V1';
  edit((d) => {
    const c = audio
      ? C.audioClip(id, f, len)
      : overlay
        ? C.mediaClip(id, f, len, 71, 68, 42, 27)
        : C.mediaClip(id, f, len);
    if (overlay) {
      c.mask = 'round';
      c.outline = 6;
    }
    C.put(d, c, laneId || 'auto');
    return { focus: c.id, go: Math.min(f + Math.floor(c.len * 0.33), f + 15), message: '已加入 ' + a.name };
  }) && switchPane('prop');
}
function chooseFiles(type, n) {
  if (insidePreview) return tip('请先退出方案试播。', true);
  pause();
  importAction = { type, n, doc: W, rev: W.rev, id: W.sel };
  $('file').value = '';
  $('file').multiple = ['bulk', 'library'].includes(type);
  $('file').accept =
    type === 'library' || (type === 'current' && sel()?.role === 'audio')
      ? 'video/mp4,video/webm,video/quicktime,audio/*' +
        (type === 'library' ? ',image/jpeg,image/png,image/avif,image/webp' : '')
      : 'image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,video/quicktime';
  $('file').click();
}
async function importFiles(op, files) {
  if (!files.length || !op) return;
  if (op.type === 'bulk') {
    if (files.length !== 4) throw Error('整组替换要同时选择 4 份文件，工程未改动。');
    files.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
    return ask(
      '按以下顺序一起替换？',
      files.map((f, i) => '0' + (i + 1) + '　' + f.name).join('\n') +
        '\n只改变关联位置。已单独指定的镜头仍保留。',
      () => importSet(op, files),
      '全部替换',
    );
  }
  return importSet(op, files);
}
async function importSet(op, files) {
  if (op.doc !== W || op.rev !== W.rev) throw Error('工程已切换，请重新选择文件。');
  if (obj().lib.length + files.length > 80 || files.reduce((s, f) => s + f.size, 0) > 336 * 1024 * 1024)
    throw Error('这批文件过多或过大，请先裁短素材。');
  const z = C.cp(obj());
  let rows = [];
  gate(true, '检查素材格式和轨道…');
  try {
    for (let file of files) rows.push(await Bank.upload(file));
    z.lib.push(...rows);
    if (['bulk', 'slot'].includes(op.type)) {
      for (let [i, m] of rows.entries()) {
        const j = op.type === 'bulk' ? i : op.n;
        if (m.kind === 'audio') throw Error('项目图片位置需要画面');
        const prior = z.slots[j];
        z.slots[j] = m.id;
        for (let c of C.all(z))
          for (let cell of c.cells || [])
            if (cell.slot === j && !cell.src) {
              C.can(z, c);
              Object.assign(cell, { scale: 1, dx: 0, dy: 0, offset: 0, rate: 1 });
            }
        if (!C.all(z).some((c) => C.srcs(z, c).includes(prior)) && !z.slots.includes(prior))
          z.lib = z.lib.filter((a) => a.id !== prior);
      }
    }
    if (op.type === 'current') C.replace(z, C.get(z, op.id), op.n, rows[0].id);
    if (rows.some((m) => m.kind === 'audio') && ['slot', 'bulk'].includes(op.type))
      throw Error('请使用画面素材');
    C.valid(C.sync(z));
    const raw = z.lib.filter((a) => !a.ref).reduce((n, a) => n + Bank.item(z, a.id).data.length, 0);
    if (raw > 450000000) throw Error('工程素材总量过大，请减少素材或先压缩。');
  } finally {
    gate(false);
  }
  commit(z, {
    message:
      op.type === 'library'
        ? '已导入 ' + rows.length + ' 份，可拖入轨道'
        : op.type === 'current'
          ? '只替换了这个片段'
          : '已同步替换关联位置',
  });
}
function formHTML(k) {
  const i = C.fields.indexOf(k),
    color = C.colors.includes(k);
  return (
    '<label class="control ' +
    (['date', 'chapter'].includes(k) || color ? '' : 'wide') +
    '">' +
    C.labels[k] +
    '<input data-field="' +
    k +
    '" id="f-' +
    k +
    '" type="' +
    (color ? 'color' : 'text') +
    '" maxlength="' +
    C.caps[i] +
    '" ' +
    (['date', 'chapter', 'note', 'invite'].includes(k) ? 'placeholder="可不填"' : '') +
    '></label>'
  );
}
function initFields() {
  $('fields').innerHTML = C.fields.slice(0, 7).map(formHTML).join('');
  $('words').innerHTML = C.keys
    .filter((k) => k !== 'title')
    .map(formHTML)
    .join('');
  $('palette').innerHTML = C.colors.map(formHTML).join('');
  each('[data-field]', (el) => {
    const k = el.dataset.field;
    el.onfocus = () => {
      if (C.colors.includes(k)) return;
      const n = C.keys.includes(k) ? C.keys.indexOf(k) : 5;
      const a = C.all(obj()).find((c) => c.role === 'graphics' && c.shot === n);
      if (a) {
        select(a.id, false, false);
        seekTo(mid(a), true, true);
      }
    };
    el.oninput = () => {
      const good = edit(
        (d) => {
          C.ok(!C.hooked(d, k), '关联轨道已锁定');
          d.p[k] = el.value;
        },
        { keep: true, key: 'field.' + k },
      );
      if (!good) el.value = obj().p[k];
    };
    el.onblur = () => {
      editKey = '';
      if (rightPane === 'prop') properties();
    };
  });
  const tones = [
    ['#D93920', '#FFF2D8', '#351A12'],
    ['#116453', '#F1F6DE', '#132E28'],
    ['#254CA5', '#F4F2E7', '#131F3B'],
    ['#81326A', '#FDEBDC', '#311729'],
  ];
  $('tones').innerHTML = tones
    .map(
      (ar, i) =>
        '<button id="tone' +
        i +
        '" title="' +
        ['番茄红', '松叶绿', '蓝莓蓝', '李子紫'][i] +
        '" style="background:linear-gradient(to right,' +
        ar[0] +
        ' 50%,' +
        ar[1] +
        ' 50% 78%,' +
        ar[2] +
        ' 78%)"></button>',
    )
    .join('');
  tones.forEach(
    (ar, i) =>
      ($('tone' + i).onclick = () =>
        edit((d) => {
          C.ok(!C.hooked(d, 'accent'), '请先解锁相关轨道');
          C.colors.forEach((k, j) => (d.p[k] = ar[j]));
        })),
  );
  $('resetStore').onclick = () =>
    ask(
      '恢复当前版本的初始文案？',
      '仅恢复打开时的文字和配色，时间线和素材保持不变。',
      () =>
        edit((d) => {
          C.ok(!d.tracks.some((t) => t.locked && t.type !== 'audio'), '请解锁关联轨道');
          d.p = { ...W.original.p };
        }),
      '恢复',
    );
  $('templates').innerHTML = ['plain', 'plate', 'tag', 'ticket']
    .map(
      (k, i) =>
        '<button id="style' +
        k +
        '" data-style="' +
        k +
        '" aria-pressed="' +
        (k === newStyle) +
        '"><span class="sample sty-' +
        k +
        '">' +
        ['白字', '深色底', '品牌色', '纸签'][i] +
        '</span></button>',
    )
    .join('');
  each(
    '[data-style]',
    (b) =>
      (b.onclick = () => {
        newStyle = b.dataset.style;
        each('[data-style]', (el) => attr(el, 'aria-pressed', b === el));
      }),
  );
  $('addText').onclick = () => {
    if (!$('newText').value.trim()) return tip('请填写要加的字幕。', true);
    const yes = edit((d) => {
      const c = C.textClip($('newText').value.trim(), W.f, C.fnum($('newLen').value), 50, +$('newY').value);
      c.style = newStyle;
      C.put(d, c);
      return { focus: c.id, go: mid(c), message: '已加入可单独移动的字幕' };
    });
    if (yes) switchPane('prop');
  };
}
function fillForm() {
  const isTemplate = C.all(obj()).some((c) => c.role === 'graphics');
  $('storePanel').dataset.template = String(isTemplate);
  each('[data-field]', (el) => (el.value = obj().p[el.dataset.field]));
  txt(
    'storeNotice',
    isTemplate
      ? '改动会同步到模板中所有关联画面。'
      : '项目名用于识别工程。要更换字幕，请点时间线上的文字片段。',
  );
}
function input(label, k, v, options = {}) {
  const { type = 'number', min = 0, max = 180, step = 0.001, wide = false, limit = 100 } = options;
  return (
    '<label class="control ' +
    (wide ? 'wide' : '') +
    '">' +
    esc(label) +
    '<input id="p-' +
    k +
    '" data-prop="' +
    k +
    '" type="' +
    type +
    '" value="' +
    esc(v) +
    '" ' +
    (type === 'number'
      ? ' min="' + min + '" max="' + max + '" step="' + step + '"'
      : ' maxlength="' + limit + '"') +
    '></label>'
  );
}
const grid = (...a) => '<div class="gridform">' + a.join('') + '</div>';
function choose(label, k, v, pairs, wide = false) {
  return (
    '<label class="control ' +
    (wide ? 'wide' : '') +
    '">' +
    label +
    '<select id="p-' +
    k +
    '" data-prop="' +
    k +
    '">' +
    pairs
      .map(
        ([val, name]) =>
          '<option value="' +
          esc(val) +
          '" ' +
          (String(v) === String(val) ? 'selected' : '') +
          '>' +
          esc(name) +
          '</option>',
      )
      .join('') +
    '</select></label>'
  );
}
function range(label, k, v, min = 0, max = 100, step = 1) {
  return (
    '<div class="numrow"><label for="r-' +
    k +
    '">' +
    label +
    '</label><input id="r-' +
    k +
    '" type="range" data-slider="' +
    k +
    '" value="' +
    v +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '"><input id="p-' +
    k +
    '" aria-label="' +
    label +
    '数值" type="number" data-prop="' +
    k +
    '" value="' +
    v +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '"></div>'
  );
}
const groupHTML = (name, html) => '<div class="group"><h3>' + esc(name) + '</h3>' + html + '</div>';
const check = (label, k, v) =>
  '<label class="check"><input id="p-' +
  k +
  '" data-prop="' +
  k +
  '" type="checkbox" ' +
  (v ? 'checked' : '') +
  '>' +
  label +
  '</label>';
const btn = (id, label, cl = 'line') => '<button class="' + cl + '" id="' + id + '">' + label + '</button>';
const actions = (...a) => '<div class="actions">' + a.join('') + '</div>';
function bindAction(id, fn) {
  if ($(id)) $(id).onclick = safe(fn);
}
function trackProp(t) {
  if (!t) return '<p>点击一个片段查看属性。</p>';
  return (
    '<div class="metahead"><span class="pill">' +
    t.id +
    '</span><h2>' +
    esc(t.name) +
    '</h2></div>' +
    input('轨道名称', 'name', t.name, { type: 'text', limit: 28 }) +
    actions(btn('rise', '上移一层'), btn('fall', '下移一层')) +
    actions(
      btn('lockTrack', t.locked ? '解锁轨道' : '锁定轨道'),
      btn('muteTrack', t.muted ? '重新开启' : t.type === 'audio' ? '静音' : '隐藏'),
    ) +
    '<p class="quiet">当前共有 ' +
    t.clips.length +
    ' 个片段。画面和文字按轨道从上到下叠放，锁定可防止误改。</p>' +
    actions(btn('deleteTrack', '移除这条轨道', 'line accent'))
  );
}
function trackChanges(t) {
  const act = (id, fn) =>
    bindAction(id, () =>
      edit((d) => {
        let a = C.by(d, t.id);
        C.ok(!a.locked || id === 'lockTrack', '轨道已锁定');
        fn(a, d);
      }),
    );
  act('lockTrack', (a) => (a.locked = !a.locked));
  act('muteTrack', (a) => (a.muted = !a.muted));
  for (let [k, dir] of [
    ['rise', -1],
    ['fall', 1],
  ]) {
    $(k).disabled = ![...obj().tracks][obj().tracks.indexOf(t) + dir];
    act(k, (a, z) => {
      let i = z.tracks.indexOf(a);
      C.ok(!z.tracks[i + dir].locked, '相邻轨道已锁定');
      z.tracks.splice(i, 1);
      z.tracks.splice(i + dir, 0, a);
    });
  }
  bindAction('deleteTrack', () =>
    ask(
      '移除「' + t.name + '」？',
      '移除轨道和其中的 ' + t.clips.length + ' 个片段。其他轨道的联动片段会解除绑定。',
      () =>
        edit((d) => {
          const a = C.by(d, t.id);
          C.ok(!a.locked, '轨道已锁定');
          C.ok(d.tracks.length > 1, '至少保留一条轨道');
          for (let c of a.clips) if (c.group) C.unlink(d, c);
          d.tracks = d.tracks.filter((u) => u !== a);
          return { focus: null, trackId: d.tracks[0].id };
        }),
      '移除',
    ),
  );
}
const sourcePairs = (c) =>
  obj()
    .lib.filter((m) => (c.role === 'audio' ? C.soundOK(m) : m.kind !== 'audio' && !m.ref?.startsWith('M')))
    .map((a) => [a.id, a.name]);
function properties() {
  const d = obj(),
    c = sel(),
    t = trackOf(c),
    box = $('propPanel');
  if (!t) {
    box.innerHTML = '<p>请选择片段或轨道。</p>';
    return;
  }
  let content = '';
  if (!c) {
    content = trackProp(t);
  } else {
    content =
      '<div class="metahead"><span class="pill">' +
      t.id +
      '</span><h2>' +
      esc(title(c)) +
      '</h2>' +
      btn('toLane', '轨道设置') +
      '</div>';
    if (t.locked) content += '<p class="caution">轨道已锁定，解锁后可编辑。</p>';
    if (c.tail) content += '<p class="reason">落款会跟随片尾。手动移动后可独立排放。</p>';
    content += Reel.reason(d, c);
    content +=
      grid(
        input('开始 · 秒', 'at', seconds(c.at)),
        input('时长 · 秒', 'len', seconds(c.len), { min: 0.033 }),
      ) +
      '<p class="quiet" id="extent">结束 ' +
      seconds(C.end(c)) +
      ' 秒　·　' +
      c.len +
      ' 帧' +
      (c.group ? '　·　画面与字联动' : '') +
      '</p>';
    if (c.role === 'scene' || c.role === 'graphics') {
      const k = C.keys[c.shot];
      content += groupHTML(
        '模板文案',
        input(C.labels[k], 'titleText', d.p[k], { type: 'text', limit: C.caps[C.fields.indexOf(k)] }) +
          actions(btn('editStore', '全部活动信息'), btn('propLink', c.group ? '解除联动' : '恢复联动')),
      );
    }
    if (['scene', 'media', 'audio'].includes(c.role)) {
      if (activeCell >= (c.cells?.length || 1)) activeCell = 0;
      const cell = c.cells ? c.cells[activeCell] : c,
        m = C.media(d, c.cells ? C.source(d, cell) : c.src);
      let sub =
        c.cells?.length > 1
          ? choose('修改位置', 'cell', activeCell, [
              [0, c.shot === 5 ? '左图' : '上图'],
              [1, c.shot === 5 ? '右图' : '下图'],
            ]) + '<br>'
          : '';
      sub += choose(
        '片段素材',
        'src',
        cell.src,
        [
          ...(c.cells
            ? [['', '跟随 0' + (cell.slot + 1) + ' · ' + C.media(d, d.slots[cell.slot]).name]]
            : []),
          ...sourcePairs(c),
        ],
        true,
      );
      sub += actions(btn('replaceOne', '单独换文件'), c.cells ? btn('resetCell', '恢复关联') : '');
      if (m.kind === 'video' || c.role === 'audio') {
        sub += grid(
          input('素材入点 · 秒', 'offset', stamp(cell.offset), {
            max: Math.max(0, (m.frames - 1) / 30),
            wide: c.role === 'audio',
          }),
          c.role === 'audio'
            ? ''
            : input('素材速度 · 倍', 'rate', cell.rate, { min: 0.25, max: 4, step: 0.05 }),
        );
        sub +=
          '<p class="quiet">源长 ' +
          seconds(m.frames) +
          ' 秒' +
          (c.role !== 'audio' && cell.offset * 30 + cell.rate * c.len > m.frames + 1
            ? '，超出部分定格。'
            : '') +
          '</p>';
      }
      content += groupHTML(c.role === 'audio' ? '声音来源' : '画面来源', sub);
      if (c.role !== 'audio') {
        content += groupHTML(
          '素材裁切',
          range('放大 %', 'scale', stamp(cell.scale * 100), 100, 400) +
            range('水平偏移', 'dx', stamp(cell.dx * 100), -50, 50) +
            range('垂直偏移', 'dy', stamp(cell.dy * 100), -50, 50) +
            actions(btn('resetCrop', '重置构图')),
        );
      }
      if (c.role === 'media')
        content += groupHTML(
          '衔接与影调',
          choose('从同轨相邻的上一镜进入', 'transition', c.transition || 'cut', [
            ['cut', '直接切换'],
            ['dissolve', '叠化'],
            ['slide', '向左推'],
            ['iris', '圆形揭开'],
            ['diagonal', '斜向划过'],
            ['lift', '向上推'],
            ['shutters', '百叶开合'],
            ['flare', '暖光掠过'],
          ]) +
            (c.transition && c.transition !== 'cut'
              ? range('转场帧数', 'joinFrames', c.joinFrames || 8, 3, 21)
              : '') +
            choose('调色', 'look', c.look || 'natural', [
              ['natural', '原色'],
              ['warmth', '暖调'],
              ['dusk', '暗角'],
              ['cool', '清冷'],
              ['print', '哑光'],
            ]) +
            (c.look && c.look !== 'natural' ? range('强度 %', 'strength', c.strength ?? 40, 0, 100) : ''),
        );
      if (c.role === 'scene')
        content += groupHTML(
          '进入转场',
          choose('与前一镜相接时', 'transition', c.transition, [
            ['paper', '星纹纸幕'],
            ['fade', '淡过深色'],
            ['cut', '直接切换'],
          ]),
        );
    }
    if (c.role === 'audio')
      content += groupHTML(
        '混音',
        range('音量 %', 'volume', c.volume, 0, 200) +
          check('循环播放素材', 'loop', c.loop) +
          check('跟随画面总长', 'follow', c.follow) +
          check('智能伸缩，保持音高', 'adapt', C.smart(c, C.media(d, c.src))) +
          '<p class="quiet">' +
          (C.fitFrames(c, C.media(d, c.src)) ? '已适配配乐长度，保留尾奏。' : '') +
          '跟随开启且入点为零时，60 秒内的音源可适配到原长的 75%–135%。范围外按循环设置播放。单独调时或移动会解除跟随。</p>',
      );
    if (c.role === 'effect') content += Studio.controls(c);
    if (c.role === 'text')
      content += groupHTML(
        '独立字幕',
        '<label class="control">内容<textarea rows="2" maxlength="100" id="p-text" data-prop="text">' +
          esc(c.text) +
          '</textarea></label>' +
          range('字号', 'size', c.size, 24, 220) +
          grid(
            choose('底板', 'style', c.style, [
              ['plain', '无底色'],
              ['plate', '深色底'],
              ['tag', '品牌色'],
              ['ticket', '纸签'],
              ['film', '电影字幕'],
              ['studio', '署名落款'],
              ['serif', '轻宋体'],
              ['big', '海报黑体'],
              ['bubble', '左侧气泡'],
              ['reply', '右侧气泡'],
            ]),
            input('字色', 'color', c.color, { type: 'color' }),
            choose(
              '出现',
              'animation',
              c.animation,
              [
                ['none', '无动画'],
                ['pop', '弹入'],
                ['rise', '升起'],
                ['track', '字距收拢'],
                ['ink', '逐字出现'],
              ],
              true,
            ),
          ) +
          '<p class="quiet">底色和文字过于接近时，自动提高文字对比度。</p>',
      );
    if (c.role === 'media')
      content += groupHTML(
        '画面布局',
        grid(
          input('宽度 %', 'w', c.w, { min: 5, max: 200, step: 1 }),
          input('高度 %', 'h', c.h, { min: 5, max: 200, step: 1 }),
          choose('形状', 'mask', c.mask, [
            ['rect', '方形'],
            ['round', '圆角'],
            ['circle', '椭圆'],
          ]),
          choose('适配', 'fit', c.fit, [
            ['cover', '铺满'],
            ['contain', '完整'],
            ['frame', '留边'],
          ]),
          choose(
            '运镜',
            'motion',
            c.motion || 'hold',
            [
              ['hold', '固定'],
              ['push', '缓慢推近'],
              ['pull', '缓慢后退'],
            ],
            true,
          ),
        ) +
          range('描边', 'outline', c.outline, 0, 30) +
          actions(btn('fillScreen', '铺满画布'), btn('pictureIn', '画中画')),
      );
    if (['media', 'text', 'graphics', 'effect'].includes(c.role))
      content += groupHTML(
        '画布位置',
        grid(
          input('横向中心 %', 'x', c.x, { max: 100, step: 1 }),
          input('纵向中心 %', 'y', c.y, { max: 100, step: 1 }),
        ) +
          (c.role === 'graphics'
            ? range('比例 %', 'zoom', Math.round(c.zoom * 100), 20, 300)
            : range('角度', 'angle', c.angle, -180, 180) +
              check('从起点移动到终点', 'pan', c.pan) +
              (c.pan
                ? grid(
                    input('终点水平 %', 'x2', c.x2, { max: 100 }),
                    input('终点垂直 %', 'y2', c.y2, { max: 100 }),
                  )
                : '')),
      );
    content += groupHTML(
      c.role === 'audio' ? '声音渐变' : '透明度和渐变',
      (c.role === 'audio' ? '' : range('不透明 %', 'opacity', c.opacity)) +
        grid(
          input('淡入 · 秒', 'fadeIn', seconds(c.fadeIn)),
          input('淡出 · 秒', 'fadeOut', seconds(c.fadeOut)),
        ),
    );
  }
  box.innerHTML = content;
  if (c) {
    if (c.role === 'effect') Studio.bindControls(c);
    bindAction('toLane', () => selectLane(t.id));
    bindAction('editStore', () => switchPane('store'));
    bindAction('propLink', linkSelect);
    bindAction('replaceOne', () => chooseFiles('current', activeCell));
    bindAction('resetCell', () => propEdit('src', ''));
    bindAction('resetCrop', () =>
      edit((z, a) => {
        C.can(z, a);
        Object.assign(a.cells?.[activeCell] || a, { dx: 0, dy: 0, scale: 1 });
      }),
    );
    bindAction('fillScreen', () =>
      edit((z, a) => {
        C.can(z, a);
        Object.assign(a, {
          x: 50,
          y: 50,
          w: 100,
          h: 100,
          angle: 0,
          pan: false,
          mask: 'rect',
          fit: 'cover',
          outline: 0,
        });
      }),
    );
    bindAction('pictureIn', () =>
      edit((z, a) => {
        C.can(z, a);
        Object.assign(a, { x: 71, y: 68, w: 42, h: 27, angle: 0, pan: false, mask: 'round', outline: 6 });
      }),
    );
    if (t.locked)
      each(
        '#propPanel input,#propPanel select,#propPanel textarea,#propPanel button:not(#toLane)',
        (e) => (e.disabled = true),
      );
  } else trackChanges(t);
  each('[data-prop]', (el) => {
    const k = el.dataset.prop;
    if (['text', 'color', 'textarea'].includes(el.type)) {
      el.oninput = () => propEdit(k, el.value, true);
      el.onblur = () => {
        editKey = '';
        fillForm();
      };
    } else {
      el.onchange = () => propEdit(k, el.type === 'checkbox' ? el.checked : el.value);
      el.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing) el.blur();
      };
    }
  });
  each('[data-slider]', (el) => {
    el.oninput = () => {
      let k = el.dataset.slider;
      $('p-' + k).value = el.value;
      propEdit(k, el.value, true);
    };
    el.onchange = () => {
      editKey = '';
    };
  });
}
function propEdit(k, v, keep = false) {
  if (k === 'cell') {
    activeCell = Number(v);
    properties();
    return;
  }
  const done = edit(
    (d, c) => {
      if (k === 'name') {
        let t = C.by(d, W.track);
        C.ok(!t.locked && v.trim(), '轨道已锁定或名称为空');
        t.name = v;
        return;
      }
      const t = C.can(d, c),
        q = c.cells?.[activeCell] || c;
      if (k === 'at') {
        C.move(d, c, C.fnum(v));
        return { go: mid(c) };
      }
      if (k === 'len') {
        C.duration(d, c, C.fnum(v), ripple);
        return { go: C.active(c, W.f) ? W.f : mid(c) };
      }
      if (k === 'titleText') {
        const a = C.keys[c.shot];
        C.ok(!C.hooked(d, a), '请先解锁文字轨');
        d.p[a] = v;
        return;
      }
      if (k === 'src') {
        if (!v && c.cells) {
          Object.assign(q, { src: '', offset: 0, dx: 0, dy: 0, scale: 1, rate: 1 });
        } else C.replace(d, c, activeCell, v);
        return;
      }
      if (k === 'transition' && c.role === 'media' && v !== 'cut' && !c.joinFrames) c.joinFrames = 8;
      if (k === 'look' && v !== 'natural' && !c.strength) c.strength = 40;
      if (['strength', 'joinFrames'].includes(k)) {
        c[k] = C.num(v);
        return;
      }
      if (['scale', 'dx', 'dy'].includes(k)) q[k] = C.num(v) / 100;
      else if (['rate', 'offset'].includes(k)) q[k] = C.num(v);
      else if (k === 'zoom') c.zoom = C.num(v) / 100;
      else if (k === 'fadeIn' || k === 'fadeOut') c[k] = C.fnum(v);
      else if (
        [
          'text',
          'color',
          'fit',
          'mask',
          'style',
          'transition',
          'look',
          'motion',
          'animation',
          'loop',
          'pan',
          'follow',
          'adapt',
        ].includes(k)
      ) {
        if (k === 'follow' && !v) C.pinFit(d, c);
        if (k === 'adapt' && !v) delete c.holdFit;
        c[k] = v;
        if (k === 'follow' && v) c.loop = true;
      } else if (Object.hasOwn(c, k)) c[k] = C.num(v);
    },
    { keep, key: keep ? W.sel + '.' + k : '' },
  );
  if (!done && keep) properties();
  if (!keep) editKey = '';
}
