'use strict';
const Direct = (() => {
  const ok = Sight.ok,
    stamp4 = () => new Date().toISOString(),
    ms = () => Math.round(performance.now()),
    stop = (s) => {
      if (s.aborted) throw Error('本次已停止');
    };
  const labels = { compose: '选镜与设计', revise: '初剪审片', verify: '返工复核', final: '末次复核' },
    version = (i) => (!i ? '初剪' : i === 1 ? '返工版' : '二次返工版');
  const clock = (n) => (Number(n) / 1000).toFixed(1) + ' 秒',
    format = (u) => countFmt((+u?.input || 0) + (+u?.output || 0));
  const total = (list) =>
    Object.fromEntries(
      ['input', 'cached', 'output'].map((k) => [k, list.reduce((a, b) => a + (+b.usage?.[k] || 0), 0)]),
    );
  const store = new Map();
  let pending = null,
    movieURL = null;
  function place(d, type, prefix, name, clips, before) {
    const tracks = [];
    for (const c of clips) {
      let t = tracks.find((x) => !C.collision(x, c));
      if (!t) {
        t = C.track(
          type,
          prefix + (tracks.length + 1),
          name + (tracks.length ? ' ' + (tracks.length + 1) : ''),
        );
        tracks.push(t);
      }
      t.clips.push(c);
      C.sort(t);
    }
    d.tracks.splice(d.tracks.indexOf(before), 0, ...tracks.reverse());
  }
  function assemble(base, design) {
    const d = C.cp(base),
      r = d.reel,
      q = r.input,
      a = AutoSpec.check(design, q),
      proposal = AutoSpec.proposal(a, q);
    r.proposal = Sight.report(proposal, q);
    const stage = C.by(d, 'V1'),
      music = C.by(d, 'A1'),
      mapping = (k) => r.mapping.find((m) => m.id === k).key;
    if (a.soundDesign?.enabled) {
      const bed = C.get(d, 'bed');
      ok(bed, '配乐未载入');
      Object.assign(bed, { volume: a.soundDesign.gain, fadeOut: a.soundDesign.fadeFrames });
    }
    d.tracks = [stage, music];
    d.p = { ...d.p, accent: a.accent, paper: a.paper, ink: a.ink, title: a.title.slice(0, 20) };
    stage.clips = Sight.allocate(q, a).map((x, i) => {
      const cut = a.cuts[i];
      return {
        ...C.mediaClip(mapping(cut.id), x.at, x.length),
        id: Reel.videoId(i),
        offset: x.begin / 30,
        dx: (cut.x - 50) * 0.01,
        dy: (cut.y - 50) * 0.01,
        motion: cut.motion,
        fit: cut.layout === 'frame' ? 'frame' : 'cover',
        scale: cut.zoom / 100,
        transition: cut.join,
        joinFrames: cut.joinFrames,
        look: cut.look,
        strength: cut.strength,
      };
    });
    const captions = a.captions.map((z, i) => {
      const tail = !!(q.credit && z.text === q.credit && z.end === q.seconds * 30);
      return {
        ...C.textClip(z.text, z.at, z.end - z.at, z.x, z.y),
        id: 'caption' + (i + 1),
        size: z.size,
        color: z.color,
        style: z.style,
        animation: z.entry,
        directType: true,
        ...(tail ? { tail: true } : {}),
      };
    });
    const insets = a.insets.map((x, i) => ({
      ...C.mediaClip(mapping(x.id), x.at, x.end - x.at, x.x, x.y, x.w, x.h),
      id: 'inset' + (i + 1),
      offset: Math.round(x.startMs * 0.03) / 30,
      outline: x.outline,
      mask: x.mask,
      motion: x.motion,
      dx: (x.focusX - 50) * 0.01,
      dy: (x.focusY - 50) * 0.01,
    }));
    const fx = a.effects.map((x, i) => ({
      id: 'ink' + (i + 1),
      role: 'effect',
      at: x.at,
      len: x.end - x.at,
      phase: 0,
      span: x.end - x.at,
      opacity: 100,
      fadeIn: 0,
      fadeOut: 0,
      x: 50,
      y: 50,
      x2: 50,
      y2: 50,
      angle: 0,
      pan: false,
      w: 100,
      h: 100,
      fx: AutoSpec.fxObject(x),
    }));
    place(d, 'text', 'T', '字幕', captions, stage);
    place(d, 'text', 'FX', '手写动效', fx, stage);
    if (insets.length) place(d, 'video', 'OV', '叠画', insets, stage);
    else d.tracks.splice(d.tracks.indexOf(stage), 0, C.track('video', 'V2', '叠加画面'));
    const report = Film.inspect(C.valid(C.sync(d)));
    ok(
      C.total(d) === q.seconds * 30 && !report.errors.length && !report.warn.length,
      [...report.errors, ...report.warn].join(' ') || '出片时长有误',
    );
    return d;
  }
  function checkFX(d) {
    const canvas = document.createElement('canvas');
    canvas.width = 144;
    canvas.height = 256;
    const g = canvas.getContext('2d');
    g.scale(144 / 1080, 144 / 1080);
    for (const c of C.all(d).filter((c) => c.role === 'effect')) {
      let count = 0;
      for (let i = 0; i < c.len; i++)
        count += Ink.paint(g, c.fx, i / Math.max(1, c.len - 1), c.len / 30, 1080, 1920, true);
      ok(count > 0, '动效层没有实际绘图');
    }
  }
  function trail(store, i) {
    const review = store.versions[i].review;
    return {
      v: 1,
      id: store.id,
      mix: !C.get(store.base, 'bed') ? 'off' : C.get(store.base, 'bed').adapt ? 'fit' : 'straight',
      chosen: i,
      status: review?.verdict || 'unchecked',
      started: store.started,
      elapsedMs: store.elapsedMs,
      calls: store.calls,
      usage: total(store.calls),
      versions: store.versions.map(({ plan, render, scan, review, delta, added }) => ({
        plan,
        render,
        scan,
        review,
        delta,
        added,
      })),
    };
  }
  function makeDoc(job, i) {
    const d = assemble(job.base, job.versions[i].plan);
    d.reel.director = trail(job, i);
    d.reel.exportMs = job.versions[i].render.ms;
    return C.valid(d);
  }
  function history(d) {
    const r = d.reel,
      o = r.director;
    if (!o) return Reel.history(d);
    return o.calls.map((c, i) => {
      const j = Object.keys(labels).indexOf(c.stage),
        v = o.versions[j - 1]?.review;
      return {
        user: j === 0 ? r.input.brief : labels[c.stage] + ' · 检查实际导出画面',
        answer:
          j === 0
            ? r.proposal.summary + '\n' + o.versions[0].plan.intent
            : (v?.finding || '未通过') + '\n' + (v?.changes || ''),
        usage: c.usage,
        ms: c.ms,
        applied: i <= o.chosen,
        state: 'answered',
      };
    });
  }
  function forget() {
    pending = null;
    $('vCheckpoint').hidden = true;
  }
  function resumeHint() {
    const p = pending;
    const valid = !!(p && !p.done);
    $('vCheckpoint').hidden = !valid;
    if (!valid) return;
    txt(
      'checkpointNote',
      '上次停在' +
        p.label +
        '，保留 ' +
        p.versions.filter((v) => v.file).length +
        ' 份成片和 ' +
        p.calls.length +
        ' 条回执。已发请求可能计入用量。',
    );
    $('vRescue').hidden = !p.versions.some((v) => v.file);
    $('vRescue').onclick = () => {
      const target = p.versions.findLast((v) => v.file);
      if (target) download(target.file, '剪辑台-上次完成的版本.mp4');
    };
    $('vDismissRun').onclick = () => {
      forget();
      txt('vStatus', '已放弃未完成的任务。新任务将重新使用额度。');
    };
  }
  function stepper(j, stage, text, details, frac) {
    j.label = text;
    $('vWork').hidden = false;
    $('vBoardView').hidden = true;
    $('vWork').dataset.stage = stage;
    txt('vPhase', text);
    txt('vExtra', details);
    const p = $('vPercent');
    if (frac == null) p.removeAttribute('value');
    else p.value = frac;
    $('vStageList').innerHTML = ['选镜设计', '导出初剪', '审片返工', '复核']
      .map(
        (s, i) =>
          '<span class="' +
          (i === stage ? 'here' : i < stage ? 'past' : '') +
          '">' +
          (i < stage ? '✓' : pad(i + 1)) +
          ' ' +
          s +
          '</span>',
      )
      .join('');
    $('vCompleted').innerHTML = j.calls
      .map(
        (c) =>
          '<div><b>' +
          labels[c.stage] +
          '</b><span>' +
          clock(c.ms) +
          '　' +
          format(c.usage) +
          ' tokens</span></div>',
      )
      .join('');
  }
  async function call(j, stage, data, signal) {
    stop(signal);
    if (j.answers[stage]) {
      ok(!j.answers[stage].invalid, j.answers[stage].invalid + ' · 可先保存已完成的版本，再放弃断点');
      return j.answers[stage];
    }
    const name = labels[stage],
      step = stage === 'compose' ? 0 : stage === 'revise' ? 2 : 3;
    stepper(
      j,
      step,
      'Codex 正在' + name,
      stage === 'compose'
        ? '检查每份素材，编排画面、文字和动效。'
        : '已从实际 MP4 回读 ' +
            data.scan.count +
            ' 帧。发送 ' +
            data.scan.frames.length +
            ' 格画面和音轨检测数据。',
    );
    if (data.full) {
      const z = Watch.describe(data.full);
      stepper(
        j,
        step,
        'Codex 正在' + name,
        z.frames +
          ' 帧 · ' +
          (z.photos ? z.photos + ' 张照片 · ' : '') +
          z.tracks +
          ' 条音轨 · ' +
          clock(z.audio) +
          '声音',
      );
    }
    const packet = { ...j.req, run: j.id, stage, depth: j.depth, ...data };
    const requestedAt = stamp4();
    const r = await api('/autoedit', packet, signal);
    stop(signal);
    const endedAt = stamp4();
    root.dispatchEvent(new CustomEvent('directorreceipt', { detail: r }));
    const mark = {
      stage,
      model: r.model,
      effort: r.effort,
      method: r.method,
      usage: r.usage,
      ms: r.ms,
      requestedAt,
      endedAt,
      sheets: r.sheets,
      bytes: r.bytes,
    };
    if (r.coverage)
      Object.assign(mark, {
        coverage: r.coverage,
        transport: r.transport,
        receipt: r.receipt,
        counts: r.counts,
      });
    j.answers[stage] = r;
    j.calls.push(mark);
    if (r.usage) pageUsage.push({ usage: r.usage, ms: r.ms, via: name });
    if (r.invalid) throw Error(name + '未通过校验 · ' + r.invalid);
    return r;
  }
  async function produce(j, v, index, signal) {
    const label = version(index),
      d = assemble(j.base, v.plan);
    stop(signal);
    if (!v.file) {
      const t = ms(),
        began = stamp4();
      stepper(j, index ? 2 : 1, '正在导出' + label, '本机合成 · 1080 × 1920 · 30 fps', 0);
      checkFX(d);
      const progress = (f, n, note, cv) => {
        if (cv) {
          const g = $('vLive').getContext('2d');
          g.drawImage(cv, 0, 0, 216, 384);
          $('vLive').hidden = false;
          $('vPlaceholder').hidden = true;
        }
        $('vPercent').value = f / n;
        txt('vExtra', note + ' · ' + f + ' / ' + n + ' 帧');
      };
      let enc;
      try {
        enc = await Film.exportMP4(d, progress, () => signal.aborted);
      } catch (e) {
        stop(signal);
        if (!/编码|encoder|hardware|codec|avc1/i.test(e.message)) throw e;
        enc = await Film.exportMP4(d, progress, () => signal.aborted, 'sw');
      }
      stop(signal);
      v.file = enc.file;
      v.render = {
        began,
        ready: stamp4(),
        ms: ms() - t,
        encodeMs: enc.ms,
        bytes: v.file.size,
        frames: enc.frames,
        mode: enc.preset,
      };
      root.dispatchEvent(new CustomEvent('editionready', { detail: { index, render: v.render } }));
    }
    if (!v.scan) {
      stepper(j, index ? 3 : 2, '正在回读' + label + ' MP4', '解码音视频并核对时间戳', 0);
      const x = await PrintCheck.extract(
        v.file,
        d,
        j.versions[index - 1]?.review?.watch,
        signal,
        (f, n) => {
          $('vPercent').value = f / n;
          txt('vExtra', '从导出文件解码 ' + f + ' / ' + n + ' 帧');
        },
      );
      stop(signal);
      Object.assign(v, x);
    }
    if (j.watch && !v.full) {
      stepper(j, index ? 3 : 2, '逐帧核对' + label, '正在读取本次导出的画面与声音，并核对文件指纹。');
      v.full = await Watch.bake(v.file, j.req.seconds, v.scan, signal);
      stop(signal);
    }
  }
  function remember(j) {
    store.set(
      j.id,
      j.versions.map((x) => ({ file: x.file, hash: x.scan.hash, sheets: x.sheets })),
    );
    if (store.size > 3) store.delete(store.keys().next().value);
  }
  async function run(ctx) {
    const { signal, req, settings, cached, list, score, attached, straight, log } = ctx;
    const key = JSON.stringify([list.map(Bank.key), req, settings, score && Bank.key(score), straight]);
    if (pending && pending.key !== key) forget();
    if (!pending)
      pending = {
        key,
        req,
        watch: settings.mode === 'full',
        depth: settings.depth,
        id: crypto.randomUUID(),
        started: stamp4(),
        calls: [],
        answers: {},
        versions: [],
        elapsedMs: 0,
      };
    const j = pending;
    if (j.done) return makeDoc(j, j.versions.length - 1);
    const tick = ms();
    let settled = false;
    $('vCheckpoint').hidden = true;
    $('vLive').hidden = true;
    $('vPlaceholder').hidden = false;
    $('vLeft').scrollTop = $('vMain').scrollTop = 0;
    const timer = setInterval(
      () =>
        log(
          j.label + ' · ' + clock(j.elapsedMs + ms() - tick) + ' · ' + format(total(j.calls)) + ' tokens',
        ),
      400,
    );
    try {
      if (!j.base) {
        const z = await call(
          j,
          'compose',
          {
            music: !!score,
            straight,
            ...(j.watch ? { full: cached.full } : { sheets: cached.sheets }),
            ...(settings.hints ? { hints: settings.hints } : {}),
          },
          signal,
        );
        ok(!z.invalid, z.invalid);
        const plan = AutoSpec.check(z.plan, req);
        j.base = Reel.make(
          list,
          req,
          { ...z, proposal: AutoSpec.proposal(plan, req), useOriginal: straight },
          cached,
          score,
        );
        if (j.watch) Object.assign(j.base.reel, { watch: cached.stats, fullMs: cached.packMs });
        if (attached)
          Object.assign(j.base.reel, {
            analyzed: attached.entries.length,
            indicesMs: attached.ms,
            audioShared: !!settings.hints,
            beats: attached.music?.hearing?.beats || [],
          });
        j.versions.push({ plan });
      }
      for (let i = 0; i <= 2; i++) {
        stop(signal);
        const v = j.versions[i];
        if (v.review) {
          if (v.review.verdict === 'revise') continue;
          break;
        }
        await produce(j, v, i, signal);
        const stage = ['revise', 'verify', 'final'][i];
        const r = await call(
          j,
          stage,
          {
            plan: v.plan,
            scan: v.scan,
            sheets: v.sheets,
            ...(v.full ? { full: v.full } : {}),
            ...(i ? { previous: j.versions[i - 1].review } : {}),
          },
          signal,
        );
        ok(!r.invalid, r.invalid);
        const review = AutoSpec.assess(r.review, req.seconds * 30);
        if (review.verdict === 'revise') {
          ok(i < 2 && r.plan, '超出自动返工上限');
          const fixed = AutoSpec.check(r.plan, req);
          ok(JSON.stringify(fixed) !== JSON.stringify(v.plan), '没有实际返工');
          j.versions.push({ plan: fixed });
        }
        Object.assign(v, { review, delta: r.delta || [], added: r.added || {} });
        if (review.verdict !== 'revise') break;
      }
      const last = j.versions.at(-1);
      ok(last.review && last.file && last.scan, '缺少导出的复核记录');
      if (
        last.review.verdict === 'approve' &&
        (last.scan.blackCount > 2 ||
          last.scan.audio.clipped > 100 ||
          last.scan.audio.seconds < req.seconds - 0.08 ||
          (score && last.scan.audio.bodyDb < -60))
      )
        last.review = {
          ...last.review,
          verdict: 'hold',
          finding: '机器检测需复查。' + last.scan.warnings.join('，') + '。' + last.review.finding,
        };
      stop(signal);
      j.elapsedMs += ms() - tick;
      settled = true;
      const result = makeDoc(j, j.versions.length - 1);
      j.done = true;
      remember(j);
      return result;
    } finally {
      if (!settled) j.elapsedMs += ms() - tick;
      clearInterval(timer);
      $('vWork').hidden = true;
      $('vBoardView').hidden = false;
      if (!j.done) resumeHint();
    }
  }
  function detach() {
    const m = $('proofVideo');
    if (m) {
      m.pause();
      m.removeAttribute('src');
      m.load();
    }
    if (movieURL) URL.revokeObjectURL(movieURL);
    movieURL = null;
  }
  function titleState(d) {
    const t = d.reel?.director;
    return !t
      ? ''
      : t.status === 'approve'
        ? '复核通过'
        : t.status === 'revise'
          ? '返工前版本'
          : '仍需确认';
  }
  function originalMix(d) {
    const o = d.reel.director;
    if (o.mix) return o.mix;
    const bed = C.get(d, 'bed');
    return bed ? (bed.adapt ? 'fit' : 'straight') : 'off';
  }
  function restore(d, i) {
    const r = d.reel,
      o = r.director;
    const list = r.mapping.map((m) => C.media(d, m.key));
    ok(
      list.every((m) => m && m.kind !== 'audio'),
      '原素材已移除，请打开保存的原工程',
    );
    const mix = originalMix(d),
      score =
        mix === 'off'
          ? null
          : d.lib.find((a) => a.id === C.get(d, 'bed')?.src) || d.lib.find((a) => a.kind === 'audio');
    ok(mix === 'off' || score, '原配乐已移除，请打开保存的原工程');
    const old = Reel.make(
      C.cp(list),
      r.input,
      {
        proposal: AutoSpec.proposal(o.versions[0].plan, r.input),
        useOriginal: mix === 'straight',
        model: r.model,
        effort: r.effort,
        usage: r.usage,
        ms: r.modelMs,
      },
      { sampleMs: r.sampleMs, num: r.count, videoChecked: r.checked, reused: r.reused, openMs: r.openMs },
      C.cp(score),
    );
    old.reel = C.cp(r);
    const x = assemble(old, o.versions[i].plan);
    x.reel.director = { ...C.cp(o), chosen: i, status: o.versions[i].review.verdict };
    x.reel.exportMs = o.versions[i].render.ms;
    return x;
  }
  function proofAssets(o) {
    if (store.has(o.id)) return store.get(o.id);
    return null;
  }
  function renderLog(d, archive) {
    detach();
    const box = $('vRenders'),
      r = d.reel,
      o = r.director;
    box.innerHTML = '';
    box.hidden = !o;
    if (!o) return;
    const label = titleState(d),
      chosen = o.versions[o.chosen],
      cost = o.usage,
      live = proofAssets(o);
    const known = (i) => live && live[i]?.hash === o.versions[i].scan.hash;
    txt('sightTitle', archive ? '导演与审片记录' : '自主导演 · ' + label);
    txt('vIntro', archive ? '回看制作时的记录，后续手动修改不计入复核' : '保留每版工程，原时间线未改动');
    const row = (c, i) =>
      '<p class="callRow"><span>' +
      (i + 1) +
      '　' +
      esc(labels[c.stage]) +
      '</span><span>' +
      clock(c.ms) +
      '　' +
      format(c.usage) +
      '</span></p>';
    $('vResult').innerHTML =
      '<div class="vKicker">' +
      esc(r.input.credit) +
      '　/　' +
      esc(version(o.chosen)) +
      '</div><h2>' +
      esc(chosen.plan.title) +
      '</h2><p>' +
      esc(chosen.plan.summary) +
      '</p><h3>最初的画面设想</h3><p>' +
      esc(chosen.plan.intent) +
      '</p><h3>本版实际落轨</h3><p>' +
      esc(
        chosen.plan.cuts.filter((c) => c.join !== 'cut').length
          ? chosen.plan.cuts.filter((c) => c.join !== 'cut').length + ' 处转场，其余直切'
          : '镜头间均为直切',
      ) +
      ' · ' +
      chosen.plan.effects.length +
      ' 层动效。' +
      (originalMix(d) !== 'off'
        ? '配乐实际淡出 ' +
          C.sec(
            chosen.plan.soundDesign?.fadeFrames ??
              (originalMix(d) === 'straight'
                ? Math.min(r.input.seconds * 30, 22)
                : Math.min(34, Math.round(r.input.seconds * 30 * 0.13))),
          ) +
          ' 秒。'
        : '') +
      '</p>' +
      '<div class="vDetails"><h3>整次导演用量 · 含返工</h3><strong>' +
      format(cost) +
      ' tokens</strong>' +
      o.calls.map(row).join('') +
      '<p>输入 ' +
      countFmt(cost.input) +
      '，含缓存 ' +
      countFmt(cost.cached) +
      '<br>输出 ' +
      countFmt(cost.output) +
      ' · 未缓存输入加输出 ' +
      countFmt(cost.input - cost.cached + cost.output) +
      '</p><p>从发送到复核 ' +
      clock(o.elapsedMs) +
      '，另计导入与本机取样。回看不调用模型。</p></div>' +
      '<h3>取舍</h3><p>' +
      esc(chosen.plan.omitted) +
      '</p><details><summary>原始剪辑要求</summary><p>' +
      esc(r.input.brief) +
      '</p></details>';
    if (o.calls[0].coverage) {
      const c = o.calls[0].coverage;
      $('vResult').insertAdjacentHTML(
        'afterbegin',
        '<div class="wStats"><b>全片视听</b>　' +
          Number(c.frames) +
          ' 帧　' +
          Number(c.photos) +
          ' 图<br>含配乐共 ' +
          Number(c.sounds) +
          ' 段声音 · ' +
          (Number(c.msAudio) / 1000).toFixed(2) +
          ' 秒</div>',
      );
    }
    const buttons = o.versions
      .map(
        (v, i) =>
          '<button data-iteration="' +
          i +
          '" aria-pressed="' +
          (o.chosen === i) +
          '">' +
          version(i) +
          '</button>',
      )
      .join('');
    box.innerHTML =
      '<div class="dHeading"><div class="dChoice">' +
      buttons +
      '</div><span class="dState" data-pass="' +
      (o.status === 'approve') +
      '">' +
      esc(label) +
      '</span></div><div class="dPane"><video id="proofVideo" playsinline preload="auto" controls hidden></video><div id="vVerdict"></div></div><div class="dActions"><button class="solid" id="getRender">保存 MP4</button><button class="line" id="getEdition">保存该版工程</button><button class="line" id="openEdition">打开副本</button></div><div class="quiet" id="respNote"></div>';
    function paint(i) {
      const previousTime = $('proofVideo')?.currentTime || 0;
      detach();
      const v = o.versions[i],
        rv = v.review,
        scan = v.scan,
        has = known(i);
      const movie = $('proofVideo');
      movie.hidden = !has;
      if (has) {
        movieURL = URL.createObjectURL(live[i].file);
        movie.src = movieURL;
        if (previousTime > 0 && previousTime < scan.duration - 0.01) movie.currentTime = previousTime;
      }
      each('[data-iteration]', (p) => attr(p, 'aria-pressed', +p.dataset.iteration === i));
      const a = scan.audio;
      const state = box.querySelector('.dState');
      state.dataset.pass = rv.verdict === 'approve';
      state.textContent =
        rv.verdict === 'approve' ? '复核通过' : rv.verdict === 'revise' ? '已提出返工' : '仍需确认';
      const saveBtn = $('getRender');
      saveBtn.hidden = !has;
      if (i !== o.chosen)
        txt(
          'respNote',
          '当前预览为' +
            version(i) +
            '。下方镜头表和「编辑」按' +
            version(o.chosen) +
            '展示，打开副本可单独编辑此版。',
        );
      else
        txt(
          'respNote',
          has
            ? '正在查看本机导出的原始 MP4，可直接保存。'
            : '这里保留导出时的记录。打开副本可在时间线播放或重新导出。',
        );
      $('vVerdict').innerHTML =
        '<b>' +
        esc(version(i)) +
        '　·　' +
        v.plan.cuts.length +
        ' 镜 / ' +
        v.plan.captions.length +
        ' 条字幕 / ' +
        v.plan.effects.length +
        ' 层动效</b>' +
        '<p>' +
        esc(rv.finding) +
        '</p><p><b>' +
        (rv.verdict === 'revise' ? '改动　' : '复核　') +
        '</b>' +
        esc(rv.changes) +
        '</p><p class="dMeasure">编码 ' +
        clock(v.render.encodeMs) +
        ' · 解码 ' +
        Number(scan.count) +
        ' 帧 · ' +
        (scan.full
          ? '发出 ' +
            Number(scan.full.count) +
            ' 帧和 ' +
            (Number(scan.full.audioMs) / 1000).toFixed(2) +
            ' 秒声音'
          : 'Codex 看 ' + scan.frames.length + ' 格') +
        '</p>' +
        '<details><summary>画面依据和音轨检测</summary><p>' +
        esc(rv.keep) +
        '</p><p>' +
        (scan.full ? '额外放大的帧号' : '审片帧号') +
        '　' +
        esc(scan.frames.join(' · ')) +
        '</p><p>音频峰值 ' +
        Number(a.peakDb) +
        ' dBFS　末尾 50 ms 均方根 ' +
        Number(a.last50msDb) +
        ' dBFS。' +
        (scan.full ? '本轮发送逐帧图及实际音轨。' : '模型收到电平数据，未直接听音。') +
        '</p><p>' +
        esc(scan.warnings.join('。')) +
        '</p>' +
        (has
          ? '<div class="dChoice">' +
            live[i].sheets
              .map((s, k) => '<button data-review-sheet="' + k + '">样图 ' + (k + 1) + '</button>')
              .join('') +
            '</div>'
          : '') +
        '<p>MP4 SHA-256　' +
        esc(scan.hash) +
        '</p></details>';
      Watch.compare(v, movie, has);
      if (has) {
        const points = (rv.watch.length ? rv.watch : o.versions[Math.max(0, i - 1)].review.watch).filter(
          (x, k, arr) => !k || x - arr[k - 1] > 14,
        );
        if (points.length) {
          const group = document.createElement('div');
          group.className = 'dTime';
          for (const f of points.slice(0, 6)) {
            const b = document.createElement('button');
            b.dataset.recheck = f;
            b.textContent = (f / 30).toFixed(2) + 's';
            b.onclick = () => {
              movie.pause();
              movie.currentTime = (f + 0.1) / 30;
            };
            group.append(b);
          }
          $('vVerdict').querySelector('details').before(group);
        }
      }
      each(
        '[data-review-sheet]',
        (el) =>
          (el.onclick = () => {
            $('vBig').src = live[i].sheets[+el.dataset.reviewSheet];
            $('sheetZoom').showModal();
            $('sheetZoom').scrollTop = 0;
          }),
      );
      const name = safeName(
        (r.input.credit && !v.plan.title.startsWith(r.input.credit) ? r.input.credit + '-' : '') +
          v.plan.title +
          '-' +
          version(i),
      );
      saveBtn.onclick = safe(() => {
        if (has) download(live[i].file, name + '.mp4');
      });
      $('getEdition').onclick = safe(() => {
        const restored = restore(d, i);
        download(
          new Blob([JSON.stringify(Bank.packageDoc(restored, history(restored)))], {
            type: 'application/json',
          }),
          name + '.cutrift.json',
        );
      });
      $('openEdition').onclick = safe(async () => {
        const z = restore(d, i);
        $('vision').close();
        await openWork(nextId(), z, history(z), true);
        W.label = version(i) + ' · ' + z.reel.proposal.title;
      });
    }
    each('[data-iteration]', (p) => (p.onclick = () => paint(+p.dataset.iteration)));
    paint(o.chosen);
    Watch.showSource(d);
  }
  return {
    run,
    file: (id, i) => store.get(id)?.[i]?.file,
    forget,
    assemble,
    history,
    renderLog,
    titleState,
    resumeHint,
    detach,
    restore,
    finished: () => !!pending?.done,
    checkpoint: () => !!(pending && !pending.done),
  };
})();
