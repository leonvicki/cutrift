'use strict';
// Real decode, compositor, encoding and review transport. The model is a deterministic fixture.
// No account is read, and no network inference takes place.
const path = require('node:path'),
  fs = require('node:fs'),
  os = require('node:os');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cutrift-fixture-'));
process.env.CUTRIFT_CODEX = path.join(tmp, 'disabled');
process.env.CUTRIFT_HOME = tmp;
const planner = require('../engine/planner.cjs');
const bridge = require('../engine/watch-bridge.cjs');
const { direct, render } = require('..');
const media = (name) => path.resolve(__dirname, '../media', name);
let steps = [];
function scripted(payload, parts, full) {
  assert(!JSON.stringify(payload).includes('relay.mp4'), 'original filenames must stay local');
  const images = parts.filter((x) => x.kind === 'image'),
    audio = parts.filter((x) => x.kind === 'audio');
  assert(images.length > 0);
  const i = steps.length;
  const view = payload.mediaOrder;
  if (full) {
    assert(audio.length === (i ? 1 : 2));
    assert(audio.every((a) => a.bytes.toString('ascii', 0, 4) === 'RIFF'));
    assert.equal(view[0].frames, i ? 120 : 108);
  }
  steps.push({ pictures: images.length, audio: audio.length });
  const counts = {
    images: images.length,
    audios: audio.length,
    imageBytes: images.reduce((n, x) => n + x.bytes.length, 0),
    audioBytes: audio.reduce((n, x) => n + x.bytes.length, 0),
  };
  let content;
  if (!i) {
    const cut = (id, anchorMs) => ({
      id,
      startMs: 0,
      anchorMs,
      lengthMs: 2000,
      x: 50,
      y: 50,
      layout: 'full',
      motion: 'hold',
      zoom: 100,
      join: 'cut',
      joinFrames: 0,
      look: 'natural',
      strength: 0,
      why: 'fixture',
    });
    const anchor = payload.media[0].samples.find((t) => t < 2000);
    content = {
      title: 'Test',
      summary: 'Fixture',
      intent: 'Two cuts',
      omitted: '',
      accent: '#FF613F',
      ink: '#131418',
      paper: '#FFFEDD',
      notes: payload.media.map((m) => ({ id: m.id, seen: 'Source ' + m.id })),
      cuts: [cut('S01', anchor), cut('S02', 0)],
      captions: [
        {
          text: 'FIRST',
          at: 0,
          end: 60,
          x: 50,
          y: 75,
          size: 113,
          color: '#FFFFFF',
          style: 'plain',
          entry: 'none',
        },
      ],
      insets: [],
      effects: [],
    };
    if (full)
      Object.assign(content, {
        soundDesign: { enabled: true, gain: 61, fadeFrames: 25 },
        listening: ['S01', 'Mix'].map((id) => ({
          id,
          atMs: 0,
          heard: 'fixture',
          movement: 'fixture',
          choice: 'fixture',
        })),
      });
  } else {
    const revise = i === 1;
    content = {
      verdict: revise ? 'revise' : 'approve',
      watch: [0, 30, 60, 119],
      keep: 'Test cut',
      finding: 'Fixture only',
      changes: revise ? 'Change title' : '',
      edits: revise ? [{ target: 'caption1', key: 'text', value: 'SECOND' }] : [],
      captions: [],
      insets: [],
      effects: [],
    };
    if (full)
      Object.assign(content, {
        sync: [0, 45, 115].map((frame) => ({ frame, visible: 'fixture', audible: 'fixture' })),
        mixVerdict: 'fixture',
      });
  }
  return {
    model: 'fixture',
    method: 'local fixture',
    effort: 'high',
    transport: 'fixture',
    usage: null,
    ms: 1,
    counts,
    content,
  };
}
planner.status = async () => ({ ready: true });
bridge.start = async ({ parts }) => scripted(JSON.parse(parts[0]), parts, true);
planner.complete = async (_, payload, schema, images) =>
  scripted(
    payload,
    images.map((bytes) => ({ bytes, kind: 'image' })),
    false,
  );
async function check(sampled) {
  steps = [];
  const dest = (name) => path.join(tmp, (sampled ? 'sample' : 'full') + name);
  const project = dest('.json');
  const z = await direct([media('relay.mp4'), media('eclipse.jpg')], dest('.mp4'), {
    brief: 'Fixture',
    seconds: 4,
    sound: media('air.wav'),
    project,
    sampled,
    sendToCodex: true,
  });
  const d = JSON.parse(fs.readFileSync(project, 'utf8')).timeline;
  assert.equal(steps.length, 3);
  assert.equal(z.frames, 120);
  assert.equal(z.review.verdict, 'approve');
  assert.equal(z.review.versions, 2);
  assert.equal(z.review.usage, null);
  const [one, two] = d.reel.director.versions;
  assert.equal(one.plan.captions[0].text, 'FIRST');
  assert.equal(two.plan.captions[0].text, 'SECOND');
  assert.notEqual(one.scan.hash, two.scan.hash, 'the revision did not change the movie');
  const hash = crypto.createHash('sha256').update(fs.readFileSync(z.files.film)).digest('hex');
  assert.equal(hash, two.scan.hash, 'the final artifact was not the reviewed movie');
  assert.equal((await render(project, dest('-reopened.mp4'))).frames, 120);
  console.log(
    'Scripted decisions, real ' +
      (sampled ? 'sampled' : 'full-sequence') +
      ' pipeline. Verified 2 different MP4s, final digest and reopened project.',
    steps,
  );
}
(async () => {
  try {
    await check(true);
    if (!process.argv.includes('--sampled-only')) await check(false);
  } finally {
    fs.rmSync(tmp, { force: true, recursive: true });
  }
})().catch((e) => {
  console.error(e.message.slice(0, 410));
  process.exitCode = 1;
});
