'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const home = os.homedir();
const bins = [
  ...(process.env.PATH || '').split(path.delimiter),
  path.join(home, '.local', 'bin'),
  '/usr/local/bin',
  '/opt/homebrew/bin',
  '/usr/bin',
  '/bin',
].filter((d) => path.isAbsolute(d) && !d.split(path.sep).includes('node_modules'));
function binary(name, extras = []) {
  const override = process.env['CUTRIFT_' + name.toUpperCase()];
  const values = override ? [override] : [...bins.map((d) => path.join(d, name)), ...extras];
  return (
    values.find((item) => {
      if (!path.isAbsolute(item)) return false;
      try {
        fs.accessSync(item, fs.constants.X_OK);
        return fs.statSync(item).isFile();
      } catch {
        return false;
      }
    }) || null
  );
}
const python = process.env.CUTRIFT_PYTHON3 ? binary('python3') : binary('python3') || binary('python');
const ffmpeg = binary('ffmpeg'),
  ffprobe = binary('ffprobe');
const blender = binary('blender', ['/Applications/Blender.app/Contents/MacOS/Blender']);
const chrome = binary('chrome', [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
]);
const codex = binary('codex');
const requested = process.env.CUTRIFT_MODEL?.trim();
if (requested && !/^[a-z0-9][a-z0-9_.-]{0,100}$/i.test(requested))
  throw Error('Invalid CUTRIFT_MODEL name');
const model = requested || null;
const tools = Boolean(ffmpeg && ffprobe && python);
const mediaEnv = {
  CUTRIFT_FFMPEG: ffmpeg || '',
  CUTRIFT_FFPROBE: ffprobe || '',
  CUTRIFT_WHISPER: process.env.CUTRIFT_WHISPER || '',
};
module.exports = {
  home,
  bins,
  binary,
  python,
  ffmpeg,
  ffprobe,
  blender,
  chrome,
  codex,
  tools,
  model,
  mediaEnv,
};
