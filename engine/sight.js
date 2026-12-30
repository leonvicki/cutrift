'use strict';
// Both sides of the loopback boundary validate the same, intentionally small, contract.
const Sight = (() => {
  const cap = { assets: 24, samples: 90, seconds: 900, inspect: 1000, perSheet: 30, brief: 600 };
  function ok(v, msg = '看样资料不完整') {
    if (!v) throw Error(msg);
  }
  function str(v, max = 90) {
    ok(
      typeof v === 'string' && v.length <= max && !/[\x00-\x08\x0b-\x1f]/.test(v),
      '选镜文字太长或格式不正确',
    );
    return v.trim();
  }
  function num(v, a, b) {
    ok(Number.isSafeInteger(v) && v >= a && v <= b, '选镜数值超出范围');
    return v;
  }
  function input(body) {
    ok(
      body && Array.isArray(body.media) && body.media.length > 0 && body.media.length <= cap.assets,
      '请选 1 到 24 份画面',
    );
    const credit = str(body.credit, 24),
      brief = str(body.brief, cap.brief),
      seconds = num(body.seconds, 4, 30);
    ok(brief, '先写一句你想剪什么');
    let sum = 0,
      count = 0;
    const media = body.media.map((x, j) => {
      ok(
        x && x.id === 'S' + String(j + 1).padStart(2, '0') && Array.isArray(x.samples) && x.samples.length,
      );
      const ms = num(x.ms, 0, 300000);
      sum += ms;
      count += x.samples.length;
      ok((ms === 0 && x.samples.length === 1 && x.samples[0] === 0) || ms > 0);
      let prev = -1;
      const samples = x.samples.map((t) => {
        num(t, 0, Math.max(0, ms - 1));
        ok(t > prev);
        return (prev = t);
      });
      return { id: x.id, ms, aspect: num(x.aspect, 3, 2500), samples };
    });
    ok(count <= cap.samples && sum <= cap.seconds * 1000, '请减少素材或分批选镜');
    return { credit, brief, seconds, media };
  }
  function report(r, request) {
    const { media } = input(request),
      lookup = (id) => media.find((m) => m.id === id);
    ok(
      r &&
        Array.isArray(r.notes) &&
        Array.isArray(r.cuts) &&
        r.notes.length <= cap.assets &&
        r.cuts.length <= 16,
      '选镜结果不完整，原工程未变',
    );
    const uniq = new Set();
    const notes = r.notes.map((n) => {
      ok(n && lookup(n.id) && !uniq.has(n.id), '无法对应原素材');
      uniq.add(n.id);
      return { id: n.id, seen: str(n.seen, 90) };
    });
    const cuts = r.cuts.map((c) => {
      const m = c && lookup(c.id);
      ok(m, '选镜引用了不存在的素材');
      ok(
        ['full', 'frame'].includes(c.layout) && ['hold', 'push', 'pull'].includes(c.motion),
        '构图方式不受支持',
      );
      return {
        id: m.id,
        startMs: num(c.startMs, 0, m.ms),
        lengthMs: num(c.lengthMs, 100, 30000),
        anchorMs: num(c.anchorMs, 0, m.ms),
        x: num(c.x, 0, 100),
        y: num(c.y, 0, 100),
        layout: c.layout,
        motion: c.motion,
        line: str(c.line, 32),
        why: str(c.why, 160),
      };
    });
    return {
      title: str(r.title, 30),
      summary: str(r.summary, 360),
      omitted: str(r.omitted, 280),
      notes,
      cuts,
    };
  }
  function allocate(req, plan) {
    // Quantise requested durations to 30 fps. Never use additional source after a clip ends.
    const target = req.seconds * 30,
      rows = plan.cuts.map((a, i) => {
        const m = req.media.find((x) => x.id === a.id),
          duration = m.ms;
        const begin = duration ? Math.round(a.startMs * 0.03) : 0;
        let end = duration ? Math.floor((duration + 0.999) * 0.03) : target;
        if (duration)
          for (let b of plan.cuts)
            if (b.id === a.id && b.startMs > a.startMs) end = Math.min(end, Math.round(b.startMs * 0.03));
        const max = end - begin;
        ok(max > 0, '有切点在片源外，请缩短目标或改用其他画面。');
        const length = Math.min(max, Math.max(1, Math.round(a.lengthMs * 0.03)));
        return { n: i, id: a.id, begin, max, length, still: !duration };
      });
    let diff = target - rows.reduce((s, x) => s + x.length, 0);
    if (diff) {
      // Absorb rounding on stills first and only extend a video within a tiny tolerance.
      let spare = rows
        .map((x) => ({
          ...x,
          slack:
            diff > 0
              ? Math.min(x.max - x.length, x.still ? 100 : 3)
              : Math.max(0, x.length - Math.min(14, x.length)),
        }))
        .sort((a, b) => +b.still - +a.still || b.length - a.length);
      while (diff && spare.some((x) => x.slack > 0))
        for (let x of spare)
          if (diff && x.slack > 0) {
            const k = Math.sign(diff);
            rows[x.n].length += k;
            diff -= k;
            x.slack--;
          }
    }
    let at = 0;
    for (let x of rows) {
      x.at = at;
      at += x.length;
      ok(at <= 5400);
    }
    return rows;
  }
  return { cap, input, report, allocate, ok };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Sight;
