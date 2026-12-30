'use strict';
let sessionCode = '',
  connected = false,
  networkWhy = '',
  pendingRequest = null,
  pingId = 0,
  reviewState = null,
  pageUsage = [],
  tickChat = 0;
const isHere = location.protocol === 'http:' && location.hostname === '127.0.0.1';
const countFmt = (n) => Math.max(0, +n || 0).toLocaleString('zh-CN');
function wantsDirector(q) {
  return (
    !!q &&
    !/不(要|用|必)(自动|自主|审片|返工|导演)|只选镜|不传图|不要发图/.test(q) &&
    /(全片视听|全程视听|逐帧(看|检查|审|复)|从头到尾(看|听|审)|连续(观?看|审).{0,8}(原片|视频|素材|片子)|听(懂|听|完|一下|清)?.{0,4}(原始音轨|原声|现场声|视频原音)|自主导演|自动导演|剪完.{0,10}(审片|返工|复核)|自主(选镜|剪辑).{0,45}(字幕|转场|特效)|自己审片|自动(审片|返工)|审片.{0,4}返工)/s.test(
      q,
    )
  );
}
function wantsPictures(q) {
  if (!q || /不用看|不要看|别看|不必看|不要发图|不传图|不用发图/.test(q)) return false;
  return (
    wantsDirector(q) ||
    /(?:看一?下|看看|看懂|看完|看一遍|分析|理解|识别|浏览|扫描|筛选|过一遍|看).{0,9}(?:原片|视频素材|素材库|原始视频|原始素材|素材|这些视频|全部视频|所有视频|这批视频|实拍视频)|(?:挑|找出|选取|挑选|精选|选|寻找).{0,10}(?:最精彩|高光|精彩|精彩镜头|好镜头|素材里|最佳镜头|好看的镜头)|(?:自主|自动|自己|帮我).{0,4}(?:挑镜头|选片|选镜|粗剪|混剪)|(?:原片|素材|照片).{0,12}(?:挑|选|自动剪|剪一条|剪个|剪出)|(?:自动选镜|看图选镜|看图选镜)/.test(
      q,
    )
  );
}
const wantsCreative = (q) =>
  /blender|三维|3d|圈选|圈出|特效|动效|组件库|光环|马赛克|手绘|发光描边/i.test(q);
function sendState() {
  const visual = wantsPictures($('ask').value.trim()) && !pendingRequest && !W?.pending;
  $('send').dataset.mode = visual ? 'vision' : 'edit';
  if (!pendingRequest) {
    const creative = !visual && wantsCreative($('ask').value.trim()) && !W?.pending;
    const next = visual
      ? wantsDirector($('ask').value.trim())
        ? '核对自主导演的素材和发送范围'
        : '查看选镜素材，暂不发送'
      : creative
        ? '进入圈选精修，暂不发送'
        : '发送给 Codex';
    attr($('send'), 'aria-label', next);
    $('send').title = visual ? next : connected ? '发给已登录的 Codex' : '需使用本机启动器';
    $('send').innerHTML = icon(visual ? 'target' : 'up');
    if (!W?.pending)
      txt(
        'note',
        visual
          ? wantsDirector($('ask').value.trim())
            ? '先核对声画范围 · 未发送'
            : '进入原片选镜 · 查看样图后再发送'
          : creative
            ? '进入圈选精修 · 看过范围后再发送'
            : connected
              ? '此处发文字与轨道信息 · 看图请点选镜'
              : '未连接模型，仍可手动编辑和导出。',
      );
  }
}
function saveDraft() {
  if (W) {
    W.draft = $('ask').value;
    sendState();
  }
}
function refreshScope() {
  if (!W) return;
  const c = sel(),
    t = trackOf(c);
  txt(
    'scope',
    (insidePreview ? '试播中' : c ? (t?.id || '') + ' · ' + title(c).slice(0, 14) : t?.name || '整个工程') +
      '　' +
      seconds(W.f) +
      ' s',
  );
}
async function api(path, body, signal) {
  if (!sessionCode || !isHere) throw Error('请用本机启动器进入 Codex 版。');
  let r;
  try {
    r = await fetch(path, {
      method: 'POST',
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal,
      headers: { 'Content-Type': 'application/json', 'X-CUTRIFT-Session': sessionCode },
      body: JSON.stringify(body),
    });
  } catch (e) {
    if (signal?.aborted) throw Error('本次请求已停止。');
    throw Error('本机连接已断开。请先保存工程，再重新启动。');
  }
  const z = await r.json();
  if (!r.ok) throw Error(z?.error || '未收到 Codex 方案。');
  return z;
}
const localCommand =
  'npx --yes https://github.com/leonvicki/cutrift/releases/download/v5.0.0/cutrift-5.0.0.tgz';
