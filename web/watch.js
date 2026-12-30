'use strict';
// Step 1 prepares locally. Only the subsequent, explicit Send action invokes Codex.
const Watch = (() => {
  const seconds = (ms) => (ms / 1000).toFixed(2),
    qty = (list, f) => list.reduce((s, x) => s + f(x), 0);
  const stamp = () => Math.round(performance.now());
  const describe = (a) => ({
    frames: qty(a, (x) => x.count),
    photos: a.filter((x) => x.kind === 'photo').length,
    pages: qty(a, (x) => x.pages.length),
    tracks: a.filter((x) => x.sound).length,
    audio: qty(a, (x) => x.sound?.ms || 0),
  });
  const key = () =>
    JSON.stringify([$('vMusic').checked, $('vSound').value, $('vPlain').checked, +$('vSeconds').value]);
  async function prepare(list, signal, log) {
    const start = stamp(),
      sizes = Contact.sizes(list),
      key0 = key();
    const source = list.map((a, i) => ({
      id: 'S' + pad(i + 1),
      kind: a.kind === 'video' ? 'video' : 'photo',
      data: Bank.item({ lib: list }, a.id).data,
    }));
    const target = +$('vSeconds').value;
    Sight.ok(Number.isInteger(target) && target >= 4 && target <= 30, '请选择 4 到 30 秒');
    if ($('vMusic').checked)
      source.push({
        id: 'Mix',
        kind: 'score',
        limit: $('vPlain').checked && target <= 20 ? target * 1000 : 0,
        data: await selectedSoundData(),
      });
    const pre = qty(list, (m) => (m.kind === 'video' ? Bank.item({ lib: list }, m.id).pictures : 0));
    Sight.ok(pre <= 1800, '这一批超过 1800 帧。请减少素材，或关闭全片视听，改用抽帧。');
    const full = [];
    let bytes = 0,
      packMs = 0;
    for (let i = 0, j = 0; i < source.length; i = j) {
      let length = 0;
      while (j < source.length && length + source[j].data.length < 135700000) {
        length += source[j].data.length;
        j++;
      }
      Sight.ok(j > i, '单份素材过大。');
      log('本机逐帧解码与提取声音 · ' + (i + 1) + ' – ' + j + ' / ' + source.length);
      const r = await api('/watch-pack', { items: source.slice(i, j) }, signal);
      full.push(...r.items);
      bytes += r.bytes;
      packMs += r.ms;
    }
    const stats = describe(full),
      sheets = full.flatMap((x) => x.pages.map((p) => p.data)),
      media = [],
      peeks = [];
    Sight.ok(
      stats.frames <= 1800 && stats.audio <= 95000 && bytes <= 46 * 1024 * 1024,
      '全片视听单次限 1800 帧、95 秒声音、46 MB 缩图和声音。请减少素材。',
    );
    // Anchors keep the timeline format interoperable with older projects. The model receives ALL pages.
    for (const [i, m] of list.entries()) {
      const item = Bank.item({ lib: list }, m.id),
        x = full[i],
        { k, ms } = sizes[i];
      const ids = x.count
        ? Array.from({ length: Math.min(k, x.count) }, (_, j) =>
            Math.floor(((j + 0.5) * x.count) / Math.min(k, x.count)),
          )
        : [0];
      const samples = [];
      let prev = null,
        img = null;
      for (const f of ids) {
        if (signal.aborted) throw Error('停止');
        const at = x.count ? Math.max(0, Math.min(ms - 1, x.pts[f])) : 0;
        if (samples.includes(at)) continue;
        samples.push(at);
        let thumb = item.thumb;
        if (x.count) {
          const page = x.pages[Math.floor(f / 30)],
            local = f - page.first;
          if (page !== prev) {
            img = new Image();
            img.src = page.data;
            await img.decode();
            prev = page;
          }
          const cv = document.createElement('canvas');
          cv.width = 224;
          cv.height = 160;
          const g = cv.getContext('2d'),
            w = page.cw,
            h = page.ch - 25,
            r = Math.min(cv.width / w, cv.height / h);
          g.fillStyle = '#10231e';
          g.fillRect(0, 0, 224, 160);
          g.drawImage(
            img,
            (local % page.cols) * w,
            Math.floor(local / page.cols) * page.ch,
            w,
            h,
            (224 - w * r) / 2,
            (160 - h * r) / 2,
            w * r,
            h * r,
          );
          thumb = cv.toDataURL('image/jpeg', 0.87);
        }
        peeks.push({ id: x.id, at, thumb });
      }
      media.push({ id: x.id, ms, aspect: Math.round(item.ratio * 100), samples });
    }
    return {
      full,
      stats,
      profile: key0,
      media,
      sheets,
      peeks,
      bytes,
      num: peeks.length,
      packMs,
      sampleMs: stamp() - start,
      videoChecked: stats.frames,
      decoded: stats.frames + stats.photos,
    };
  }
  async function bake(file, n, scan, signal) {
    const t = stamp(),
      data = await new Promise((yes, no) => {
        const r = new FileReader();
        r.onload = () => yes(r.result);
        r.onerror = () => no(Error('无法读取本次 MP4'));
        r.readAsDataURL(file);
      });
    const v = await api(
      '/watch-pack',
      { items: [{ kind: 'print', id: 'Out', data, limit: Math.round(n * 1000) }] },
      signal,
    );
    const x = v.items[0];
    Sight.ok(x.hash === scan.hash && x.count === scan.count, '解码记录不匹配，已停止发送。');
    scan.full = {
      count: x.count,
      pages: x.pages.length,
      ms: stamp() - t,
      rate: x.sound?.rate || 0,
      audioMs: x.sound?.ms || 0,
      pcm: x.sound?.pcmHash || null,
      sequence: x.sequence,
      bytes: v.bytes,
    };
    return v.items;
  }
  let release = null;
  function stop() {
    if (release) {
      release();
      release = null;
    }
  }
  function board(cached) {
    stop();
    const list = cached.full,
      d = cached.stats;
    txt('vAmount', d.frames + ' 帧 · ' + d.photos + ' 张照片 · ' + seconds(d.audio) + ' 秒声音');
    const tabs = $('vTabs');
    tabs.innerHTML =
      '<div class="watchSelect"><select id="wSrc" aria-label="查看片段">' +
      list
        .map(
          (x, i) =>
            '<option value="' +
            i +
            '">' +
            x.id +
            '　' +
            (x.kind === 'score' ? '配乐' : x.count ? x.count + ' 帧' : '照片') +
            '</option>',
        )
        .join('') +
      '</select><button id="wPrev" title="上一页" aria-label="上一页">‹</button><span id="wPage"></span><button id="wNext" title="下一页" aria-label="下一页">›</button><button id="wMotion">连播</button></div><div class="watchSound"><audio controls id="wAudio" preload="metadata"></audio><span id="wVoice"></span></div><div id="wFrameView" hidden><canvas id="wFilm"></canvas><div><span id="wHead"></span><input type="range" aria-label="逐帧定位" id="wSeek" min="0" value="0" step="1"></div></div>';
    const src = $('wSrc'),
      audio = $('wAudio'),
      cv = $('wFilm'),
      slider = $('wSeek'),
      btn = $('wMotion'),
      wrap = $('wFrameView');
    let x,
      page = 0,
      imgs = [],
      loop = null,
      last = -1,
      closed = false,
      silent = false,
      base = 0,
      frame = 0;
    const halt = () => {
      audio.pause();
      cancelAnimationFrame(loop);
      loop = null;
      silent = false;
    };
    function setPage(i, seek) {
      page = i;
      const sheet = x.pages[i];
      $('wPrev').disabled = i <= 0;
      $('wNext').disabled = i >= x.pages.length - 1;
      txt('wPage', x.pages.length ? i + 1 + ' / ' + x.pages.length : '音频');
      if (sheet) {
        $('vBoard').src = sheet.data;
        $('vZoom').title = '放大 · ' + x.id + ' 第 ' + (page + 1) + ' 页';
      }
      if (seek && x.count) {
        if (x.sound) audio.currentTime = Math.max(0, (x.pts[sheet.first] - x.sound.offsetMs) / 1000);
        draw(sheet.first);
      }
    }
    function draw(f) {
      frame = f;
      slider.value = f;
      const p = x.pages[Math.floor(f / 30)],
        j = f - p.first,
        img = imgs[Math.floor(f / 30)];
      if (!img.complete || !img.naturalWidth) {
        img.onload = () => {
          if (!closed && imgs.includes(img)) draw(frame);
        };
        return;
      }
      if (cv.width !== p.cw || cv.height !== p.ch) {
        cv.width = p.cw;
        cv.height = p.ch;
      }
      const g = cv.getContext('2d');
      g.drawImage(img, (j % p.cols) * p.cw, Math.floor(j / p.cols) * p.ch, p.cw, p.ch, 0, 0, p.cw, p.ch);
      txt('wHead', 'F' + f + '　' + seconds(x.pts[f]) + 's');
      if (Math.floor(f / 30) !== page) setPage(Math.floor(f / 30), false);
    }
    function tick() {
      if (closed || !x.count) return;
      const time = x.sound ? audio.currentTime * 1000 + x.sound.offsetMs : performance.now() - base;
      let f = x.pts.findIndex((q) => q > time);
      f = f < 0 ? x.count - 1 : Math.max(0, f - 1);
      if (f !== last) {
        last = f;
        draw(f);
      }
      if (silent && time >= x.ms) {
        silent = false;
        btn.textContent = '看逐帧图';
      }
      if (!audio.paused || silent) loop = requestAnimationFrame(tick);
    }
    function switchToMotion(v) {
      wrap.hidden = !v;
      $('vZoom').hidden = v || !x.pages.length;
      btn.textContent = v ? '看逐帧图' : '连播';
      if (v) draw(frame);
    }
    function choose() {
      halt();
      x = list[+src.value];
      frame = 0;
      last = -1;
      imgs = x.pages.map((p) => {
        let im = new Image();
        im.src = p.data;
        return im;
      });
      btn.hidden = !x.count;
      slider.max = Math.max(0, x.count - 1);
      audio.hidden = !x.sound;
      if (x.sound) audio.src = x.sound.data;
      else {
        audio.removeAttribute('src');
        audio.load();
      }
      txt(
        'wVoice',
        x.sound ? seconds(x.sound.ms) + 's · 24 kHz' : x.kind === 'photo' ? '静照，无声音' : '原片无音轨',
      );
      switchToMotion(false);
      setPage(0, false);
      txt(
        'vProof',
        x.count
          ? '每格按原片时间排列。点图放大，绿色短线对应音量。连播按原时间戳播放缩图和送审音轨。'
          : x.kind === 'score'
            ? '这段配乐参与审听。现场声只用于选镜。'
            : '图片以缩图发送，可点击放大。',
      );
    }
    btn.onclick = () => {
      if (!wrap.hidden) {
        halt();
        switchToMotion(false);
        return;
      }
      switchToMotion(true);
      if (x.sound) audio.play().catch(() => {});
      else {
        silent = true;
        base = performance.now() - x.pts[frame];
        tick();
      }
    };
    audio.onplay = () => {
      cancelAnimationFrame(loop);
      tick();
    };
    audio.onseeked = () => {
      if (audio.paused && x.sound) tick();
    };
    slider.oninput = () => {
      halt();
      const f = +slider.value;
      draw(f);
      if (x.sound) audio.currentTime = Math.max(0, (x.pts[f] - x.sound.offsetMs + 0.1) / 1000);
    };
    $('wPrev').onclick = () => {
      halt();
      setPage(page - 1, true);
    };
    $('wNext').onclick = () => {
      halt();
      setPage(page + 1, true);
    };
    src.onchange = choose;
    src.value = String(
      Math.max(
        0,
        list.findIndex((x) => x.count),
      ),
    );
    choose();
    release = () => {
      closed = true;
      halt();
      audio.onseeked = audio.onplay = null;
      audio.removeAttribute('src');
      audio.load();
      tabs.innerHTML = '';
      $('vZoom').hidden = false;
    };
  }
  function showSource(d) {
    const plan = d.reel.director?.versions[0].plan,
      records = plan?.listening;
    if (!records?.length) return;
    const group = document.createElement('details');
    group.id = 'wSourceProof';
    group.innerHTML =
      '<summary>查看原声判断与取舍 · ' +
      records.length +
      ' 段</summary><p class="quiet">时点是 Codex 的近似判断，可点开原片核对。听不清或被掩盖的声音可能误判。</p>' +
      records
        .map(
          (row, k) =>
            '<article><button class="line" data-hear="' +
            k +
            '">' +
            esc(row.id) +
            ' · ' +
            seconds(row.atMs) +
            's　回听</button><p>' +
            esc(row.heard) +
            '</p><p>' +
            esc(row.movement) +
            '　' +
            esc(row.choice) +
            '</p></article>',
        )
        .join('');
    $('vRenders').append(group);
    group.querySelectorAll('[data-hear]').forEach((b) => {
      const row = records[+b.dataset.hear],
        id =
          row.id === 'Mix'
            ? C.get(d, 'bed')?.src || d.lib.find((m) => m.kind === 'audio')?.id
            : d.reel.mapping.find((m) => m.id === row.id)?.key;
      const item = id && Bank.item(d, id);
      if (!item || !item.blob) {
        b.disabled = true;
        b.textContent = '原片已移除';
        return;
      }
      b.onclick = () => {
        const m = $('wOriginal');
        $('proofVideo')?.pause();
        txt('wOriginalTitle', row.id + ' · ' + seconds(row.atMs) + ' 秒附近');
        txt('wStatement', row.heard);
        m.src = item.blob;
        m.currentTime = Math.max(0, row.atMs / 1000 - 0.64);
        $('wListen').showModal();
        m.play().catch(() => {});
      };
    });
  }
  function compare(v, m, has) {
    const r = v.review,
      a = v.scan.full;
    if (!a || !r.sync) return;
    const wrap = document.createElement('div');
    wrap.className = 'wCheck';
    wrap.innerHTML =
      '<p><b>听感　</b>' +
      esc(r.mixVerdict) +
      '</p><details><summary>按时间核对声画 · ' +
      r.sync.length +
      ' 处</summary>' +
      r.sync
        .map(
          (x) =>
            '<div class="wCue"><button class="line" data-sync="' +
            Number(x.frame) +
            '" ' +
            (has ? '' : 'disabled') +
            '>' +
            seconds((x.frame * 1000) / 30) +
            's</button><span>' +
            esc(x.visible) +
            '<br><small>' +
            esc(x.audible) +
            '</small></span></div>',
        )
        .join('') +
      '</details>';
    const box = $('vVerdict');
    box.querySelector('.dMeasure').before(wrap);
    wrap.querySelectorAll('[data-sync]').forEach(
      (b) =>
        (b.onclick = () => {
          m.pause();
          m.currentTime = (Number(b.dataset.sync) + 0.05) / 30;
        }),
    );
  }
  function install() {
    $('wDone').onclick = () => $('wListen').close();
    $('wListen').onclose = () => {
      const m = $('wOriginal');
      m.pause();
      m.removeAttribute('src');
      m.load();
    };
  }
  return { describe, prepare, bake, stop, board, showSource, compare, install, key };
})();
