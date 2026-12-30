/* Editable poster template. One 1080×1920 scene graph for preview, scrubbing, and final frames. */
const CUTS = [0, 92, 175, 241, 341, 441, 600],
  STILLS = [53, 133, 210, 296, 393, 507],
  SLOTS = [[0], [1], [2], [3], [0, 3], [1, 3]];
const NAMES = ['开口', '追问', '悬念', '回答', '双画面', '片尾卡'],
  slotRoles = ['开场、双画面上图', '追问、片尾左图', '悬念特写', '回答、双画面下图、片尾右图'];
const dim = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)),
  sceneOf = (f) => CUTS.slice(1).findIndex((c) => f < c);
const cubic = (t) => 1 - (1 - dim(t)) ** 3,
  smooth = (t) => {
    t = dim(t);
    return t * t * (3 - 2 * t);
  };
const sans = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif',
  serif = '"Songti SC","STSong","Noto Serif CJK SC",serif';
const colorMix = (x, y, a) =>
  '#' +
  [1, 3, 5]
    .map((i) =>
      Math.round(parseInt(x.slice(i, i + 2), 16) * (1 - a) + parseInt(y.slice(i, i + 2), 16) * a)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
function templatePainter(canvas) {
  const g = canvas.getContext('2d', { alpha: false, willReadFrequently: canvas.id === 'canvas' }),
    W = 1080,
    H = 1920;
  let bg, fg;
  let t, F, prog, P, I, A, L, muted, p, src, noise;
  const noiseCanvas = document.createElement('canvas');
  noiseCanvas.width = noiseCanvas.height = 256;
  const q = noiseCanvas.getContext('2d');
  let r = 101;
  let dots = q.createImageData(256, 256);
  for (let n = 0; n < dots.data.length; n += 4) {
    r = (r * 48271) % 2147483647;
    let c = r % 256;
    dots.data.set([c, c, c, 15], n);
  }
  q.putImageData(dots, 0, 0);
  noise = g.createPattern(noiseCanvas, 'repeat');
  function wrap(fn) {
    g.save();
    try {
      fn();
    } finally {
      g.restore();
    }
  }
  function loc(x, y, rot, fn, z = 1) {
    wrap(() => {
      g.translate(x, y);
      g.rotate(rot);
      g.scale(z, z);
      fn();
    });
  }
  function box(x, y, w, h, c) {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  }
  function path(d, c, width = 0, draw = 1, dist = 1200) {
    if (draw <= 0) return;
    const u = typeof d === 'string' ? new Path2D(d) : d;
    if (!width) {
      g.fillStyle = c;
      g.fill(u);
      return;
    }
    wrap(() => {
      g.strokeStyle = c;
      g.lineWidth = width;
      g.lineJoin = g.lineCap = 'round';
      if (draw < 1) g.setLineDash([dist * draw, 20000]);
      g.stroke(u);
    });
  }
  function rr(x, y, w, h, r, c, line = 0) {
    let a = new Path2D();
    a.roundRect(x, y, w, h, r);
    path(a, c, line);
  }
  function dot(x, y, r, c) {
    const a = new Path2D();
    a.arc(x, y, r, 0, Math.PI * 2);
    path(a, c);
  }
  function gradient(x, y, end, cs) {
    let f = g.createLinearGradient(0, y, 0, end);
    for (let [a, c] of cs) f.addColorStop(a, c);
    box(x, Math.min(y, end), W, Math.abs(end - y), f);
  }
  function s(k) {
    return String(p[k] || '').trim();
  }
  function show(at = 0, len = 10) {
    return cubic((t - at) / len);
  }
  function print(text, x, y, max, size, c, opt = {}) {
    if (!text) return 0;
    let {
      font = serif,
      bold = 900,
      track = 0,
      angle = 0,
      align = 'center',
      stroke = font === serif ? 0.017 : 0.024,
      at = -20,
      dy = 42,
      dx = 0,
      tilt = 0,
      dur = 10,
    } = opt;
    const e = show(at, dur);
    if (e <= 0) return 0;
    let width = 0;
    wrap(() => {
      function use(fs) {
        g.font = bold + ' ' + fs + 'px ' + font;
        g.letterSpacing = fs * track + 'px';
        g.textAlign = align;
        g.textBaseline = 'middle';
      }
      use(size);
      let fs = Math.min(size, (size * max) / Math.max(1, g.measureText(text).width));
      use(fs);
      width = g.measureText(text).width;
      g.globalAlpha *= dim(e * 1.5);
      g.translate(x + dx * (1 - e), y + dy * (1 - e));
      g.rotate(angle + tilt * (1 - e));
      if (stroke) {
        g.lineJoin = 'round';
        g.lineWidth = fs * stroke;
        g.strokeStyle = c;
        g.strokeText(text, 0, 0);
      }
      g.fillStyle = c;
      g.fillText(text, 0, 0);
    });
    return width;
  }
  function twinkle(x, y, r, c, angle = 0) {
    if (r < 0.1) return;
    loc(
      x,
      y,
      angle,
      () => path('M0 -57 C3 -15 11 -6 46 0 C10 4 6 13 0 57 C-5 14 -10 5 -46 0 C-11 -5 -4 -14 0 -57Z', c),
      r / 50,
    );
  }
  function under(x, y, w, c, at = 7) {
    const k = show(at, 12);
    loc(x, y, -0.022, () => {
      g.scale(w / 500, 1);
      g.beginPath();
      g.rect(0, -40, k * 530, 100);
      g.clip();
      path('M0 18Q179 -21 489 -4Q513 -2 484 6Q239 2 18 37Q-2 33 0 18', c);
      path('M56 38 Q217 10 412 14', c, 4);
    });
  }
  function burst(x, y, c, d, at = 4) {
    loc(x, y, d, () =>
      ['M0 -8 Q5 -32 0 -67', 'M22 -3 Q34 -37 59 -62', 'M44 12 Q76 -1 97 1'].forEach((v, j) =>
        path(v, c, 13, show(at + 2 * j, 6), 85),
      ),
    );
  }
  function badge(x, y, c, size = 1) {
    loc(
      x,
      y,
      -0.18,
      () => {
        path(
          'M-33 -35v23 Q-33 -3 -21 -3 Q-9 -3 -9 -12V-35 M-21 -35 V34 M14 33V-2Q-4 -17 15 -36Q26 -42 30 -25Q34 -7 18 -2V33',
          c,
          5,
        );
      },
      size,
    );
  }
  function idline(y, c, org = 0, at = -12) {
    const w = print(s('store'), 540, y, 648, 54, c, { track: 0.08, stroke: 0.012, at, dy: 20 });
    for (const dir of [-1, 1])
      loc(540 + dir * (w / 2 + 43), y, 0, () => {
        g.scale(dir, 1);
        twinkle(0, 0, 15 * show(at), c);
        path('M24 0H111', c, 3, show(at, 12), 87);
      });
  }
  function arrow(x, y, c, angle = 0, start = 5, k = 1) {
    loc(
      x,
      y,
      angle,
      () => {
        path(
          'M0 0 C166 5 198 170 116 146 C42 124 162 38 225 126 Q270 186 227 282',
          c,
          11,
          show(start, 18),
          660,
        );
        path('M199 217Q213 264 226 291Q284 262 296 239', c, 12, show(start + 13, 5), 148);
      },
      k,
    );
  }
  function paperBorder(y, c, c2) {
    box(0, y, W, 95, c);
    wrap(() => {
      g.beginPath();
      g.rect(0, y, W, 95);
      g.clip();
      for (let i = -1; i < 20; i++) {
        let x = i * 72 + ((F * 0.42) % 72);
        box(x, y, 36, 95, c2);
        dot(x + 18, y + 90, 18, c2);
      }
    });
    box(0, y + 92, W, 6, c);
  }
  function photo(index, x, y, w, h, z = 1, px = 0.5, py = 0.5, mask = null) {
    const item = src[index],
      el = item.el;
    wrap(() => {
      g.beginPath();
      if (mask) g.clip(mask);
      else {
        g.rect(x, y, w, h);
        g.clip();
      }
      if (!el || !(el.naturalWidth || el.videoWidth)) {
        box(x, y, w, h, muted);
        return;
      }
      const iw = el.naturalWidth || el.videoWidth,
        ih = el.naturalHeight || el.videoHeight,
        u = Math.max(w / iw, h / ih) * Math.max(1, z) * item.scale,
        sw = iw * u,
        sh = ih * u;
      const left = dim(x + w * 0.5 - sw * (px + item.dx), x + w - sw, x),
        top = dim(y + h * 0.5 - sh * (py + item.dy), y + h - sh, y);
      g.drawImage(el, left, top, sw, sh);
    });
  }
  function first() {
    const tall = src[0]?.ratio < 0.8;
    if (bg) {
      box(0, 0, W, H, I);
      if (tall) photo(0, 0, 0, W, H, 1.26 - 0.19 * Math.sin(prog * 1.55), 0.49 + 0.03 * prog, 0.542);
      else photo(0, 0, 509, W, 1411, 1.018 + 0.06 * prog, 0.67 - 0.029 * prog, 0.56);
      if (tall)
        gradient(0, 0, 1125, [
          [0, I + 'fd'],
          [0.25, I + 'ea'],
          [0.55, I + 'b2'],
          [0.82, I + '32'],
          [1, I + '00'],
        ]);
      else
        gradient(0, 509, 957, [
          [0, I],
          [0.09, I + 'fc'],
          [0.58, I + '58'],
          [1, I + '00'],
        ]);
      gradient(0, H, 1520, [
        [0, I + '45'],
        [1, I + '00'],
      ]);
    }
    if (!fg) return;
    const title = s('ask'),
      q = title.match(/^(.{1,6}[，,、！])(.+)$/u);
    const e = show(-5, 15);
    loc(
      528,
      465,
      -0.055 + 0.012 * prog,
      () => {
        let label = s('store');
        let wid = print(label, -393, -225, 655, 50, P, {
          font: sans,
          align: 'left',
          track: 0.07,
          bold: 620,
          stroke: 0,
          at: -14,
        });
        path('M-399 -172h' + Math.min(wid + 22, 688), P, 3, show(-7, 16), 680);
        if (q) print(q[1], -401, -46, 742, 137, P, { at: -8, align: 'left', dx: -28 });
        const w = print(q ? q[2] : title, -414, q ? 144 : 68, 841, 193, P, {
          at: q ? 2 : -8,
          dy: 120,
          tilt: 0.06,
          align: 'left',
          font: sans,
          stroke: 0.04,
        });
        under(-410 + w * 0.32, q ? 250 : 172, w * 0.51, A, 8);
        burst(361, -125, colorMix(A, P, 0.39), 0.22, 4);
      },
      0.97 + 0.03 * e,
    );
    twinkle(888, 810, 38 + 7 * Math.sin(t * 0.14), P, 0.13);
    twinkle(945, 755, 17, A);
  }
  function second() {
    if (bg) {
      box(0, 0, W, H, A);
      photo(1, 0, 393, W, 1530, 1.012 + 0.063 * prog, 0.53 - 0.018 * prog, 0.56 - 0.02 * prog);
      const wave = 26 * Math.cos(t * 0.049);
      path('M0 0H1080V556 Q544 ' + (393 + wave) + ' 0 555Z', A);
      path('M0 524Q544 ' + (361 + wave) + ' 1080 525', P, 4);
      path('M0 1821 Q550 1960 1080 1765V1920H0Z', A);
      path('M0 1854 Q550 1994 1080 1798', P, 4);
    }
    if (!fg) return;
    let e = show(1),
      a = s('reply');
    loc(526, 320, -0.035, () => {
      let w = print(a, 0, 0, 867, 161, P, { at: 1, dy: 0, dx: 350, tilt: 0.03, font: serif });
      if (w > 90) under(-w * 0.42, 104, w * 0.41, P, 10);
    });
    twinkle(899, 143, 36 * e, P, 0.12);
    twinkle(947, 194, 15 * e, P);
  }
  function third() {
    if (bg) {
      box(0, 0, W, H, I);
      const tall = src[2].ratio < 0.8;
      if (tall) photo(2, 0, 0, W, H, 1.52 - 0.24 * prog, 0.5, 0.29 + 0.07 * prog);
      else photo(2, 0, 0, W, 1400, 1.04 + 0.11 * prog, 0.48 + 0.045 * prog, 0.58);
      if (tall)
        gradient(0, 1920, 655, [
          [0, I + 'f7'],
          [0.4, I + 'd4'],
          [0.75, I + '36'],
          [1, I + '00'],
        ]);
      else
        gradient(0, 1400, 731, [
          [0, I],
          [0.16, I + 'f8'],
          [0.66, I + '45'],
          [1, I + '00'],
        ]);
    }
    if (!fg) return;
    let cs = s('tension').match(/^(.*?)([.…]+)?$/);
    loc(519, 1323, -0.08, () => {
      const w = print(cs[1], -392, 0, cs[2] ? 690 : 816, 141, P, { align: 'left', at: 0, dy: 52 });
      if (cs[2]) {
        for (let n = 0; n < 3; n++)
          dot(
            -391 + w + 35 + n * 40,
            34 - 11 * dim(Math.sin((t - 8 - 4 * n) * 0.22)),
            12 * show(5 + 4 * n, 5),
            P,
          );
      }
      under(-382, 108, w * 0.71, colorMix(A, P, 0.18), 7);
      if (/风|热|雾|汽|暖|云|烟/.test(s('tension')))
        for (let n = 0; n < 3; n++)
          loc(-292 + n * 48, -130 + 6 * Math.sin(0.21 * t + n), 0, () =>
            path('M0 0 C25 -45 -20 -58 2 -108', P, 8, show(n * 3, 10), 134),
          );
      else {
        twinkle(-262, -189, 55 * show(1, 9) * (1 + 0.13 * Math.sin(t * 0.18)), P, 0.18);
        twinkle(-351, -140, 24 * show(5, 9), P, -0.13);
        twinkle(-183, -239, 28 * show(9, 9), P, 0.27);
      }
    });
    twinkle(904, 1552, 36 * show(10), A, 0.3);
    twinkle(936, 1490, 17 * show(15), P, 0.1);
  }
  function fourth() {
    if (bg) {
      box(0, 0, W, H, P);
      let l = colorMix(A, P, 0.65);
      paperBorder(-21, A, l);
      paperBorder(1810, A, l);
    }
    if (fg)
      loc(519, 384, -0.055, () => {
        let w = print(s('answer'), 0, 0, 826, 193, A, {
          font: sans,
          stroke: 0.044,
          at: 1,
          dy: 110,
          tilt: 0.118,
        });
        under(-w * 0.41, 109, w * 0.61, I, 8);
      });
    if (bg) {
      const high = src[3].ratio < 1.46,
        cy = high ? 1097 : 1090,
        rx = high ? 466 : 502,
        ry = high ? 473 : 390;
      const rim = new Path2D();
      rim.ellipse(540, cy, rx, ry, -0.07, 0, Math.PI * 2);
      const w = rx * 2 + 12,
        h = ry * 2 + 12;
      loc(540, cy, 0.002, () => {
        g.scale(1.026, 1.036);
        g.translate(-540, -cy);
        path(rim, A, 5);
      });
      photo(
        3,
        540 - w / 2,
        cy - h / 2,
        w,
        h,
        high ? 1.05 + 0.06 * prog : 1.005 + 0.031 * prog,
        0.5,
        high ? 0.592 : 0.5,
        rim,
      );
    }
    if (!fg) return;
    arrow(776, 482, A, 0.11, 6, 0.87);
    burst(135, 1456, A, -1.84, 8);
    twinkle(778, 1595, 43 + 5 * Math.cos(t * 0.16), A);
    twinkle(863, 1541, 23, I, 0.23);
    twinkle(172, 675, 26, I, -0.14);
  }
  function exchange() {
    if (bg) {
      box(0, 0, W, H, P);
      photo(
        0,
        0,
        0,
        W,
        1030,
        1.065 - 0.06 * prog,
        src[0].ratio < 0.8 ? 0.51 : 0.633,
        src[0].ratio < 0.8 ? 0.54 : 0.52,
      );
      photo(3, 0, 885, W, 1035, 1 + 0.04 * prog, 0.5, src[3].ratio < 1.46 ? 0.58 : 0.5);
    }
    if (!fg) return;
    loc(540, 951, -0.105, () => {
      box(-653, -124, 1306, 256, P);
      box(-650, -125, 1300, 9, A);
      box(-650, 124, 1300, 9, A);
      const chars = Array.from(s('dual'));
      if (chars.length === 5) {
        print(chars.slice(0, 2).join(''), -235, 0, 270, 128, I, { at: 1, dx: -210, dy: 0, font: sans });
        dot(0, 0, 101 * (0.33 + 0.67 * show(6)), A);
        print(chars[2], 0, -1, 150, 144, P, { at: 6, dy: -71, tilt: -0.4 });
        print(chars.slice(3).join(''), 235, 0, 271, 128, I, { at: 10, dx: 210, dy: 0, font: sans });
      } else print(chars.join(''), 0, 0, 788, 160, I, { at: 1, dy: 52 });
      twinkle(-445, 0, 30 * show(4), A);
      twinkle(445, 0, 30 * show(9), A);
    });
    for (let h of [0, 1])
      loc(h ? 169 : 903, h ? 1138 : 765, h ? Math.PI : 0, () => {
        const v = 'M0 22C17 -104 -91 -139 -175 -97M-139 -169L-181 -93L-94 -78';
        path(v, I + 'a9', 21, show(9 + h * 4, 15), 439);
        path(v, P, 11, show(9 + h * 4, 15), 439);
      });
  }
  function poster() {
    if (bg) {
      let tint = colorMix(A, P, 0.75);
      box(0, 0, W, H, A);
      wrap(() => {
        g.globalAlpha = 0.22;
        for (let n = 0; n < 17; n++) {
          let x = n * 82 + ((F * 0.35) % 82) - 100;
          box(x, 0, 33, H, tint);
        }
      });
    }
    let shift = 104 * (1 - show(-3, 17));
    loc(0, shift, 0, () => {
      if (bg) {
        rr(52, 117, 976, 1635, 45, P);
        rr(77, 141, 926, 1586, 31, A, 3);
      }
      if (fg) {
        idline(264, I, 0, 0);
        let title = print(s('title'), 540, 437, 822, 141, A, {
          at: 4,
          dy: 87,
          angle: -0.019,
          stroke: 0.025,
        });
        under(540 - title * 0.2, 535, title * 0.49, A, 10);
      }
      let y = 803;
      if (bg) {
        const oval = (slot, x, ang, dir) => {
          const r = new Path2D();
          r.ellipse(x, y, 217, 211, ang, 0, Math.PI * 2);
          const q = show(dir === -1 ? 5 : 8, 15);
          loc((1 - q) * dir * 186, 0, 0, () => {
            path(r, P, 27);
            photo(
              slot,
              x - 222,
              y - 217,
              444,
              434,
              1.016 + 0.038 * prog,
              slot === 1 ? 0.506 : 0.504,
              slot === 3 && src[slot].ratio < 1.45
                ? 0.59
                : slot === 1 && src[slot].ratio < 0.86
                  ? 0.577
                  : 0.5,
              r,
            );
            path(r, A, 4);
          });
        };
        oval(1, 326, -0.07, -1);
        oval(3, 754, 0.07, 1);
        twinkle(540, y, 78 * show(11), P);
        twinkle(540, y, 44 * show(13), A);
      }
      if (!fg) return;
      const extra = !!(s('chapter') || s('date'));
      print(s('content'), 540, extra ? 1111 : 1156, 815, 78, I, { font: sans, at: 10, stroke: 0.012 });
      print(s('note'), 540, extra ? 1205 : 1283, 805, 52, I, { font: sans, at: 12, stroke: 0, bold: 580 });
      let chapter = s('chapter'),
        date = s('date');
      if (extra) {
        const both = !!(chapter && date);
        if (chapter)
          print(chapter, both ? 318 : 540, 1323, both ? 315 : 735, 108, A, {
            font: sans,
            at: 14,
            bold: 800,
            stroke: 0,
            dy: 32,
          });
        if (both) box(493, 1273, 3, 94, muted);
        if (date)
          print(date, both ? 726 : 540, 1324, both ? 396 : 786, both ? 55 : 70, I, {
            font: sans,
            at: 14,
            bold: 600,
            stroke: 0.008,
          });
      }
      if (!s('invite')) {
        badge(544, 1580, A, 1.28);
        for (const sign of [-1, 1]) twinkle(540 + sign * 157, 1580, 23, A);
        return;
      }
      const dy = 1455;
      wrap(() => {
        g.setLineDash([12, 14]);
        path('M66 ' + dy + 'H1014', A, 3);
      });
      for (let x of [52, 1028]) dot(x, dy, 46, A);
      const e = show(13, 16);
      if (s('invite'))
        loc(
          540,
          1578,
          0,
          () => {
            rr(-410, -69, 820, 138, 69, A);
            print(s('invite'), 0, 1, 746, 54, P, { font: sans, at: 16, stroke: 0.006, bold: 690 });
          },
          0.94 + 0.06 * e,
        );
      badge(541, 1700, A, 0.55);
    });
  }
  function curtain(d, n) {
    const bg = n % 2 ? P : A,
      fg = n % 2 ? A : P;
    const yc = 960 + (n % 2 ? 1 : -1) * Math.sign(d) * 2420 * (Math.abs(d) / 9) ** 1.17;
    loc(540, yc, n % 2 ? -0.166 : 0.166, () => {
      box(-820, -1120, 1640, 2240, bg);
      for (let i of [-1, 1]) {
        let edge = 1090 * i;
        box(-820, edge - 8, 1640, 16, fg);
        for (let u = -15; u <= 15; u++) dot(u * 66, edge + i * 22, 30, bg);
      }
      for (let i = -6; i <= 6; i++)
        for (let j = -5; j <= 5; j++) {
          twinkle(i * 207 + (j % 2) * 104, j * 213, Math.abs(i + j) % 2 ? 17 : 44, fg, 0.18 + F * 0.008);
        }
    });
  }

  function setup(params, f) {
    F = f;
    p = params;
    A = p.accent;
    I = p.ink;
    P = p.paper;
    muted = colorMix(I, P, 0.74);
  }
  function layer(c, params, media, f) {
    setup(params, f);
    src = media;
    bg = c.role === 'scene';
    fg = c.role === 'graphics';
    t = Math.max(0, c.phase + f - c.at);
    const dt = Math.min(1, Math.max(0.21, c.span / 36));
    prog = SceneTrack.glide(0, Math.max(1, c.span - 1), t, 0.34);
    if (dt < 1) t /= dt;
    wrap(() => {
      if (fg) {
        g.translate(10.8 * (c.x - 50) + 540, 19.2 * (c.y - 50) + 960);
        g.scale(c.zoom, c.zoom);
        g.translate(-540, -960);
      }
      [first, second, third, fourth, exchange, poster][c.shot]();
    });
  }
  function transition(params, f, d, n, mode) {
    setup(params, f);
    if (mode === 'paper') curtain(d, n);
    if (mode === 'fade')
      wrap(() => {
        g.globalAlpha *= dim(1 - Math.abs(d) / 9);
        box(0, 0, W, H, I);
      });
  }
  return {
    layer,
    transition,
    grain() {
      box(0, 0, W, H, noise);
    },
  };
}
