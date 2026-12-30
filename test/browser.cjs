'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const { chrome } = require('../engine/runtime.cjs');
const { buildOffline } = require('..');

async function run() {
  if (!chrome) throw Error('Install Chrome or set CUTRIFT_CHROME.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cutrift-ui-'));
  let browser;
  try {
    const file = pathToFileURL(buildOffline(path.join(dir, 'studio.html'))).href;
    browser = await chromium.launch({
      executablePath: chrome,
      headless: true,
      chromiumSandbox: true,
      args: [
        '--disable-background-networking',
        '--disable-component-update',
        '--disable-sync',
        '--no-first-run',
      ],
    });
    const ctx = await browser.newContext({
      offline: true,
      acceptDownloads: true,
      serviceWorkers: 'block',
      viewport: { width: 1440, height: 900 },
      locale: 'zh-CN',
    });
    const unexpected = [];
    await ctx.route('**/*', (r) => {
      if (r.request().url() === file) return r.continue();
      unexpected.push('Unexpected network request');
      return r.abort();
    });
    const p = await ctx.newPage();
    const loc = (s) => p.locator(s);
    const click = (s) => loc(s).click();
    const wait = (s) => loc(s).first().waitFor({ state: 'attached' });
    const state = async (name) => loc('#studio').getAttribute('data-' + name);
    const choose = async (selector, input) => {
      const [dialog] = await Promise.all([p.waitForEvent('filechooser'), click(selector)]);
      await dialog.setFiles(input);
    };
    const save = async (selector) => {
      const [item] = await Promise.all([p.waitForEvent('download', { timeout: 120000 }), click(selector)]);
      assert.equal(await item.failure(), null);
      return item.path();
    };
    p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => unexpected.push(e.message));
    p.on('console', (e) => {
      if (e.type() === 'error') unexpected.push(e.text().slice(0, 80));
    });
    await p.goto(file);
    await wait('#studio[data-boot=ok]');
    assert.equal(await state('host'), 'offline');
    assert.equal(await state('frames'), '450');
    for (const [width, height] of [
      [1280, 720],
      [1024, 768],
      [820, 960],
      [390, 844],
      [360, 740],
      [1440, 900],
    ]) {
      await p.setViewportSize({ width, height });
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'horizontal overflow at ' + width,
      );
      for (const id of ['markFrame', 'openFX']) {
        const icon = await loc('#' + id + ' svg').boundingBox();
        assert(icon && icon.width >= 14 && icon.height >= 14, 'hidden icon ' + id + ' at ' + width);
      }
      if (width === 390) {
        await click('#openFX');
        await wait('dialog[open]');
        await p.keyboard.press('Escape');
        await click('#play');
        await wait('#studio[data-playing=yes]');
        await click('#play');
        await click('#home');
      }
    }
    console.log('Viewport and offline controls OK');
    await click('#searchFiles');
    await loc('#filter').fill('not-a-file');
    assert(await loc('#nothingFound').isVisible());
    await loc('#filter').fill('冰原');
    assert.equal(await loc('.fileTile:visible').count(), 1);
    await click('#clearFilter');
    await click('#fileMode');
    await click('#fileMode');
    assert.equal(await loc('.fileTile:visible').count(), 7);
    await click('#actions');
    await loc('#cmdQuery').fill('越过昼线');
    await p.keyboard.press('Enter');
    await wait('#studio[data-selected="headline"]');
    await loc('#p-text').fill('光落在冰原');
    await p.keyboard.press('Tab');
    assert((await loc('#clip-headline').innerText()).includes('光落在冰原'));
    await click('#undo');
    assert((await loc('#clip-headline').innerText()).includes('越过昼线'));
    await click('#redo');
    await click('#clip-take01');
    await click('#split');
    assert.equal(await loc('[data-lane="V1"] .clip').count(), 7);
    await click('#undo');
    assert.equal(await loc('[data-lane="V1"] .clip').count(), 6);
    await click('[data-lock="V1"]');
    await click('#clip-take01');
    assert(await loc('#split').isDisabled());
    await click('[data-lock="V1"]');
    await click('#clip-headline');
    const edge = await loc('#clip-headline .right').boundingBox();
    assert(edge);
    await p.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
    await p.mouse.down();
    await p.mouse.move(edge.x - 36, edge.y + edge.height / 2, { steps: 8 });
    await p.mouse.up();
    assert(Number(await loc('#clip-headline').getAttribute('data-len')) < 90, 'drag did not trim');
    await click('#undo');
    assert.equal(await loc('#clip-headline').getAttribute('data-len'), '90');
    console.log('Media search, command palette, captions, undo/redo, split, lock and trim OK');
    await click('#textTab');
    const subtitle = await save('#saveSrt');
    assert(fs.readFileSync(subtitle, 'utf8').includes('光落在冰原'));
    await click('#mediaTab');
    await click('#shelfOpen');
    await wait('#popup[open] .cliText');
    await click('#dismiss');
    await click('#openFX');
    await click('.kitUse[data-set=p][data-index="3"]');
    const clip = await save('#fxStore');
    assert.equal(JSON.parse(fs.readFileSync(clip, 'utf8')).effect.kind, 'canvas');
    await click('#fxApply');
    await wait('#fx:not([open])');
    assert.equal(await p.evaluate(() => Cut.all(obj()).filter((c) => c.role === 'effect').length), 1);
    await click('#undo');
    assert.equal(await p.evaluate(() => Cut.all(obj()).filter((c) => c.role === 'effect').length), 0);
    console.log('Offline subtitles, local-only explanation and downloadable motion preset OK');
    await click('#autoOpen');
    assert(await loc('#vFull').isDisabled());
    assert(!(await loc('#vFull').isChecked()));
    await click('#vAction');
    await loc('#vBoard').waitFor({ state: 'visible', timeout: 60000 });
    await wait('#vAction:disabled');
    assert(await loc('#vBoard').evaluate((img) => img.naturalWidth > 0));
    await click('#vClose');
    const json = await save('#save');
    const saved = JSON.parse(fs.readFileSync(json, 'utf8'));
    assert.equal(saved.schema, 'cutrift.project/1');
    assert(!('chat' in saved));
    await choose('#open', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await loc('#toast').waitFor({ state: 'visible' });
    assert.equal(await state('loaded'), 'A');
    await choose('#open', {
      name: 'recover.json',
      mimeType: 'application/json',
      buffer: fs.readFileSync(json),
    });
    await wait('#studio[data-loaded^=P][data-busy=no]');
    assert((await loc('#clip-headline').innerText()).includes('光落在冰原'));
    console.log('Contact sheets, invalid input recovery and modified copy OK');
    await click('#home');
    await click('#play');
    await wait('#studio[data-playing=yes]');
    await loc('#studio[data-drawn="449"][data-playing=no]').waitFor({ state: 'attached', timeout: 35000 });
    const output = await save('#export');
    assert.equal(await state('export'), 'ok');
    assert.equal(await state('export-frames'), '450');
    assert(fs.statSync(output).size > 100000);
    const renderer = await state('export-ms');
    await click('#cases');
    await click('#exampleB');
    await wait('#studio[data-frames="600"]');
    assert.equal(await loc('#slots .fileTile').count(), 4);
    await choose('#replace0', path.resolve(__dirname, '../media/home.jpg'));
    await wait('#slots .fileTile [title="home.jpg"]');
    await click('#createProject');
    await loc('#newTitle').fill('New project');
    await click('#ok');
    await wait('#studio[data-empty=true]');
    await choose('#import', path.resolve(__dirname, '../media/ice.mp4'));
    await wait('#library [data-add]');
    await loc('#library .fileTile').first().hover();
    await click('#library [data-add]');
    await wait('#studio[data-frames="108"]');
    assert.equal(await loc('[data-lane="V1"] .clip').count(), 1);
    assert.deepEqual(unexpected, []);
    console.log(
      'Full playback, 450-frame export (' +
        renderer +
        ' ms), template replacement and new project OK. External requests: 0.',
    );
  } finally {
    await browser?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
run().catch((e) => {
  console.error(e.message.slice(0, 550), e.stack.split('\n').find((x) => x.includes('browser.cjs')) || '');
  process.exitCode = 1;
});
