# CUTRIFT

A local-first, vertical video editor with a Chinese UI, an offline HTML build and a Node.js rendering API. The shipped 15-second project is editable. No account is needed for manual editing and rendering.

[Open in Chrome](https://leonvicki.github.io/cutrift/) · [Get the offline editor](https://github.com/leonvicki/cutrift/releases/latest/download/CUTRIFT.html) · [Watch the demo](https://github.com/leonvicki/cutrift/releases/download/v5.0.0/Dayline.mp4) · [Source](https://github.com/leonvicki/cutrift) · [MIT](../LICENSE)

Open the downloaded HTML in a recent desktop Google Chrome. Press Space to play, S to split and Cmd/Ctrl+K to find a clip or command. Select a purple text clip and edit its contents in the right panel. Use 保存 to save an editable project and 导出 MP4 to render locally. Save before closing the page. The project can contain all imported files and review notes.

## CLI and SDK

Requires Node.js 20+ and Chrome with H.264 and AAC support.

```sh
npm install https://github.com/leonvicki/cutrift/releases/download/v5.0.0/cutrift-5.0.0.tgz
npx cutrift doctor
npx cutrift demo -o movie.mp4 --project edit.cutrift.json --srt edit.srt
npx cutrift render edit.cutrift.json -o second.mp4
npx cutrift --offline
```

```js
const { render } = require('cutrift');
render('demo', 'video.mp4', { project: 'video.cutrift.json' })
  .then(result => console.log(result.frames, result.warnings))
  .catch(error => { console.error(error.message); process.exitCode = 1; });
```

`render` accepts a JSON path, a project object, a recipe object or `'demo'`. See [the sample recipe](../examples/dayline.json) and [type declarations](../lib/index.d.ts). Start and length use integer frames at 30 fps. A media offset uses seconds. To include original sound, add an audio track that references the same video. Recipes may use bundled `cutrift:` assets and files inside the recipe directory. New output names are required.

Output is portrait H.264/AAC at 1080 × 1920, up to 180 seconds. Individual inputs are limited to 96 MiB. Mobile browsers and alternative operating systems may lack encoders. The main tested environment is macOS and desktop Chrome.

## Optional director

Launch without `--offline` to access the local Codex integration. It uses your own ChatGPT login and quota. No account or credentials ship with the editor. You can also install the [Codex skill](../skills/cutrift/SKILL.md).

The `direct` command requires `--send-to-codex`. Full mode supplies ordered frame grids and continuous mono audio. It requires FFmpeg, FFprobe, Python with Pillow, and an account and CLI supporting image and audio inputs. Sampled mode (`--sampled`) sends selected frames and edit data. Only authorize material you are allowed to share. Video audio informs full-sequence review. Add a separate soundtrack with `--sound` to include sound in an autonomous output.

The local renderer reads back the MP4 before review and allows up to two revisions. Exit code 2 means the film exists but needs further review. Treat missing usage receipts as unknown. Never share a running session URL. Local indexes, reusable components and Blender scene files live under `~/.cutrift` unless configured with `CUTRIFT_HOME`.

For development, clone the repository and run `npm ci --ignore-scripts`, `npm test`, `npm run build` and `npm start`. The HTML includes the [Acorn notice](../THIRD_PARTY.md).
