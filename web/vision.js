'use strict';
const Vision = (() => {
  const fresh = {
    story:
      '剪一条能让人记住最后一幕的预告。寻找画面里的线索，开场留下问题，选出有变化的动作，让末镜呼应开头。',
    mood: '用八秒表现空间或情绪的变化。保留最有力量的瞬间，少用文字，让结尾多停一拍。',
  };
  let owner = null,
    plus = null,
    indexKey = '',
    sendPack = null;
  const directing = () => $('vDirector').checked;
  const full = () => directing() && $('vFull').checked;
  const options = () => ({
    ...(full() ? { mode: 'full' } : {}),
    depth: $('vDeep').checked ? 'high' : 'low',
    ...(!full() && $('vIndex').checked && $('vHints').checked && plus
      ? { hints: Shelf.summary(plus, +$('vSeconds').value) }
      : {}),
  });
  function info() {
    const indexed = $('vIndex').checked,
      ok = plus && indexKey === keyOf(keys()) && indexed;
    $('vHintsRow').hidden = !indexed || full();
    $('vFullRow').hidden = !directing();
    $('vDirector').disabled = screen !== 0;
    $('vFull').disabled = screen !== 0 || !sessionCode;
    if (!sessionCode) txt('vFullHelp', '本机服务版可用 · 离线文件可预览抽帧');
    $('vSteps').children[1].textContent = full() ? '2　核对声画' : '2　看看样图';
    for (const id of ['vPlain', 'vSeconds', 'vStory', 'vMood']) $(id).disabled = screen !== 0 && full();
    $('vIndex').disabled = screen !== 0 || !sessionCode;
    $('vSound').disabled = !$('vMusic').checked || screen !== 0;
    $('vMusic').disabled = screen !== 0 && (!!indexed || full());
    txt(
      'vIndexStatus',
      ok
        ? '本机 ' +
            plus.entries.length +
            ' 份 · 复用 ' +
            plus.old +
            ' 份 · ' +
            (plus.music?.hearing?.bpm ? plus.music.hearing.bpm + ' BPM · ' : '') +
            (plus.ms / 1000).toFixed(1) +
            ' 秒' +
            (plus.warnings ? ' · ' + plus.warnings + ' 份声音待核' : '')
        : indexed
          ? '保留本机副本，可从素材索引移除。'
          : '',
    );
    if (full() && screen < 2) {
      txt(
        'vPrivacy',
        screen === 0
          ? '先在本机按原帧率解码。上限 1800 帧、95 秒声音。发送前可试听，原片声音只参与判断。'
          : '当前 ChatGPT 账号将收到所有逐帧缩图、所选照片、全段原声' +
              ($('vMusic').checked ? '和配乐' : '') +
              '，可能包含可辨认人声。导出后自动发实际成片的逐帧图、音轨和剪辑数据。最多 4 次调用，比抽帧消耗更多。文件名、路径、历史转写不发送。',
      );
      return;
    }
    if (screen === 1)
      txt(
        'vPrivacy',
        '使用当前 ChatGPT 的 Codex 额度。发送看样图、时间码、署名与要求' +
          (options().hints ? '，以及下方可查的转写、节拍和已有画面摘要' : '') +
          '。不发送整段视频、音轨、原文件名或路径。' +
          (directing()
            ? ' 同意后，后续将自动发成片样帧、剪辑参数和音频检测数据。通常 3 次，最多 4 次 Codex 调用。'
            : ''),
      );
  }
  async function prepareIndex(list, signal) {
    if (!$('vIndex').checked) {
      plus = null;
      indexKey = '';
      return;
    }
    plus = await Shelf.index(list, $('vCredit').value, $('vMusic').checked, signal, log);
    indexKey = keyOf(list);
    info();
  }
  let pool = [],
    picked = new Set(),
    source = '',
    screen = 0,
    task = null,
    cached = null,
    cacheKey = '',
    position = 0,
    packet = null,
    archive = false,
    peeks = [],
    snapshot = null,
    lock = 0,
    started = 0;
  const dlg = () => $('vision'),
    keys = () => pool.filter((m) => picked.has(m.id)),
    keyOf = (list) => JSON.stringify(list.map((m) => Bank.key(m))),
    duration = (t) => (t * 0.001).toFixed(1) + ' 秒';
  const log = (note, err = false) => {
    txt('vStatus', note);
    $('vStatus').classList.toggle('warning', err);
  };
  const handle =
    (fn) =>
    async (...args) => {
      try {
        await fn(...args);
      } catch (e) {
        log(e.message || '未能完成这个动作', true);
      }
    };
  const bind = (id, fn) => ($(id).onclick = handle(fn));
  function step(n) {
    if (n !== 1) Watch.stop();
    if (n !== 2) Direct.detach();
    screen = n;
    info();
    dlg().dataset.step = n;
    ['vSourceView', 'vBoardView', 'vPlanView'].forEach((id, i) => ($(id).hidden = n !== i));
    $('vSettings').hidden = n === 2;
    $('vResult').hidden = n !== 2;
    $('vBack').hidden = n !== 2 || archive;
    $('vDetails').hidden = n !== 1;
    $('vDetails').open = false;
    $('vLeft').scrollTop = $('vRail').scrollTop = $('vMain').scrollTop = 0;
    each('#vSteps span', (b, j) => b.classList.toggle('on', n === j));
    txt('sightTitle', n === 2 ? (archive ? '选镜记录' : 'Codex 选镜方案') : '看图选镜');
    txt(
      'vIntro',
      n === 0
        ? '挑一批原片，剪成独立的多轨工程'
        : n === 1
          ? '这些是本次将发给 Codex 的画面'
          : archive
            ? '原始方案保留，点片段跳回当前时间线'
            : '先核对切点，原工程保持不变',
    );
    if (n < 2 && !full())
      $('vPrivacy').innerHTML =
        n === 0
          ? '<b>先在本机选取清晰帧</b><br>按时间段筛选。最多 90 格，长片可能漏掉短动作。点发送前，素材都在本机。'
          : '<b>会使用当前 ChatGPT 的 Codex 额度</b><br>只发送左侧看样图、时间码、编号、比例、时长、署名与要求。请留意画面中可见的人脸和文字。原文件、文件名、声音及本机路径不发送。';
    refresh();
  }
  function refresh() {
    if (task) return;
    info();
    const b = $('vAction');
    b.hidden = false;
    b.disabled = false;
    if (screen < 2) {
      txt('sightTitle', directing() ? '自主导演' : '看图选镜');
      txt(
        'vIntro',
        directing()
          ? screen
            ? '核对本轮素材，确认后自动剪辑并复核'
            : '从原片到可编辑成片，最多返工两次'
          : screen
            ? '这些是本次将发给 Codex 的画面'
            : '挑一批原片，剪成独立的多轨工程',
      );
      $('vSteps').lastElementChild.textContent = directing() ? '3　看成片' : '3　看剪法';
      if (directing()) Direct.resumeHint();
      else $('vCheckpoint').hidden = true;
    }
    if (screen === 0) {
      const list = keys(),
        n = list.length,
        v = list.filter((m) => m.kind === 'video');
      let counter = 0;
      each(
        '#vGrid .vItem',
        (b) =>
          (b.querySelector('b').textContent =
            b.getAttribute('aria-pressed') === 'true' ? 'S' + pad(++counter) : '—'),
      );
      const key = keyOf(list),
        reuse = cached && cacheKey === key;
      b.textContent = full()
        ? reuse && cached.full && cached.profile === Watch.key()
          ? '复用本机声画'
          : '准备全片视听'
        : reuse && !cached.full
          ? '复用看样图'
          : '在本机抽帧';
      b.disabled = !n;
      $('vSelect').disabled = !pool.length;
      txt('vSelect', n === pool.length ? '全不选' : '全选');
      log(
        '已选 ' +
          n +
          ' 份　·　视频 ' +
          v.length +
          ' 段 / ' +
          (v.reduce((s, m) => s + m.frames, 0) / 30).toFixed(2) +
          ' 秒　·　照片 ' +
          (n - v.length) +
          ' 张',
      );
    } else if (screen === 1) {
      b.textContent = connected
        ? '发送 ' + cached.sheets.length + ' 张看样图选镜'
        : '请用本机应用连接 Codex';
      b.disabled = !connected;
      log(
        connected
          ? '预计发出 ' + (cached.bytes / 1e6).toFixed(2) + ' MB 的缩略图 · 生成方案后再采用'
          : networkWhy,
        !connected,
      );
      if (connected && directing()) {
        b.textContent = Direct.checkpoint() ? '从断点继续' : '发给 Codex 全程剪辑';
        if (full() && !Direct.checkpoint()) {
          b.textContent = '发送声画并剪辑';
          log('首轮 ' + (cached.bytes / 1e6).toFixed(1) + ' MB · 原声仅分析 · 后续自动复核');
        } else
          log(
            Direct.checkpoint()
              ? '保留已完成回执。更换素材或要求会新开任务。'
              : '自动审片与精修 · 最多调用 4 次 · 保留初剪和修订版',
          );
      }
      previewData();
    } else if (packet) {
      const d = packet,
        r = d.reel;
      b.textContent = archive ? '返回时间线' : '打开为新工程';
      b.disabled = !r.proposal.cuts.length && !archive;
      if (r.director) {
        txt('sightTitle', archive ? '导演与审片记录' : '自主导演 · ' + Direct.titleState(d));
        txt(
          'vIntro',
          archive ? '回看制作时的记录，后续手动修改不计入复核' : '保留每版工程，原时间线未改动',
        );
        b.textContent = archive
          ? '返回时间线'
          : '编辑' + (r.director.status === 'approve' ? '复核版' : '当前版');
        log(
          archive
            ? '回看不消耗额度 · 手动改动需重新导出。'
            : Direct.titleState(d) + ' · 可分别保存 MP4 和工程。',
          !archive && r.director.status !== 'approve',
        );
        return;
      }
      log(
        archive
          ? '这是初剪记录。后续轨道更改不会覆盖这份记录。'
          : '新建独立版本 · 画面、文字、声音均可继续编辑',
      );
    }
  }
  function lockTask(message, canStop = true) {
    task = new AbortController();
    $('vMain').inert = true;
    $('vAction').hidden = $('vBack').hidden = true;
    $('vClose').disabled = true;
    $('vPercent').hidden = false;
    $('vPercent').removeAttribute('value');
    $('vCancel').hidden = !canStop;
    started = performance.now();
    dlg().dataset.running = 'yes';
    log(message);
    return task.signal;
  }
  function unlock() {
    clearInterval(lock);
    $('vMain').inert = false;
    $('vClose').disabled = false;
    $('vPercent').hidden = $('vCancel').hidden = true;
    dlg().dataset.running = 'no';
    task = null;
    step(screen);
  }
  async function job(message, fn, canStop = true) {
    if (task) return;
    let error;
    const signal = lockTask(message, canStop);
    try {
      await fn(signal);
    } catch (e) {
      error = signal.aborted ? '本次已停止，原工程不变。已发出的请求可能计入用量。' : e.message;
    } finally {
      unlock();
      if (error && screen === 1 && full() && cached.full && !$('wSrc')) Watch.board(cached);
      if (error) log(error, true);
    }
  }
  function grid() {
    const d = { lib: pool };
    txt('vSourceName', source);
    $('vGrid').innerHTML = pool
      .map((m, i) => {
        const e = Bank.item(d, m.id);
        return (
          '<button class="vItem" data-asset="' +
          i +
          '" aria-pressed="' +
          picked.has(m.id) +
          '" title="' +
          esc(m.name) +
          '"><img src="' +
          e.thumb +
          '" alt=""><b>' +
          pad(i + 1) +
          '</b><span>' +
          esc(m.name) +
          '</span><em>' +
          (m.kind === 'video' ? (m.frames / 30).toFixed(2) + 's' : '照片') +
          '</em><i>✓</i></button>'
        );
      })
      .join('');
    each(
      '[data-asset]',
      (b) =>
        (b.onclick = () => {
          const m = pool[+b.dataset.asset];
          if (picked.has(m.id)) picked.delete(m.id);
          else picked.add(m.id);
          attr(b, 'aria-pressed', picked.has(m.id));
          refresh();
        }),
    );
    refresh();
  }
  function preset(mode) {
    $('vBrief').value = fresh[mode];
    $('vSeconds').value = mode === 'mood' ? 8 : 15;
    previewData();
  }
  function replacePool(list, label, credit, example = false) {
    Sight.ok(list.length > 0, '当前没有可看的原片，请选本机素材');
    if (pool.length && keyOf(list) !== keyOf(pool)) {
      cached = null;
      cacheKey = '';
      plus = null;
      indexKey = '';
      $('vHints').checked = false;
    }
    pool = list;
    picked = new Set(pool.map((m) => m.id));
    source = label;
    owner = W;
    const keep = Object.values(data)
      .flatMap((e) => [
        e.doc,
        e.original,
        e.pending?.doc,
        ...e.past.map((t) => t.doc),
        ...e.future.map((t) => t.doc),
      ])
      .filter(Boolean);
    Bank.sweep([...keep, { lib: pool }]);
    $('vCredit').value = credit || '';
    if (example && (!$('vBrief').value.trim() || Object.values(fresh).includes($('vBrief').value)))
      preset('story');
    if (!example && Object.values(fresh).includes($('vBrief').value)) $('vBrief').value = '';
    step(0);
    grid();
  }
  async function demo() {
    await job(
      '读取示例镜头…',
      async () => {
        const list = [];
        for (let m of embedded.rush) list.push(await Bank.add(m));
        replacePool(list, '越过昼线 · 示例镜头', '', true);
      },
      false,
    );
  }
  function library() {
    const list = obj().lib.filter((m) => m.kind !== 'audio' && !m.ref?.startsWith('M'));
    replacePool(list, '当前工程 · 素材库', obj().p.store);
  }
  async function local(files) {
    if (!files.length) return;
    await job('在本机读取素材…', async (signal) => {
      Sight.ok(files.length <= Sight.cap.assets, '一次可选 24 份素材');
      Sight.ok(
        files.reduce((s, f) => s + f.size, 0) <= 320 * 1024 * 1024,
        '本次导入上限为 320 MB，请分批选择',
      );
      let list = [];
      for (let f of files) {
        if (signal.aborted) throw Error('已停止');
        log('读取第 ' + (list.length + 1) + ' / ' + files.length + ' 份素材');
        const m = await Bank.upload(f);
        Sight.ok(m.kind !== 'audio', '请选择视频或照片');
        list.push(m);
      }
      if (signal.aborted) throw Error('已停止');
      replacePool(list, '本机导入 · ' + list.length + ' 份', '');
    });
  }
  function values() {
    return {
      brief: $('vBrief').value.trim(),
      credit: $('vCredit').value.trim(),
      seconds: +$('vSeconds').value,
      media: cached?.media,
    };
  }
  function previewData() {
    info();
    if (screen === 1 && cached)
      txt(
        'vData',
        JSON.stringify(
          {
            ...values(),
            ...options(),
            ...(full() && cached.stats ? { coverage: cached.stats, prepareMs: cached.sampleMs } : {}),
          },
          null,
          2,
        ),
      );
  }
  function page(j) {
    position = j;
    $('vBoard').src = cached.sheets[j];
    each('#vTabs button', (e, i) => attr(e, 'aria-pressed', j === i));
  }
  function board() {
    step(1);
    if (full() && cached.full) {
      Watch.board(cached);
      return;
    }
    Watch.stop();
    $('vZoom').hidden = false;
    txt('vAmount', cached.num + ' 格 · ' + cached.sheets.length + ' 张看样图');
    $('vTabs').innerHTML = cached.sheets.map((x, j) => '<button>第 ' + (j + 1) + ' 张</button>').join('');
    each('#vTabs button', (b, j) => (b.onclick = () => page(j)));
    page(0);
    txt(
      'vProof',
      '点图放大。S 编号对应选中的文件，数字为片内秒数。已检查 ' +
        cached.videoChecked +
        ' 个视频位置和 ' +
        cached.media.filter((m) => !m.ms).length +
        ' 张照片。首次抽样用时 ' +
        duration(cached.sampleMs) +
        '。',
    );
  }
  async function sample() {
    const list = keys(),
      key = keyOf(list);
    Contact.sizes(list);
    const raw = list
      .filter((m) => !m.ref)
      .reduce((s, a) => s + Bank.item({ lib: list }, a.id).data.length, 0);
    Sight.ok(raw < 449000000, '勾选的原片总量超过工程限制，请减少素材');
    if (full()) {
      if (!sessionCode)
        throw Error('离线文件支持看图选镜预览。全片视听需要本机版，运行 cutrift 后再打开。');
      const keep = cached && cacheKey === key && cached.full && cached.profile === Watch.key();
      await job('本机读取完整声画…', async (signal) => {
        if (keep) {
          cached.reused = true;
          cached.openMs = 0;
        } else {
          cached = await Watch.prepare(list, signal, log);
          cacheKey = key;
        }
        await prepareIndex(list, signal);
        board();
      });
      return;
    }
    if (cached && cacheKey === key && !cached.full) {
      cached.reused = true;
      cached.openMs = 0;
      if ($('vIndex').checked)
        return job('准备本机索引…', async (signal) => {
          await prepareIndex(list, signal);
          board();
        });
      plus = null;
      indexKey = '';
      board();
      return;
    }
    await job('准备抽帧…', async (signal) => {
      cached = await Contact.prepare(
        list,
        (row) => {
          const t = performance.now() - started;
          $('vPercent').value = row.done / row.work;
          log('本机筛选 ' + row.id + '　' + row.done + ' / ' + row.work + '　·　' + duration(t));
        },
        signal,
      );
      cacheKey = key;
      await prepareIndex(list, signal);
      board();
    });
  }
  function result() {
    const d = packet,
      r = d.reel,
      s = r.input,
      plan = r.proposal,
      rows = Sight.allocate(s, plan),
      u = r.usage;
    archive = !!archive;
    step(2);
    dlg().dataset.record = archive ? 'saved' : 'new';
    const frames = rows.reduce((n, x) => n + x.length, 0);
    txt(
      'vCutTitle',
      rows.length +
        ' 镜 · ' +
        (frames / 30).toFixed(1) +
        ' 秒' +
        (frames !== s.seconds * 30 ? '（目标 ' + s.seconds + ' 秒）' : ''),
    );
    $('vCuts').innerHTML = rows
      .map((x, i) => {
        const c = plan.cuts[i],
          m = r.mapping.find((m) => m.id === c.id),
          sample = Contact.closest(peeks, c),
          a = C.get(d, Reel.videoId(i)),
          available = archive && a?.src === m.key;
        const actual = x.still
          ? '照片'
          : (x.begin / 30).toFixed(2) + ' – ' + ((x.begin + x.length) / 30).toFixed(2) + ' s';
        return (
          '<button class="vCut" data-jump="' +
          i +
          '" ' +
          (available ? '' : 'aria-disabled="true"') +
          '><span class="vCutPic">' +
          (sample ? '<img alt="" src="' + sample.thumb + '">' : '已替换') +
          '<em>' +
          esc(c.id) +
          '</em></span><span class="vCutText"><b>' +
          pad(i + 1) +
          '　' +
          esc(m.name) +
          ' <small>' +
          esc(actual) +
          '</small></b><span>' +
          esc(c.why) +
          '</span>' +
          (c.line ? '<q>' + esc(c.line) + '</q>' : '') +
          '</span><span class="vCutTime">' +
          (x.length / 30).toFixed(1) +
          's' +
          (available ? icon('arrow') : '') +
          '</span></button>'
        );
      })
      .join('');
    if (archive)
      each('#vCuts [data-jump]', (b) => {
        if (b.hasAttribute('aria-disabled')) return;
        b.onclick = handle(async () => {
          const i = +b.dataset.jump,
            c = C.get(d, Reel.videoId(i));
          dlg().close();
          select(c.id, true, false);
          await seekTo(mid(c), true, true);
        });
      });
    $('vAll').open = false;
    $('vObservations').innerHTML = r.mapping
      .map(
        (m) =>
          '<p><b>' +
          esc(m.id) +
          ' · ' +
          esc(m.name) +
          '</b> ' +
          esc(plan.notes.find((n) => n.id === m.id)?.seen || '未描述') +
          '</p>',
      )
      .join('');
    $('vResult').innerHTML =
      '<div class="vKicker">' +
      (archive ? '初剪记录' : '本次提案') +
      '　/　' +
      esc(s.credit || '未填署名') +
      '</div><h2>' +
      esc(plan.title) +
      '</h2><p>' +
      esc(plan.summary) +
      '</p><h3>为什么舍弃其他画面</h3><p>' +
      esc(plan.omitted || '没有其他说明') +
      '</p><div class="vDetails"><h3>' +
      (archive ? '历史用量' : '本次用量') +
      '</h3><p>' +
      (r.reused
        ? '复用看样图' + (r.openMs ? ' ' + (r.openMs / 1000).toFixed(2) + ' 秒' : '')
        : '本机抽样 ' + duration(r.sampleMs)) +
      '　·　选镜 ' +
      duration(r.modelMs) +
      '</p><p>候选 ' +
      s.media.length +
      ' 份　·　浏览 ' +
      r.count +
      ' 格' +
      (r.exportMs ? ' · 导出 ' + duration(r.exportMs) : '') +
      '</p>' +
      (u
        ? '<strong>' +
          countFmt(u.input + u.output) +
          ' tokens</strong><p>输入 ' +
          countFmt(u.input) +
          '，其中缓存 ' +
          countFmt(u.cached) +
          '<br>输出 ' +
          countFmt(u.output) +
          '</p>'
        : '<p>未收到用量信息</p>') +
      '</div><details><summary>原始剪辑要求</summary><p>' +
      esc(s.brief) +
      '</p></details>';
    Direct.renderLog(packet, archive);
    snapshot = packet;
    refresh();
  }
  async function send() {
    Sight.ok(connected, '本机 Codex 尚未连接，请通过应用打开');
    const req = Sight.input(values()),
      list = keys();
    Sight.ok(cacheKey === keyOf(list), '素材已变更，请重新抽帧');
    if (full()) Sight.ok(cached.full && cached.profile === Watch.key(), '选择已变更，请返回重新准备。');
    Watch.stop();
    await job(directing() ? '正在启动自主导演…' : '正在让 Codex 看图选镜…', async (signal) => {
      if (directing()) {
        const score = $('vMusic').checked ? await selectedSound() : null;
        sendPack = $('vIndex').checked && plus && indexKey === keyOf(list) ? plus : null;
        const files = list.map((m, i) =>
          sendPack
            ? { ...m, assetDigest: sendPack.entries[i].hash }
            : full()
              ? { ...m, assetDigest: cached.full[i].hash }
              : m,
        );
        const made = await Direct.run({
          req,
          list: files,
          attached: sendPack,
          score,
          cached,
          settings: options(),
          straight: $('vPlain').checked && req.seconds <= 20,
          signal,
          log,
        });
        if (signal.aborted) throw Error('已停止');
        if (sendPack)
          try {
            await Shelf.annotate(made, sendPack.entries, false, signal);
          } catch (e) {
            made.reel.indexWarning = e.message;
          }
        if (signal.aborted) throw Error('已停止');
        $('vBoardView').hidden = true;
        packet = made;
        archive = false;
        peeks = cached.peeks;
        result();
        return;
      }
      lock = setInterval(
        () => log('Codex 正在看图并选择片段 · ' + duration(performance.now() - started)),
        350,
      );
      const settings = options();
      const answer = await api('/vision', { ...req, ...settings, sheets: cached.sheets }, signal);
      if (signal.aborted) throw Error('操作已停止');
      if (answer.usage) pageUsage.push({ usage: answer.usage, ms: answer.ms, via: 'vision' });
      if (answer.invalid) throw Error(answer.invalid + '，请在用量中查看回执。');
      if (!answer.proposal?.cuts?.length) throw Error(answer.proposal?.summary || '画面不足，请补充素材。');
      const score = $('vMusic').checked ? await selectedSound() : null;
      sendPack = $('vIndex').checked && plus && indexKey === keyOf(list) ? plus : null;
      answer.useOriginal = $('vPlain').checked && req.seconds <= 20;
      packet = Reel.make(
        list.map((m, i) => (sendPack ? { ...m, assetDigest: sendPack.entries[i].hash } : m)),
        req,
        answer,
        cached,
        score,
      );
      if (sendPack) {
        const r = packet.reel;
        r.analyzed = sendPack.entries.length;
        r.indicesMs = sendPack.ms;
        r.audioShared = !!settings.hints;
        r.beats = sendPack.music?.hearing?.beats || [];
        try {
          await Shelf.annotate(packet, sendPack.entries, false, signal);
        } catch (e) {
          r.indexWarning = e.message;
        }
      }
      archive = false;
      peeks = cached.peeks;
      result();
    });
  }
  async function adopt() {
    if (archive) {
      dlg().close();
      return;
    }
    const d = packet;
    Sight.ok(d && d.reel && d === snapshot, '提案已过期');
    const attached = sendPack;
    dlg().close();
    await openWork(nextId(), d, Direct.history(d), true);
    if (attached && W.doc === d)
      try {
        await Shelf.annotate(d, attached.entries, true);
      } catch (e) {
        return tip('已打开工程，未写入使用记录 · ' + e.message, true);
      }
    tip(
      '已新建 ' +
        d.reel.proposal.title +
        (d.reel.director
          ? ' · 点击审片记录回看修改，记得保存工程'
          : ' · 点选镜记录可查每一刀，记得保存工程'),
    );
  }
  async function review() {
    if (!obj().reel) return;
    pause();
    if (!dlg().open) dlg().showModal();
    packet = obj();
    $('vDirector').checked = !!packet.reel.director;
    $('vFull').checked = !!packet.reel.director?.calls[0]?.coverage;
    $('vSteps').lastElementChild.textContent = directing() ? '3　看成片' : '3　看剪法';
    archive = true;
    peeks = [];
    result();
    await job(
      '读取原始选镜位置…',
      async () => {
        peeks = await Contact.thumbnails(packet, packet.reel);
        result();
      },
      false,
    );
  }
  async function restart() {
    const r = packet.reel,
      rows = r.mapping.map((m) => C.media(packet, m.key)).filter(Boolean);
    if (!rows.length) throw Error('原片已移出工程，请重新导入');
    if (archive) {
      const same = keyOf(rows) === cacheKey;
      owner = W;
      pool = rows;
      picked = new Set(pool.map((m) => m.id));
      source = '初剪使用的素材';
      $('vCredit').value = r.input.credit;
      $('vBrief').value = r.input.brief;
      $('vSeconds').value = r.input.seconds;
      if (r.director?.mix) $('vPlain').checked = r.director.mix === 'straight';
      $('vMusic').checked = packet.tracks.some((t) => t.type === 'audio' && t.clips.length && !t.muted);
      archive = false;
      if (!same || !!cached?.full !== full() || (full() && cached?.profile !== Watch.key())) {
        cached = null;
        cacheKey = '';
        step(0);
        grid();
        return;
      }
    }
    board();
    $('vBrief').focus();
    $('vBrief').select();
  }
  async function open(auto = false) {
    if (!W || busy || pendingRequest || insidePreview || task) return;
    pause();
    syncSound();
    dlg().showModal();
    $('vDirector').checked = auto === true;
    $('vFull').checked = auto === true && !!sessionCode;
    if (!sessionCode) $('vIndex').checked = false;
    if (auto === true) $('vDeep').checked = true;
    if (auto && owner !== W && obj().reel?.director) {
      const mix = obj().reel.director.mix;
      if (mix) {
        $('vMusic').checked = mix !== 'off';
        $('vPlain').checked = mix === 'straight';
      }
    }
    if (owner === W && pool.length) {
      step(0);
      grid();
    } else if (obj().reel || obj().lib.some((m) => !m.ref && m.kind !== 'audio') || obj().origin === 'B') {
      library();
      $('vBrief').value = obj().reel?.input.brief || '';
      $('vSeconds').value = obj().reel?.input.seconds || 15;
    } else if (obj().origin === 'M' || !obj().lib.length) {
      owner = W;
      pool = [];
      picked.clear();
      cacheKey = '';
      cached = null;
      source = '先选择本机视频或照片';
      $('vBrief').value = '';
      $('vCredit').value = obj().p.store || '';
      step(0);
      grid();
    } else if (obj().lib.every((m) => m.ref)) await demo();
    else library();
  }
  async function fromChat(q, autonomous = false) {
    await open(autonomous);
    if (!dlg().open || task || screen !== 0) return;
    if (
      !obj().reel &&
      obj().lib.some((m) => m.kind !== 'audio' && !m.ref?.startsWith('M')) &&
      source === '越过昼线 · 示例镜头'
    )
      library();
    $('vBrief').value = q;
    const t = q.match(/(?:^|[^0-9.])([0-9]{1,2})\s*(?:秒|s(?:ec)?\b)/i);
    if (t && +t[1] >= 4 && +t[1] <= 30) $('vSeconds').value = +t[1];
    if (/无配乐|不要配乐|不要音乐|静音版/.test(q)) $('vMusic').checked = false;
    else if (/沿用配乐|保留配乐|配乐从头|配乐只用|原速配乐/.test(q)) $('vMusic').checked = true;
    if (/原速截取|配乐.{0,15}(?:从头|原速)|从头.{0,12}秒/.test(q)) $('vPlain').checked = true;
    if (
      /只(?:看|用|送|发)?(?:抽帧|样帧|看样图)|不(?:要|用|必|许)?(?:把|向模型|给模型|给你|再)?(?:听|传|发|上传|发送|分享|分析).{0,6}(?:原声|原始音轨|录音|现场声|音轨|声音|音频)|(?:不要|不用|关闭)全片视听/.test(
        q,
      )
    ) {
      $('vFull').checked = false;
      $('vHints').checked = false;
      step(0);
    }
    refresh();
    log(
      q.length > 600
        ? '选镜指令最多 600 字，原文已保留，请在这里精简。'
        : '已带入你的要求。先核对素材和秒数，暂未发给模型。',
      q.length > 600,
    );
  }
  function fromShelf(list, credit) {
    pause();
    syncSound();
    dlg().showModal();
    $('vIndex').checked = true;
    $('vHints').checked = false;
    replacePool(list, '素材索引 · ' + list.length + ' 份', credit);
  }
  function install() {
    Watch.install();
    dlg().addEventListener('close', () => {
      Direct.detach();
      Watch.stop();
    });
    $('vFull').onchange = () => {
      if (full()) $('vHints').checked = false;
      step(0);
      grid();
    };
    $('vDirector').onchange = () => {
      if (directing()) $('vDeep').checked = true;
      $('vFull').checked = directing() && !!sessionCode;
      step(0);
      grid();
    };
    for (const k of ['vIndex', 'vHints', 'vMusic', 'vDeep', 'vPlain', 'vSound'])
      $(k).onchange = () => {
        if (k === 'vSound') indexKey = '';
        previewData();
      };
    const fns = {
      autoOpen: () => open(true),
      directChat: () => ($('ask').value.trim() ? fromChat($('ask').value.trim(), true) : open(true)),
      visionOpen: () => open(false),
      visionChat: () => ($('ask').value.trim() ? fromChat($('ask').value.trim()) : open()),
      visionLog: review,
      vDemo: demo,
      vHere: library,
      vClose: () => {
        if (!task) dlg().close();
      },
      vCancel: () => {
        if (task) {
          task.abort();
          log('正在停止…');
        }
      },
      vImport: () => {
        $('vFiles').value = '';
        $('vFiles').click();
      },
      vSelect: () => {
        picked = picked.size === pool.length ? new Set() : new Set(pool.map((m) => m.id));
        grid();
      },
      vAction: () => (screen === 0 ? sample() : screen === 1 ? send() : adopt()),
      vChange: () => {
        step(0);
        grid();
      },
      vBack: () => board(),
      vRevise: async () => {
        if (Direct.finished()) Direct.forget();
        if (packet?.reel?.director) $('vDirector').checked = true;
        await restart();
      },
      vZoom: () => {
        $('vBig').src = $('vBoard').src;
        $('sheetZoom').showModal();
        $('sheetZoom').scrollTop = 0;
      },
      vZoomClose: () => $('sheetZoom').close(),
      vBig: () => $('sheetZoom').close(),
      vMood: () => preset('mood'),
      vStory: () => preset('story'),
    };
    for (let [id, fn] of Object.entries(fns)) bind(id, fn);
    dlg().oncancel = (e) => {
      if (task) e.preventDefault();
    };
    $('vFiles').onchange = handle(() => local([...$('vFiles').files]));
    for (let id of ['vBrief', 'vCredit', 'vSeconds']) $(id).oninput = previewData;
  }
  return { install, open, fromShelf, fromChat, review, running: () => !!task };
})();
