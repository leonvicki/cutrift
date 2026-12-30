'use strict';
function newProject() {
  if (!W || busy || pendingRequest || insidePreview) return;
  pop(
    '新建项目',
    '<label class="control">项目名称<input id="newTitle" maxlength="24" placeholder="未命名工程" value=""></label><p class="quiet">1080 × 1920　·　30 fps　·　本机保存</p>',
    () => openWork(nextId(), Project.blank($('newTitle').value.trim() || '未命名工程'), [], true),
    '开始剪辑',
  );
  $('newTitle').focus();
}
function demoChooser() {
  if (!W || busy || pendingRequest || insidePreview) return;
  const library = [
    ['A', '越过昼线', '六个镜头，一段氛围声。逐帧拆解 15 秒预告。', 2],
    ['B', '轨道来信', '更换四个画面，定制 20 秒图文短片。', 3],
  ];
  pop(
    'CUTRIFT  /  示例与模板',
    library
      .map(
        ([k, name, desc, n]) =>
          '<div class="demoRow"><img alt="" src="' +
          embedded[embedded.rush[n].ref] +
          '" data-demo="' +
          n +
          '"><div><h3>' +
          name +
          '</h3><p>' +
          desc +
          '</p><button class="line" id="example' +
          k +
          '">打开独立副本 ' +
          icon('arrow') +
          '</button></div></div>',
      )
      .join('') +
      '<div class="rowbtns"><button class="line" id="clearTemplate">空白图文模板</button><button class="solid" id="clearTime">新建空项目</button></div>',
  );
  for (const [k] of library)
    bindAction('example' + k, async () => {
      $('popup').close();
      await openWork(nextId(), await Bank.built(k));
    });
  bindAction('clearTemplate', async () => {
    $('popup').close();
    await openWork(nextId(), await Bank.built('M'), [], true);
  });
  bindAction('clearTime', () => {
    $('popup').close();
    newProject();
  });
}
function syncMonitor() {
  if (!W) return;
  const length = Math.max(1, C.total(shown()) - 1);
  const el = $('scrub');
  el.max = length;
  el.value = W.f;
  el.style.setProperty('--done', (100 * W.f) / length + '%');
  attr(el, 'aria-valuetext', clockText(W.f));
}
function updateWorkspace() {
  if (!W) return;
  $('createProject').disabled = busy || insidePreview || !!pendingRequest;
  $('actions').disabled = busy;
  root.dataset.empty = String(C.all(obj()).length === 0);
  const key = sel() ? C.srcs(obj(), sel())[0] : null;
  each('.fileTile', (el) => el.classList.toggle('on', el.dataset.id === key));
}
let libraryOwner = null,
  soundOwner = null;