function setOffline(msg) {
  connected = false;
  root.dataset.host = 'offline';
  networkWhy = msg || '请用 cutrift 命令启动本机服务。';
  $('led').classList.remove('on');
  txt('login', '离线剪辑');
  $('login').title = networkWhy;
  clearInterval(pingId);
  renderChat();
}
async function initHost() {
  if (!isHere) {
    setOffline('离线版可以手剪、保存和导出。安装本机版后可连接 Codex。');
    return;
  }
  try {
    const h = location.hash.slice(1);
    if (/^[a-zA-Z0-9_-]{43}$/.test(h)) {
      sessionStorage.setItem('cutrift-session', h);
      historySafe();
    }
    sessionCode = sessionStorage.getItem('cutrift-session') || '';
    const a = await api('/status', {});
    if (!a.ready) {
      setOffline(a.reason);
      clearInterval(pingId);
      pingId = setInterval(() => api('/ping', {}).catch(() => setOffline('本机服务已断开')), 120000);
      return;
    }
    connected = true;
    networkWhy = '';
    root.dataset.host = 'ready';
    $('led').classList.add('on');
    txt('login', 'ChatGPT 已登录');
    $('login').title = '本机 Codex CLI · 发送时使用已登录的 ChatGPT 额度';
    clearInterval(pingId);
    pingId = setInterval(
      () => api('/ping', {}).catch(() => setOffline('本机连接断开，请保存工程后重启。')),
      120000,
    );
    renderChat();
  } catch (e) {
    setOffline(e.message);
  }
}
function historySafe() {
  window.history.replaceState(null, '', location.pathname);
}
function brief() {
  const h = W.chat
    .filter((e) => e.answer && !e.error)
    .slice(-4)
    .map((e) => ({ user: e.user, answer: e.answer, applied: !!e.applied }));
  return { request: $('ask').value.trim(), history: h, project: C.snapshot(obj(), W.f, W.sel) };
}
function explainSend() {
  pop(
    '发给 Codex 的内容',
    '<p>发送时调用本机已通过 ChatGPT 登录的 Codex CLI。消耗你账户的 Codex 用量。普通对话发送当前文字指令、剪辑参数、模板字段和最近至多四轮对话。如果用过看图选镜，还会包含该批次的素材描述。此处不提交视频、照片、声音、本机路径或登录凭据。</p>' +
      '<p>「看图选镜」另有独立的预览和发送步骤，会发送选中的画面缩略图。勾选索引提示后还会附上分析摘要，可能包含对白。自主导演的全片视听会发逐帧缩图、完整原声、配乐、实际输出音轨与剪辑数据，含可能辨认的人声。关闭后只看样帧、音轨检测数据和所选文字。确认后最多四次调用。圈选精修会另发当前整帧、选区位置和有关的字幕或程序。新画面索引会发采样图与时码。核对后点「采用」才会修改工程。服务器仅监听本机，手动编辑和渲染不调用模型。停止后不会应用后来返回的内容，服务端已处理的部分仍可能计入用量。</p><details><summary>查看将发送的工程摘要</summary><pre>' +
      esc(JSON.stringify(brief(), null, 2)) +
      '</pre></details>',
  );
}
function usageText(r) {
  const u = r.usage;
  if (!u) return r.ms ? '耗时 ' + (r.ms * 0.001).toFixed(1) + ' 秒 · 未返回用量' : '未返回用量';
  return (
    (r.archive ? '历史记录 · ' : '') +
    (r.ms ? (r.ms / 1000).toFixed(1) + ' 秒 · ' : '') +
    countFmt((+u.input || 0) + (+u.output || 0)) +
    ' tokens' +
    (u.cached !== null ? ' · 缓存 ' + countFmt(u.cached) : '')
  );
}
function usagePopup() {
  const sum = (k) => pageUsage.reduce((s, r) => s + (Number(r.usage?.[k]) || 0), 0);
  pop(
    '本次打开后的 Codex 用量',
    '<p>收到 ' +
      pageUsage.length +
      ' 条完整回复。输入 ' +
      countFmt(sum('input')) +
      '，其中缓存 ' +
      countFmt(sum('cached')) +
      '，输出 ' +
      countFmt(sum('output')) +
      '。未缓存输入加输出为 ' +
      countFmt(sum('input') - sum('cached') + sum('output')) +
      '。</p><p>来源是本机 Codex 返回的用量事件，只累计本页有回执的请求。已停止、失败或从工程加载的历史记录不在合计中。此页无法读取实际账户扣费。手动改动、试播和导出没有模型调用。</p>' +
      pageUsage
        .map(
          (o, i) =>
            '<div class="group"><b>第 ' +
            (i + 1) +
            ' 次 ' +
            esc(o.via || '') +
            '</b>　' +
            esc(usageText(o)) +
            '<br>输入 ' +
            countFmt(o.usage?.input) +
            '　输出 ' +
            countFmt(o.usage?.output) +
            '</div>',
        )
        .join(''),
  );
}
function renderChat(stick = false) {
  if (!W) return;
  const box = $('chats'),
    oldPos = box.scrollTop;
  const settings = connected ? '将改动列出来，先看效果再决定。' : '无需联网也能拖动轨道、调时和导出。';
  const tips = [
    ['scissors', '调整前两镜的节奏', '把主画面第一镜缩短0.3秒，第二镜延长0.3秒，其他镜头和总长度不变。'],
    ['text', '片尾加一句独白', '在最后3秒的上方加一行小字幕「星海还在等我们」，保持现有画面。'],
    ['note', '配乐调到 60%，末尾淡出', '把配乐音量设为60%，最后1.5秒渐渐淡出，其他不变。'],
  ];
  let html = !connected
    ? '<div class="offline"><p class="caution">' +
      esc(networkWhy || '正在读取本机登录状态…') +
      '</p>' +
      (sessionCode
        ? btn('reconnect', '重新检查')
        : '<details class="localGuide"><summary>如何连接 Codex？</summary><p>在已安装 Node.js 20+ 的电脑上登录自己的 Codex CLI，在终端运行以下命令。本机服务会打开一个新页面，请先保存当前工程。</p><code>' +
          localCommand +
          '</code>' +
          btn('copyLocal', '复制启动命令') +
          '</details>') +
      '</div>'
    : '';
  if (!W.chat.length) {
    html +=
      '<div class="welcome"><h2>想怎么剪？</h2><p>' +
      settings +
      '</p>' +
      tips
        .map(
          ([k, s], i) =>
            '<button class="suggest" id="suggest' +
            i +
            '">' +
            icon(k) +
            '<span>' +
            s +
            '</span>' +
            icon('arrow') +
            '</button>',
        )
        .join('') +
      '</div>';
  } else
    W.chat.forEach((r, index) => {
      html +=
        '<div class="talk"><p class="userLine">' +
        esc(r.user) +
        '</p><div class="agentName">' +
        icon('spark') +
        'Codex' +
        (r.archive ? ' · 历史提案' : '') +
        '</div>';
      if (r.state === 'working') html += '<div role="status" id="thinking">正在分析当前版本…</div>';
      else {
        if (r.answer) html += '<p>' + esc(r.answer) + '</p>';
        if (r.ms) html += '<div class="usageLine">' + esc(usageText(r)) + '</div>';
        if (r.logs)
          html +=
            '<ol class="changeList">' + r.logs.map((m) => '<li>' + esc(m) + '</li>').join('') + '</ol>';
        if (r.tone) html += '<p class="quiet">字幕和底色相近，试播和导出会自动改用高对比字色。</p>';
        if (r.error) html += '<p class="caution">' + esc(r.error) + '</p>';
        if (r.state === 'proposed' && W.pending === r) {
          html +=
            '<div class="chatFoot">' +
            r.logs.length +
            ' 项改动 · 时长 ' +
            seconds(C.total(r.doc)) +
            ' 秒</div><div class="rowbtns">' +
            btn('previewPlan', insidePreview ? '退出试播' : '试播') +
            btn('applyPlan', '采用 ' + r.logs.length + ' 项', 'solid') +
            btn('discard', '放弃') +
            '</div>';
        }
        if (r.state === 'expired')
          html += '<div class="caution">时间线已更改，原方案已过期。请按当前版本重新发起。</div>';
        if (r.state === 'dropped') html += '<div class="usageLine">未采用，工程保持原样。</div>';
        if (r.state === 'cancelled') html += '<div class="usageLine">已停止，未改动工程。</div>';
        if (r.applied)
          html += '<div class="chatFoot">已采用' + (r.justApplied ? ' · 可撤销' : '过此方案') + '</div>';
        if ((r.error || r.state === 'expired' || r.state === 'cancelled') && index === W.chat.length - 1)
          html += btn('askAgain', '取回指令');
      }
      html += '</div>';
    });
  box.innerHTML = html;
  for (let [n, row] of tips.entries())
    bindAction('suggest' + n, () => {
      $('ask').value = row[2];
      saveDraft();
      $('ask').focus();
    });
  bindAction('copyLocal', async () => {
    try {
      await navigator.clipboard.writeText(localCommand);
      txt('copyLocal', '已复制');
    } catch {
      const sel = getSelection();
      sel.removeAllRanges();
      sel.selectAllChildren(document.querySelector('.localGuide code'));
      txt('copyLocal', '已选中，请复制');
    }
  });
  bindAction('reconnect', initHost);
  bindAction('askAgain', () => {
    $('ask').value = W.chat.at(-1).user;
    $('ask').focus();
  });
  bindAction('previewPlan', previewPlan);
  bindAction('applyPlan', adopt);
  bindAction('discard', discard);
  $('send').disabled = !pendingRequest && (!connected || !!W.pending);
  $('send').innerHTML = icon(pendingRequest ? 'stop' : 'up');
  $('send').classList.toggle('stop', !!pendingRequest);
  attr($('send'), 'aria-label', pendingRequest ? '停止请求' : '发送给 Codex');
  $('send').title = pendingRequest ? '停止本次请求' : connected ? '发给已登录的 Codex' : '需使用本机启动器';
  $('cleanChat').disabled = !!pendingRequest || !W.chat.length;
  $('visionChat').disabled =
    $('visionOpen').disabled =
    $('visionLog').disabled =
      !!pendingRequest || insidePreview;
  $('visionLog').hidden = !obj().reel;
  txt('visionLog', obj().reel?.director ? '审片记录' : '选镜记录');
  $('autoOpen').disabled = $('directChat').disabled = !!pendingRequest || insidePreview;
  $('cases').disabled = $('project').disabled = !!pendingRequest || insidePreview;
  $('open').disabled = !!pendingRequest || insidePreview;
  txt(
    'note',
    pendingRequest
      ? '正在请求，可停止。手动编辑会使旧方案过期。'
      : W.pending
        ? '请先采用或放弃当前方案。'
        : connected
          ? '此处发文字与轨道信息 · 看图请点选镜'
          : '未连接模型，仍可手动编辑和导出。',
  );
  sendState();
  box.scrollTop = stick ? box.scrollHeight : oldPos;
}
async function requestPlan() {
  if (pendingRequest) {
    pendingRequest.controller.abort();
    return;
  }
  if (!connected || busy || W.pending || insidePreview) return;
  const req = brief();
  if (!req.request) return tip('请输入想调整的内容。', true);
  if (wantsPictures(req.request)) return Vision.fromChat(req.request, wantsDirector(req.request));
  if (wantsCreative(req.request)) return Studio.open('create', req.request);
  pause();
  const row = { user: req.request, state: 'working', rev: W.rev },
    controller = new AbortController();
  W.chat.push(row);
  pendingRequest = { row, controller };
  $('ask').value = '';
  W.draft = '';
  renderChat(true);
  const time = Date.now();
  clearInterval(tickChat);
  tickChat = setInterval(() => {
    if ($('thinking'))
      txt('thinking', '正在分析时间线 · ' + Math.round((Date.now() - time) / 1000) + ' 秒');
  }, 1000);
  try {
    let z = await api('/plan', req, controller.signal);
    if (controller.signal.aborted) throw Error('已停止');
    row.answer = z.answer;
    row.edits = z.edits;
    row.usage = z.usage;
    row.ms = z.ms;
    row.state = 'answered';
    row.method = z.method;
    if (z.usage) pageUsage.push({ usage: z.usage, ms: z.ms });
    if (row.rev !== W.rev) {
      row.state = 'expired';
      return;
    }
    if (z.edits.length) {
      const plan = C.apply(obj(), z.edits);
      row.tone = plan.doc.tracks
        .flatMap((t) => t.clips)
        .some((c) => c.role === 'text' && C.inkFor(plan.doc, c).toLowerCase() !== c.color.toLowerCase());
      Object.assign(row, plan);
      row.state = 'proposed';
      W.pending = row;
      tip('已收到 ' + row.logs.length + ' 项建议，尚未修改工程。');
    }
  } catch (e) {
    if (controller.signal.aborted) row.state = 'cancelled';
    else {
      row.error = e.message;
      row.state = 'failed';
    }
  } finally {
    clearInterval(tickChat);
    pendingRequest = null;
    renderChat(true);
  }
}
function exitReview(draw = true) {
  if (!insidePreview) return;
  pause();
  insidePreview = false;
  visibleDoc = null;
  if (reviewState) W.f = reviewState.f;
  reviewState = null;
  for (let k of ['left', 'editTools', 'attrTab', 'mobile']) $(k).inert = false;
  root.classList.remove('trying');
  if (draw) {
    renderAll();
    seekTo(W.f, false);
    renderChat(true);
  }
}
function previewPlan() {
  if (insidePreview) {
    exitReview();
    return;
  }
  const z = W.pending;
  if (!z || W.rev !== z.rev) return;
  pause();
  visibleDoc = z.doc;
  insidePreview = true;
  reviewState = { f: W.f };
  root.classList.add('trying');
  for (let k of ['left', 'editTools', 'attrTab', 'mobile']) $(k).inert = true;
  let f = z.previewFrame ?? (z.focus ? C.get(visibleDoc, z.focus)?.at : 0);
  W.f = C.step(f || 0, 0, C.total(visibleDoc) - 1);
  firstPlay = false;
  header();
  drawTimeline();
  renderChat(true);
  seekTo(W.f, true, true).then(() => {
    if (insidePreview) toggle();
  });
  tip('试播方案中 · 未写入工程');
}
function adopt() {
  const row = W.pending;
  if (!row || row.rev !== W.rev) return tip('方案已过期。', true);
  exitReview(false);
  const z = row.doc;
  C.valid(z);
  W.pending = null;
  row.state = 'applied';
  row.applied = true;
  delete row.doc;
  const target = row.focus || row.edits.map((e) => C.get(z, e.target)).find((c) => c)?.id;
  const focus = target ? C.get(z, target) : null;
  commit(z, {
    focus: focus?.id || W.sel,
    go: focus ? mid(focus) : W.f,
    message: '已采用 ' + row.logs.length + ' 项修改，整组可撤销',
  });
  row.justApplied = true;
  renderChat(true);
}
function discard() {
  exitReview(false);
  let r = W.pending;
  if (r) {
    r.state = 'dropped';
    delete r.doc;
    W.pending = null;
  }
  renderAll();
  seekTo(W.f, false);
  tip('未保留方案，原工程不变。');
}
