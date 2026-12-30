'use strict';
const ArtBoard = (() => {
  const W = 1080,
    H = 1920;
  function letter(g, d, c, f, transform) {
    const kind = c.style,
      brand = kind === 'studio',
      book = ['serif', 'film'].includes(kind),
      bubble = ['bubble', 'reply'].includes(kind),
      tag = ['plate', 'tag', 'ticket'].includes(kind) || bubble;
    const lines = c.text.split('\n').slice(0, 6),
      age = f - c.at + c.phase,
      enter =
        c.animation === 'none'
          ? 1
          : SceneTrack.glide(0, Math.max(1, Math.min(9, c.span * 0.24)), age + 2, 0.23);
    const k = c.animation === 'track' ? 0.13 * (1 - enter) : 0,
      tracking = brand ? 0.108 : book ? 0.038 : kind === 'big' ? -0.035 : 0.009;
    const font = book ? serif : sans,
      weight = book ? 700 : kind === 'big' ? 900 : brand ? 620 : 690;
    const setFont = (size) => {
      g.font = weight + ' ' + size + 'px ' + font;
      g.letterSpacing = size * (tracking + k) + 'px';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
    };
    const px = Film.atXY(c, f),
      room = 2 * Math.min(px[0], 100 - px[0]) * 10.8;
    let size = c.size;
    setFont(size);
    const width = () => Math.max(10, ...lines.map((s) => g.measureText(s).width)),
      lim = tag ? 0.98 : brand ? 0.83 : 1;
    const full = width() + size * (tag ? 0.93 : brand ? 2.9 : 0.04),
      cap = Cut.step(room - 92, 238, 984) * lim;
    size = Math.min(size, Math.floor((cap * size) / full));
    size = Math.max(size, 14);
    setFont(size);
    const textW = width(),
      ls = 1.23 * size,
      w = textW + size * (tag ? 0.94 : 0.08),
      h = ls * lines.length + (tag ? 0.36 * size : 0);
    g.save();
    transform(c, f);
    if (c.animation === 'pop') {
      const v = 0.78 + 0.22 * enter + 0.038 * Math.sin(enter * Math.PI);
      g.scale(v, v);
    }
    if (c.animation === 'rise') g.translate(0, Math.round((1 - enter) * 38));
    g.globalAlpha *= 0.26 + enter * 0.74;
    if (kind === 'film') {
      const grad = g.createLinearGradient(0, -h / 2 - 320, 0, h / 2 + 310);
      grad.addColorStop(0, '#160a0400');
      grad.addColorStop(0.42, '#160a0495');
      grad.addColorStop(0.58, '#160a0495');
      grad.addColorStop(1, '#160a0400');
      g.fillStyle = grad;
      g.fillRect(-1160, -h / 2 - 320, 2320, h + 630);
    }
    if (tag) {
      g.save();
      g.fillStyle = {
        plate: '#111619e6',
        tag: d.p.accent,
        ticket: d.p.paper,
        bubble: d.p.paper,
        reply: d.p.accent,
      }[kind];
      const rad = kind === 'ticket' ? 8 : bubble ? 0.42 * size : kind === 'tag' ? h / 2 : 14;
      g.shadowBlur = 25;
      g.shadowOffsetY = 5;
      g.shadowColor = '#13090545';
      g.beginPath();
      g.roundRect(-w / 2, -h / 2, w, h, rad);
      g.fill();
      g.shadowColor = 'transparent';
      if (bubble) {
        const side = kind === 'bubble' ? -1 : 1,
          X = (side * w) / 2;
        g.beginPath();
        g.moveTo(X - side * 0.36 * size, 0.06 * h);
        g.quadraticCurveTo(X, 0.28 * h, X + side * 0.14 * size, 0.48 * h);
        g.quadraticCurveTo(X - side * 0.26 * size, 0.47 * h, X - side * 0.56 * size, 0.31 * h);
        g.fill();
      }
      if (kind === 'ticket') {
        g.strokeStyle = d.p.accent;
        g.lineWidth = 2.2;
        g.strokeRect(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12);
      }
      g.restore();
    }
    const col = Cut.inkFor(d, c);
    g.fillStyle = col;
    if (!tag) {
      g.shadowColor = '#130900ba';
      g.shadowOffsetY = 3;
      g.shadowBlur = kind === 'big' ? 14 : 18;
      g.lineJoin = 'round';
      g.strokeStyle = kind === 'plain' ? '#1209049c' : '#12090040';
      g.lineWidth = size * (kind === 'plain' ? 0.062 : book ? 0.028 : 0.018);
      if (brand) {
        const len = size * 0.99 * enter;
        g.save();
        g.globalAlpha *= 0.86;
        for (const s of [-1, 1])
          g.fillRect(s * (textW / 2 + size * 0.42), -1, s * len, Math.max(2, 0.05 * size));
        g.restore();
      }
    }
    const total = lines.reduce((n, l) => n + [...l].length, 0);
    let typed = 0;
    const seen =
      c.animation === 'ink'
        ? Math.ceil(total * Cut.step((age + 1) / Math.min(16, c.span * 0.29), 0, 1))
        : total;
    for (let i = 0; i < lines.length; i++) {
      const str = lines[i],
        y = (i - (lines.length - 1) * 0.5) * ls + 0.025 * size,
        l = [...str],
        visible = l.slice(0, Math.max(0, seen - typed)).join('');
      typed += l.length;
      const x = (g.measureText(visible).width - g.measureText(str).width) * 0.5;
      if (!tag) g.strokeText(visible, x, y);
      g.fillText(visible, x, y);
    }
    g.restore();
  }
  function cast(g, c, f) {
    if (!c.look || c.look === 'natural' || !c.strength) return;
    g.save();
    const [x, y] = Film.atXY(c, f);
    g.translate(x * 10.8, y * 19.2);
    g.rotate((c.angle * Math.PI) / 180);
    const w = c.w * 10.8,
      h = c.h * 19.2,
      gain = c.strength / 100;
    g.beginPath();
    if (c.mask === 'circle') g.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
    else g.roundRect(-w / 2, -h / 2, w, h, c.mask === 'round' ? Math.min(w, h) * 0.09 : 0);
    g.clip();
    if (c.look === 'dusk') {
      const grad = g.createRadialGradient(0, 0, w * 0.18, 0, 0, Math.hypot(w, h) * 0.53);
      grad.addColorStop(0, '#160d0800');
      grad.addColorStop(1, '#180706cb');
      g.fillStyle = grad;
      g.globalAlpha *= gain;
    } else {
      g.globalAlpha *= gain * (c.look === 'print' ? 0.2 : 0.15);
      g.fillStyle = { warmth: '#ff9435', cool: '#4b97ba', print: '#bfac90' }[c.look];
    }
    g.fillRect(-w / 2, -h / 2, w, h);
    g.restore();
  }
  function picture(g, d, tr, c, f, resources, visual) {
    const join = Cut.joinAt(tr, c, f);
    function image(a, time) {
      g.save();
      visual(d, a, time, resources.get(a.id));
      g.restore();
      cast(g, a, time);
    }
    if (!join) return image(c, f);
    const { t, prev } = join,
      kind = c.transition,
      v = 1 - t;
    g.save();
    if (kind === 'slide') g.translate(-t * W, 0);
    if (kind === 'lift') g.translate(0, -t * H);
    g.globalAlpha *= prev.opacity / 100;
    image(prev, Cut.end(prev) - 1);
    g.restore();
    g.save();
    g.beginPath();
    if (kind === 'slide') g.translate(v * W, 0);
    else if (kind === 'lift') g.translate(0, v * H);
    else if (kind === 'iris') {
      g.arc(W * 0.5, H * 0.5, Math.hypot(W, H) * 0.502 * t, 0, 2 * Math.PI);
      g.clip();
    } else if (kind === 'diagonal') {
      const x = t * (W + H * 0.22);
      g.moveTo(0, 0);
      g.lineTo(x, 0);
      g.lineTo(x - H * 0.22, H);
      g.lineTo(0, H);
      g.closePath();
      g.clip();
    } else if (kind === 'shutters') {
      for (let i = 0; i < 5; i++) g.rect((i * W) / 5, 0, (W * t) / 5 + 0.6, H);
      g.clip();
    } else g.globalAlpha *= t;
    image(c, f);
    g.restore();
    if (kind === 'flare') {
      g.save();
      g.globalAlpha *= Math.sin(t * Math.PI) * 0.52;
      const x = W * (-0.6 + 2.2 * t);
      const a = g.createLinearGradient(x - W * 0.68, 0, x + W * 0.68, H * 0.14);
      a.addColorStop(0, '#ef68161c');
      a.addColorStop(0.48, '#ffeeba');
      a.addColorStop(1, '#ff923b0d');
      g.fillStyle = a;
      g.fillRect(0, 0, W, H);
      g.restore();
    }
  }
  return { picture, letter };
})();
