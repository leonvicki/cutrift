'use strict';
const fs = require('node:fs');
const path = require('node:path');
const shipped = new Set([
  'air.wav',
  'relay.mp4',
  'ice.mp4',
  'eclipse.jpg',
  'rose.jpg',
  'tide.mp4',
  'home.jpg',
]);
const audio = new Set(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg']);
const picture = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.mp4', '.webm', '.mov']);
const MB = 1024 * 1024;
function regular(filename, limit) {
  const real = fs.realpathSync(filename);
  const st = fs.statSync(real);
  if (!st.isFile() || st.size < 1 || st.size > limit * MB)
    throw Error('Expected a nonempty file up to ' + limit + ' MB');
  return { real, size: st.size };
}
function attachment(id, file, base) {
  if (
    typeof file !== 'string' ||
    !file ||
    !/^[A-Za-z][A-Za-z0-9_-]{0,30}$/.test(id) ||
    Object.hasOwn(Object.prototype, id) ||
    id === 'prototype'
  )
    throw Error('Invalid media id or file');
  let source;
  if (base && file.startsWith('cutrift:') && shipped.has(file.slice(8))) {
    source = path.resolve(__dirname, '..', 'media', file.slice(8));
  } else if (base) {
    if (path.isAbsolute(file) || file.includes(':') || file.split(/[\\/]/).includes('..'))
      throw Error('Media must stay inside the recipe directory');
    source = fs.realpathSync(path.resolve(base, file));
    const rel = path.relative(base, source);
    if (rel.startsWith('..' + path.sep) || path.isAbsolute(rel))
      throw Error('Media must stay inside the recipe directory');
  } else source = path.resolve(file);
  const { real, size } = regular(source, 96);
  const ext = path.extname(real).toLowerCase();
  if (!audio.has(ext) && !picture.has(ext)) throw Error('Unsupported media type');
  return { id, file: real, size, audio: audio.has(ext), ext };
}
function bounded(items) {
  if (items.length > 80 || items.reduce((n, item) => n + item.size, 0) > 300 * MB)
    throw Error('Use at most 80 files and 300 MB per job');
  return items;
}
function prepare(input, baseDir) {
  if (input === 'demo') return { kind: 'demo', items: [] };
  let doc = input;
  let base = baseDir;
  if (typeof input === 'string') {
    const { real } = regular(input, 410);
    base = path.dirname(real);
    if (!/\.json$/i.test(real)) throw Error('Expected a recipe or project JSON');
    try {
      doc = JSON.parse(fs.readFileSync(real, 'utf8'));
    } catch {
      throw Error('Invalid JSON file');
    }
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc))
    throw Error('Expected a recipe or project JSON');
  if (doc.schema === 'cutrift.project/1') return { kind: 'project', doc, items: [] };
  if (
    doc.version !== 1 ||
    !Array.isArray(doc.tracks) ||
    !doc.media ||
    typeof doc.media !== 'object' ||
    Array.isArray(doc.media)
  )
    throw Error('Expected version 1, media and tracks');
  const dir = fs.realpathSync(base || process.cwd());
  return {
    kind: 'recipe',
    doc,
    items: bounded(Object.entries(doc.media).map(([id, file]) => attachment(id, file, dir))),
  };
}
function prepareDirector(files, opt) {
  if (opt.sendToCodex !== true)
    throw Error(
      'Requires sendToCodex: true or --send-to-codex. This sends media to your Codex account and can use quota.',
    );
  if (!Array.isArray(files) || !files.length || files.length > 24)
    throw Error('Provide 1–24 video or image files');
  const { brief, seconds = 15, sampled = false, sound } = opt;
  if (
    typeof brief !== 'string' ||
    !brief.trim() ||
    brief.length > 600 ||
    !Number.isInteger(seconds) ||
    seconds < 4 ||
    seconds > 30 ||
    typeof sampled !== 'boolean'
  )
    throw Error('Provide a brief of 1–600 characters and 4–30 whole seconds');
  const items = files.map((file, i) => attachment('asset' + (i + 1), file));
  if (items.some((v) => v.audio)) throw Error('Use --sound to add a separate audio file');
  if (sound) {
    const audioFile = attachment('soundtrack', sound);
    if (!audioFile.audio) throw Error('Expected an audio file for --sound');
    items.push(audioFile);
  }
  return { kind: 'direct', brief, seconds, sampled, items: bounded(items) };
}
function destinations(output, options) {
  const result = { film: output };
  if (options.project) result.project = options.project;
  if (options.srt) result.srt = options.srt;
  const endings = { film: '.mp4', project: '.json', srt: '.srt' };
  for (const [key, file] of Object.entries(result)) {
    if (typeof file !== 'string' || !file.toLowerCase().endsWith(endings[key]))
      throw Error('Expected an output path ending in ' + endings[key]);
    if (fs.existsSync(file)) throw Error('Output already exists. Pick a new filename.');
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  }
  return result;
}
module.exports = { prepare, prepareDirector, destinations };
