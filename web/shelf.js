'use strict';
const Shelf = (() => {
  const call = (act, data = {}, signal) => api('/shelf', { act, ...data }, signal);
  const sid = (n) => 'S' + pad(n + 1),
    inBank = (m) => Bank.item({ lib: [m] }, m.id);
  const duration = (s) => (s ? Number(s).toFixed(2) + 's' : '照片'),
    ct = (t) => (t / 1000).toFixed(2);
  const status = (msg, err = false) => {
    txt('sStatus', msg);
    $('sStatus').classList.toggle('warning', err);
  };
  const ok = C.ok,
    listen = (id, fn) => {
      $(id).onclick = handled(fn);
    };
  let list = [],
    hashes = new Set(),
    active = null,
    details = null,
    ctrl = null,
    page = 0,
    lastCards = 0,
    jobId = 0,
    match = [],
    pending = null;
  const msg = (e) => (e.name === 'AbortError' ? '已停止，已完成的收录仍在本机。' : e.message);
  const handled =
    (f) =>
    async (...args) => {
      try {
        await f(...args);
      } catch (e) {
        status(msg(e), true);
      }
    };
  async function run(text, fn) {
    if (ctrl) return;
    const guard = new AbortController();
    ctrl = guard;
    $('shelf').dataset.busy = 'yes';
    $('sStop').hidden = false;
    $('shelfClose').disabled = true;
    document.querySelector('#shelf .sbody').inert = true;
    status(text);
    try {
      await fn(guard.signal);
    } catch (e) {
      status(msg(e), true);
      await reload(false).catch(() => {});
    } finally {
      ctrl = null;
      $('shelf').dataset.busy = 'no';
      $('sStop').hidden = true;
      $('shelfClose').disabled = false;
      document.querySelector('#shelf .sbody').inert = false;
    }
  }
  async function add(m, credit, signal) {
    const item = inBank(m);
    ok(item?.data, '这份文件需要重新导入。');
    const r = await call(
      'add',
      {
        name: m.name,
        store: credit,
        data: item.data,
        thumb: item.thumb || '',
        seconds: item.frames / 30,
        audio: !!item.audio,
      },
      signal,
    );
    return r;
  }
  async function index(items, credit, score, signal, notify, speech = true) {
    const mapping = [],
      all = [...items],
      t = performance.now();
    if (score) all.push(await selectedSound());
    let old = 0;
    for (let m of all) {
      notify('在本机收录 ' + (mapping.length + 1) + ' / ' + all.length);
      const r = await add(m, m.ref === 'score' ? '' : credit, signal);
      old += +r.reused;
      mapping.push(r.entry.hash);
    }
    notify(speech ? '在本机识别声音、对白和停顿…' : '正在提取声音变化…');
    const groups = [[], []],
      byId = new Map();
    all.forEach((m, i) => groups[+!!(speech && m.kind === 'video')].push(mapping[i]));
    for (let k = 0; k < 2; k++) {
      if (!groups[k].length) continue;
      const { items: heard } = await call('hear', { ids: groups[k], speech: !!k }, signal);
      for (const m of heard) byId.set(m.hash, m);
    }
    const music = score ? byId.get(mapping.at(-1)) : null;
    const entries = mapping.slice(0, items.length).map((h) => byId.get(h));
    return {
      entries,
      music,
      old,
      ms: Math.round(performance.now() - t),
      warnings: entries.filter((m) => m.hearing?.asr === 'unavailable' || !!m.hearing?.error).length,
    };
  }
  function summary(items, seconds) {
    return {
      beats: (items.music?.hearing?.beats || []).filter((v) => v < 1000 * seconds).slice(0, 140),
      entries: items.entries.map((m, i) => ({
        id: sid(i),
        visual: [m.note, m.tags, ...m.scenes.map((v) => v.a + ' ' + v.line)].join(' ').trim().slice(0, 346),
        speech: (m.hearing?.speech || [])
          .map((s) => s.a + ' ' + s.line)
          .join(' ')
          .slice(0, 840),
        sounds: (m.hearing?.onsets || []).slice(0, 28),
        used: m.used
          .map((v) => v.a + '-' + v.b + 's')
          .join(',')
          .slice(-232),
      })),
    };
  }
  async function annotate(d, entries, used, signal) {
    const r = d.reel,
      notes = r.proposal.notes;
    const records = entries.map((m, i) => {
      const id = sid(i),
        note = notes.find((v) => v.id === id)?.seen;
      const o = { hash: m.hash };
      if (note) o.note = note;
      if (used) {
        o.project = r.proposal.title;
        o.ranges = C.by(d, 'V1')
          .clips.filter((c) => c.src === r.mapping[i].key)
          .map((c) => [c.offset, c.offset + c.len / 30]);
      }
      return o;
    });
    for (let r of records) if (r.ranges) r.ranges = r.ranges.map((t) => t.map((v) => +v.toFixed(4)));
    return call('mark', { records }, signal);
  }
  async function restore(h, signal) {
    const { entry: m, data } = await call('load', { id: h }, signal);
    if (signal?.aborted) throw Error('已停止');
    return Bank.add(
      {
        id: uid('a'),
        name: m.name,
        assetDigest: m.hash,
        ...(m.note ? { visualNote: m.note.slice(0, 85) } : {}),
      },
      data,
    );
  }
  const tokenise = (v) =>
    String(v || '')
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  function searchable(m) {
    return [
      m.name,
      m.credit,
      ...m.stores,
      m.tags,
      m.note,
      ...m.scenes.map((x) => x.line),
      ...m.speech.map((x) => x[1]),
    ]
      .join(' ')
      .toLowerCase();
  }
  async function reload(scroll = true) {
    list = (await call('list')).entries;
    txt(
      'shelfCounts',
      list.length +
        ' 份 · ' +
        (list.reduce((s, m) => s + m.bytes, 0) / 1048576).toFixed(1) +
        ' MB 本机副本 · 独立于剪辑工程',
    );
    hashes = new Set([...hashes].filter((id) => list.some((m) => m.hash === id)));
    await grid(scroll);
  }
  function toolbar() {
    txt(
      'sTotal',
      match.length + ' 份 · ' + (page + 1) + '/' + Math.max(1, Math.ceil(match.length / 24)) + ' 页',
    );
    const pickable = visible().filter((m) => m.kind !== 'audio');
    $('sAll').checked = !!pickable.length && pickable.every((m) => hashes.has(m.hash));
    $('sAll').disabled = !pickable.length;
    $('sPrev').disabled = !page;
    $('sNext').disabled = (page + 1) * 24 >= match.length;
    $('sSend').disabled = !hashes.size;
    $('sClear').disabled = !hashes.size;
    $('sDescribe').disabled = !hashes.size;
    txt('sSend', hashes.size ? '用 ' + hashes.size + ' 份选镜' : '送去选镜');
    each('#sCards [data-choice]', (e) => (e.checked = hashes.has(e.dataset.choice)));
  }
  const visible = () => match.slice(page * 24, page * 24 + 24);
  async function grid(scroll = true) {
    const n = ++lastCards,
      f = $('sFilter').value,
      tokens = tokenise($('sQuery').value);
    ++jobId;
    if (pending) {
      pending.abort();
      pending = null;
    }
    details = null;
    $('sDetail').innerHTML = '<p class="sNote">正在筛选…</p>';
    $('sCards').innerHTML = '';
    match = list.filter(
      (m) =>
        (!f ||
          f === m.kind ||
          (f === 'speech' && m.speech.length) ||
          (f === 'used' && m.used.length) ||
          (f === 'unused' && !m.used.length && m.kind !== 'audio')) &&
        tokens.every((q) => searchable(m).includes(q)),
    );
    page = Math.max(0, Math.min(page, Math.ceil(match.length / 24) - 1));
    const a = visible();
    toolbar();
    if (!a.length) {
      $('sCards').innerHTML =
        '<div class="sEmpty">' +
        (list.length
          ? '没有匹配项。试试短一点的关键词。'
          : '<b>把一批素材收好</b><br>导入本机文件，或收录当前工程。<br>重复文件只保存一次。') +
        '</div>';
      clearDetail();
      return;
    }
    const data = Object.fromEntries((await call('sheets', { ids: a.map((m) => m.hash) })).entries);
    if (n !== lastCards || !$('shelf').open) return;
    $('sCards').innerHTML = a
      .map(
        (m) =>
          '<div class="sRow" data-media="' +
          m.hash +
          '"><input type="checkbox" ' +
          (m.kind === 'audio' ? 'disabled title="音频可从右侧单独入轨" ' : '') +
          'data-choice="' +
          m.hash +
          '" aria-label="选择 ' +
          esc(m.name) +
          '"><button><span class="sThumb">' +
          (data[m.hash] ? '<img alt="" src="' + data[m.hash] + '">' : icon('note')) +
          '</span><span class="sName"><strong>' +
          esc(m.name) +
          '</strong><span>' +
          esc(m.note || m.tags || m.speech[0]?.[1] || m.credit || '未标记') +
          '</span><small>' +
          esc(
            [
              duration(m.seconds),
              m.used.length ? '用过 ' + m.used.length + ' 段' : '',
              m.speech.length ? m.speech.length + ' 句' : '',
              m.bpm ? m.bpm + ' BPM' : '',
            ]
              .filter(Boolean)
              .join(' · '),
          ) +
          '</small></span></button></div>',
      )
      .join('');
    each('.sRow', (row) => {
      const id = row.dataset.media;
      row.querySelector('button').onclick = handled(() => choose(id));
      row.querySelector('input').onchange = (ev) => {
        if (ev.target.checked) hashes.add(id);
        else hashes.delete(id);
        toolbar();
      };
    });
    toolbar();
    if (scroll) $('sCards').scrollTop = 0;
    const selected = a.find((m) => m.hash === active) || a[0];
    await choose(selected.hash);
  }
  function clearDetail() {
    active = null;
    details = null;
    jobId++;
    $('sDetail').innerHTML = '<div class="sEmpty">选一份素材查看画面和声音分析</div>';
  }
  function jump(t) {
    const v = $('sClip');
    if (!v || !('currentTime' in v)) return;
    v.pause();
    v.currentTime = t / 1000;
    v.scrollIntoView({ block: 'nearest' });
  }
  async function choose(id) {
    if (pending) {
      pending.abort();
      pending = null;
    }
    const q = ++jobId;
    active = id;
    $('sDetail').removeAttribute('data-current');
    each('.sRow', (e) => e.classList.toggle('chosen', e.dataset.media === id));
    $('sDetail').innerHTML = '<p class="sNote">正在读回…</p>';
    pending = new AbortController();
    let r;
    try {
      r = await call('load', { id }, pending.signal);
    } catch (e) {
      if (q !== jobId) return;
      throw e;
    }
    if (q !== jobId || !$('shelf').open) return;
    pending = null;
    const { entry: m, data } = r;
    details = m;
    const a = m.hearing || {},
      subs = a.speech || [],
      user = tokenise($('sQuery').value),
      on = (q) => user.some((t) => q.toLowerCase().includes(t)),
      matchTime = subs.find((x) => on(x.line))?.a ?? m.scenes.find((x) => on(x.line))?.a;
    const h = $('sDetail');
    h.dataset.current = m.name;
    const player =
      m.kind === 'image'
        ? '<img id="sClip" alt="素材预览">'
        : m.kind === 'video'
          ? '<video id="sClip" controls playsinline preload="metadata"></video>'
          : '<audio id="sClip" controls></audio>';
    const aNote = !a.audio
      ? a.error
        ? '无法读取音轨，检查文件后重试。'
        : '无可用音轨'
      : a.asr === 'unavailable'
        ? '转写不可用，检查语音运行库后再试。'
        : a.asr === 'off'
          ? '已分析波形与节拍。如含人声，可点本机听写。'
          : subs.length
            ? '机器听写，可按真实原声修正'
            : '没有识别到清晰对白';
    h.innerHTML =
      '<div class="sPlayer">' +
      player +
      '</div><div class="sName"><strong>' +
      esc(m.name) +
      '</strong><small>' +
      esc(m.stores.join(' · ') || '未分组') +
      '　' +
      duration(m.seconds) +
      ' · ' +
      (m.bytes / 1048576).toFixed(2) +
      ' MB</small></div>' +
      '<div class="sbar"><button class="line" id="takeOne">加入素材库</button><button class="solid" id="takeAt">从这里入轨</button><button id="dropOne">移除副本</button></div>' +
      '<label class="control">画面描述与查找词<input id="sTags" maxlength="260" value="' +
      esc(m.tags) +
      '" placeholder="例　落杯 斜侧面 主理人"></label><p class="sNote">' +
      esc(m.note) +
      '</p>' +
      (m.scenes.length
        ? '<h3>动作定位</h3>' +
          m.scenes
            .map(
              (v) =>
                '<button class="sJump ' +
                (on(v.line) ? 'hit' : '') +
                '" data-point="' +
                v.a +
                '"><b>' +
                ct(v.a) +
                's</b> ' +
                esc(v.line) +
                '</button>',
            )
            .join('')
        : '') +
      (a.audio
        ? '<h3>声音分析</h3><div class="sStats"><span>平均 ' +
          a.db +
          ' dBFS</span><span>峰值 ' +
          a.peak +
          ' dBFS</span><span>停顿 ' +
          a.quiet.length +
          '</span></div><canvas id="sWave" width="860" height="94"></canvas><p class="sNote">' +
          (a.bpm ? '估算 ' + a.bpm + ' BPM · ' + a.beats.length + ' 个拍点' : '未找到稳定节拍') +
          ' · ' +
          a.onsets.length +
          ' 个声音起点</p><div class="sTicks">' +
          (a.beats.length ? a.beats : a.onsets)
            .slice(0, 220)
            .map((v) => '<button data-point="' + v + '">' + ct(v) + '</button>')
            .join('') +
          '</div>'
        : '') +
      (m.kind !== 'image'
        ? '<div class="sbar"><h3>逐句对白</h3><div class="flexsp"></div>' +
          (!subs.length && m.hearing?.audio !== false
            ? '<button class="line" id="sRetry">本机听写</button>'
            : '') +
          (subs.length ? '<button class="line" id="sCaps">生成字幕轨</button>' : '') +
          '</div><p class="sNote">' +
          esc(aNote) +
          '</p>'
        : '') +
      subs
        .map(
          (s, i) =>
            '<div class="sSub ' +
            (on(s.line) ? 'hit' : '') +
            '"><button data-point="' +
            s.a +
            '" title="定位这句">' +
            ct(s.a) +
            '</button><input data-sub="' +
            i +
            '" aria-label="第' +
            (i + 1) +
            '句" maxlength="245" value="' +
            esc(s.line) +
            '"></div>' +
            (s.original !== undefined
              ? '<small class="sNote">机器原文　' + esc(s.original) + '</small>'
              : ''),
        )
        .join('') +
      (m.used.length
        ? '<h3>用在这些初剪里</h3>' +
          m.used
            .map(
              (v) =>
                '<button class="sJump" data-point="' +
                Math.round(v.a * 1000) +
                '">' +
                esc(v.name) +
                ' · ' +
                v.a.toFixed(2) +
                ' – ' +
                v.b.toFixed(2) +
                's</button>',
            )
            .join('')
        : '') +
      '<div class="sSave"><button id="sMark" class="solid">保存关键词与校对</button></div>';
    const el = $('sClip');
    if (matchTime && m.kind !== 'image')
      el.onloadedmetadata = () => {
        if (q === jobId) el.currentTime = matchTime / 1000;
      };
    el.src = data;
    if (a.audio) {
      const g = $('sWave').getContext('2d');
      g.fillStyle = '#286c57';
      a.wave.forEach((db, i) => {
        const size = 91 * Math.max(0.02, Math.min(1, (db + 65) / 65));
        g.fillRect((860 * i) / a.wave.length, 47 - size / 2, Math.max(1, 860 / a.wave.length - 1), size);
      });
      g.fillStyle = '#f3a75d';
      for (let v of a.beats) g.fillRect((v * 0.86) / m.seconds, 1, 2, 92);
      $('sWave').onclick = (e) =>
        jump(
          ((e.clientX - e.target.getBoundingClientRect().left) / e.target.clientWidth) * m.seconds * 1000,
        );
    }
    each('#sDetail [data-point]', (b) => (b.onclick = () => jump(+b.dataset.point)));
    listen('sMark', () => mark(m));
    listen('takeOne', () => attach(m, data, 'lib'));
    listen('takeAt', () => attach(m, data, 'insert'));
    if ($('sCaps')) listen('sCaps', () => attach(m, data, 'subs'));
    if ($('sRetry'))
      listen('sRetry', () =>
        run('正在离线转写…', async (sig) => {
          await call('hear', { ids: [id], speech: true }, sig);
          await reload(false);
          status('已刷新时间码');
        }),
      );
    listen('dropOne', () => {
      if (!confirm('只移除本机索引中的这份副本、校对和使用记录？原件与已保存工程保持不变。')) return;
      return run('正在移除…', async (sig) => {
        await call('forget', { id, singleCopy: true }, sig);
        hashes.delete(id);
        await reload(false);
        status('已移除本机副本，原件不变。');
      });
    });
  }
  function corrections() {
    return [...document.querySelectorAll('#sDetail [data-sub]')].map((x) => x.value.trim());
  }
  async function mark(m) {
    const c = corrections(),
      o = { hash: m.hash, tags: $('sTags').value };
    if (c.length) o.corrections = c;
    await run('保存校对…', async (sig) => {
      await call('mark', { records: [o] }, sig);
      await reload(false);
      status('已保存，检索会使用校对文本。');
    });
  }
  async function attach(m, data, mode) {
    const at = $('sClip')?.currentTime || 0,
      lines = corrections();
    await run('准备片段…', async () => {
      let meta = obj().lib.find((a) => a.assetDigest === m.hash || (!a.ref && inBank(a)?.data === data));
      if (!meta) meta = await Bank.add({ id: uid('m'), name: m.name, assetDigest: m.hash }, data);
      const d = C.cp(obj());
      if (!C.media(d, meta.id)) d.lib.push(meta);
      ok(d.lib.length <= 80, '工程库已满');
      let focus = null,
        go = W.f,
        note = '已加入工程素材库';
      if (mode === 'insert') {
        const off = Math.round(at * 30) / 30,
          len = Math.min(C.MAX - W.f, m.kind === 'image' ? 90 : Math.floor(meta.frames - off * 30));
        ok(len > 0, '已在片尾，选择前一个时间点');
        const clip = m.kind === 'audio' ? C.audioClip(meta.id, W.f, len) : C.mediaClip(meta.id, W.f, len);
        clip.offset = off;
        C.put(d, clip);
        focus = clip.id;
        note = '已按素材入点加入轨道';
      } else if (mode === 'subs') {
        const via = C.all(d).filter((c) => c.src === meta.id && ['media', 'audio'].includes(c.role));
        const orig = via.find((c) => c.id === W.sel) || via.find((c) => C.active(c, W.f)) || via[0];
        const t = C.addTrack(d, 'text', '原声字幕'),
          lo = orig?.at ?? W.f,
          source = orig?.offset ?? 0,
          rate = orig?.rate ?? 1,
          end = Math.min(C.MAX, orig ? C.end(orig) : W.f + Math.floor(m.seconds * 30));
        ok(end > lo, '请先选择可用音轨或片段');
        if (!orig) {
          const a = C.audioClip(meta.id, lo, end - lo, 100);
          C.put(d, a);
        }
        for (const [i, r] of m.hearing.speech.entries()) {
          let left = Math.max(
            lo,
            lo + Math.round(((r.a / 1000 - source) * 30) / rate),
            t.clips.length ? C.end(t.clips.at(-1)) : lo,
          );
          const right = Math.min(end, lo + Math.round(((r.b / 1000 - source) * 30) / rate));
          if (right <= left || !lines[i]) continue;
          const all = Array.from(lines[i]),
            rows = Math.min(right - left, Math.ceil(all.length / 18));
          for (let k = 0; k < rows; k++) {
            const piece = all
              .slice(Math.floor((k * all.length) / rows), Math.floor(((k + 1) * all.length) / rows))
              .join('');
            const start = left + Math.round((k * (right - left)) / rows),
              stop = left + Math.round(((k + 1) * (right - left)) / rows);
            const c = {
              ...C.textClip(piece, start, stop - start, 50, 80),
              size: 58,
              style: 'plain',
              animation: 'none',
              fadeIn: 0,
              fadeOut: 0,
            };
            C.put(d, c, t.id);
          }
        }
        ok(t.clips.length, '这段的有效范围里没有可用对白');
        focus = t.clips[0].id;
        go = t.clips[0].at;
        note = '已加入 ' + t.clips.length + ' 句字幕' + (orig ? ' · 对齐原片入点' : '和原声音轨');
      }
      C.valid(d);
      $('shelf').close();
      commit(d, { focus, message: note, go });
      if (focus) switchPane('prop');
    });
  }
  async function upload(files) {
    if (!files.length) return;
    await run('读取本机文件…', async (signal) => {
      ok(
        files.length <= 80 &&
          files.reduce((s, f) => s + (f.size ?? inBank(f)?.blob?.size ?? 0), 0) <= 320 * 1024 * 1024,
        '每批最多收录 80 份且合计 320 MB，分批可继续加入。',
      );
      const a = [];
      for (const file of files) {
        if (signal.aborted) throw Error('已停止');
        a.push(file instanceof File ? await Bank.upload(file) : file);
      }
      const pack = await index(a, $('sCredit').value, false, signal, status);
      const extra = [];
      for (let i = 0; i < a.length; i++)
        if (!pack.entries[i].note && a[i].visualNote)
          extra.push({ hash: pack.entries[i].hash, note: a[i].visualNote });
      if (extra.length) await call('mark', { records: extra }, signal);
      $('sQuery').value = '';
      $('sFilter').value = '';
      page = 0;
      hashes.clear();
      for (const m of pack.entries) if (m.kind !== 'audio') hashes.add(m.hash);
      active = pack.entries[0].hash;
      await reload();
      status(
        '已收录 ' +
          a.length +
          ' 份 · 复用 ' +
          pack.old +
          ' 份 · ' +
          (pack.ms / 1000).toFixed(1) +
          ' 秒' +
          (pack.warnings ? ' · ' + pack.warnings + ' 份听写不可用' : ''),
        !!pack.warnings,
      );
    });
  }
  async function send(describe) {
    const arr = [...hashes].map((v) => list.find((x) => x.hash === v));
    ok(
      arr.length && arr.length <= 24 && arr.every((x) => x.kind !== 'audio'),
      '请只选 1 到 24 份视频和照片，音频可单独放入时间线。',
    );
    ok(arr.reduce((s, m) => s + m.bytes, 0) <= 320 * 1024 * 1024, '这批画面过大，请分批选镜。');
    const names = [...new Set(arr.map((x) => x.credit).filter(Boolean))];
    if (
      describe &&
      !confirm(
        '将所选 ' +
          arr.length +
          ' 份原件的画面缩略图和时间码发给 Codex 建立画面索引，消耗 Codex 额度。原始文件、文件名、原声不会发送。继续吗？',
      )
    )
      return;
    await run(describe ? '准备看样图…' : '从本机读回素材…', async (signal) => {
      const media = [];
      for (let i = 0; i < arr.length; i++) media.push(await restore(arr[i].hash, signal));
      if (!describe) {
        $('shelf').close();
        Vision.fromShelf(media, names.length === 1 ? names[0] : '');
        return;
      }
      Contact.sizes(media);
      const c = await Contact.prepare(
        media,
        (z) => status('在本机抽帧 ' + z.done + ' / ' + z.work),
        signal,
      );
      status('Codex 正在标记画面和动作…');
      const r = await api(
        '/describe',
        { media: c.media, brief: '按画面做索引', credit: '', seconds: 15, sheets: c.sheets },
        signal,
      );
      if (r.usage) pageUsage.push({ usage: r.usage, ms: r.ms, via: 'catalog' });
      ok(!r.invalid, r.invalid);
      await call('mark', { records: r.records.map((a, i) => ({ ...a, hash: arr[i].hash })) }, signal);
      await reload(false);
      status('已标记 ' + arr.length + ' 份原片 · ' + usageText(r));
    });
  }
  async function open() {
    if (busy || pendingRequest || insidePreview) return;
    pause();
    if (!sessionCode)
      return pop(
        '本机素材索引',
        '<p>跨项目检索、波形分析和节拍定位需要本机服务。先保存工程，再用本机版打开。只做本地分析时，可加 <code>--offline</code> 禁用模型请求。</p><code class="cliText">' +
          localCommand +
          ' --offline</code><p class="quiet">需安装 Node.js 20+。声音分析还需 FFmpeg、FFprobe、NumPy 和 SciPy。</p>',
      );
    $('shelf').showModal();
    $('sCredit').value = obj().p.store || '';
    $('shelf').dataset.busy = 'yes';
    status('读取本机索引…');
    try {
      await reload();
      status('勾选可跨页保留。音频单独加入时间线，不参与画面选镜。');
    } finally {
      if (!ctrl) $('shelf').dataset.busy = 'no';
    }
  }
  function install() {
    listen('shelfOpen', open);
    $('shelf').oncancel = (e) => {
      if (ctrl) {
        e.preventDefault();
        ctrl.abort();
      }
    };
    $('shelf').onclose = () => {
      ++lastCards;
      pending?.abort();
      clearDetail();
    };
    listen('shelfClose', () => $('shelf').close());
    listen('sStop', () => ctrl?.abort());
    $('sQuery').oninput = $('sFilter').onchange = handled(() => {
      page = 0;
      return grid();
    });
    listen('sImport', () => {
      $('sFiles').value = '';
      $('sFiles').click();
    });
    $('sFiles').onchange = handled(() => upload([...$('sFiles').files]));
    listen('sThis', () => upload(obj().lib.filter((m) => !m.ref?.startsWith('M') && !m.baked)));
    $('sAll').onchange = () => {
      for (const m of visible().filter((m) => m.kind !== 'audio'))
        $('sAll').checked ? hashes.add(m.hash) : hashes.delete(m.hash);
      toolbar();
    };
    listen('sPrev', () => {
      page--;
      return grid();
    });
    listen('sNext', () => {
      page++;
      return grid();
    });
    listen('sClear', () => {
      hashes.clear();
      toolbar();
    });
    listen('sDescribe', () => send(true));
    listen('sSend', () => send(false));
  }
  return { install, open, index, summary, annotate };
})();
