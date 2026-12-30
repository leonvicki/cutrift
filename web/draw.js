'use strict';
const Film = (() => {
  function atXY(c, f) {
    const k = c.pan ? SceneTrack.glide(0, Math.max(1, c.span - 1), c.phase + f - c.at, 0.24) : 0;
    return [c.x + (c.x2 - c.x) * k, c.y + (c.y2 - c.y) * k];
  }
  function painter(canvas) {
    const t = templatePainter(canvas),
      g = canvas.getContext('2d'),
      W = 1080,
      H = 1920;
    function rect(x, y, w, h, r, fill) {
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      g.fillStyle = fill;
      g.fill();
    }
    function transform(c, f) {
      const [x, y] = atXY(c, f);
      g.translate(x * 10.8, y * 19.2);
      g.rotate((c.angle * Math.PI) / 180);
    }
    function editorial(d, c, f) {
      const brand = c.style === 'studio',
        s = c.size;
      transform(c, f);
      const age = f - c.at + c.phase,
        enter = c.animation === 'none' ? 1 : SceneTrack.glide(0, Math.min(10, c.span * 0.3), age + 2, 0.28);
      if (!brand) {
        const shade = g.createLinearGradient(0, -560, 0, 470);
        shade.addColorStop(0, '#130f0c00');
        shade.addColorStop(0.5, '#170e08a6');
        shade.addColorStop(0.85, '#170e08c7');
        shade.addColorStop(1, '#170e08aa');
        g.fillStyle = shade;
        g.fillRect(-1140, -560, 2280, 1480);
      }
      if (c.animation === 'rise') g.translate(0, 34 * (1 - enter));
      if (c.animation === 'pop') g.scale(0.8 + 0.2 * enter, 0.8 + 0.2 * enter);
      g.globalAlpha *= 0.36 + 0.64 * enter;
      const rows = c.text.split('\\n').slice(0, 5);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = c.color;
      g.letterSpacing = (brand ? 0.13 : 0.044) * s + 'px';
      g.font = (brand ? '650 ' : '700 ') + s + 'px ' + (brand ? sans : serif);
      let w = Math.max(...rows.map((x) => g.measureText(x).width), 1);
      const fit = Math.min(1, (brand ? 760 : 912) / w);
      g.scale(fit, fit);
      if (brand) {
        const h = 70 + 22 * enter;
        g.fillStyle = '#ffdaa9';
        g.fillRect(-w / 2 - 34 - h, 0, h, 2.8);
        g.fillRect(w / 2 + 34, 0, h, 2.8);
        g.fillStyle = c.color;
      }
      g.shadowColor = '#110c05b5';
      g.shadowBlur = 20;
      g.shadowOffsetY = 4;
      for (let i = 0; i < rows.length; i++)
        g.fillText(rows[i], 0, (i - (rows.length - 1) * 0.5) * 1.28 * s);
    }
    function caption(d, c, f) {
      if (
        c.directType ||
        ['track', 'ink'].includes(c.animation) ||
        ['big', 'serif', 'bubble', 'reply'].includes(c.style)
      )
        return ArtBoard.letter(g, d, c, f, transform);
      if (c.style === 'film' || c.style === 'studio') return editorial(d, c, f);
      transform(c, f);
      const enter =
        c.animation === 'none' ? 1 : cubic((f - c.at + c.phase + 1) / Math.min(9, c.span * 0.35));
      if (c.animation === 'rise') g.translate(0, Math.round((1 - enter) * 56));
      if (c.animation === 'pop') g.scale(0.62 + 0.38 * enter, 0.62 + 0.38 * enter);
      g.globalAlpha *= 0.15 + 0.85 * enter;
      const rows = c.text.split('\n').slice(0, 6);
      let size = c.size;
      const set = () => {
        g.font = '780 ' + size + 'px ' + sans;
        g.letterSpacing = size * 0.016 + 'px';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
      };
      const widest = () => Math.max(...rows.map((s) => g.measureText(s).width), 10);
      set();
      size = Math.min(size, Math.round((size * 958) / widest()));
      set();
      const w = widest() + size * 0.9,
        h = size * (1.24 * rows.length + 0.35);
      if (c.style === 'plate') rect(-w / 2, -h / 2, w, h, size * 0.24, '#101713db');
      if (c.style === 'tag') rect(-w / 2, -h / 2, w, h, h / 2, d.p.accent);
      if (c.style === 'ticket') {
        rect(-w / 2, -h / 2, w, h, 12, d.p.paper);
        g.beginPath();
        g.roundRect(-w / 2 + 7, -h / 2 + 7, w - 14, h - 14, 8);
        g.lineWidth = 3;
        g.strokeStyle = d.p.accent;
        g.stroke();
      }
      g.fillStyle = Cut.inkFor(d, c);
      if (c.style === 'plain') {
        g.shadowColor = '#000b';
        g.shadowBlur = 20;
        g.shadowOffsetY = 4;
        g.strokeStyle = '#0008';
        g.lineWidth = 0.056 * size;
        g.lineJoin = 'round';
      }
      rows.forEach((s, j) => {
        const y = (j - (rows.length - 1) * 0.5) * 1.24 * size;
        if (c.style === 'plain') g.strokeText(s, 0, y);
        g.fillText(s, 0, y);
      });
    }
    function visual(d, c, f, a) {
      transform(c, f);
      let el = a[0].el,
        w = c.w * 10.8,
        h = c.h * 19.2,
        iw = el.videoWidth || el.naturalWidth,
        ih = el.videoHeight || el.naturalHeight;
      g.beginPath();
      if (c.mask === 'circle') g.ellipse(0, 0, w / 2, h / 2, 0, 0, 2 * Math.PI);
      else g.roundRect(-w / 2, -h / 2, w, h, c.mask === 'round' ? Math.min(w, h) * 0.09 : 0);
      g.save();
      g.clip();
      const t = SceneTrack.glide(0, Math.max(1, c.span - 1), f - c.at + c.phase, 0.23);
      const zMotion = c.motion === 'push' ? 1 + 0.092 * t : c.motion === 'pull' ? 1 + 0.092 * (1 - t) : 1;
      if (c.fit === 'frame') {
        // Slightly warm, date-free matte around landscape originals, with the entire dish visible.
        const sample = g.createLinearGradient(0, -h / 2, 0, h / 2);
        sample.addColorStop(0, '#352921');
        sample.addColorStop(0.55, '#221b17');
        sample.addColorStop(1, '#140f0b');
        g.fillStyle = sample;
        g.fillRect(-w / 2, -h / 2, w, h);
        const ww = w * 0.915,
          hh = Math.min(h * 0.87, ww / Math.max(0.78, Math.min(1.2, iw / ih))),
          cy = -h * 0.074;
        const z = Math.max(ww / iw, hh / ih) * c.scale * zMotion,
          sw = z * iw,
          sh = z * ih;
        const dx = Cut.step(-(0.5 + c.dx) * sw, ww * 0.5 - sw, -ww * 0.5),
          dy = Cut.step(-(0.5 + c.dy) * sh, hh * 0.5 - sh, -hh * 0.5);
        g.save();
        g.translate(0, cy);
        g.beginPath();
        g.rect(-ww / 2, -hh / 2, ww, hh);
        g.clip();
        g.drawImage(el, dx, dy, sw, sh);
        g.restore();
        g.strokeStyle = '#ead4a96b';
        g.lineWidth = 2;
        g.strokeRect(-ww / 2 - 7, cy - hh / 2 - 7, ww + 14, hh + 14);
        g.restore();
        return;
      }
      const z =
          (c.fit === 'cover' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih)) * c.scale * zMotion,
        rw = iw * z,
        rh = ih * z;
      const adjust = (full, frame, offset) =>
        full >= frame
          ? Cut.step(-(0.5 + offset) * full, frame * 0.5 - full, -frame * 0.5)
          : -(0.5 + offset) * full;
      g.drawImage(el, adjust(rw, w, c.dx), adjust(rh, h, c.dy), rw, rh);
      g.restore();
      if (c.outline > 0) {
        g.strokeStyle = d.p.paper;
        g.lineWidth = c.outline;
        g.stroke();
      }
    }
    return function render(d, f, resources) {
      g.save();
      g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
      g.imageSmoothingQuality = 'high';
      g.fillStyle = '#111513';
      g.fillRect(0, 0, W, H);
      const rows = d.tracks.filter((tr) => !tr.muted && tr.type !== 'audio').reverse();
      let wipe = null,
        finish = -1,
        texture = false;
      for (let j = 0; j < rows.length; j++) {
        const tr = rows[j];
        if (tr.clips.some((c) => c.role === 'graphics' || c.role === 'scene')) finish = j;
        tr.clips.forEach((c, i) => {
          if (c.role !== 'scene' || !i || c.transition === 'cut') return;
          const prev = tr.clips[i - 1],
            span = Math.min(9, Math.floor(prev.len / 3), Math.floor(c.len / 3));
          if (Cut.end(prev) === c.at && Math.abs(f - c.at) < span)
            wipe = { d: ((f - c.at) * 9) / span, n: c.shot || 2, mode: c.transition };
        });
      }
      rows.forEach((tr, j) => {
        const c = tr.clips.find((a) => Cut.active(a, f));
        if (c) {
          g.save();
          const pos = f - c.at;
          g.globalAlpha =
            (c.opacity / 100) *
            Math.min(1, c.fadeIn ? (pos + 1) / c.fadeIn : 1, c.fadeOut ? (c.len - pos) / c.fadeOut : 1);
          if (['scene', 'graphics'].includes(c.role)) {
            texture = true;
            t.layer(c, d.p, resources.get(c.id) || [], f);
          }
          if (c.role === 'effect') {
            const w = c.w * 10.8,
              h = c.h * 19.2,
              u = Cut.step((c.phase + f - c.at) / Math.max(1, c.span - 1), 0, 1);
            transform(c, f);
            g.translate(-w / 2, -h / 2);
            if (c.fx.kind === 'blender') {
              const { n, edge, cols } = c.bake,
                index = Math.round(u * (n - 1)),
                side = Math.min(w, h);
              const tex = Bank.item(d, c.src).el;
              g.drawImage(
                tex,
                (index % cols) * edge,
                Math.floor(index / cols) * edge,
                edge,
                edge,
                (w - side) / 2,
                (h - side) / 2,
                side,
                side,
              );
            } else {
              if (!/\bshade\s*\(/.test(c.fx.code)) {
                g.beginPath();
                g.rect(0, 0, w, h);
                g.clip();
              }
              Ink.paint(g, c.fx, u, c.span / 30, w, h);
            }
          }
          if (c.role === 'text') caption(d, c, f);
          if (c.role === 'media') ArtBoard.picture(g, d, tr, c, f, resources, visual);
          g.restore();
        }
        if (j === finish) {
          if (wipe) t.transition(d.p, f, wipe.d, wipe.n, wipe.mode);
          if (texture) t.grain();
        }
      });
      g.restore();
    };
  }
  function inspect(d) {
    const L = Cut.total(d),
      missing = new Set(),
      muted = new Set(),
      shorts = new Set(),
      errors = [],
      warn = [],
      windows = [];
    for (let t of d.tracks)
      if (!t.muted) {
        for (let c of t.clips) {
          if (t.type === 'video' && c.opacity > 0) windows.push([c.at, Cut.end(c)]);
          if (c.role === 'graphics') {
            const required = c.shot === 5 ? ['store', 'title', 'content'] : [Cut.keys[c.shot]];
            for (let k of required) if (!d.p[k]?.trim()) missing.add(Cut.labels[k]);
          }
          if (c.role === 'text' && !c.text.trim()) missing.add('独立字幕');
          for (let [i, id] of Cut.srcs(d, c).entries()) {
            const m = Cut.media(d, id);
            if (m.ref?.startsWith('M')) missing.add('素材 0' + (+m.ref[1] + 1));
            const v = c.cells ? c.cells[i] : c;
            if (m.kind === 'video' && c.role !== 'audio' && m.frames + 1 < c.len * v.rate + v.offset * 30)
              shorts.add(m.name);
            if (
              c.role === 'audio' &&
              !c.loop &&
              c.len + c.offset * 30 > (Cut.fitFrames(c, m) || m.frames) + 1
            )
              muted.add(m.name);
          }
        }
      }
    if (!windows.length) errors.push('请开启或加入至少一段画面');
    if (missing.size) errors.push('待补全 ' + [...missing].join('、'));
    let cursor = 0;
    const gaps = [];
    for (const [a, b] of windows.sort((l, r) => l[0] - r[0])) {
      if (a > cursor) gaps.push([cursor, a]);
      cursor = Math.max(b, cursor);
    }
    if (cursor < L) gaps.push([cursor, L]);
    if (gaps.length)
      warn.push(
        '有 ' +
          gaps.length +
          ' 处没有画面，首处位于 ' +
          Cut.sec(gaps[0][0]) +
          ' – ' +
          Cut.sec(gaps[0][1]) +
          ' 秒，使用深色底。',
      );
    if (shorts.size) warn.push([...shorts].join('、') + ' 长度不足的部分将停在最后一帧。');
    if (muted.size) warn.push([...muted].join('、') + ' 播放完后将留静音。');
    return { errors, warn, gaps };
  }
  async function exportMP4(d, onProgress, stop, mode = 'auto') {
    const st = performance.now(),
      frames = Cut.total(d),
      report = inspect(d);
    if (report.errors.length) throw Error(report.errors[0]);
    if (!window.VideoEncoder || !window.VideoFrame)
      throw Error('本机缺少视频编码，请用支持 H.264 的桌面版 Chrome');
    const pictures = [],
      times = [],
      keys = [],
      cv = document.createElement('canvas');
    cv.width = 1080;
    cv.height = 1920;
    let setup,
      failed,
      prior = -1000,
      cfg;
    for (let pref of mode === 'sw'
      ? ['prefer-software', 'no-preference']
      : ['prefer-hardware', 'no-preference', 'prefer-software']) {
      const v = {
        codec: 'avc1.640028',
        width: 1080,
        height: 1920,
        framerate: 30,
        bitrate: 16000000,
        bitrateMode: 'variable',
        hardwareAcceleration: pref,
        avc: { format: 'avc' },
        latencyMode: 'realtime',
      };
      if ((await VideoEncoder.isConfigSupported(v)).supported) {
        cfg = v;
        break;
      }
    }
    if (!cfg) throw Error('请用支持 H.264 编码的桌面版 Chrome');
    onProgress(0, frames, '混合音轨');
    const snd = await SoundBus.encode(d, Bank, stop);
    const render = painter(cv);
    const enc = new VideoEncoder({
      output(z, meta) {
        let a = new Uint8Array(z.byteLength);
        z.copyTo(a);
        pictures.push(a);
        times.push(Math.round((z.timestamp * 30) / 1e6));
        if (z.type === 'key') keys.push(times.length);
        if (meta?.decoderConfig?.description && !setup)
          setup = new Uint8Array(meta.decoderConfig.description).slice();
      },
      error(e) {
        failed = e;
      },
    });
    try {
      enc.configure(cfg);
      Bank.stop();
      for (let f = 0; f < frames; f++) {
        if (stop()) throw Error('已停止导出');
        if (failed) throw failed;
        if (enc.encodeQueueSize > 7)
          await new Promise((done) => {
            const a = () => {
              enc.removeEventListener('dequeue', a);
              clearTimeout(tm);
              done();
            };
            let tm = setTimeout(a, 120);
            enc.addEventListener('dequeue', a);
          });
        const resources = await Bank.prepare(d, f, 'export');
        render(d, f, resources);
        let ts = Math.round((f * 1e6) / 30),
          vf = new VideoFrame(cv, { timestamp: ts, duration: Math.round(((f + 1) * 1e6) / 30) - ts });
        try {
          enc.encode(vf, { keyFrame: f % 30 === 0 });
        } finally {
          vf.close();
        }
        if (performance.now() - prior > 125 || f === frames - 1) {
          prior = performance.now();
          onProgress(f + 1, frames, '合成画面', cv);
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      await enc.flush();
      if (failed) throw failed;
      if (stop()) throw Error('已停止导出');
      const file = mp4.mux(pictures, setup, keys, times, snd, frames);
      return {
        file,
        frames: pictures.length,
        ms: Math.round(performance.now() - st),
        skip: snd.skip,
        preset: cfg.hardwareAcceleration,
        keyframes: keys.length,
      };
    } finally {
      if (enc.state !== 'closed') enc.close();
    }
  }
  return { painter, atXY, inspect, exportMP4 };
})();
