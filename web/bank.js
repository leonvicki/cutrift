'use strict';
const Bank = (() => {
  const loaded = new Map(),
    voices = new Map();
  const dataReader = (file) =>
    new Promise((ok, bad) => {
      let r = new FileReader();
      r.onload = () => ok(r.result);
      r.onerror = () => bad(Error('文件无法读取'));
      r.readAsDataURL(file);
    });
  const key = (m) => (m.ref ? '#' + m.ref : m.id),
    item = (d, id) => {
      let a = Cut.media(d, id);
      return a ? loaded.get(key(a)) : null;
    };
  function bytes(url) {
    if (
      typeof url !== 'string' ||
      url.length > 135000000 ||
      !/^data:(?:image\/(?:jpeg|png|webp|avif)|video\/(?:mp4|webm|quicktime)|audio\/(?:mp3|mpeg|x-m4a|m4a|mp4|aac|x-wav|wav|webm|ogg|flac|x-flac));base64,/.test(
        url,
      )
    )
      throw Error('请导入 JPG、PNG、WebP、浏览器可播放的 MP4、MP3 或 WAV 等本机文件');
    let data;
    try {
      data = atob(url.slice(url.indexOf(',') + 1));
    } catch (e) {
      throw Error('文件内容损坏');
    }
    let a = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) a[i] = data.charCodeAt(i);
    return a;
  }
  function once(el, name, ms = 12000) {
    return new Promise((resolve, reject) => {
      const done = (why) => {
        clearTimeout(timer);
        el.removeEventListener(name, yes);
        el.removeEventListener('error', no);
        why ? reject(Error(why)) : resolve();
      };
      const yes = () => done(),
        no = () => done('这份素材无法解码，请检查文件或改用 H.264 MP4');
      const timer = setTimeout(() => done('素材读取超时，请换一个短片'), ms);
      el.addEventListener(name, yes);
      el.addEventListener('error', no);
    });
  }
  function blank(i) {
    const c = document.createElement('canvas');
    c.width = 680;
    c.height = 810;
    const g = c.getContext('2d');
    g.fillStyle = ['#957551', '#718579', '#536D67', '#936958'][i];
    g.fillRect(0, 0, 680, 810);
    g.strokeStyle = '#f9ecd340';
    g.lineWidth = 2;
    for (let n = -900; n < 800; n += 55) {
      g.beginPath();
      g.moveTo(n, 0);
      g.lineTo(n + 810, 810);
      g.stroke();
    }
    g.fillStyle = '#fff5dd';
    g.font = '700 155px system-ui';
    g.textAlign = 'center';
    g.fillText('0' + (i + 1), 340, 441);
    g.font = '500 32px sans-serif';
    g.fillText('等待替换', 340, 516);
    return c.toDataURL('image/jpeg', 0.9);
  }
  for (let j = 0; j < 4; j++) embedded['M' + j] = blank(j);
  async function video(url) {
    let el = document.createElement('video');
    el.preload = 'auto';
    el.muted = true;
    el.playsInline = true;
    el.disablePictureInPicture = true;
    const r = once(el, 'loadeddata');
    el.src = url;
    el.load();
    await r;
    if (!isFinite(el.duration) || el.duration < 0.045 || !el.videoWidth) throw Error('视频没有完整画面');
    return el;
  }
  function thumb(el) {
    const cv = document.createElement('canvas');
    cv.width = 300;
    cv.height = 200;
    const g = cv.getContext('2d');
    let w = el.naturalWidth || el.videoWidth,
      h = el.naturalHeight || el.videoHeight,
      r = Math.max(300 / w, 200 / h);
    g.drawImage(el, (300 - w * r) / 2, (200 - h * r) / 2, w * r, h * r);
    return cv.toDataURL('image/jpeg', 0.84);
  }
  async function audioFrom(buf) {
    return new OfflineAudioContext(2, 1, 48000).decodeAudioData(buf);
  }
  function waveform(audio) {
    const pcm = audio.getChannelData(0),
      bins = 1024;
    let wave = [];
    for (let i = 0; i < bins; i++) {
      let p = 0;
      for (
        let j = Math.floor((i * pcm.length) / bins);
        j < Math.floor(((i + 1) * pcm.length) / bins);
        j += 4
      )
        p = Math.max(p, Math.abs(pcm[j]));
      wave.push(p);
    }
    return wave;
  }
  function seek(el, t) {
    const goal = Cut.step(t, 0, Math.max(0, el.duration - 0.001));
    if (!el.seeking && Math.abs(el.currentTime - goal) < 0.001 && el.readyState >= 2)
      return Promise.resolve();
    const r = once(el, 'seeked');
    el.currentTime = goal;
    return r;
  }
  async function load(meta, uri) {
    const k = key(meta);
    if (loaded.has(k)) return loaded.get(k);
    const data = meta.ref ? embedded[meta.ref] : uri;
    let raw = bytes(data),
      mime = data.slice(5, data.indexOf(';'));
    const kind = mime.split('/')[0];
    let blob = URL.createObjectURL(new Blob([raw], { type: mime }));
    try {
      let el = null,
        audio = null,
        frames = 0,
        ratio = 1,
        pictures = 0,
        fps = 0;
      if (kind === 'image') {
        el = new Image();
        el.src = blob;
        try {
          await el.decode();
        } catch {
          throw Error('图片无法解码，请换一个文件');
        }
        ratio = el.naturalWidth / el.naturalHeight;
      } else if (kind === 'video') {
        el = await video(blob);
        const tr = pictureTrack(raw),
          aligned = tr && tr.dur <= el.duration + 0.04 && Math.abs(el.duration - tr.dur) < 0.35;
        frames = (aligned ? tr.dur : el.duration) * 30;
        pictures = aligned ? tr.count : 0;
        fps = aligned && tr.cfr ? tr.count / tr.dur : 0;
        ratio = el.videoWidth / el.videoHeight;
        if (el.duration > 300) throw Error('单段视频请控制在 5 分钟以内');
        audio = await audioFrom(raw.buffer).catch(() => null);
        await seek(el, Math.min(el.duration * 0.4, 0.9));
      } else {
        try {
          audio = await audioFrom(raw.buffer);
        } catch {
          throw Error('这份声音无法解码');
        }
        if (audio.duration > 600) throw Error('单份音频请控制在 10 分钟以内');
        frames = audio.duration * 30;
      }
      const entry = {
        kind,
        data,
        blob,
        el,
        audio,
        frames,
        pictures,
        fps,
        ratio,
        thumb: el ? thumb(el) : '',
        wave: audio ? waveform(audio) : null,
      };
      loaded.set(k, entry);
      return entry;
    } catch (e) {
      URL.revokeObjectURL(blob);
      throw e;
    }
  }
  async function add(meta, data) {
    const z = await load(meta, data);
    return { ...meta, kind: z.kind, frames: z.frames, audio: !!z.audio };
  }
  async function upload(file) {
    if (!file || file.size > 96 * 1024 * 1024) throw Error('每份文件最大 96 MB');
    return add({ id: Cut.uid('m'), name: file.name }, await dataReader(file));
  }
  async function built(k) {
    return Project.built(k, add);
  }
  function packageDoc(d) {
    const files = {};
    for (const a of d.lib) if (!a.ref) files[a.id] = item(d, a.id).data;
    return { schema: 'cutrift.project/1', timeline: Cut.cp(d), files };
  }
  async function readProject(z) {
    if (z?.schema !== 'cutrift.project/1' || !z.files) throw Error('请选择本剪辑台保存的工程 JSON');
    let d = Cut.valid(Cut.cp(z.timeline)),
      map = Object.create(null);
    if (!d.lib.every((a) => (a.ref ? Object.hasOwn(embedded, a.ref) : Object.hasOwn(z.files, a.id))))
      throw Error('工程缺少素材');
    if (d.reel?.director) for (const v of d.reel.director.versions) AutoSpec.check(v.plan, d.reel.input);
    for (let i = 0; i < d.lib.length; i++) {
      const a = d.lib[i],
        v = a.ref ? null : z.files[a.id];
      if (!a.ref && loaded.has(a.id) && loaded.get(a.id).data !== v) {
        const n = Cut.uid('m');
        map[a.id] = n;
        a.id = n;
      }
      let meta = await add(a, v);
      if (meta.kind !== a.kind) throw Error('素材类型与工程不符');
      d.lib[i] = meta;
    }
    if (Object.keys(map).length) {
      const remap = (id) => map[id] || id;
      d.slots = d.slots.map(remap);
      if (d.reel) for (let r of d.reel.mapping) r.key = remap(r.key);
      for (let c of Cut.all(d)) {
        if (c.src) c.src = remap(c.src);
        for (let cell of c.cells || []) if (cell.src) cell.src = remap(cell.src);
      }
    }
    return { doc: Cut.valid(Cut.sync(d)), history: [] };
  }
  // Concurrent uses of the same video each need their own seek position.
  function stop() {
    for (const u of voices.values()) u.el?.pause();
  }
  function release() {
    stop();
    for (let x of voices.values())
      if (x.el) {
        x.el.removeAttribute('src');
        x.el.load();
      }
    voices.clear();
  }
  function sweep(docs) {
    const ids = new Set(docs.flatMap((d) => d.lib.map(key)));
    for (let [id, x] of loaded)
      if (!ids.has(id) && !id.startsWith('#')) {
        URL.revokeObjectURL(x.blob);
        loaded.delete(id);
      }
  }
  async function picture(d, c, i, clipFrame, mode, selected) {
    const cell = c.cells ? c.cells[i] : c,
      mid = c.cells ? Cut.source(d, cell) : c.src,
      m = Cut.media(d, mid),
      a = item(d, mid);
    if (!a) throw Error('当前工程缺少画面素材');
    let el = a.el;
    if (a.kind === 'video') {
      const id = key(m) + '|' + c.id + '|' + i;
      selected.add(id);
      let v = voices.get(id);
      if (!v) {
        v = { ready: video(a.blob) };
        voices.set(id, v);
      }
      if (!v.el) v.el = await v.ready;
      el = v.el;
      // Frame-edge timestamps can be rounded down by Chrome. Seek within that same source frame.
      const wanted = cell.offset + (clipFrame / 30) * cell.rate;
      const exact =
        mode !== 'run' && a.fps > 0 ? (Math.floor(wanted * a.fps + 1e-6) + 0.22) / a.fps : wanted;
      const goal = Cut.step(exact, 0, Math.max(0, Math.min(a.frames / 30, el.duration) - 0.001));
      if (mode === 'run') {
        el.playbackRate = cell.rate;
        if (el.paused && goal < el.duration - 0.045) {
          if (Math.abs(el.currentTime - goal) > 0.04) el.currentTime = goal;
          el.play().catch(() => {});
        } else if (Math.abs(el.currentTime - goal) > 0.09 && !el.seeking) el.currentTime = goal;
        if (goal >= el.duration - 0.045 && !el.paused) el.pause();
      } else {
        el.pause();
        await seek(el, goal);
      }
    }
    return { ...cell, el, ratio: a.ratio };
  }
  async function prepare(d, f, mode = 'still') {
    const map = new Map(),
      selected = new Set();
    let rows = d.tracks
      .filter((t) => t.type !== 'audio' && !t.muted)
      .flatMap((t) => t.clips.filter((c) => Cut.active(c, f)));
    for (const tr of d.tracks)
      if (tr.type === 'video' && !tr.muted) {
        const join = Cut.joinAt(
          tr,
          tr.clips.find((v) => Cut.active(v, f)),
          f,
        );
        if (join) rows.push(join.prev);
      }
    await Promise.all(
      rows.map(async (c) => {
        const slots = [];
        if (c.role === 'scene')
          await Promise.all(
            c.cells.map(async (cell, i) => {
              slots[cell.slot] = await picture(d, c, i, f - c.at, mode, selected);
            }),
          );
        if (c.role === 'media')
          slots.push(
            await picture(
              d,
              c,
              0,
              Math.min(c.len - 1, f - c.at),
              f >= Cut.end(c) ? 'still' : mode,
              selected,
            ),
          );
        map.set(c.id, slots);
      }),
    );
    for (let [k, x] of voices) if (!selected.has(k) && x.el && !x.el.paused) x.el.pause();
    return map;
  }
  return { built, add, upload, packageDoc, readProject, item, key, prepare, stop, release, sweep, seek };
})();
