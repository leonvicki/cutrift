<p align="center"><img src="./web/mark.svg" width="62" alt="" /></p>
<h1 align="center">CUTRIFT · 裂帧</h1>
<p align="center">用时间线剪片，用 JSON 批量出片。每个镜头都可以回来改。</p>
<p align="center"><a href="https://leonvicki.github.io/cutrift/"><b>打开在线剪辑台</b></a> · <a href="https://github.com/leonvicki/cutrift/releases/latest/download/CUTRIFT.html"><b>下载单文件剪辑台</b></a> · <a href="https://github.com/leonvicki/cutrift/releases/download/v5.0.0/Dayline.mp4">看 15 秒样片</a> · <a href="docs/API.md">开发者接口</a> · <a href="docs/EN.md">English</a></p>

[![CUTRIFT 编辑界面。左侧是星球素材，中央是竖屏预览，右侧是片段参数，底部是多轨时间线。](docs/images/cutrift.png)](https://leonvicki.github.io/cutrift/)

CUTRIFT 是一个本地优先的多轨竖屏剪辑台。浏览器、命令行和 Node.js SDK 共用一套时间线和渲染器。手剪和导出不需要登录，不加水印。可选的自主导演用你自己登录的 Codex 选镜、编排文字和动效，再回读实际导出的 MP4 进行复核。

## 先改一刀

1. [在浏览器中打开](https://leonvicki.github.io/cutrift/)或[下载 CUTRIFT.html](https://github.com/leonvicki/cutrift/releases/latest/download/CUTRIFT.html)，用近期桌面版 Google Chrome 打开。示例、图标和渲染器都在文件内，断网可以使用。
2. 选择紫色「越过昼线」片段，在右侧改片名。拖动片段两端改时长，按空格播放。按 `⌘ K` 或 `Ctrl K` 搜索工具和片段。
3. 点「保存」下载可编辑的 `.cutrift.json`，点「导出 MP4」在本机合成。文字面板可以单独保存 SRT。关闭页面前请保存需要的项目。

点左上角图标还可以打开「轨道来信」模板，换四个镜头重新出片。用 `+` 从空时间线开始。视频画面和声音独立，素材菜单可将视频原声放入音轨。

| 想做什么 | 用哪个入口 |
| --- | --- |
| 拖动编排、裁切、调色、添加字幕、转场、画中画与二维动效 | 在线页面或离线 HTML |
| 编排素材并输出 MP4、工程和 SRT | CLI 或 Node.js SDK |
| 本机存素材索引、分析声音、生成 Blender 三维层 | 本机服务和对应选装工具 |
| 用自然语言提修改建议、选镜或自动审片返工 | 本机服务和已通过 ChatGPT 登录的 Codex CLI |
| 让支持 Skill 的智能体接入渲染器 | [cutrift Skill](skills/cutrift/SKILL.md) |

## 一条命令启动

安装 Node.js 20+ 与桌面版 Google Chrome。下列命令从本仓库的版本发布页取得固定版本，首次运行需要联网下载软件和依赖。

```sh
npx --yes https://github.com/leonvicki/cutrift/releases/download/v5.0.0/cutrift-5.0.0.tgz
```

在命令末尾加 `--offline` 禁用所有模型请求，或加 `doctor` 检查本机工具。安装完成后也可用本地命令运行。

```sh
npm install https://github.com/leonvicki/cutrift/releases/download/v5.0.0/cutrift-5.0.0.tgz
npx cutrift demo -o dayline.mp4 --project dayline.cutrift.json --srt dayline.srt
```

### 在自己的程序里调用

```js
const { render } = require('cutrift');

async function main() {
  const recipe = {
    version: 1,
    title: '序章',
    media: { sky: 'cutrift:eclipse.jpg', wind: 'cutrift:air.wav' },
    tracks: [
      { type: 'text', clips: [{ at: 9, len: 72, text: '天亮之前', style: 'serif' }] },
      { type: 'video', clips: [{ src: 'sky', at: 0, len: 90, motion: 'push' }] },
      { type: 'audio', clips: [{ src: 'wind', at: 0, len: 90, fadeOut: 12 }] }
    ]
  };
  const result = await render(recipe, 'sky.mp4', { project: 'sky.cutrift.json', srt: 'sky.srt' });
  console.log(result.frames, result.warnings);
}

main().catch(e => { console.error(e.message); process.exitCode = 1; });
```

将 `cutrift:eclipse.jpg` 改成同目录的 `sky.jpg` 即可使用自己的图片。`at` 和 `len` 是成片的整数帧，`offset` 是原片入点的秒数。已有目标文件会受到保护。详见 [完整示例](examples/dayline.json) 和 [CLI、SDK 与时间线参数](docs/API.md)。

## 自主导演怎样工作

选片后先在本机准备画面，确认发送范围后才请求模型。抽帧模式发送筛选的缩略图。全片视听按源帧率排出逐帧缩图，附上连续的单声道音频，要求模型具备图像和音频输入能力。若能力缺失，界面会提示原因。

模型提交结构化剪辑方案，本机渲染并重新解码导出文件。需要调整时最多返工两次，最多调用四轮。可回看每版的时间线、复核意见和收到的用量。原片声音用于判断，成片声音通过单独的声音轨道编排。模型判断仍需人复看。

**隐私边界**　普通编辑、保存和渲染在本机完成。启用 Codex 后，确认发送的画面、声音、文字等会交给模型，消耗你账号的用量。工程文件可能包含全部导入素材、文件名和审片记录，分享成片时优先发 MP4。[选装依赖、发送范围与限制](docs/LOCAL.md)

## 从源码启动

```sh
git clone https://github.com/leonvicki/cutrift.git
cd cutrift
npm ci --ignore-scripts
npm test
npm start
```

`npm run build` 生成 `dist/CUTRIFT.html`。无需模型服务或独立云端渲染节点。若使用 Codex Skill，复制本仓库的 `skills/cutrift` 到客户端的技能目录，或交给已有的技能安装工具。Skill 可独立使用固定版本的 CLI。

本版针对 9∶16 短片，1080 × 1920，30 fps，最长 180 秒，单个文件不超过 96 MiB。建议在桌面版 Chrome 中剪辑。小屏已经适配布局，移动浏览器的编码能力和可用内存会限制导出。

[设计与贡献](docs/DESIGN.md) · [测试与兼容性](docs/TESTING.md) · [MIT 许可](LICENSE) · [第三方说明](THIRD_PARTY.md)
