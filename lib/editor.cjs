'use strict';
// Sent by Playwright to the editor. This function uses the exact same modules as the UI.
async function execute(job) {
  const { kind, doc, items, brief, seconds, sampled, outputs } = job;
  const started = performance.now();
  let timeline, film, review, encoding;
  if (kind === 'direct' && !connected) throw Error(networkWhy || 'Codex not connected');
  if (!window.VideoEncoder || !window.AudioEncoder)
    throw Error('WebCodecs with H.264 and AAC is required. Use Chrome.');
  if (kind === 'demo') timeline = obj();
  else if (kind === 'project') {
    timeline = (await Bank.readProject(doc)).doc;
  } else {
    const imported = [];
    for (const [i, asset] of items.entries()) {
      const file = $('batchSource').files[i];
      const data = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(Error('Could not read input media'));
        r.readAsDataURL(file);
      });
      imported.push(
        await Bank.add({ id: asset.id, name: kind === 'direct' ? asset.id + asset.ext : file.name }, data),
      );
    }
    if (kind === 'recipe') timeline = Project.fromRecipe(doc, imported);
    else if (kind === 'direct') {
      const local = Project.blank('Untitled');
      local.lib = imported;
      await openWork(nextId(), local);
      if (obj() !== local) throw Error('Could not open media');
      syncSound();
      const score = imported.find((a) => a.kind === 'audio') || null;
      const media = imported.filter((a) => a.kind !== 'audio');
      $('vDirector').checked = true;
      $('vFull').checked = !sampled;
      $('vPlain').checked = false;
      $('vSeconds').value = seconds;
      $('vMusic').checked = !!score;
      if (score) $('vSound').value = score.id;
      const signal = new AbortController().signal,
        log = () => {};
      const cached = sampled
        ? await Contact.prepare(media, log, signal)
        : await Watch.prepare(media, signal, log);
      const req = Sight.input({ credit: '', brief, seconds, media: cached.media });
      const settings = sampled ? { depth: 'high' } : { depth: 'high', mode: 'full' };
      const list = sampled ? media : media.map((a, i) => ({ ...a, assetDigest: cached.full[i].hash }));
      timeline = await Direct.run({
        req,
        list,
        attached: null,
        score,
        cached,
        settings,
        straight: false,
        signal,
        log,
      });
      const record = timeline.reel.director;
      film = Direct.file(record.id, record.chosen);
      if (!film) throw Error('Missing reviewed export');
      const version = record.versions[record.chosen];
      review = {
        mode: sampled ? 'sampled' : 'full',
        verdict: record.status,
        finding: version.review.finding,
        versions: record.versions.length,
        usage: record.calls.every((c) => c.usage) ? record.usage : null,
        calls: record.calls.map(({ stage, ms, usage, coverage }) => ({ stage, ms, usage, coverage })),
      };
    }
  }
  const report = Film.inspect(timeline);
  if (report.errors.length) throw Error(report.errors.join(' '));
  const frames = Cut.total(timeline);
  if (!film) {
    let result;
    try {
      result = await Film.exportMP4(
        timeline,
        () => {},
        () => false,
      );
    } catch (e) {
      if (!/编码|encoder|hardware|codec|avc1/i.test(e.message)) throw e;
      result = await Film.exportMP4(
        timeline,
        () => {},
        () => false,
        'sw',
      );
    }
    if (frames !== result.frames) throw Error('Incomplete video export');
    encoding = result.preset;
    film = result.file;
  }
  window.batchResult = { film };
  if (outputs.includes('project'))
    window.batchResult.project = new Blob([JSON.stringify(Bank.packageDoc(timeline))], {
      type: 'application/json',
    });
  if (outputs.includes('srt')) {
    const subtitles = Project.subtitles(timeline);
    window.batchResult.srt = new Blob([subtitles], { type: 'text/plain;charset=utf-8' });
    if (!subtitles) report.warn.push('No independent text clips. SRT will be empty.');
  }
  return {
    frames,
    fps: Cut.FPS,
    seconds: frames / Cut.FPS,
    width: 1080,
    height: 1920,
    bytes: film.size,
    encoding,
    elapsedMs: Math.round(performance.now() - started),
    warnings: report.warn,
    review,
  };
}
module.exports = { execute };
