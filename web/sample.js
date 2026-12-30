'use strict';
const Contact = (() => {
  const cfg = Sight.cap;
  const abort = (signal) => {
    if (signal?.aborted) throw Error('已停止，本次没有改动工程。');
  };
  function canvas(w, h, read = false) {
    let el = document.createElement('canvas');
    el.width = w;
    el.height = h;
    let g = el.getContext('2d', { alpha: false, willReadFrequently: read });
    g.imageSmoothingQuality = 'high';
    g.fillStyle = '#101815';
    g.fillRect(0, 0, w, h);
    return g;
  }
  function contain(g, el, x, y, w, h) {
    const iw = el.naturalWidth || el.videoWidth,
      ih = el.naturalHeight || el.videoHeight,
      f = Math.min(w / iw, h / ih);
    g.drawImage(el, x + (w - iw * f) / 2, y + (h - ih * f) / 2, iw * f, ih * f);
  }
  function frame(el, w = 296, h = 198) {
    let g = canvas(w, h);
    contain(g, el, 0, 0, w, h);
    return g.canvas.toDataURL('image/jpeg', 0.88);
  }
  function cleanJpeg(c) {
    const s = c.toDataURL('image/jpeg', 0.88),
      raw = atob(s.slice(23));
    let jpeg = raw.slice(0, 2),
      i = 2;
    const read = (j) => raw.charCodeAt(j) * 256 + raw.charCodeAt(j + 1);
    while (i + 4 <= raw.length) {
      const tag = read(i);
      if (tag === 0xffda) break;
      const len = read(i + 2) + 2;
      if (len <= 3 || i + len > raw.length) throw Error('看样图生成失败');
      if (!(tag >= 0xffe1 && tag <= 0xffef) && tag !== 0xfffe) jpeg += raw.slice(i, i + len);
      i += len;
    }
    return 'data:image/jpeg;base64,' + btoa(jpeg + raw.slice(i));
  }
  function cell(g, j, el, id, t, still) {
    let x = (j % 5) * 288,
      y = Math.floor(j / 5) * 236;
    g.fillStyle = '#101816';
    g.fillRect(x, y, 288, 236);
    contain(g, el, x + 2, y + 2, 284, 197);
    g.fillStyle = '#20302c';
    g.fillRect(x + 2, y + 200, 284, 34);
    g.font = '700 23px Menlo, monospace';
    g.fillStyle = '#f5b570';
    g.fillText(id, x + 13, y + 225);
    g.fillStyle = '#f4faf5';
    g.font = '600 21px Menlo, monospace';
    g.fillText(still ? 'STILL' : (t / 1000).toFixed(3) + 's', x + 111, y + 225);
  }
  function grade(g, el, prev) {
    const w = g.canvas.width,
      h = g.canvas.height;
    g.drawImage(el, 0, 0, w, h);
    const rgba = g.getImageData(0, 0, w, h).data,
      Y = new Uint8Array(w * h);
    let edge = 0,
      move = 0,
      dark = 0;
    for (let i = 0; i < Y.length; i++) {
      const j = i * 4,
        p = (Y[i] = (rgba[j] * 54 + rgba[j + 1] * 183 + rgba[j + 2] * 19) >> 8);
      if (p < 10 || p > 247) dark++;
      if (i >= w && i % w) edge += Math.abs(p - Y[i - 1]) + Math.abs(p - Y[i - w]);
      if (prev) move += Math.abs(p - prev[i]);
    }
    return {
      Y,
      score:
        Math.log(1 + edge / (w * h)) - (0.86 * dark) / (w * h) - Math.min(1, move / (w * h * 62)) * 0.42,
      move: move / (w * h),
    };
  }
  // Cap decoding work per project, with even temporal coverage and a clear candidate in each window.
  function sizes(lib) {
    let sum = lib.reduce((n, m) => n + m.frames / 30, 0);
    Sight.ok(sum <= cfg.seconds, '一次最多 15 分钟，请分批选择');
    Sight.ok(lib.length && lib.length <= cfg.assets, '可选 1 至 24 份视频或照片');
    const sizes = lib.map((m) => {
      const e = Bank.item({ lib }, m.id),
        v = m.kind === 'video',
        ms = v ? Math.floor((m.frames * 1000) / 30 + 0.001) : 0;
      const frames = v ? e.pictures || Math.ceil(m.frames) : 1;
      return { ms, frames, k: v ? Math.min(frames, Math.max(3, Math.ceil(ms * 0.0026))) : 1, scan: frames };
    });
    function fit(key, limit, min) {
      const count = () => sizes.reduce((y, x) => y + x[key], 0);
      const over = count() / limit;
      if (over <= 1) return;
      for (let r of sizes) r[key] = Math.max(min(r), Math.round(r[key] / over));
      while (count() > limit) {
        let big = sizes.filter((z) => z[key] > min(z)).sort((a, b) => b[key] - a[key])[0];
        if (!big) break;
        big[key]--;
      }
    }
    fit('k', cfg.samples, (x) => Math.min(x.frames, 3));
    fit('scan', cfg.inspect, (x) => x.k);
    return sizes;
  }
  async function prepare(lib, show, signal) {
    const t0 = performance.now(),
      stats = sizes(lib),
      total = stats.reduce((a, x) => a + x.k, 0),
      work = stats.reduce((a, x) => a + x.scan, 0);
    let media = [],
      sheets = [],
      peeks = [],
      decoded = 0,
      num = 0,
      sheet = null;
    const sharp = canvas(74, 54, true);
    for (let [i, m] of lib.entries()) {
      const { k, scan, ms } = stats[i],
        z = Bank.item({ lib }, m.id),
        el = z.el,
        id = 'S' + pad(i + 1),
        entry = { id, ms, aspect: Math.round(z.ratio * 100), samples: [] };
      let prior = null;
      for (let j = 0; j < k; j++) {
        abort(signal);
        let best = -Infinity,
          bestMs = 0;
        if (ms) {
          const a = Math.floor((j * scan) / k),
            b = Math.floor(((j + 1) * scan) / k);
          for (let q = a; q < b; q++) {
            abort(signal);
            const pos = Math.min(ms - 1, Math.max(0, Math.round(((q + 0.43) * ms) / scan)));
            await Bank.seek(el, pos / 1000);
            const mark = grade(sharp, el, prior);
            prior = mark.Y;
            const center = 1 - Math.abs((q + 0.5 - a) / (b - a) - 0.5) * 2,
              score = mark.score + center * 0.23;
            if (score > best) {
              best = score;
              bestMs = pos;
            }
            decoded++;
            if (decoded % 12 === 0 || decoded === work) show({ id, done: decoded, work, num, total });
          }
          await Bank.seek(el, bestMs / 1000);
        } else decoded++;
        if (num % 30 === 0) sheet = canvas(1440, 236 * Math.ceil(Math.min(total - num, 30) / 5));
        cell(sheet, num % 30, el, id, bestMs, !ms);
        peeks.push({ id, at: bestMs, thumb: frame(el, 224, 160) });
        entry.samples.push(bestMs);
        num++;
        if (num % 30 === 0 || num === total) sheets.push(cleanJpeg(sheet.canvas));
      }
      media.push(entry);
      show({ id, done: decoded, work, num, total });
      abort(signal);
    }
    const bytes = sheets.reduce((n, s) => n + Math.floor((s.length - 23) * 0.75), 0);
    return {
      media,
      sheets,
      peeks,
      decoded,
      num,
      bytes,
      sampleMs: Math.round(performance.now() - t0),
      videoChecked: decoded - media.filter((m) => !m.ms).length,
    };
  }
  function closest(peeks, cut) {
    const from = peeks.filter((c) => c.id === cut.id);
    return from.sort((a, b) => Math.abs(a.at - cut.anchorMs) - Math.abs(b.at - cut.anchorMs))[0];
  }
  async function thumbnails(doc, ticket) {
    const peeks = [];
    for (let [j, cut] of ticket.proposal.cuts.entries()) {
      const meta = ticket.mapping.find((a) => a.id === cut.id),
        z = meta && Bank.item(doc, meta.key);
      if (!z) continue;
      const at = ticket.input.media
        .find((a) => a.id === cut.id)
        .samples.slice()
        .sort((a, b) => Math.abs(a - cut.anchorMs) - Math.abs(b - cut.anchorMs))[0];
      if (z.kind === 'video') await Bank.seek(z.el, at / 1000);
      peeks.push({ id: cut.id, at, thumb: frame(z.el, 224, 160) });
    }
    return peeks;
  }
  return { sizes, prepare, closest, thumbnails, cleanJpeg };
})();
