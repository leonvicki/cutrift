'use strict';
// Small, deterministic drawing language. Parse expressions, never execute user JS or install globals.
const Ink = (() => {
  const parser = typeof module === 'object' && module.exports ? require('acorn') : globalThis.acorn;
  const mem = new Map(),
    number = Number.isFinite,
    clip = (n, a, b) => Math.max(a, Math.min(b, n)),
    ease = (x) => 1 - (1 - clip(x, 0, 1)) ** 3;
  const bad = (msg) => {
      throw Error(msg);
    },
    ok = (x, msg) => x || bad(msg || '动效参数格式有误');
  const functions = Object.assign(Object.create(null), {
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    abs: Math.abs,
    sqrt: Math.sqrt,
    min: Math.min,
    max: Math.max,
    floor: Math.floor,
    round: Math.round,
    pow: Math.pow,
    ceil: Math.ceil,
    atan2: Math.atan2,
    clamp: clip,
    lerp: (a, b, t) => a + (b - a) * t,
    ease,
    smooth: (t) => ((t = clip(t, 0, 1)), t * t * (3 - 2 * t)),
    rand: (n) => {
      const z = Math.sin(n * 39.513 + 5.21) * 24211.962;
      return z - Math.floor(z);
    },
  });
  const checkColor = (c) =>
    ok(typeof c === 'string' && /^#[\da-f]{6}([\da-f]{2})?$/i.test(c), '请使用十六进制颜色');
  const operators = Object.assign(Object.create(null), {
    '+': (a, b) => a + b,
    '-': (a, b) => a - b,
    '*': (a, b) => a * b,
    '/': (a, b) => a / b,
    '%': (a, b) => a % b,
    '**': (a, b) => a ** b,
    '<': (a, b) => a < b,
    '<=': (a, b) => a <= b,
    '>': (a, b) => a > b,
    '>=': (a, b) => a >= b,
    '==': (a, b) => a === b,
    '===': (a, b) => a === b,
    '!==': (a, b) => a !== b,
    '!=': (a, b) => a !== b,
  });
  const allowed = new Set(
    'Program BlockStatement VariableDeclaration VariableDeclarator Identifier Literal ExpressionStatement CallExpression BinaryExpression UnaryExpression ConditionalExpression IfStatement ForStatement UpdateExpression EmptyStatement LogicalExpression AssignmentExpression'.split(
      ' ',
    ),
  );
  const commandsByTree = new WeakMap();
  const vocabulary = {
    canvas: new Set(
      'push pop alpha translate rotate scale line dot ellipse arc rect curve triangle label shade mosaic'.split(
        ' ',
      ),
    ),
    blender: new Set('ball box ring disc cone'.split(' ')),
  };
  function parse(src) {
    ok(typeof src === 'string' && src.length <= 5800 && src.trim(), '请填写动效代码');
    if (mem.has(src)) return mem.get(src);
    let ast;
    try {
      ast = parser.parse(src, { ecmaVersion: 2020 });
    } catch (e) {
      bad('动效语法有误 · ' + String(e.message).slice(0, 80));
    }
    const names = new Set();
    let count = 0;
    function visit(n, d) {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) {
        n.forEach((x) => visit(x, d));
        return;
      }
      ok(++count < 1300 && d < 40, '动效结构过大');
      ok(allowed.has(n.type), '动效语言不支持 ' + n.type);
      if (n.type === 'Literal')
        ok(
          typeof n.value === 'number' ||
            (typeof n.value === 'string' && n.value.length <= 96) ||
            typeof n.value === 'boolean',
          '仅接受数字、布尔值或短文字',
        );
      if (n.type === 'Identifier')
        ok(/^[a-zA-Z][\w]{0,25}$/.test(n.name) && !Object.hasOwn(Object.prototype, n.name), '变量名无效');
      if (n.type === 'CallExpression') {
        ok(n.callee.type === 'Identifier' && n.arguments.length <= 18, '只可调用绘图命令');
        if (!Object.hasOwn(functions, n.callee.name)) names.add(n.callee.name);
      }
      for (const k in n) if (typeof n[k] === 'object') visit(n[k], d + 1);
    }
    visit(ast, 0);
    commandsByTree.set(ast, names);
    if (mem.size > 90) mem.delete(mem.keys().next().value);
    mem.set(src, ast);
    return ast;
  }
  function execute(src, vars, fns) {
    let budget = 22000,
      draws = 0,
      loops = 0;
    const env = Object.assign(Object.create(null), vars);
    const bounded = (v) => {
      ok(
        typeof v === 'number'
          ? number(v) && Math.abs(v) < 1e9
          : typeof v === 'boolean' || (typeof v === 'string' && v.length <= 180),
        '动效出现无效运算',
      );
      return v;
    };
    function set(n, v) {
      ok(n && n.type === 'Identifier' && !Object.hasOwn(vars, n.name), '不能重写内置参数');
      env[n.name] = bounded(v);
      return v;
    }
    function run(n) {
      if (!n) return 0;
      ok(--budget > 0, '单帧计算过多');
      switch (n.type) {
        case 'Program':
        case 'BlockStatement':
          for (const a of n.body) run(a);
          return 0;
        case 'EmptyStatement':
          return 0;
        case 'VariableDeclaration':
          for (const v of n.declarations) set(v.id, run(v.init));
          return 0;
        case 'ExpressionStatement':
          return run(n.expression);
        case 'Literal':
          return bounded(n.value);
        case 'Identifier':
          ok(Object.hasOwn(env, n.name), '没有变量 ' + n.name);
          return env[n.name];
        case 'UnaryExpression': {
          const a = run(n.argument);
          return bounded(n.operator === '-' ? -a : n.operator === '+' ? +a : n.operator === '!' ? !a : NaN);
        }
        case 'LogicalExpression':
          return n.operator === '&&' ? run(n.left) && run(n.right) : run(n.left) || run(n.right);
        case 'BinaryExpression':
          ok(operators[n.operator], '不支持这种计算');
          return bounded(operators[n.operator](run(n.left), run(n.right)));
        case 'ConditionalExpression':
        case 'IfStatement':
          return run(n.test) ? run(n.consequent) : run(n.alternate);
        case 'AssignmentExpression': {
          const op = n.operator,
            a = n.left,
            v = run(n.right);
          ok(['=', '+=', '-=', '*=', '/='].includes(op));
          return set(a, op === '=' ? v : operators[op[0]](run(a), v));
        }
        case 'UpdateExpression':
          return set(n.argument, run(n.argument) + (n.operator === '++' ? 1 : -1));
        case 'ForStatement':
          for (run(n.init); n.test ? run(n.test) : true; run(n.update)) {
            ok(++loops <= 320, '每帧最多循环 320 次');
            run(n.body);
          }
          return 0;
        case 'CallExpression': {
          const name = n.callee.name,
            args = n.arguments.map(run);
          if (Object.hasOwn(functions, name)) {
            ok(args.every(number), '数学函数仅接受数字');
            return bounded(functions[name](...args));
          }
          ok(Object.hasOwn(fns, name) && typeof fns[name] === 'function', '未知绘制命令 ' + name);
          ok(++draws < 510, '单帧绘制命令过多');
          fns[name](...args);
          return 0;
        }
        default:
          bad('动效中有未知指令');
      }
    }
    run(parse(src));
    return draws;
  }
  function valid(f) {
    ok(
      f &&
        ['canvas', 'blender'].includes(f.kind) &&
        typeof f.name === 'string' &&
        f.name.trim() &&
        f.name.length <= 42 &&
        typeof f.label === 'string' &&
        f.label.length <= 80,
    );
    checkColor(f.color);
    checkColor(f.accent);
    ok(f.color.length === 7 && f.accent.length === 7 && Array.isArray(f.knobs) && f.knobs.length <= 6);
    f.knobs.forEach((k) =>
      ok(
        [k.min, k.max, k.value].every((v) => number(v) && Math.abs(v) <= 10000) &&
          k.min < k.max &&
          k.value >= k.min &&
          k.value <= k.max &&
          typeof k.label === 'string' &&
          k.label.length <= 18,
        '可调参数范围无效',
      ),
    );
    const ast = parse(f.code);
    for (const id of commandsByTree.get(ast)) ok(vocabulary[f.kind].has(id), '未知绘制命令 ' + id);
    return f;
  }
  function variables(f, u, seconds, w, h) {
    const v = {
      w,
      h,
      u,
      t: seconds * u,
      PI: Math.PI,
      TAU: 2 * Math.PI,
      C: f.color,
      A: f.accent,
      L: f.label,
    };
    for (let i = 0; i < f.knobs.length; i++) v['p' + (i + 1)] = f.knobs[i].value;
    return v;
  }
  function scene(f, u, seconds) {
    const objects = [];
    const put =
      (type) =>
      (x, y, z, rx, ry, rz, ax, ay, az, c, metal = 0.45, rough = 0.25) => {
        ok(
          objects.length < 36 &&
            [x, y, z, rx, ry, rz, ax, ay, az, metal, rough].every((v) => number(v) && Math.abs(v) < 100) &&
            [rx, ry, rz].every((v) => v > 0 && v <= 6) &&
            metal >= 0 &&
            metal <= 1 &&
            rough >= 0.02 &&
            rough <= 1,
          '三维参数超界',
        );
        checkColor(c);
        objects.push([type, x, y, z, rx, ry, rz, ax, ay, az, c, metal, rough]);
      };
    execute(f.code, variables(f, u, seconds, 4, 4), {
      ball: put('ball'),
      box: put('box'),
      ring: put('ring'),
      disc: put('disc'),
      cone: put('cone'),
    });
    ok(objects.length, '没有三维物体');
    return objects;
  }
  function paint(g, f, u, seconds, w, h, preview = false) {
    const W = w,
      H = h,
      alpha = g.globalAlpha;
    let depth = 0,
      pixels = 0;
    const n = (x, min = -5000, max = 5000) => {
      ok(number(x) && x >= min && x <= max, '请检查绘图尺寸');
      return x;
    };
    const col = (c) => {
      checkColor(c);
      return c;
    };
    const width = (x) => n(x, 0, 1000);
    const brush = (c, b = 0) => {
      g.lineJoin = g.lineCap = 'round';
      if (b > 0) {
        g.lineWidth = width(b);
        g.strokeStyle = col(c);
        g.stroke();
      } else {
        g.fillStyle = col(c);
        g.fill();
      }
    };
    const fns = {
      push() {
        ok(++depth < 24);
        g.save();
      },
      pop() {
        ok(depth > 0, '多余的 pop');
        depth--;
        g.restore();
      },
      alpha(a) {
        g.globalAlpha = alpha * clip(n(a), 0, 1);
      },
      translate(x, y) {
        g.translate(n(x), n(y));
      },
      rotate(a) {
        g.rotate(n(a));
      },
      scale(x, y = x) {
        g.scale(n(x, -15, 15), n(y, -15, 15));
      },
      line(x, y, X, Y, b, c) {
        g.beginPath();
        g.moveTo(n(x), n(y));
        g.lineTo(n(X), n(Y));
        brush(c, width(b));
      },
      dot(x, y, r, c, b = 0) {
        g.beginPath();
        g.arc(n(x), n(y), n(r, 0), 0, 2 * Math.PI);
        brush(c, b);
      },
      ellipse(x, y, a, b, c, s = 0) {
        g.beginPath();
        g.ellipse(n(x), n(y), n(a, 0), n(b, 0), 0, 0, 2 * Math.PI);
        brush(c, s);
      },
      arc(x, y, r, start, end, b, c) {
        g.beginPath();
        g.arc(n(x), n(y), n(r, 0), n(start), n(end));
        brush(c, width(b));
      },
      rect(x, y, a, b, r, c, s = 0) {
        g.beginPath();
        g.roundRect(n(x), n(y), n(a), n(b), n(r, 0));
        brush(c, s);
      },
      curve(x, y, a, b, c, d, X, Y, l, tint) {
        g.beginPath();
        g.moveTo(n(x), n(y));
        g.bezierCurveTo(n(a), n(b), n(c), n(d), n(X), n(Y));
        brush(tint, width(l));
      },
      triangle(x, y, a, b, c, d, tint) {
        g.beginPath();
        g.moveTo(n(x), n(y));
        g.lineTo(n(a), n(b));
        g.lineTo(n(c), n(d));
        g.closePath();
        brush(tint);
      },
      label(s, x, y, size, c, weight = 750) {
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = n(weight, 100, 1000) + ' ' + n(size, 1, 600) + 'px "PingFang SC",sans-serif';
        g.fillStyle = col(c);
        g.fillText(String(s).slice(0, 80), n(x), n(y), Math.max(W * 0.98, 16));
      },
      shade(a) {
        g.beginPath();
        g.rect(-4320, -5760, 8640, 11520);
        g.roundRect(0, 0, W, H, Math.min(W, H) * 0.1);
        g.fillStyle = 'rgba(9,14,14,' + clip(n(a), 0, 0.94) + ')';
        g.fill('evenodd');
      },
      mosaic(size) {
        ok(++pixels === 1, '每层只允许一次取样');
        n(size, 3, 185);
        if (preview) return;
        const dst = g.canvas,
          M = g.getTransform(),
          aux = document.createElement('canvas');
        aux.width = Math.max(1, Math.round(W / size));
        aux.height = Math.max(1, Math.round(H / size));
        let c = aux.getContext('2d');
        let inv = M.inverse();
        c.scale(aux.width / W, aux.height / H);
        c.transform(inv.a, inv.b, inv.c, inv.d, inv.e, inv.f);
        c.drawImage(dst, 0, 0);
        g.save();
        g.imageSmoothingEnabled = false;
        g.drawImage(aux, 0, 0, W, H);
        g.restore();
      },
    };
    g.save();
    let draws = 0;
    try {
      draws = execute(f.code, variables(f, u, seconds, W, H), fns);
      ok(!depth, 'push 与 pop 没有配对');
    } finally {
      while (depth-- > 0) g.restore();
      g.restore();
    }
    return draws;
  }
  return { valid, execute, scene, paint, parse };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Ink;
