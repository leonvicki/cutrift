'use strict';
const Reel = (() => {
  const videoId = (i) => 'take' + String(i + 1).padStart(2, '0');
  function make(lib, input, result, sampler, score) {
    const req = Sight.input(input),
      proposal = Sight.report(result.proposal, req),
      rows = Sight.allocate(req, proposal);
    Sight.ok(rows.length, '没有足够匹配的画面');
    const mapping = req.media.map((m, j) => ({ id: m.id, key: lib[j].id, name: lib[j].name }));
    const library = lib.map((m, j) => {
      const note = proposal.notes.find((n) => n.id === mapping[j].id);
      return { ...m, ...(note ? { visualNote: note.seen } : {}) };
    });
    const ids = mapping.map((x) => x.key),
      pick = (id) => mapping.find((x) => x.id === id).key;
    const shots = [],
      lines = [],
      brand = [],
      order = [];
    const finish = rows.at(-1).at + rows.at(-1).length;
    for (const [i, row] of rows.entries()) {
      const src = pick(row.id),
        r = proposal.cuts[i],
        id = videoId(i);
      const shot = {
        ...C.mediaClip(src, row.at, row.length),
        id,
        offset: row.begin / 30,
        dx: (r.x - 50) / 100,
        dy: (r.y - 50) / 100,
        motion: r.motion,
        fit: r.layout === 'frame' ? 'frame' : 'cover',
      };
      shots.push(shot);
      order.push(src);
      if (r.line) {
        const caption = {
          ...C.textClip(r.line, row.at, row.length, 50, 76),
          id: 'phrase' + (i + 1),
          size: i === 0 ? 92 : 79,
          color: '#fff6e2',
          style: 'film',
          fadeOut: Math.min(5, Math.floor(row.length * 0.15)),
        };
        shot.group = caption.group = 'duo' + (i + 1);
        lines.push(caption);
      }
    }
    if (req.credit) {
      const len = Math.min(finish, Math.max(48, Math.min(102, rows.at(-1).length)));
      brand.push({
        ...C.textClip(req.credit, finish - len, len, 50, 84.5),
        id: 'byline',
        tail: true,
        style: 'studio',
        size: 44,
        color: '#fff5db',
        animation: 'rise',
        fadeOut: 0,
      });
    }
    if (score) library.push(score);
    const bed = score
      ? [
          {
            ...C.audioClip(score.id, 0, finish, 78),
            id: 'bed',
            follow: true,
            loop: true,
            adapt: true,
            fadeIn: Math.min(finish, 5),
            fadeOut: Math.min(finish, Math.round(finish * 0.13), 34),
          },
        ]
      : [];
    if (result.useOriginal && bed.length)
      Object.assign(bed[0], {
        adapt: false,
        follow: false,
        loop: false,
        fadeIn: 0,
        fadeOut: Math.min(finish, 22),
        volume: 82,
      });
    const p = Object.fromEntries(C.fields.map((k) => [k, '']));
    Object.assign(p, {
      store: req.credit,
      title: proposal.title.slice(0, 20),
      accent: '#C24F28',
      paper: '#FFEDD4',
      ink: '#352013',
    });
    const slots = [...new Set([...order, ...ids])].slice(0, 4);
    while (slots.length < 4) slots.push(slots[0]);
    const reel = {
      version: 1,
      ...(result.model ? { model: result.model, effort: result.effort } : {}),
      input: req,
      proposal,
      mapping,
      sampleMs: sampler.sampleMs,
      reused: !!sampler.reused,
      openMs: sampler.openMs ?? sampler.sampleMs,
      modelMs: result.ms,
      usage: result.usage || null,
      count: sampler.num,
      checked: sampler.videoChecked,
    };
    const d = {
      schema: 'cutrift.timeline/1',
      origin: 'C',
      lib: library,
      p,
      slots,
      reel,
      tracks: [
        C.track('text', 'T2', '落款', brand),
        C.track('text', 'T1', '文案', lines),
        C.track('video', 'V2', '叠加画面'),
        C.track('video', 'V1', '精选镜头', shots),
        C.track('audio', 'A1', '配乐', bed),
      ],
    };
    const checked = C.valid(C.sync(d));
    const errors = Film.inspect(checked);
    if (errors.warn.length || errors.errors.length)
      throw Error([...errors.errors, ...errors.warn].join(' '));
    return checked;
  }
  function history(d, archive = false) {
    const r = d.reel;
    return [
      {
        user: r.input.brief,
        answer: r.proposal.summary,
        ms: r.modelMs,
        usage: r.usage,
        applied: true,
        state: 'answered',
        archive,
      },
    ];
  }
  function reason(d, c) {
    if (!d.reel || !c || c.role !== 'media') return '';
    const i = d.reel.proposal.cuts.findIndex((r, j) => videoId(j) === c.id);
    if (i < 0) return '';
    const r = d.reel.proposal.cuts[i],
      m = d.reel.mapping.find((x) => x.id === r.id);
    if (m.key !== c.src) return '<p class="quiet">此镜素材已更换，原选镜理由仅供参考。</p>';
    return '<p class="reason"><b>选镜依据 · ' + esc(r.id) + '</b> ' + esc(r.why) + '</p>';
  }
  const strips = new Map();
  function lookup(m, c) {
    return Bank.key(m) + '|' + c.offset + '|' + c.len + '|' + c.rate;
  }
  async function posters(d) {
    for (let c of C.all(d)) {
      if (c.role !== 'media') continue;
      const src = C.media(d, c.src),
        key = lookup(src, c),
        z = Bank.item(d, c.src);
      if (!z || z.kind !== 'video' || strips.has(key)) continue;
      try {
        await Bank.seek(z.el, c.offset + (c.rate * (c.len * 0.5)) / 30);
        const w = 180,
          h = 110,
          g = document.createElement('canvas');
        g.width = w;
        g.height = h;
        const sx = z.el.videoWidth,
          sy = z.el.videoHeight,
          scale = Math.max(w / sx, h / sy);
        g.getContext('2d').drawImage(
          z.el,
          (w - sx * scale) / 2,
          (h - sy * scale) / 2,
          sx * scale,
          sy * scale,
        );
        strips.set(key, g.toDataURL('image/jpeg', 0.84));
      } catch {}
    }
    if (strips.size > 300) for (let k of [...strips.keys()].slice(0, strips.size - 180)) strips.delete(k);
  }
  const poster = (d, c) => (c.role === 'media' && d.reel ? strips.get(lookup(C.media(d, c.src), c)) : null);
  return { make, videoId, history, reason, posters, poster };
})();
