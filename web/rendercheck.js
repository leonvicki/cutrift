'use strict';
// Decode the muxed MP4, including every presentation timestamp and the actual AAC track.
// The codec reader here is deliberately limited to the fixed layout emitted by mux.js.
const PrintCheck = (() => {
  const ok = Sight.ok,
    clock = () => Math.round(performance.now());
  function sample(d, watch) {
    const n = C.total(d),
      S = new Set([0, n - 1]),
      add = (x) => {
        if (S.size < 48) S.add(C.step(Math.round(x), 0, n - 1));
      };
    const shots = C.by(d, 'V1').clips;
    for (let x of watch || []) add(x);
    for (let c of shots) {
      add(c.at + Math.min(12, c.len * 0.5));
      add(c.at + c.len * 0.55);
    }
    for (let c of shots)
      if (c.transition && c.transition !== 'cut') add(c.at + Math.floor(c.joinFrames * 0.5));
    for (let c of C.all(d).filter((c) => ['text', 'effect'].includes(c.role)))
      add(c.at + c.len * (c.role === 'text' ? 0.57 : 0.63));
    for (let c of shots.slice(1)) {
      add(c.at - 1);
      add(c.at);
    }
    for (let c of C.all(d).filter((c) => c.role === 'effect')) {
      add(c.at + 4);
      add(C.end(c) - 3);
    }
    for (let j = 0; j < 6 && S.size < 36; j++) {
      const a = [...S].sort((a, b) => a - b);
      for (const [left, gap] of a
        .slice(1)
        .map((z, i) => [a[i], z - a[i]])
        .sort((a, b) => b[1] - a[1])) {
        if (S.size >= 36 || gap < 6) break;
        add(left + gap / 2);
      }
    }
    return [...S].sort((a, b) => a - b);
  }
  function parse(bytes, n) {
    const b = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
      u = (j) => b.getUint32(j),
      name = (j) => String.fromCharCode(...bytes.subarray(j, j + 4));
    function get(root, k, skip = 0, opt = false) {
      const end = root + u(root);
      for (let j = root + 8 + skip; j + 8 <= end;) {
        const s = u(j);
        ok(s >= 8 && j + s <= end, 'MP4 结构不完整');
        if (name(j + 4) === k) return j;
        j += s;
      }
      if (opt) return 0;
      throw Error('MP4 缺少 ' + k);
    }
    let top = u(0);
    ok(name(top + 4) === 'moov', '不支持此封装');
    const tr = get(top, 'trak'),
      st = get(get(get(tr, 'mdia'), 'minf'), 'stbl'),
      sd = get(st, 'stsd'),
      avc = get(get(sd, 'avc1', 8), 'avcC', 78);
    const head = bytes.subarray(avc + 8, avc + u(avc)),
      size = get(st, 'stsz'),
      sync = get(st, 'stss'),
      time = get(st, 'ctts', 0, true),
      ed = get(get(tr, 'edts'), 'elst');
    const delay = u(ed + 20) / 1000,
      offset = u(get(st, 'stco') + 16);
    const keys = new Set();
    for (let i = 0; i < u(sync + 12); i++) keys.add(u(sync + 16 + i * 4) - 1);
    ok(u(size + 16) === n && keys.has(0), 'MP4 帧表不完整');
    let j = offset;
    const packets = [];
    for (let i = 0; i < n; i++) {
      const len = u(size + 20 + i * 4),
        delta = time ? u(time + 20 + i * 8) / 1000 : 0,
        f = i + delta - delay;
      ok(j + len <= bytes.length && len > 0 && Number.isInteger(f) && f >= 0 && f < n, '视频帧越界');
      packets.push({ f, chunk: bytes.subarray(j, j + len), key: keys.has(i) });
      j += len;
    }
    return { head, packets };
  }
  function make(w, h) {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d', { alpha: false, willReadFrequently: true });
    g.fillStyle = '#111a18';
    g.fillRect(0, 0, w, h);
    return g;
  }
  function levels(a, n) {
    const channels = a.numberOfChannels,
      rate = a.sampleRate,
      end = Math.min(a.length, Math.round((n * rate) / 30));
    let peak = 0,
      clipped = 0,
      longest = 0;
    const pcm = Array.from({ length: channels }, (_, j) => a.getChannelData(j)),
      dec = (x) => Math.round(Math.max(-100, 20 * Math.log10(Math.max(x, 0.00001))) * 10) / 10;
    for (const v of pcm) {
      let quiet = 0;
      for (let i = 0; i < end; i++) {
        const z = Math.abs(v[i]);
        peak = Math.max(peak, z);
        if (z >= 1) clipped++;
        if (z < 0.00008) {
          quiet++;
          longest = Math.max(longest, quiet);
        } else quiet = 0;
      }
    }
    function rms(l, r) {
      let sum = 0,
        total = 0;
      for (const v of pcm)
        for (let i = Math.max(0, l); i < Math.min(end, r); i++) {
          sum += v[i] * v[i];
          total++;
        }
      return dec(Math.sqrt(sum / Math.max(1, total)));
    }
    return {
      sampleRate: rate,
      channels,
      seconds: +a.duration.toFixed(4),
      peakDb: dec(peak),
      clipped,
      headDb: rms(0, rate * 0.25),
      bodyDb: rms(0, end),
      endDb: rms(end - rate * 0.25, end),
      last50msDb: rms(end - rate * 0.05, end),
      largestGapMs: Math.round((longest * 1000) / rate),
    };
  }
  function readImage(f, g, frame) {
    const x = (f % 4) * 288,
      y = Math.floor(f / 4) * 544;
    g.imageSmoothingQuality = 'high';
    g.drawImage(frame, x + 1, y + 1, 286, 510);
    g.fillStyle = '#faf6df';
    g.font = '600 18px monospace';
    g.fillText(
      'F' +
        String(Math.round(frame.timestamp * 0.00003)).padStart(3, '0') +
        '   ' +
        (frame.timestamp / 1e6).toFixed(2) +
        ' s',
      x + 12,
      y + 534,
    );
  }
  async function extract(file, d, watch, signal, progress) {
    const start = clock(),
      n = C.total(d),
      frames = sample(d, watch),
      data = await file.arrayBuffer();
    const raw = new Uint8Array(data),
      headInfo = pictureTrack(raw);
    ok(
      headInfo && headInfo.count === n && headInfo.cfr && Math.abs(headInfo.dur - n / 30) < 0.003,
      '导出帧数或时长异常',
    );
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('');
    const { head, packets } = parse(raw, n),
      panels = [],
      seen = new Set(),
      black = [],
      warnings = [];
    for (let i = 0; i < frames.length; i += 12)
      panels.push(make(1152, 544 * Math.ceil(Math.min(12, frames.length - i) / 4)));
    const meter = make(18, 32);
    let error = null,
      still = 0,
      gap = 0,
      prior = null;
    const decoder = new VideoDecoder({
      output(frame) {
        try {
          const f = Math.round(frame.timestamp * 0.00003);
          ok(frame.displayWidth === 1080 && frame.displayHeight === 1920, '渲染画幅不符');
          ok(!seen.has(f) && f >= 0 && f < n, '存在重复时间戳');
          seen.add(f);
          const i = frames.indexOf(f);
          if (i >= 0) readImage(i % 12, panels[Math.floor(i / 12)], frame);
          meter.drawImage(frame, 0, 0, 18, 32);
          const a = meter.getImageData(0, 0, 18, 32).data;
          let sum = 0,
            change = 0;
          for (let k = 0; k < a.length; k += 4) {
            sum += a[k] * 0.2126 + a[k + 1] * 0.7152 + a[k + 2] * 0.0722;
            if (prior)
              change +=
                Math.abs(a[k] - prior[k]) +
                Math.abs(a[k + 1] - prior[k + 1]) +
                Math.abs(a[k + 2] - prior[k + 2]);
          }
          if (sum / 576 < 5) black.push(f);
          if (prior && change / 1728 < 0.15) {
            gap++;
            still = Math.max(still, gap);
          } else gap = 0;
          prior = a;
          if (seen.size % 45 === 0 || seen.size === n) progress(seen.size, n);
        } catch (e) {
          error = e;
        } finally {
          frame.close();
        }
      },
      error(e) {
        error = e;
      },
    });
    try {
      decoder.configure({
        codec: 'avc1.' + [...head.slice(1, 4)].map((z) => z.toString(16).padStart(2, '0')).join(''),
        description: head,
        codedWidth: 1080,
        codedHeight: 1920,
      });
      for (const p of packets) {
        if (signal.aborted) throw Error('已停止审片');
        if (error) throw error;
        while (decoder.decodeQueueSize > 12 && !error && !signal.aborted)
          await new Promise((r) => setTimeout(r, 4));
        if (error) throw error;
        decoder.decode(
          new EncodedVideoChunk({
            type: p.key ? 'key' : 'delta',
            timestamp: Math.round((p.f * 1e6) / 30),
            data: p.chunk,
          }),
        );
      }
      await decoder.flush();
      if (error) throw error;
    } finally {
      if (decoder.state !== 'closed') decoder.close();
    }
    ok(seen.size === n, '导出未完整解码');
    const pcm = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(data);
    const audio = levels(pcm, n),
      music = d.tracks.some((t) => t.type === 'audio' && !t.muted && t.clips.length);
    if (black.length) warnings.push('接近全黑的帧 ' + black.slice(0, 12).join('、'));
    if (still > 33) warnings.push('近似静止最长 ' + still + ' 帧，检查是否有意留白');
    if (music && audio.bodyDb <= -60) warnings.push('配乐电平很低');
    if (music && audio.clipped) warnings.push('发现削波样点 ' + audio.clipped);
    if (music && audio.largestGapMs > 450) warnings.push('最长近静音达 ' + audio.largestGapMs + ' 毫秒');
    if (audio.seconds < n / 30 - 0.08) warnings.push('音轨尾部不足');
    const sheets = panels.map((g) => Contact.cleanJpeg(g.canvas));
    const scan = {
      frames,
      count: seen.size,
      duration: headInfo.dur,
      hash,
      blackCount: black.length,
      longestStill: still,
      audio,
      warnings,
      ms: clock() - start,
    };
    return { sheets, scan };
  }
  return { extract, sample, levels };
})();
