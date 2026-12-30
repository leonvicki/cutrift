'use strict';
// Explicit, deterministic source list. No recursive directory collection.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const readData = (file, mime) =>
  'data:' + mime + ';base64,' + fs.readFileSync(path.join(root, 'media', file)).toString('base64');
const scripts = [
  'timeline',
  'project',
  'scene',
  'mux',
  'demux',
  'bank',
  'audio',
  'artboard',
  'draw',
  'icons',
  'app',
  'tools',
  'hands',
  'chat',
  'sample',
  'reel',
  'vision',
  'shelf',
  'studio',
  'rendercheck',
  'watch',
  'direct',
  'workspace',
  'start',
];
const html = ({ offline = false } = {}) => {
  const example = JSON.parse(read('examples/dayline.json'));
  const names = ['前哨站', '冰原', '日食', '玫瑰星云', '潮汐', '归航'];
  const pack = { example, rush: [], score: readData('air.wav', 'audio/wav') };
  const sources = ['relay.mp4', 'ice.mp4', 'eclipse.jpg', 'rose.jpg', 'tide.mp4', 'home.jpg'];
  sources.forEach((file, i) => {
    const ref = 'r0' + (i + 1),
      id = file.split('.')[0];
    pack[ref] = readData(file, file.endsWith('mp4') ? 'video/mp4' : 'image/jpeg');
    pack.rush.push({ ref, id, name: names[i] + '.' + file.split('.')[1] });
  });
  const acorn = fs.readFileSync(require.resolve('acorn'), 'utf8');
  const license = fs.readFileSync(
    path.resolve(path.dirname(require.resolve('acorn')), '../LICENSE'),
    'utf8',
  );
  const sourcesJS = [
    'const embedded=' + JSON.stringify(pack).replaceAll('<', '\\u003c') + ';',
    '/* Acorn\n' + license + '*/\n' + acorn,
    ...['paintcode', 'sight', 'autospec'].map((n) => read('engine/' + n + '.js')),
    'Object.assign(globalThis,{CutriftInk:Ink,CutriftSight:Sight,CutriftAutoSpec:AutoSpec});',
    ...scripts.map((n) => read('web/' + n + '.js')),
  ].map((s) => s.replace(/\r\n?/g, '\n').trim());
  if (sourcesJS.some((s) => /<\/script/i.test(s))) throw Error('Unsafe inline script boundary');
  const signatures = sourcesJS
    .map((s) => "'sha256-" + crypto.createHash('sha256').update(s).digest('base64') + "'")
    .join(' ');
  const csp =
    "default-src 'none'; script-src " +
    signatures +
    "; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src " +
    (offline ? "'none'" : "'self'") +
    "; form-action 'none'; base-uri 'none'; object-src 'none'";
  const icon = read('web/mark.svg');
  const css = ['desk', 'vision', 'plus', 'direct', 'shell']
    .map((n) => read('web/' + n + '.css'))
    .join('\n');
  return read('web/desk.html')
    .replace('@@CSP@@', () => csp)
    .replace('@@LOGO@@', () => icon)
    .replace('@@ICON@@', () => 'data:image/svg+xml;base64,' + Buffer.from(icon).toString('base64'))
    .replace('<!--PLUS-->', () => read('web/panels.html'))
    .replace('/*CSS*/', () => css)
    .replace('<!--CODE-->', () => sourcesJS.map((js) => '<script>' + js + '</script>').join('\n'));
};
module.exports = { html };
