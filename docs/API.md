# CLI 和 JavaScript 接口

使用 Node.js 20+。安装后在终端运行 `npx cutrift --help`，或在仓库根目录运行 `node bin/cutrift.cjs --help`。下文以 `cutrift` 代表这两个入口。包内包含 [TypeScript 声明](../lib/index.d.ts)。

## 命令行

| 命令 | 结果 |
| --- | --- |
| `cutrift` | 启动本机编辑器并打开浏览器。可加 `--port 9321` 或 `--no-open` |
| `cutrift --offline` | 禁止模型请求，可用本机索引、解码和 Blender |
| `cutrift html -o studio.html` | 创建独立离线编辑器 |
| `cutrift doctor` | 检查运行时与选装工具，不读取登录凭据，不请求模型 |
| `cutrift demo -o sample.mp4` | 渲染内置 15 秒项目 |
| `cutrift render edit.json -o clip.mp4` | 渲染清单或可编辑工程 |
| `cutrift direct a.mp4 b.jpg --brief "揭晓目的地" --seconds 8 --send-to-codex -o clip.mp4` | 授权把本次素材交给自己的 Codex 账号，输出自主剪辑结果 |

后面三个命令都能附加 `--project edit.cutrift.json` 和 `--srt edit.srt`。输出路径需是新文件。`--no-open` 会在终端显示含临时会话凭据的本机地址，请勿截图外传。

`direct` 默认使用全片视听，`--sampled` 改为抽帧。`--sound ambient.wav` 加入一条有权使用的独立音轨。原片中的对白用于全片听辨，不会自动铺到成片。自主剪辑 4–30 秒，接受 1–24 份照片或视频。每次完整执行通常有 2–4 次模型请求。

成功时标准输出为 JSON。错误码 1 表示未能完成，2 表示成片已生成且复核结果为 `hold`，需要人工查看。批处理程序应核对 `review.verdict`、`warnings` 和实际文件。停止或超时报错后不要盲目重发可能已计量的请求。

## 直接嵌入 Node.js

```js
const { render, start, direct, buildOffline, doctor } = require('cutrift');

async function local() {
  const result = await render('edit.json', 'cut.mp4', {
    project: 'cut.cutrift.json',
    srt: 'cut.srt'
  });
  console.log(result.files, result.frames, result.elapsedMs, result.warnings);
  await render(result.files.project, 'reopened.mp4');
}
```

- `render(input, output, options)` 接受 `'demo'`、JSON 文件路径、清单对象或工程对象。传对象时使用 `options.baseDir` 作为素材根目录，默认当前工作目录。传文件时使用文件所在目录。返回时间线帧数、分辨率、文件大小、运行时长、警告和各输出路径。时长从编辑器接收任务算起，省略浏览器启动和拷贝文件的时间。
- `direct(files, output, { brief, seconds, sound, sampled, sendToCodex: true, project, srt })` 只有在调用方明确授权后才运行。返回值另有 `review`，含模式、复核状态、意见、版本数量、调用记录和可得的 token 用量。未返回完整计量时总用量为 `null`。`cached` 是输入的一部分。只有复核过的那份文件才会作为本次成片输出。
- `start({ port: 0, offline: true })` 启动回环服务，返回 `{ origin, url, shut }` 等字段。仅把 `url` 交给同一用户的本机浏览器。结束时调用 `shut()`。默认随机分配端口，`offline` 默认为 `false`。
- `buildOffline(filename)` 在新路径写入带示例的 HTML。`doctor()` 同步检查工具存在性。可选的 Python 模块在首次导入时可能耗时。
- `require('cutrift/timeline')` 暴露底层轨道工具，例如 `total`、`split`、`trim` 和 `valid`。这是可变数据结构，先复制工程的 `timeline` 再改，写回前做 `valid` 校验。

## 剪辑清单 v1

[dayline.json](../examples/dayline.json) 包含一个可运行的完整工程清单。另存为 `edit.json` 后可直接渲染。清单引用本机文件，工程则会内嵌导入的素材，并通过固定编号引用随版素材。

```json
{
  "version": 1,
  "title": "最后一束光",
  "media": { "clip": "cutrift:relay.mp4", "photo": "cutrift:home.jpg" },
  "tracks": [
    { "type": "text", "clips": [{ "text": "归航", "at": 64, "len": 50, "size": 106, "style": "serif" }] },
    { "type": "video", "clips": [
      { "src": "clip", "at": 0, "len": 60, "offset": 0.3 },
      { "src": "photo", "at": 60, "len": 60, "transition": "dissolve", "joinFrames": 8 }
    ] },
    { "type": "audio", "clips": [
      { "src": "clip", "at": 0, "len": 60, "offset": 0.3, "fadeOut": 9 }
    ] }
  ]
}
```

第二个镜头是静音照片。要在全程保留声音，可另加独立录音。`src` 指向 `media` 的键。文件只能使用清单目录下的相对路径，禁止远程地址、向上跨目录和越界符号链接。内置名称有 `cutrift:relay.mp4`、`cutrift:ice.mp4`、`cutrift:tide.mp4`、`cutrift:eclipse.jpg`、`cutrift:rose.jpg`、`cutrift:home.jpg`、`cutrift:air.wav`。

| 对象 | 常用字段和单位 |
| --- | --- |
| 轨道 | `type` 为 `video`、`text` 或 `audio`。可带 `name`、`id`、`muted`、`locked`。靠前的显示在上方。同轨按开始时间排列，不可重叠 |
| 通用 | `at` 从 0 开始，`len` 至少 1，`fadeIn` 和 `fadeOut` 不大于时长。以上均为整数帧。自定 ID 必须全局唯一，以字母开始，限 31 位字母、数字、连字符或下划线 |
| 画面 | `offset` 为素材入点秒数，`rate` 为 0.25–4 倍。`fit` 可选 `cover`、`contain`、`frame`。`x/y` 为中心、`w/h` 为尺寸，单位为画布百分比。`motion` 支持 `hold`、`push`、`pull` |
| 转场 | 写在后一个画面上，紧接前一画面才生效。`transition` 可选 `cut`、`dissolve`、`slide`、`iris`、`diagonal`、`lift`、`shutters`、`flare`。`joinFrames` 建议 3–18 |
| 文字 | `text` 最多 100 字符，`size` 为 24–220 像素，`color` 用六位十六进制。`style` 例如 `plain`、`plate`、`film`、`serif`。`animation` 可选 `none`、`rise`、`pop`、`track`、`ink` |
| 声音 | `volume` 为 0–200，`offset` 为秒。`loop` 允许循环。可从有声视频提取，画面变速时需另行编排声音 |

输出帧率固定 30 fps。每个任务最多 80 份媒体、合计 300 MiB，24 条轨道，240 个片段，时间线不超过 5400 帧。SRT 包含未隐藏的独立文字层，保留重叠字幕的时间码。图形动效中的文字不会转成 SRT。
