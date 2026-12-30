'use strict';
let geom = { unit: 1, head: 150, width: 0, len: 600 },
  drag = null;
function rulerWidth() {
  return Math.max(90, $('timelineBody').clientWidth - geom.head - 18);
}
function frameAt(x, hi = false) {
  let rect = $('ruler').getBoundingClientRect();
  return C.step(Math.round((x - rect.left - 7) / geom.unit), 0, hi ? C.MAX - 1 : geom.len - 1);
}
function positionCursor(scroll) {
  const el = $('timelineBody'),
    x = geom.head + 7 + W.f * geom.unit;
  $('cursor').style.left = x + 'px';
  if (scroll) {
    if (x - el.scrollLeft > el.clientWidth - 7) el.scrollLeft = x - geom.head - 24;
    else if (x - el.scrollLeft < geom.head + 4) el.scrollLeft = Math.max(0, x - el.clientWidth * 0.44);
  }
}
function doZoom(v) {
  zoom = C.step(v, 1, 10);
  drawTimeline();
  $('timelineBody').scrollLeft = Math.max(0, geom.unit * W.f - rulerWidth() / 2);
  buttons();
}
function paintWave(cv, c) {
  const m = Bank.item(shown(), c.src);
  if (!m?.wave) return;
  const width = Math.min(4096, Math.max(12, Math.round(geom.unit * c.len))),
    h = 56;
  cv.width = width * 2;
  cv.height = h;
  const g = cv.getContext('2d'),
    wave = m.wave,
    asset = C.media(shown(), c.src),
    f = C.fitFrames(c, asset) || asset.frames;
  g.fillStyle = '#69d9b9';
  for (let i = 0; i < width; i += 2) {
    const at = c.offset * 30 + (i / width) * c.len;
    if (!c.loop && at >= f) break;
    const u = Math.min(
      1,
      c.fadeIn ? ((i / width) * c.len) / c.fadeIn : 1,
      c.fadeOut ? ((1 - i / width) * c.len) / c.fadeOut : 1,
    );
    const d = Math.max(
      1,
      Math.round(
        Math.min(1, (((wave[Math.floor(((at % f) / f) * wave.length)] || 0) * c.volume) / 48) * u) * h,
      ),
    );
    g.fillRect(2 * i, h / 2 - d / 2, 2.8, d);
  }
}
function clipHTML(c, d) {
  const px = c.len * geom.unit,
    str = C.rename(d, c),
    visual = ['media', 'scene'].includes(c.role),
    id = esc(c.id);
  const width = Math.max(2, px - 1.7),
    len = seconds(c.len),
    role = c.role;
  let inside = '';
  if (visual) {
    const sources = C.srcs(d, c);
    for (let i = 0; i < sources.length; i++) {
      const m = Bank.item(d, sources[i]);
      if (!m) continue;
      inside +=
        '<span class="strip" style="left:' +
        (i / sources.length) * 100 +
        '%;width:' +
        100 / sources.length +
        '%;background-image:url(' +
        (Reel.poster(d, c) || m.thumb) +
        ')"></span>';
    }
  }
  if (role === 'audio') inside += '<canvas aria-hidden="true"></canvas>';
  if (width > 25)
    inside +=
      '<span class="clipname">' +
      (c.group && width > 61 ? icon('link') : '') +
      '<span>' +
      esc(str) +
      '</span>' +
      (width > Math.max(120, str.length * 13 + 80) ? '<small>' + len + 's</small>' : '') +
      '</span>';
  return (
    '<button id="clip-' +
    id +
    '" class="clip ' +
    role +
    '" data-uid="' +
    id +
    '" data-at="' +
    c.at +
    '" data-len="' +
    c.len +
    '" aria-label="' +
    esc(str) +
    ' ' +
    len +
    ' 秒" title="' +
    esc(str) +
    ' · ' +
    seconds(c.at) +
    ' 至 ' +
    seconds(C.end(c)) +
    ' 秒" style="left:' +
    (7 + c.at * geom.unit) +
    'px;width:' +
    width +
    'px">' +
    inside +
    '<span class="edge left" data-edge="left"></span><span class="edge right" data-edge="right"></span></button>'
  );
}
function drawTimeline() {
  if (!W) return;
  const h = parseFloat(getComputedStyle($('studio')).getPropertyValue('--head')),
    d = shown(),
    len = C.total(d);
  geom.head = h;
  geom.len = len;
  const w = rulerWidth();
  geom.width = Math.max(w * zoom, 1);
  geom.unit = geom.width / Math.max(len, 30);
  $('board').style.width = geom.head + geom.width + 17 + 'px';
  let gap =
    [1, 2, 3, 5, 10, 15, 30, 60, 90, 150, 300, 450, 600, 900, 1800].find((v) => v * geom.unit > 61) || 1800;
  $('board').style.setProperty('--tick', gap * geom.unit + 'px');
  let t = '';
  for (let f = 0; f <= len; f += gap) {
    const x = 7 + f * geom.unit;
    if (x + 36 > geom.width) break;
    t +=
      '<div class="tick" style="left:' +
      x +
      'px"><span>' +
      (gap < 30 ? seconds(f) + 's' : pad(Math.floor(f / 1800)) + ':' + pad(Math.floor((f % 1800) / 30))) +
      '</span></div>';
    for (let k = 1; k <= 4; k++)
      if (gap >= 5 && f + (k / 5) * gap < len)
        t += '<div class="tick sub" style="left:' + (x + (geom.unit * gap * k) / 5) + 'px"></div>';
  }
  $('ruler').innerHTML = t;
  $('rulerHead').innerHTML = '<span>' + d.tracks.length + ' 轨</span><span>30 fps</span>';
  $('lanes').innerHTML = d.tracks
    .map((t) => {
      let buttons =
        '<button class="trackInfo" data-track="' +
        t.id +
        '" title="编辑 ' +
        esc(t.name) +
        ' 轨道"><b>' +
        t.id +
        '</b><span>' +
        esc(t.name) +
        '</span></button>';
      buttons += ['lock', 'hide']
        .map((k, i) => {
          let audio = t.type === 'audio',
            yes = i ? t.muted : t.locked;
          return (
            '<button class="t' +
            k +
            '" id="' +
            k +
            '-' +
            t.id +
            '" data-' +
            k +
            '="' +
            t.id +
            '" title="' +
            esc(t.name) +
            ' · ' +
            (i ? (yes ? '开启' : audio ? '静音' : '隐藏') : yes ? '解锁' : '锁定') +
            '" aria-pressed="' +
            yes +
            '">' +
            icon(
              !i ? (yes ? 'lock' : 'unlock') : audio ? (yes ? 'silent' : 'sound') : yes ? 'blind' : 'eye',
            ) +
            '</button>'
          );
        })
        .join('');
      let help = {
        audio: '拖入声音，或者添加原声',
        video: '拖入图片或视频，做叠加画面',
        text: '添加字幕，或让 Codex 来剪',
      }[t.type];
      return (
        '<div data-type="' +
        t.type +
        '" data-row="' +
        t.id +
        '" class="laneRow' +
        (t.muted ? ' isMuted' : '') +
        (t.locked ? ' isLocked' : '') +
        '"><div class="trackHead">' +
        buttons +
        '</div><div id="lane-' +
        t.id +
        '" data-lane="' +
        t.id +
        '" class="lane' +
        (!t.clips.length ? ' empty' : '') +
        '" data-help="' +
        help +
        '">' +
        t.clips.map((c) => clipHTML(c, d)).join('') +
        '</div></div>'
      );
    })
    .join('');
  each('.clip.audio canvas', (el) => paintWave(el, C.get(d, el.parentElement.dataset.uid)));
  styleSelection();
  positionCursor(false);
  attr($('ruler'), 'aria-valuemax', len - 1);
  each('.lane', (el) => {
    el.ondragover = (e) => {
      if (insidePreview || busy) return;
      const t = C.by(obj(), el.dataset.lane);
      if (t.locked) return;
      if (assetFocus || e.dataTransfer.types.includes('Files')) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        el.classList.add('hover');
      }
    };
    el.ondragleave = (e) => {
      if (!el.contains(e.relatedTarget)) el.classList.remove('hover');
    };
    el.ondrop = safe(async (e) => {
      e.preventDefault();
      el.classList.remove('hover');
      if (insidePreview || busy) return;
      const id = e.dataTransfer.getData('application/x-cutrift-item'),
        target = el.dataset.lane,
        t = C.by(obj(), target),
        f = frameAt(e.clientX, true);
      if (id && C.media(obj(), id)) addMedia(id, target, f, t.type === 'audio');
      else if (e.dataTransfer.files.length === 1) {
        const file = e.dataTransfer.files[0];
        gate(true, '导入文件…');
        let a;
        try {
          a = await Bank.upload(file);
        } finally {
          gate(false);
        }
        edit((d) => {
          d.lib.push(a);
          let c =
            t.type === 'audio'
              ? C.audioClip(a.id, f, Math.min(C.MAX - f, Math.max(1, Math.floor(a.frames))))
              : C.mediaClip(a.id, f, Math.min(C.MAX - f, Math.max(1, Math.floor(a.frames) || 90)));
          C.put(d, c, target);
          return { go: mid(c), focus: c.id };
        }) && switchPane('prop');
      } else tip('将单份文件拖到轨道，批量素材请用左侧导入。', true);
    });
  });
}
function styleSelection() {
  const all = C.group(shown(), C.get(shown(), W.sel));
  each('.clip', (el) => {
    let selected = el.dataset.uid === W.sel;
    el.classList.toggle('focused', selected);
    el.classList.toggle('bound', !selected && all.some((c) => c.id === el.dataset.uid));
    attr(el, 'aria-pressed', selected);
  });
  each('[data-row]', (row) => row.classList.toggle('chosen', row.dataset.row === W.track));
  each('.asset', (a) =>
    a.classList.toggle(
      'selected',
      all.some((c) => C.srcs(shown(), c).includes(a.dataset.mid)),
    ),
  );
}
function linkSelect() {
  if (sel())
    edit(
      (z, c) => {
        if (c.group) C.unlink(z, c);
        else C.relink(z, c);
      },
      { message: sel().group ? '已解除联动' : '已恢复联动' },
    );
}
function splitSelect() {
  if (!sel() || $('split').disabled) return tip('把播放头移到选中片段内部再分割。', true);
  edit((z, c) => {
    let q = C.split(z, c, W.f);
    return { focus: q.id, message: '在 ' + seconds(W.f) + ' 秒处分割' };
  });
}
function copySelect() {
  if (sel())
    edit((z, c) => {
      const a = C.duplicate(z, c);
      return { focus: a.id, go: mid(a), message: '已在原片段后插入副本' };
    });
}
function deleteSelect() {
  if (sel())
    edit((z, c) => {
      let a = c.at;
      C.remove(z, c, ripple);
      return { focus: null, go: a, message: '已移除片段' };
    });
}
function plusTrack() {
  menu(
    '添加轨道',
    [
      ['V', '画面轨道', '视频、照片或画中画', 'video'],
      ['T', '文字轨道', '动效标题或独立字幕', 'text'],
      ['A', '声音轨道', '音乐、旁白或原声', 'audio'],
    ].map(([k, n, p, type]) => [
      k,
      n,
      p,
      () => {
        if (
          edit((d) => {
            const t = C.addTrack(d, type);
            return { trackId: t.id, focus: null, message: '已添加 ' + t.id };
          })
        ) {
          switchPane('prop');
          $('lane-' + W.track)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      },
    ]),
  );
}
function timelineAction(e) {
  const b = e.target.closest('button');
  if (!b || insidePreview) return;
  if (b.dataset.uid && e.detail === 0) {
    select(b.dataset.uid);
    return;
  }
  if (b.dataset.track) return selectLane(b.dataset.track);
  if (b.dataset.hide || b.dataset.lock) {
    edit((z) => {
      let t = C.by(z, b.dataset.hide || b.dataset.lock);
      if (b.dataset.lock) t.locked = !t.locked;
      else {
        C.ok(!t.locked, '请先解锁轨道');
        t.muted = !t.muted;
      }
    });
  }
}
function nearest(value, c, rightEdge = false, except = []) {
  if (!snap || window.noSnap) return Math.round(value);
  let best = value,
    dist = 7 / geom.unit;
  const pts = [0, W.f, Math.round(value / 30) * 30];
  for (let x of C.all(obj())) if (!except.includes(x.id)) pts.push(x.at, C.end(x));
  for (let f of pts)
    for (let point of rightEdge ? [f, f - c.len] : [f]) {
      let v = Math.abs(value - point);
      if (v < dist) {
        dist = v;
        best = point;
      }
    }
  return Math.round(best);
}
function marker(v, at, n, lane, invalid = false) {
  const m = $('marker'),
    line = $('guideLine'),
    ln = $('lane-' + lane);
  m.hidden = false;
  line.hidden = false;
  m.classList.toggle('error', invalid);
  Object.assign(m.style, {
    left: 7 + geom.head + at * geom.unit + 'px',
    top: ln.getBoundingClientRect().top - $('board').getBoundingClientRect().top + 2 + 'px',
    width: Math.max(2, n * geom.unit - 1) + 'px',
    height: ln.clientHeight - 4 + 'px',
  });
  line.style.left = 7 + geom.head + v * geom.unit + 'px';
}
// For the monitor choose a frame just inside a paper transition. The trim stays frame exact.
function monitorAt(a) {
  const d = a.plan,
    c = C.get(d, a.c.id);
  if (a.kind === 'move') return mid(c);
  const right = a.kind === 'right',
    group = C.group(d, c);
  const scene = group.find((x) => x.role === 'scene');
  let margin = 0;
  if (scene) {
    const items = C.lane(d, scene).clips,
      j = items.indexOf(scene);
    const prev = right ? scene : items[j - 1],
      next = right ? items[j + 1] : scene;
    if (prev && next && C.end(prev) === next.at && next.transition && next.transition !== 'cut')
      margin = Math.min(10, Math.floor(prev.len / 3), Math.floor(next.len / 3));
  } else if (c.role !== 'audio') margin = Math.min(9, Math.floor(c.len / 3), right ? c.fadeOut : c.fadeIn);
  return right ? C.end(c) - 1 - margin : c.at + margin;
}

function showDragPreview(a) {
  if (a.c.role === 'audio' || a.thumbPlanned) return;
  a.thumbPlanned = true;
  const next = async () => {
    if (drag !== a || !a.plan) {
      a.thumbPlanned = false;
      return;
    }
    const f = monitorAt(a),
      d = a.plan,
      serial = ++previewSeq;
    a.previewStarted = true;
    $('focusbox').hidden = true;
    try {
      const textures = await Bank.prepare(d, f);
      if (drag === a && serial === previewSeq && a.plan) {
        render(d, f, textures);
        txt('shot', '调整预览　' + seconds(f) + ' s');
      }
    } catch (e) {
      if (drag === a) tip(e.message, true);
    } finally {
      if (drag === a && a.plan && a.plan !== d) requestAnimationFrame(next);
      else a.thumbPlanned = false;
    }
  };
  requestAnimationFrame(next);
}
function pointerStart(e) {
  if (e.button !== 0 || busy) return;
  const b = e.target.closest('.clip'),
    area = e.target.closest('.lane,#ruler');
  if (!area || e.target.closest('.trackHead') || drag) return;
  pause();
  if (!b || insidePreview) {
    if (area.id !== 'ruler' && !insidePreview) W.track = area.dataset.lane;
    drag = { kind: 'scrub', id: e.pointerId };
    $('timelineBody').setPointerCapture(e.pointerId);
    seekTo(frameAt(e.clientX));
    return;
  }
  e.preventDefault();
  const id = b.dataset.uid,
    c = C.get(obj(), id),
    t = C.lane(obj(), c);
  if (!c) return;
  const initialX = e.clientX,
    x = frameAt(initialX);
  select(id, true, false);
  const g = C.group(obj(), c);
  if (g.some((a) => C.lane(obj(), a).locked)) {
    seekTo(x);
    return tip('片段或关联轨道已锁定。', true);
  }
  drag = {
    kind: e.target.dataset.edge || 'move',
    c,
    initialX,
    y: e.clientY,
    sc: $('timelineBody').scrollLeft,
    id: e.pointerId,
    t,
    mouse: x,
    except: g.map((a) => a.id),
    moved: false,
  };
  $('timelineBody').setPointerCapture(e.pointerId);
}
function pointerMove(e) {
  if (!drag || drag.id !== e.pointerId) return;
  if (drag.kind === 'scrub') {
    seekTo(frameAt(e.clientX));
    return;
  }
  if (drag.kind === 'canvas') return canvasMove(e);
  if (drag.kind === 'height') return sizeMove(e);
  const a = drag,
    c = a.c,
    sc = $('timelineBody');
  if (!a.moved && Math.abs(e.clientX - a.initialX) < 4 && Math.abs(e.clientY - a.y) < 5) return;
  a.moved = true;
  window.noSnap = e.altKey;
  const rect = sc.getBoundingClientRect();
  if (e.clientX > rect.right - 16) sc.scrollLeft += 15;
  else if (e.clientX < rect.left + geom.head + 8) sc.scrollLeft -= 15;
  const df = (e.clientX - a.initialX + sc.scrollLeft - a.sc) / geom.unit;
  const laneAt = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.classList.contains('lane'));
  let target = a.kind === 'move' ? laneAt?.dataset.lane || a.t.id : a.t.id,
    newAt = c.at,
    n = c.len,
    edge = c.at,
    err = '';
  let z = C.cp(obj()),
    copy = C.get(z, c.id),
    dest = C.by(z, target),
    act = '移动',
    sample,
    insert = false;
  try {
    if (a.kind === 'left') {
      newAt = C.step(nearest(c.at + df, c, false, a.except), 0, C.end(c) - 1);
      edge = newAt;
      n = C.end(c) - newAt;
      C.trim(z, copy, newAt);
      act = '裁切起点';
    } else if (a.kind === 'right') {
      let next = nearest(C.end(c) + df, c, false, a.except);
      n = Math.max(1, next - c.at);
      edge = newAt + n;
      C.duration(z, copy, n, ripple);
      act = ripple ? '调时并衔接' : '调整时长';
    } else {
      newAt = C.step(nearest(c.at + df, c, true, a.except), 0, C.MAX - c.len);
      edge = newAt;
      const other = dest.clips.find((o) => o !== copy && C.active(o, frameAt(e.clientX, true)));
      if (other && target === a.t.id && ripple && C.collision(dest, { at: newAt, len: n }, [copy])) {
        let list = dest.clips.filter((o) => o !== copy),
          i = list.indexOf(other) + (frameAt(e.clientX, true) >= mid(other) ? 1 : 0);
        C.before(z, copy, list[i]?.id || 'end');
        newAt = edge = copy.at;
        insert = true;
        act = '调整顺序';
      } else C.move(z, copy, newAt, target);
    }
    C.valid(C.sync(z));
  } catch (x) {
    err = x.message;
  }
  marker(edge, newAt, n, target, !!err);
  a.plan = err ? null : z;
  a.err = err;
  a.at = newAt;
  a.n = n;
  a.target = target;
  a.message =
    act +
    ' · ' +
    target +
    '　' +
    seconds(newAt) +
    ' – ' +
    seconds(newAt + n) +
    ' 秒　时长 ' +
    seconds(n) +
    ' 秒';
  if (a.plan) showDragPreview(a);
  else if (a.previewStarted) {
    a.previewStarted = false;
    seekTo(W.f, false);
  }
  tip(err || a.message);
}
function pointerEnd(e, cancel = false) {
  if (!drag || drag.id !== e.pointerId) return;
  const a = drag;
  drag = null;
  window.noSnap = false;
  $('marker').hidden = $('guideLine').hidden = true;
  if (a.kind === 'height') {
    drawTimeline();
    return;
  }
  if (a.kind === 'canvas') {
    if (cancel || !a.moved) {
      seekTo(W.f, false);
      if (!cancel && !a.moved) toggle();
      return;
    }
    return edit(
      (z, c) => {
        C.can(z, c);
        Object.assign(c, a.position);
      },
      { message: '已更新画布位置' },
    );
  }
  if (a.kind === 'scrub') return;
  if (cancel) {
    if (a.previewStarted) seekTo(W.f, false);
    return;
  }
  if (!a.moved) {
    seekTo(C.step(a.mouse, a.c.at, C.end(a.c) - 1));
    return;
  }
  if (!a.plan) {
    if (a.previewStarted) seekTo(W.f, false);
    tip(a.err || '当前不能移动到该位置。', true);
    return;
  }
  if (JSON.stringify(obj()) !== JSON.stringify(a.plan))
    commit(a.plan, { focus: a.c.id, go: monitorAt(a), message: a.message });
  else if (a.previewStarted) seekTo(W.f, false);
}
function canvasStart(e) {
  if (e.button !== 0 || busy || drag) return;
  const c = sel(),
    box = $('stage').getBoundingClientRect();
  if (
    !insidePreview &&
    c &&
    ['text', 'graphics', 'media', 'effect'].includes(c.role) &&
    C.active(c, W.f) &&
    !C.lane(obj(), c).locked &&
    !playing
  ) {
    drag = { kind: 'canvas', id: e.pointerId, initialX: e.clientX, y: e.clientY, c, box, moved: false };
    $('stage').setPointerCapture(e.pointerId);
  } else toggle();
}
function canvasMove(e) {
  const a = drag,
    dx = e.clientX - a.initialX,
    dy = e.clientY - a.y;
  if (!a.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
  a.moved = true;
  let p = {
    x: stamp(C.step(a.c.x + (100 * dx) / a.box.width, 0, 100)),
    y: stamp(C.step(a.c.y + (100 * dy) / a.box.height, 0, 100)),
  };
  if (a.c.pan) {
    p.x2 = stamp(C.step(a.c.x2 + p.x - a.c.x, 0, 100));
    p.y2 = stamp(C.step(a.c.y2 + p.y - a.c.y, 0, 100));
  }
  a.position = p;
  const d = C.cp(obj());
  Object.assign(C.get(d, a.c.id), p);
  let f = W.f,
    ticket = ++previewSeq;
  Bank.prepare(d, f)
    .then((m) => {
      if (drag === a && ticket === previewSeq) {
        render(d, f, m);
        if (!$('focusbox').hidden) {
          $('focusbox').style.left = p.x + '%';
          $('focusbox').style.top = p.y + '%';
        }
      }
    })
    .catch(bad);
  tip('画布中心位置　' + p.x.toFixed(1) + '%　' + p.y.toFixed(1) + '%');
}
function sizeMove(e) {
  let value = C.step(drag.h + drag.y - e.clientY, 182, Math.max(230, innerHeight - 392));
  root.style.setProperty('--bottom', value + 'px');
  attr($('sizer'), 'aria-valuenow', Math.round(value));
}
