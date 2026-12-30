'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const { spawnSync } = require('node:child_process');
const { start } = require('../engine/server.cjs');
const runtime = require('../engine/runtime.cjs');
const { html } = require('./bundle.cjs');
const { prepare, prepareDirector, destinations } = require('./input.cjs');
const { execute } = require('./editor.cjs');

function buildOffline(filename = 'CUTRIFT.html') {
  const file = path.resolve(filename);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html({ offline: true }), { flag: 'wx' });
  return file;
}

function doctor() {
  const hasModules = (packages) =>
    !!runtime.python &&
    spawnSync(runtime.python, ['-B', '-s', '-c', 'import ' + packages], { timeout: 45000, stdio: 'ignore' })
      .status === 0;
  const full = runtime.tools && hasModules('PIL.Image,PIL.ImageOps');
  return {
    node: process.version,
    chrome: !!runtime.chrome,
    codexCLI: !!runtime.codex,
    blender: !!runtime.blender,
    python: !!runtime.python,
    ffmpeg: !!runtime.ffmpeg,
    ffprobe: !!runtime.ffprobe,
    fullSequenceDecoding: full,
    audioIndex: runtime.tools && hasModules('numpy,scipy.signal'),
    localASR:
      !!process.env.CUTRIFT_WHISPER &&
      path.isAbsolute(process.env.CUTRIFT_WHISPER) &&
      fs.existsSync(path.join(process.env.CUTRIFT_WHISPER, 'config.json')) &&
      hasModules('mlx_whisper'),
  };
}

async function run(job, output, opt) {
  const files = destinations(output, opt);
  if (!runtime.chrome)
    throw Error('Chrome not found. Install Google Chrome or set CUTRIFT_CHROME to its executable.');
  const { chromium } = require('playwright-core');
  const local = await start({ offline: job.kind !== 'direct' });
  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      chromiumSandbox: true,
      executablePath: runtime.chrome,
      args: [
        '--disable-background-networking',
        '--disable-component-update',
        '--disable-sync',
        '--no-first-run',
      ],
    });
    const ctx = await browser.newContext({
      acceptDownloads: true,
      serviceWorkers: 'block',
      locale: 'zh-CN',
    });
    await ctx.route('**/*', (r) =>
      new URL(r.request().url()).origin === local.origin ? r.continue() : r.abort(),
    );
    const p = await ctx.newPage();
    await p.goto(local.url, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => document.querySelector('#studio')?.dataset.boot);
    if ((await p.locator('#studio').getAttribute('data-boot')) !== 'ok')
      throw Error('Chrome could not start the editor');
    if (job.items.length) {
      await p.evaluate(() => {
        const el = document.createElement('input');
        el.type = 'file';
        el.multiple = true;
        el.id = 'batchSource';
        el.hidden = true;
        document.body.appendChild(el);
      });
      await p.locator('#batchSource').setInputFiles(job.items.map((a) => a.file));
    }
    const safeJob = {
      ...job,
      items: job.items.map(({ id, ext }) => ({ id, ext })),
      outputs: Object.keys(files),
    };
    const info = await p.evaluate(execute, safeJob);
    for (const [key, filename] of Object.entries(files)) {
      const [download] = await Promise.all([
        p.waitForEvent('download'),
        p.evaluate((k) => {
          download(
            window.batchResult[k],
            { film: 'clip.mp4', project: 'clip.cutrift.json', srt: 'clip.srt' }[k],
          );
        }, key),
      ]);
      if (await download.failure()) throw Error('Cannot produce ' + key);
      fs.copyFileSync(await download.path(), filename, fs.constants.COPYFILE_EXCL);
    }
    return { ...info, files };
  } catch (err) {
    throw Error(
      String(err.message)
        .replaceAll(local.url.slice(local.url.indexOf('#') + 1), '[session]')
        .split('\n')[0],
    );
  } finally {
    local.shut();
    await browser?.close();
  }
}

async function render(input, output, options = {}) {
  return run(prepare(input, options.baseDir), output, options);
}
async function direct(files, output, options = {}) {
  return run(prepareDirector(files, options), output, options);
}
module.exports = { start, render, direct, buildOffline, doctor };
