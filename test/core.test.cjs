'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const { render, direct, start } = require('..');
const { prepare } = require('../lib/input.cjs');
const { html } = require('../lib/bundle.cjs');
const Cut = require('../web/timeline.js');
const Ink = require('../engine/paintcode.js');
const Project = require('../web/project.js');
const example = require('../examples/dayline.json');
const sample = (name = 'relay') => ({ id: name, name, kind: 'video', frames: 108, audio: true });
const recipe = () =>
  Project.fromRecipe(
    {
      version: 1,
      tracks: [
        {
          type: 'video',
          clips: [
            { id: 'shot', at: 0, len: 90, src: 'relay' },
            { id: 'next', at: 90, len: 90, src: 'ice', transition: 'iris', joinFrames: 8 },
          ],
        },
      ],
    },
    [sample(), sample('ice')],
  );

test('the demo is a real 4-track recipe, not a flattened video', () => {
  const { items } = prepare(path.resolve(__dirname, '../examples/dayline.json'));
  const media = items.map((x) =>
    x.audio
      ? { id: x.id, name: x.id, kind: 'audio', audio: true, frames: 600 }
      : x.ext === '.jpg'
        ? { ...sample(x.id), kind: 'image', audio: false, frames: 0 }
        : sample(x.id),
  );
  const doc = Project.fromRecipe(example, media);
  assert.equal(Cut.total(doc), 450);
  assert.equal(doc.tracks.length, 4);
  assert.equal(Cut.by(doc, 'V1').clips.length, 6);
});
test('a split preserves source position and resets the join', () => {
  const d = recipe(),
    a = Cut.get(d, 'shot');
  assert.equal(Cut.joinAt(d.tracks[0], Cut.get(d, 'next'), 92)?.prev.id, 'shot');
  const b = Cut.split(d, a, 30);
  assert.equal(Cut.valid(d), d);
  assert.equal(b.offset, 1);
  assert.equal(b.transition, 'cut');
  assert.deepEqual([a.len, b.at, b.len, Cut.total(d)], [30, 30, 60, 180]);
});
test('ripple editing keeps neighbors contiguous and respects locks', () => {
  const doc = recipe(),
    c = Cut.get(doc, 'shot');
  Cut.duration(doc, c, 54, true);
  assert.equal(Cut.get(Cut.valid(doc), 'next').at, 54);
  Cut.trim(doc, c, 12);
  assert.equal(c.offset, 0.4);
  doc.tracks[0].locked = true;
  assert.throws(() => Cut.remove(doc, c), /锁定/);
});
test('invalid timelines, IDs, loose recipe parameters and overlapping clips fail closed', () => {
  const doc = recipe();
  for (const data of [{ id: 'V1' }, { at: 89 }, { at: 5400 }, { id: 'constructor' }, { src: 'absent' }]) {
    const x = Cut.cp(doc);
    Object.assign(Cut.get(x, 'next'), data);
    assert.throws(() => Cut.valid(x));
  }
  for (const field of [{ len: 0.5 }, { unexpected: true }, { scale: 20 }]) {
    assert.throws(() =>
      Project.fromRecipe(
        { version: 1, tracks: [{ type: 'video', clips: [{ at: 0, len: 3, src: 'relay', ...field }] }] },
        [sample()],
      ),
    );
  }
});
test('effect validation accepts primitives only', () => {
  const fx = { kind: 'canvas', name: 'Sun', label: '', color: '#FFFFFF', accent: '#FF8888', knobs: [] };
  assert(Ink.valid({ ...fx, code: 'dot(w/2,h/2,20,C);' }));
  for (const code of ['window.name = "test"', 'while(true){}', 'unknown(1)'])
    assert.throws(() => Ink.valid({ ...fx, code }));
});
test('relative media are scoped to the recipe, including symlinks', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cutrift-paths-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const base = path.join(tmp, 'source');
  fs.mkdirSync(base);
  const outside = path.join(tmp, 'outside.mp4');
  fs.writeFileSync(outside, 'test');
  const load = (x) => prepare({ ...example, media: { item: x } }, base);
  for (const file of [outside, '../outside.mp4', 'https://example.invalid/sample.mp4', 'cutrift:absent'])
    assert.throws(() => load(file));
  if (process.platform !== 'win32') {
    fs.symlinkSync(outside, path.join(base, 'link.mp4'));
    assert.throws(() => load('link.mp4'));
  }
});
test('offline HTML blocks requests and every script matches its CSP digest', () => {
  const source = html({ offline: true });
  assert(source.includes("connect-src 'none'"));
  assert(!source.includes('@@CSP@@'));
  const scripts = Array.from(source.matchAll(/<script>([\s\S]*?)<\/script>/g), (m) => m[1]);
  assert(scripts.length > 10);
  for (const code of scripts) {
    const hash = crypto.createHash('sha256').update(code).digest('base64');
    assert(source.includes("'sha256-" + hash + "'"));
  }
});
test('Codex requires a separate, explicit decision from the caller', async () => {
  await assert.rejects(() => direct(['a.mp4'], 'movie.mp4', { brief: 'test' }), /sendToCodex/);
  const cli = spawnSync(
    process.execPath,
    [
      path.resolve(__dirname, '../bin/cutrift.cjs'),
      'direct',
      'img.png',
      '--brief',
      'test',
      '-o',
      'example.mp4',
    ],
    { encoding: 'utf8' },
  );
  assert.equal(cli.status, 1);
  assert.match(cli.stderr, /send-to-codex/);
});
test('normal renders will not overwrite an existing file', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cutrift-no-overwrite-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const dest = path.join(tmp, 'output.mp4');
  fs.writeFileSync(dest, 'old');
  await assert.rejects(() => render('demo', dest), /already exists/);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'old');
});
test('server is loopback-only, requires same origin plus session and enforces offline mode', async (t) => {
  const app = await start({ offline: true });
  t.after(() => app.shut());
  assert.equal(app.server.address().address, '127.0.0.1');
  const token = new URL(app.url).hash.slice(1);
  const get = await fetch(app.origin);
  assert(!(await get.text()).includes(token));
  assert(get.headers.get('content-security-policy').includes("script-src 'sha256-"));
  const post = async (url, origin = app.origin, session = token) =>
    fetch(app.origin + url, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json', 'X-CUTRIFT-Session': session },
      body: '{}',
    });
  assert.equal((await post('/ping', 'https://example.invalid')).status, 403);
  assert.equal((await post('/ping', app.origin, '')).status, 403);
  assert.equal((await post('/ping')).status, 200);
  assert.equal((await post('/status')).status, 200);
  for (const endpoint of ['/plan', '/design', '/vision', '/describe', '/autoedit'])
    assert.equal((await post(endpoint)).status, 403);
});
