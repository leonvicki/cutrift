/* Minimal ISO-BMFF writer. Timescale 30,000 for picture and 48,000 for the supplied stereo music. */
const mp4 = (() => {
  const a = (...x) => Uint8Array.of(...x),
    zero = (n) => new Uint8Array(n),
    text = (x) => new TextEncoder().encode(x);
  const u16 = (v) => a(v >>> 8, v),
    u = (v) => a(v >>> 24, v >>> 16, v >>> 8, v),
    array = (arr) => {
      let r = new Uint8Array(arr.length * 4),
        d = new DataView(r.buffer);
      arr.forEach((v, j) => d.setUint32(4 * j, v));
      return r;
    };
  const join = (...p) => {
    const b = new Uint8Array(p.reduce((n, w) => n + w.length, 0));
    let n = 0;
    for (const w of p) {
      b.set(w, n);
      n += w.length;
    }
    return b;
  };
  const box = (name, ...p) => join(u(8 + p.reduce((n, w) => n + w.length, 0)), text(name), ...p);
  const full = (name, bits, ...p) => box(name, u(bits), ...p);
  const one = u(1),
    none = u(0),
    matrix = array([65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824]);
  const brand = box('ftyp', text('isom'), u(512), text('isomiso2avc1mp41'));
  let count, priming;
  const movie = () =>
    full(
      'mvhd',
      0,
      none,
      none,
      u(30000),
      u(count * 1000),
      u(65536),
      u16(256),
      zero(10),
      matrix,
      zero(24),
      u(3),
    );
  const dinf = box('dinf', full('dref', 0, one, full('url ', 1)));
  const desc = (t, ...p) => {
    const body = join(...p);
    return join(a(t, body.length), body);
  };
  function audioSample() {
    const init = desc(5, a(0x11, 0x90)),
      decoder = desc(4, a(0x40, 0x15, 0, 12, 0), u(320000), u(192000), init);
    const es = desc(3, u16(2), a(0), decoder, desc(6, a(2)));
    return box(
      'mp4a',
      zero(6),
      u16(1),
      zero(8),
      u16(2),
      u16(16),
      none,
      u(48000 * 65536),
      full('esds', 0, es),
    );
  }
  function videoSample(d) {
    if (!d || d[0] !== 1) throw Error('没有收到 H.264 编码配置');
    return box(
      'avc1',
      zero(6),
      u16(1),
      zero(16),
      u16(1080),
      u16(1920),
      u(0x480000),
      u(0x480000),
      none,
      u16(1),
      zero(32),
      u16(24),
      u16(65535),
      box('avcC', d),
      box('pasp', one, one),
    );
  }
  function track(video, packets, offset, desc, keys = [], display = []) {
    let id = video ? 1 : 2,
      media = video ? 'vide' : 'soun',
      timescale = video ? 30000 : 48000;
    const head = full(
      'tkhd',
      7,
      none,
      none,
      u(id),
      none,
      u(count * 1000),
      zero(8),
      u16(0),
      u16(0),
      u16(video ? 0 : 256),
      u16(0),
      matrix,
      u(video ? 1080 << 16 : 0),
      u(video ? 1920 << 16 : 0),
    );
    const delay = video ? Math.max(0, ...display.map((f, i) => i - f)) : 0;
    const edts = box(
      'edts',
      full('elst', 0, one, u(count * 1000), u(video ? delay * 1000 : priming), u(65536)),
    );
    const mdhd = full(
      'mdhd',
      0,
      none,
      none,
      u(timescale),
      u(video ? count * 1000 : packets.length * 1024),
      u16(0x55c4),
      u16(0),
    );
    const hdlr = full(
      'hdlr',
      0,
      none,
      text(media),
      zero(12),
      text(video ? 'VideoHandler\0' : 'SoundHandler\0'),
    );
    const mh = video ? full('vmhd', 1, zero(8)) : full('smhd', 0, none);
    const stsd = full('stsd', 0, one, desc);
    const stts = video
      ? full('stts', 0, one, u(count), u(1000))
      : full('stts', 0, one, u(packets.length), u(1024));
    const ctts = delay
      ? full('ctts', 0, u(count), array(display.flatMap((f, i) => [1, (f - i + delay) * 1000])))
      : zero(0);
    const stss = video ? full('stss', 0, u(keys.length), array(keys)) : zero(0);
    const stsc = full('stsc', 0, one, one, u(packets.length), one);
    const stsz = full('stsz', 0, none, u(packets.length), array(packets.map((v) => v.byteLength)));
    const stco = full('stco', 0, one, u(offset));
    const stbl = box('stbl', stsd, stts, ctts, stss, stsc, stsz, stco);
    return box('trak', head, edts, box('mdia', mdhd, hdlr, box('minf', mh, dinf, stbl)));
  }
  function mux(pictures, config, keys, times, audio, frames) {
    count = frames;
    priming = audio.skip;
    if (
      pictures.length !== count ||
      new Set(times).size !== count ||
      Math.min(...times) !== 0 ||
      Math.max(...times) !== count - 1 ||
      keys[0] !== 1
    )
      throw Error('编码器返回的画面帧不完整');
    const sound = audio.packets,
      vbytes = pictures.reduce((n, p) => n + p.length, 0),
      abytes = sound.reduce((n, p) => n + p.length, 0);
    if (
      !Number.isSafeInteger(count) ||
      count < 1 ||
      !Number.isSafeInteger(priming) ||
      priming < 0 ||
      sound.length * 1024 - priming < count * 1600
    )
      throw Error('音轨采样不完整，请检查音频编码器');
    const moov = (off) =>
      box(
        'moov',
        movie(),
        track(true, pictures, off, videoSample(config), keys, times),
        track(false, sound, off + vbytes, audioSample()),
      );
    return new Blob(
      [
        brand,
        moov(brand.length + moov(0).length + 8),
        u(vbytes + abytes + 8),
        text('mdat'),
        ...pictures,
        ...sound,
      ],
      { type: 'video/mp4' },
    );
  }
  return { mux };
})();
