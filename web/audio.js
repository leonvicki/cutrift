'use strict';
const SoundBus = (() => {
  const sr = 48000,
    step = 1600,
    config = { codec: 'mp4a.40.2', numberOfChannels: 2, sampleRate: sr, bitrate: 192000 };
  let delay = null,
    ctx,
    head,
    cache = null;
  // Time-scale by aligning overlapping stereo waveforms. No pitch resampling.
  const stretchCache = new WeakMap();
  function stretch(input, N) {
    const L = input.length;
    if (!N || L === N) return input;
    const old = stretchCache.get(input);
    if (old?.length === N) return old;
    const output = new AudioBuffer({ length: N, numberOfChannels: 2, sampleRate: sr });
    const l = input.getChannelData(0),
      r = input.getChannelData(Math.min(1, input.numberOfChannels - 1));
    const x = output.getChannelData(0),
      y = output.getChannelData(1);
    const hop = 2048,
      lap = 1216,
      search = 590,
      window = hop + lap,
      ratio = L / N;
    x.set(l.subarray(0, window));
    y.set(r.subarray(0, window));
    const fade = Float32Array.from({ length: lap }, (_, i) => (1 - Math.cos((Math.PI * i) / lap)) * 0.5);
    function match(dst, src, n, step) {
      let a = 1e-9,
        b = 1e-9,
        c = 0;
      for (let j = 0; j < n; j += step) {
        const u = x[dst + j] + y[dst + j],
          v = l[src + j] + r[src + j];
        a += u * u;
        b += v * v;
        c += u * v;
      }
      return c / Math.sqrt(a * b) - 0.00016 * Math.abs(src - dst * ratio);
    }
    for (let pos = hop; pos < N; pos += hop) {
      const parts = Math.min(window, N - pos);
      const overlap = Math.min(parts, lap),
        target = Math.min(L - parts, Math.round(pos * ratio));
      let at = target;
      if (parts > lap) {
        const lo = Math.max(0, target - search),
          hi = Math.min(L - parts, target + search);
        let score = -1e9;
        for (let ix = lo; ix <= hi; ix += 6) {
          const next = match(pos, ix, overlap, 10);
          if (next > score) {
            at = ix;
            score = next;
          }
        }
        score = -1e9;
        const before = at;
        for (let ix = Math.max(lo, before - 6); ix <= Math.min(hi, before + 6); ix++) {
          const next = match(pos, ix, overlap, 2);
          if (next > score) {
            at = ix;
            score = next;
          }
        }
      }
      for (let j = 0; j < overlap; j++) {
        const mix = fade[j];
        x[pos + j] += (l[at + j] - x[pos + j]) * mix;
        y[pos + j] += (r[at + j] - y[pos + j]) * mix;
      }
      x.set(l.subarray(at + overlap, at + parts), pos + overlap);
      y.set(r.subarray(at + overlap, at + parts), pos + overlap);
    }
    stretchCache.set(input, output);
    return output;
  }

  function mix(d, bank) {
    const length = Cut.total(d) * step;
    const rows = d.tracks.filter((t) => t.type === 'audio' && !t.muted).flatMap((t) => t.clips);
    const key = JSON.stringify([length, rows.map((a) => [a, bank.key(Cut.media(d, a.src))])]);
    if (cache?.key === key) return cache.buf;
    const buf = new AudioBuffer({ sampleRate: sr, numberOfChannels: 2, length });
    const L = buf.getChannelData(0),
      R = buf.getChannelData(1);
    for (const c of rows) {
      const raw = bank.item(d, c.src)?.audio;
      if (!raw) throw Error('找不到声音，请检查音轨素材');
      const audio = stretch(raw, Cut.fitFrames(c, Cut.media(d, c.src)) * step);
      const left = audio.getChannelData(0),
        right = audio.getChannelData(Math.min(1, audio.numberOfChannels - 1));
      const start = c.at * step,
        len = c.len * step,
        off = Math.round(c.offset * sr),
        v = c.volume * 0.01;
      const rampIn = c.fadeIn * step,
        rampOut = c.fadeOut * step;
      const n = c.loop ? len : Math.min(len, Math.max(0, left.length - off));
      for (let i = 0; i < n; i++) {
        const source = (off + i) % left.length;
        let amp = v;
        if (i < rampIn) amp *= i / rampIn;
        if (i >= n - rampOut) amp *= (n - i - 1) / rampOut;
        L[start + i] += left[source] * amp;
        R[start + i] += right[source] * amp;
      }
    }
    for (let i = 0; i < length; i++) {
      L[i] = Math.min(1, Math.max(-1, L[i]));
      R[i] = Math.min(1, Math.max(-1, R[i]));
    }
    cache = { key, buf };
    return buf;
  }
  function halt() {
    if (head) {
      try {
        head.stop();
      } catch {}
      head.disconnect();
      head = null;
    }
  }
  let vol;
  async function play(d, bank, f, muted) {
    halt();
    if (!ctx) ctx = new AudioContext({ sampleRate: sr });
    if (ctx.state === 'suspended') await ctx.resume();
    const buf = mix(d, bank);
    head = ctx.createBufferSource();
    head.buffer = buf;
    vol = ctx.createGain();
    vol.gain.value = muted ? 0 : 1;
    head.connect(vol);
    vol.connect(ctx.destination);
    const zero = ctx.currentTime;
    head.start(zero, f / 30);
    return () => Math.max(f, Math.floor((ctx.currentTime - zero) * 30 + f + 0.0001));
  }
  function mute(b) {
    if (vol) vol.gain.setTargetAtTime(b ? 0 : 1, ctx.currentTime, 0.006);
  }
  async function encodeChunks(buf, aborted, trial = false) {
    if (!window.AudioEncoder || !(await AudioEncoder.isConfigSupported(config)).supported)
      throw Error('本机缺少 AAC 编码支持。请使用支持 AAC 的桌面版 Chrome。');
    let fail = null,
      packets = [],
      setup;
    const e = new AudioEncoder({
      output(chunk, m) {
        const a = new Uint8Array(chunk.byteLength);
        chunk.copyTo(a);
        packets.push(a);
        if (m?.decoderConfig) setup = m.decoderConfig;
      },
      error(err) {
        fail = err;
      },
    });
    const n = buf.length,
      L = buf.getChannelData(0),
      R = buf.getChannelData(1);
    try {
      e.configure(config);
      for (let i = 0; i < n + 3072; i += 1024) {
        if (aborted()) throw Error('已停止导出');
        if (fail) throw fail;
        const samples = new Float32Array(2048);
        if (i < n) {
          samples.set(L.subarray(i, i + 1024));
          samples.set(R.subarray(i, i + 1024), 1024);
        }
        let block = new AudioData({
          format: 'f32-planar',
          sampleRate: sr,
          numberOfFrames: 1024,
          numberOfChannels: 2,
          timestamp: Math.round((i * 1e6) / sr),
          data: samples,
        });
        try {
          e.encode(block);
        } finally {
          block.close();
        }
        if (e.encodeQueueSize > 48 || (!trial && i > 0 && i % 262144 === 0))
          await new Promise((res) => setTimeout(res, 0));
      }
      await e.flush();
      if (fail) throw fail;
      return { packets, setup };
    } finally {
      if (e.state !== 'closed') e.close();
    }
  }
  async function latency(aborted) {
    if (delay !== null) return delay;
    // A single calibration impulse is used in memory only. It is never included in the output.
    const ref = 4096,
      probe = new AudioBuffer({ numberOfChannels: 2, sampleRate: sr, length: 12288 });
    probe.getChannelData(0)[ref] = 0.93;
    probe.getChannelData(1)[ref] = 0.93;
    const { packets, setup } = await encodeChunks(probe, aborted, true);
    let index = 0,
      best = -1,
      peak = 0,
      failure;
    const dec = new AudioDecoder({
      output(b) {
        let a = new Float32Array(b.numberOfFrames);
        b.copyTo(a, { format: 'f32-planar', planeIndex: 0 });
        for (let i = 0; i < a.length; i++)
          if (Math.abs(a[i]) > peak) {
            peak = Math.abs(a[i]);
            best = index + i;
          }
        index += a.length;
        b.close();
      },
      error(e) {
        failure = e;
      },
    });
    try {
      dec.configure({
        codec: config.codec,
        sampleRate: sr,
        numberOfChannels: 2,
        description: setup?.description || Uint8Array.of(0x11, 0x90),
      });
      packets.forEach((p, i) =>
        dec.decode(
          new EncodedAudioChunk({ type: 'key', timestamp: Math.round((1024 * i * 1e6) / sr), data: p }),
        ),
      );
      await dec.flush();
      if (failure) throw failure;
    } finally {
      if (dec.state !== 'closed') dec.close();
    }
    if (best < ref || best > ref + 4096 || peak < 0.02)
      throw Error('AAC 音频延时校准失败。请使用桌面版 Chrome。');
    delay = best - ref;
    return delay;
  }
  async function encode(d, bank, aborted) {
    let skip = await latency(aborted);
    let snd = mix(d, bank);
    const result = await encodeChunks(snd, aborted);
    result.packets.length = Math.min(result.packets.length, Math.ceil((snd.length + skip) / 1024));
    return { packets: result.packets, skip };
  }
  return {
    stretch,
    mix,
    play,
    halt,
    mute,
    encode,
    latency,
    reset() {
      cache = null;
    },
  };
})();
