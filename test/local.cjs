'use strict';
// Optional local extensions, each in an isolated catalog.
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cutrift-extensions-'));
process.env.CUTRIFT_HOME = dir;
const { catalog, loc } = require('../engine/vault.cjs');
const { sculpt } = require('../engine/director.cjs');
async function check() {
  const signal = new AbortController().signal;
  const raw = fs.readFileSync(path.resolve(__dirname, '../media/air.wav'));
  const media = {
    act: 'add',
    name: 'sample.wav',
    seconds: 20,
    audio: true,
    data: 'data:audio/wav;base64,' + raw.toString('base64'),
  };
  const { entry } = await catalog(media, signal);
  assert((await catalog(media, signal)).reused);
  const {
    items: [{ hearing: h }],
  } = await catalog({ act: 'hear', ids: [entry.hash], speech: false }, signal);
  assert(
    h.audio && h.wave.length && h.peak > -52 && h.length === 20,
    'audio analysis did not cover the recording',
  );
  assert.equal((await catalog({ act: 'hear', ids: [entry.hash], speech: false }, signal)).reused, 1);
  assert((await catalog({ act: 'forget', id: entry.hash, singleCopy: true }, signal)).ok);
  assert(!fs.existsSync(loc('media', entry.hash)));
  console.log('Local sound, deduplication, cache and removal OK.');
  if (process.argv.includes('--blender')) {
    const effect = {
      kind: 'blender',
      name: 'Orbit',
      label: '',
      color: '#FF6A3A',
      accent: '#65C2DC',
      knobs: [],
      code: 'ring(0,0,0,1.6,1.6,1.6,PI/2,.13,1.3*u,C,.8,.28); ball(.91*cos(u*PI),-.28,.91*sin(u*PI),.35,.35,.35,0,0,0,A,.63,.22);',
    };
    const item = { effect, seconds: 0.25 };
    const a = await sculpt(item, signal),
      b = await sculpt(item, signal);
    assert.equal(a.n, 3);
    assert(!a.reused && b.reused);
    assert(a.sprite.startsWith('data:image/png;base64,'));
    assert(fs.statSync(loc('works', a.id)).size > 10000);
    console.log('Blender: 3 frames, transparent atlas and cached scene OK in ' + a.ms + ' ms.');
  }
}
check()
  .finally(() => fs.rmSync(dir, { recursive: true, force: true }))
  .catch((e) => {
    console.error(e.message.slice(0, 300));
    process.exitCode = 1;
  });
