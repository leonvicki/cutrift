'use strict';
// Read only the first MP4 video track's duration and sample count. Audio padding is not footage.
function pictureTrack(bytes) {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    function find(from, to, name) {
      const result = [];
      let guard = 0;
      for (let j = from; j + 8 <= to && ++guard < 20000;) {
        let n = view.getUint32(j),
          lead = 8;
        if (n === 1) {
          n = Number(view.getBigUint64(j + 8));
          lead = 16;
        }
        if (n === 0) n = to - j;
        if (n < lead || !Number.isSafeInteger(n) || j + n > to) break;
        if (String.fromCharCode(...bytes.subarray(j + 4, j + 8)) === name) result.push([j + lead, j + n]);
        j += n;
      }
      return result;
    }
    let moov = find(0, bytes.length, 'moov')[0];
    if (!moov) return null;
    const child = (parent, name) => parent && find(...parent, name)[0];
    for (let trak of find(...moov, 'trak')) {
      const mdia = child(trak, 'mdia'),
        hdlr = child(mdia, 'hdlr'),
        mdhd = child(mdia, 'mdhd');
      if (!mdhd || !hdlr || view.getUint32(hdlr[0] + 8) !== 0x76696465) continue;
      let z = mdhd[0],
        v = view.getUint8(z),
        p = z + (v === 1 ? 20 : 12),
        scale = view.getUint32(p);
      const dur = (v === 1 ? Number(view.getBigUint64(p + 4)) : view.getUint32(p + 4)) / scale;
      const stbl = child(child(mdia, 'minf'), 'stbl'),
        stsz = child(stbl, 'stsz'),
        stts = child(stbl, 'stts');
      const count = stsz ? view.getUint32(stsz[0] + 8) : 0;
      if (dur >= 0.045 && dur <= 300 && count > 0 && count < 200000)
        return {
          dur,
          count,
          cfr: !!(
            stts &&
            stts[0] + 16 <= stts[1] &&
            view.getUint32(stts[0] + 4) === 1 &&
            view.getUint32(stts[0] + 8) === count
          ),
        };
    }
  } catch {}
  return null;
}
