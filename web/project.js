'use strict';
// One normalized timeline powers interactive editing, render-by-recipe and the SDK.
const SceneTrack = {
  glide(start, end, frame, easeIn = 0.24) {
    const t = Math.min(1, Math.max(0, (frame - start) / Math.max(1e-6, end - start)));
    const ramp = Math.min(0.5, Math.max(0.001, easeIn));
    if (t < ramp) return (t * t) / (2 * ramp * (1 - ramp));
    if (t > 1 - ramp) return 1 - ((1 - t) * (1 - t)) / (2 * ramp * (1 - ramp));
    return (t - ramp / 2) / (1 - ramp);
  },
};
const Project = (() => {
  const Cut =
    typeof module === 'object' && module.exports ? require('./timeline.js') : globalThis.CutriftTimeline;
  const asText = (s, max = 24) =>
    String(s || '')
      .trim()
      .slice(0, max);
  const fields = (name = '') => ({
    ...Object.fromEntries(Cut.fields.map((k) => [k, ''])),
    store: asText(name),
    accent: '#F86B4D',
    paper: '#FFF2DB',
    ink: '#181417',
  });
  function fromRecipe(spec, lib) {
    Cut.ok(
      spec?.version === 1 && Array.isArray(spec.tracks) && spec.tracks.length,
      '需要 version 1 的剪辑清单和至少一条轨道',
    );
    const tracks = spec.tracks.map((row, k) => {
      const type = row.type;
      Cut.ok(
        ['video', 'audio', 'text'].includes(type) && Array.isArray(row.clips),
        '需要 video、audio 或 text 轨及 clips 数组',
      );
      const clips = row.clips.map((point, i) => {
        const { at, len, id, src, text, ...style } = point;
        Cut.ok(Number.isSafeInteger(at) && Number.isSafeInteger(len), 'at 和 len 须用整帧表示');
        const clip =
          type === 'audio'
            ? Cut.audioClip(src, at, len)
            : type === 'text'
              ? Cut.textClip(text, at, len)
              : Cut.mediaClip(src, at, len);
        const keys = Object.keys(clip).filter(
          (f) => !['role', 'phase', 'span', 'id', 'at', 'len', 'src', 'text'].includes(f),
        );
        if (type === 'video') keys.push('transition', 'joinFrames', 'motion', 'strength', 'look');
        if (type === 'audio') keys.push('adapt');
        for (const [key, value] of Object.entries(style)) {
          Cut.ok(keys.includes(key), '未知片段参数 ' + key);
          clip[key] = value;
        }
        return { ...clip, id: id ?? 'piece' + k + '_' + i };
      });
      return {
        ...Cut.track(type, row.id || type[0].toUpperCase() + (k + 1), row.name || Cut.tNames[type], clips),
        muted: !!row.muted,
        locked: !!row.locked,
      };
    });
    const d = { schema: 'cutrift.timeline/1', origin: 'A', p: fields(spec.title), lib, slots: [], tracks };
    Cut.valid(d);
    return Cut.valid(Cut.sync(d));
  }
  function blank(name) {
    return fromRecipe(
      {
        version: 1,
        title: name,
        tracks: [
          { id: 'T1', type: 'text', name: '字幕', clips: [] },
          { id: 'V1', type: 'video', name: '主画面', clips: [] },
          { id: 'A1', type: 'audio', name: '声音', clips: [] },
        ],
      },
      [],
    );
  }
  async function built(k, add) {
    if (k === 'free') return blank('未命名工程');
    if (k === 'A') {
      const docs = await Promise.all(embedded.rush.map((m) => add({ ...m })));
      docs.push(await add({ id: 'wind', name: '风与引擎.wav', ref: 'score' }));
      return fromRecipe(embedded.example, docs);
    }
    const placeholder = k === 'M',
      lib = [];
    for (const [j, n] of [3, 2, 5, 1].entries()) {
      const def = embedded.rush[n];
      const source = placeholder ? { ref: 'M' + j, name: '替换画面 0' + (j + 1) } : { ...def };
      lib.push(await add({ ...source, id: 'm' + (j + 1) }));
    }
    lib.push(await add({ id: 'score', name: '风与引擎.wav', ref: 'score' }));
    const p = placeholder
      ? fields()
      : {
          ...fields('轨道来信'),
          title: '再见，地平线',
          content: '一封写给地球的信',
          note: '拍摄日志　DAY 086',
          invite: '下一站，回家。',
          ask: '从这里，看不见海。',
          reply: '只看见一圈光',
          tension: '像极了日出',
          answer: '我们正穿过它',
          dual: '请接收这束光',
        };
    const doc = Cut.fresh(k, p, lib);
    if (!placeholder)
      for (const c of Cut.all(doc))
        if (c.role === 'scene') for (const cell of c.cells) if (cell.slot === 3) cell.rate = 0.64;
    return Cut.valid(doc);
  }
  function subtitles(timeline) {
    const cues = timeline.tracks
      .filter((t) => !t.muted)
      .flatMap((t) => t.clips)
      .filter((c) => c.role === 'text' && c.text.trim() && c.opacity > 0)
      .sort((a, b) => a.at - b.at);
    const at = (f) =>
      new Date(Math.round((f * 1000) / Cut.FPS)).toISOString().slice(11, 23).replace('.', ',');
    return cues
      .map(
        (c, i) =>
          i +
          1 +
          '\n' +
          at(c.at) +
          ' --> ' +
          at(Cut.end(c)) +
          '\n' +
          c.text.trim().replace(/\n\s*\n/g, '\n') +
          '\n',
      )
      .join('\n');
  }
  return { built, blank, fromRecipe, subtitles };
})();
if (typeof module === 'object' && module.exports) module.exports = Project;