function syncSound() {
  const candidates = obj().lib.filter((m) => m.kind === 'audio');
  const box = $('vSound');
  const old = soundOwner === W ? box.value : null;
  const active = C.all(obj()).find((c) => c.role === 'audio' && candidates.some((m) => m.id === c.src));
  const selected = candidates.find((m) => m.id === (old || active?.src)) || candidates[0];
  box.innerHTML =
    candidates.map((m) => '<option value="' + m.id + '">' + esc(m.name) + '</option>').join('') +
    (!candidates.some((m) => m.ref === 'score') ? '<option value="">内置 · 风与引擎</option>' : '');
  if (selected) box.value = selected.id;
  if (soundOwner !== W) $('vMusic').checked = !!active;
  soundOwner = W;
}
async function selectedSound() {
  const m = C.media(obj(), $('vSound').value);
  if (m && m.kind === 'audio') return { ...m };
  return Bank.add({ id: C.uid('bed'), ref: 'score', name: '风与引擎.wav' });
}
async function selectedSoundData() {
  const a = await selectedSound();
  return Bank.item({ lib: [a] }, a.id).data;
}
function filterFiles() {
  const term = $('filter').value.trim().toLowerCase();
  let n = 0;
  each('.fileTile', (el) => {
    el.hidden = !!term && !el.dataset.filter.includes(term);
    if (!el.hidden) n++;
  });
  txt('fileCount', term ? '已匹配 ' + n + ' 份' : n + ' 份素材');
  $('nothingFound').hidden = n > 0 || !term;
}
function buildLibrary(d, sorted) {
  if (libraryOwner !== W) {
    $('filter').value = '';
    $('filterBar').hidden = true;
    attr($('searchFiles'), 'aria-pressed', false);
    libraryOwner = W;
  }
  const template = !d.reel && C.all(d).some((c) => c.role === 'scene');
  $('slots').hidden = $('bulk').hidden = $('slotTitle').hidden = !template;
  const tiles = (m, slot) => {
    const a = Bank.item(d, m.id),
      k = m.kind;
    const label = m.ref?.startsWith('M') ? exampleRoles[slot] : m.name;
    const kind = { video: '视频', image: '图片', audio: '音频' }[k];
    const dur = k === 'image' ? '' : (m.frames / 30).toFixed(1) + 's';
    const thumb =
      k === 'audio'
        ? '<span class="waveTile">' + icon('note') + '<canvas width="280" height="72"></canvas></span>'
        : '<img src="' + a.thumb + '" loading="eager" alt="" draggable="false">';
    const replace =
      slot != null
        ? '<button class="slotReplace" data-slot="' +
          slot +
          '" id="replace' +
          slot +
          '" title="替换镜头 ' +
          (slot + 1) +
          '">' +
          icon('swap') +
          '</button>'
        : '';
    return (
      '<article class="fileTile" data-type="' +
      k +
      '" data-filter="' +
      esc([label, kind, m.visualNote].filter(Boolean).join(' ').toLowerCase()) +
      '" data-id="' +
      m.id +
      '">' +
      '<button class="thumb" title="' +
      esc(label) +
      ' · 查看所在位置" aria-label="查看 ' +
      esc(label) +
      '" data-drag="' +
      m.id +
      '" draggable="true">' +
      thumb +
      '<span class="mediaBadge">' +
      icon(k === 'video' ? 'video' : k === 'audio' ? 'note' : 'photo') +
      dur +
      '</span></button>' +
      '<div class="fileName"><span title="' +
      esc(label) +
      '">' +
      esc(label) +
      '</span>' +
      replace +
      '<button data-detail="' +
      m.id +
      '" title="素材操作" aria-label="操作 ' +
      esc(label) +
      '">' +
      icon('more') +
      '</button></div>' +
      '<button class="tileAdd" aria-label="添加 ' +
      esc(label) +
      '" title="加到播放头" data-add="' +
      m.id +
      '">' +
      icon('plus') +
      '</button></article>'
    );
  };
  $('slots').innerHTML = template ? d.slots.map((id, j) => tiles(C.media(d, id), j)).join('') : '';
  const list = sorted.filter((a) => !template || !d.slots.includes(a.id));
  $('library').innerHTML = list.map((m) => tiles(m)).join('');
  $('emptyBin').hidden = !!d.lib.length;
  each('.waveTile canvas', (cv) => {
    const g = cv.getContext('2d'),
      wv = Bank.item(d, cv.closest('article').dataset.id).wave;
    if (!wv) return;
    g.fillStyle = '#5cd9bb';
    for (let i = 0; i < 70; i++) {
      const h = 2 + Math.min(68, wv[Math.floor((i * wv.length) / 70)] * 94);
      g.fillRect(i * 4, 36 - h / 2, 2.7, h);
    }
  });
  filterFiles();
  updateWorkspace();
}
function commandMenu() {
  if (busy || !W || document.querySelector('dialog[open]')) return;
  pause();
  const dialog = $('paletteBox'),
    query = $('cmdQuery');
  const actions = [
    ['createProject', '新建空项目'],
    ['open', '打开工程'],
    ['import', '导入素材'],
    ['textTab', '添加字幕'],
    ['save', '保存工程', '⌘ S'],
    ['export', '导出 MP4'],
    ['saveSrt', '导出字幕 SRT'],
    ['split', '分割片段', 'S'],
    ['undo', '撤销', '⌘ Z'],
    ['redo', '重做', '⇧ ⌘ Z'],
    ['duplicate', '复制片段', '⌘ D'],
    ['newTrack', '添加轨道'],
    ['autoOpen', '自主导演 · 全片视听'],
    ['aiTab', 'Codex 剪辑'],
    ['visionOpen', '看图选镜'],
    ['visionLog', '审片记录'],
    ['openFX', '打开动效库'],
    ['markFrame', '圈选精修'],
    ['safe', '切换画面安全线'],
    ['fit', '缩放时间线至窗口'],
    ['enlarge', '大画面预览'],
    ['cases', '示例与模板'],
    ['usageFoot', '使用说明'],
  ]
    .filter(([id]) => !$(id).disabled && !$(id).hidden)
    .map(([id, name, key]) => ({ name, key, go: () => $(id).click() }));
  const clips = insidePreview
    ? []
    : C.all(obj()).map((c) => ({
        name: title(c),
        key: C.lane(obj(), c).id + ' · ' + seconds(c.at) + 's',
        go: () => {
          select(c.id);
          seekTo(c.at, true, true);
        },
      }));
  let index = 0,
    matches = [];
  const render = () => {
    matches = [...actions, ...clips].filter((item) =>
      item.name.toLowerCase().includes(query.value.trim().toLowerCase()),
    );
    index = 0;
    $('matches').innerHTML =
      matches
        .map(
          ({ name, key }, j) =>
            '<button data-cmd="' +
            j +
            '"><span>' +
            esc(name) +
            '</span><small>' +
            esc(key || '') +
            '</small></button>',
        )
        .join('') || '<p>没有匹配项</p>';
    each('[data-cmd]', (b, j) => {
      b.onclick = () => go(j);
    });
    highlight();
  };
  function highlight() {
    each('[data-cmd]', (b, j) => {
      b.classList.toggle('on', index === j);
      if (j === index) b.scrollIntoView({ block: 'nearest' });
    });
  }
  function go(j) {
    if (matches[j]) {
      dialog.close();
      matches[j].go();
    }
  }
  $('cmdClose').onclick = () => dialog.close();
  query.value = '';
  query.oninput = render;
  query.onkeydown = (e) => {
    if (e.isComposing || !matches.length) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      go(index);
    } else if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      index = (index + (e.key === 'ArrowUp' ? -1 : 1) + matches.length) % matches.length;
      highlight();
    }
  };
  dialog.showModal();
  render();
  query.focus();
}
function installWorkspace() {
  document.addEventListener('keydown', (e) => {
    if (
      (e.metaKey || e.ctrlKey) &&
      e.code === 'KeyK' &&
      !e.isComposing &&
      !document.querySelector('dialog[open]')
    ) {
      e.preventDefault();
      commandMenu();
    }
  });
  $('scrub').oninput = safe(() => seekTo(+$('scrub').value, true, true));
  $('searchFiles').onclick = () => {
    const f = $('filterBar');
    f.hidden = !f.hidden;
    attr($('searchFiles'), 'aria-pressed', !f.hidden);
    if (f.hidden) {
      $('filter').value = '';
      filterFiles();
    } else $('filter').focus();
  };
  $('clearFilter').onclick = () => $('searchFiles').click();
  $('filter').oninput = filterFiles;
  $('filter').onkeydown = (e) => {
    if (e.key === 'Escape') $('clearFilter').click();
  };
  $('fileMode').onclick = () => {
    const list = $('mediaPanel').classList.toggle('fileList');
    attr($('fileMode'), 'aria-pressed', list);
    $('fileMode').innerHTML = icon(list ? 'grid' : 'list');
  };
  let depth = 0;
  const hide = () => {
    depth = 0;
    $('dropPanel').hidden = true;
  };
  const hasFiles = (e) => [...e.dataTransfer.types].includes('Files');
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (++depth === 1 && !busy && !insidePreview && !document.querySelector('dialog[open]'))
      $('dropPanel').hidden = false;
  });
  window.addEventListener('dragover', (e) => {
    if (hasFiles(e)) e.preventDefault();
  });
  window.addEventListener('dragleave', (e) => {
    if (hasFiles(e) && --depth <= 0) hide();
  });
  window.addEventListener(
    'drop',
    safe(async (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      const active = !$('dropPanel').hidden;
      hide();
      if (!active || busy || insidePreview || document.querySelector('dialog[open]')) return;
      const files = [...e.dataTransfer.files];
      if (files.length === 1 && /\.(?:json|cutrift)$/i.test(files[0].name)) return openFile(files[0]);
      pause();
      switchPane('media');
      await importFiles({ type: 'library', doc: W, rev: W.rev }, files);
    }),
  );
  window.addEventListener('dragend', hide);
  window.addEventListener('blur', hide);
}
