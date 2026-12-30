#!/usr/bin/env node
'use strict';
const { parseArgs } = require('node:util');
const { spawn } = require('node:child_process');
const { start, buildOffline, render, direct, doctor } = require('../lib/index.cjs');
const { version } = require('../package.json');

const help = [
  'CUTRIFT ' + version + '  /  Local-first video editing',
  '',
  'cutrift [serve] [--port 0] [--offline] [--no-open]',
  'cutrift doctor',
  'cutrift html [-o CUTRIFT.html]',
  'cutrift demo -o clip.mp4 [--project clip.json] [--srt clip.srt]',
  'cutrift render recipe.json -o clip.mp4 [--project clip.json] [--srt clip.srt]',
  'cutrift direct source.mp4 photo.jpg -o clip.mp4 --brief "A short story" --send-to-codex',
  '  [--seconds 15] [--sound air.wav] [--sampled] [--project clip.json] [--srt clip.srt]',
  '',
  'Rendering stays local. Outputs must be new files.',
  'Direct sends media and instructions to your signed-in ChatGPT/Codex account and uses quota.',
  'Default direct mode includes frame sheets and audio. --sampled sends selected frames instead.',
  'A hold verdict requires manual review. All times in recipes use 30 fps.',
].join('\n');

function launch(url) {
  const exe =
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'rundll32.exe' : 'xdg-open';
  const chrome = require('../engine/runtime.cjs').chrome;
  const args =
    process.platform === 'win32'
      ? ['url.dll,FileProtocolHandler', url]
      : process.platform === 'darwin' && chrome?.includes('/Google Chrome.app/')
        ? ['-a', 'Google Chrome', url]
        : [url];
  const p = spawn(exe, args, { detached: true, shell: false, stdio: 'ignore' });
  const fallback = () => console.log('Open this private session locally:\n' + url);
  p.once('error', fallback);
  p.once('exit', (code) => {
    if (code) fallback();
  });
  p.unref();
}

async function main() {
  const bool = { type: 'boolean' },
    str = { type: 'string' };
  const {
    values: v,
    positionals: [cmd = 'serve', ...args],
  } = parseArgs({
    allowPositionals: true,
    strict: true,
    options: {
      help: { ...bool, short: 'h' },
      version: { ...bool, short: 'v' },
      output: { ...str, short: 'o' },
      project: str,
      srt: str,
      offline: bool,
      'no-open': bool,
      port: str,
      brief: str,
      sound: str,
      seconds: str,
      sampled: bool,
      'send-to-codex': bool,
    },
  });
  if (v.help || cmd === 'help') return console.log(help);
  if (v.version) return console.log(version);
  const common = ['output', 'project', 'srt'];
  const keys = {
    serve: ['offline', 'port', 'no-open'],
    doctor: [],
    html: ['output'],
    render: common,
    demo: common,
    direct: [...common, 'brief', 'sound', 'seconds', 'sampled', 'send-to-codex'],
  };
  if (!Object.hasOwn(keys, cmd)) throw Error('Unknown command. Run cutrift --help.');
  for (const name of Object.keys(v))
    if (!keys[cmd].includes(name)) throw Error('Unexpected flag --' + name + ' for ' + cmd);
  if (cmd !== 'direct' && args.length !== (cmd === 'render' ? 1 : 0))
    throw Error('Check arguments with cutrift --help');
  if (cmd === 'doctor') return console.log(JSON.stringify(doctor(), null, 2));
  if (cmd === 'html') return console.log(buildOffline(v.output));
  if (cmd === 'serve') {
    const port = Number(v.port ?? 0);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Invalid port');
    const server = await start({ port, offline: !!v.offline, quiet: false });
    process.once('SIGTERM', server.shut);
    process.once('SIGINT', server.shut);
    if (v['no-open']) console.log('Private session URL — keep it local.\n' + server.url);
    else launch(server.url);
    return;
  }
  const options = { project: v.project, srt: v.srt };
  if (!v.output) throw Error('Choose an output with -o clip.mp4');
  const info =
    cmd === 'direct'
      ? await direct(args, v.output, {
          ...options,
          brief: v.brief,
          seconds: Number(v.seconds ?? 15),
          sound: v.sound,
          sampled: !!v.sampled,
          sendToCodex: v['send-to-codex'] === true,
        })
      : await render(cmd === 'demo' ? 'demo' : args[0], v.output, options);
  console.log(JSON.stringify(info, null, 2));
  if (info.review && info.review.verdict !== 'approve') process.exitCode = 2;
}
main().catch((e) => {
  console.error('CUTRIFT · ' + e.message);
  process.exitCode = 1;
});
