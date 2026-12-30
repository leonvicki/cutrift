'use strict';
function install() {
  initFields();
  Vision.install();
  Shelf.install();
  Studio.install();
  each('[data-panel]', (b) => (b.onclick = () => switchPane(b.dataset.panel)));
  const handlers = {
    project: selectProject,
    cases: demoChooser,
    actions: commandMenu,
    createProject: newProject,
    save,
    saveSrt: () => {
      const captions = Project.subtitles(shown());
      if (!captions) return tip('请先在未隐藏的轨道上加入独立字幕。', true);
      download(
        new Blob([captions], { type: 'application/x-subrip;charset=utf-8' }),
        safeName(shown().p.store) + '.srt',
      );
      tip('已生成 SRT · 包含可见的独立字幕，不含模板图形字。');
    },
    open: () => {
      pause();
      $('projectFile').value = '';
      $('projectFile').click();
    },
    undo: () => stepHistory(-1),
    redo: () => stepHistory(1),
    export: doExport,
    issue: exportIssue,
    bulk: () => chooseFiles('bulk'),
    import: () => chooseFiles('library'),
    play: toggle,
    prev: () => seekTo(W.f - 1, true, true),
    next: () => seekTo(W.f + 1, true, true),
    home: () => seekTo(0, true, true),
    end: () => seekTo(C.total(shown()) - 1, true, true),
    clock: goPosition,
    sound: () => {
      muted = !muted;
      SoundBus.mute(muted);
      attr($('sound'), 'aria-pressed', !muted);
      $('sound').innerHTML = icon(muted ? 'silent' : 'sound');
      tip('试听' + (muted ? '静音' : '已开启') + '，不会修改导出音量。');
    },
    enlarge: () => root.classList.toggle('expand'),
    safe: () => {
      let b = $('guides');
      b.hidden = !b.hidden;
      attr($('safe'), 'aria-pressed', !b.hidden);
    },
    usageFoot: help,
    send: requestPlan,
    usage: usagePopup,
    disclosure: explainSend,
    cleanChat: () =>
      ask(
        '清空本版对话？',
        '将放弃未采用的方案，已写入的轨道改动和下载文件保留。',
        () => {
          discard();
          W.chat = [];
          renderChat();
        },
        '清空',
      ),
    fit: () => doZoom(1),
    zoomIn: () => doZoom(zoom + 0.5),
    zoomOut: () => doZoom(zoom - 0.5),
    snap: () => {
      snap = !snap;
      buttons();
      tip(snap ? '吸附已开启，按住 Option 暂停吸附。' : '已关闭吸附，拖动精确到帧。');
    },
    ripple: () => {
      ripple = !ripple;
      buttons();
      tip(
        ripple
          ? '自动衔接已开启。拖到同轨片段上可调换顺序。'
          : '自由移动模式。同轨不能重叠，可以留出空档。',
      );
    },
    split: splitSelect,
    duplicate: copySelect,
    remove: deleteSelect,
    link: linkSelect,
    newTrack: plusTrack,
    abort: () => {
      stopExport = true;
      $('abort').disabled = true;
      txt('job', '正在停止…');
    },
  };
  for (const [k, fn] of Object.entries(handlers)) bindAction(k, fn);
  $('file').onchange = safe(() => importFiles(importAction, [...$('file').files]));
  $('projectFile').onchange = safe(() => openFile($('projectFile').files[0]));
  $('progress').oncancel = (e) => {
    e.preventDefault();
    $('abort').click();
  };
  $('ask').oninput = saveDraft;
  $('ask').onkeydown = (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.isComposing) {
      e.preventDefault();
      if (!pendingRequest) requestPlan();
    }
  };
  $('zoom').oninput = () => doZoom(+$('zoom').value);
  $('lanes').onclick = safe(timelineAction);
  $('timelineBody').onpointerdown = safe(pointerStart);
  $('stage').onpointerdown = safe(canvasStart);
  $('sizer').onpointerdown = (e) => {
    if (e.button === 0) {
      drag = { kind: 'height', id: e.pointerId, y: e.clientY, h: $('timeline').clientHeight };
      $('sizer').setPointerCapture(e.pointerId);
    }
  };
  document.addEventListener('pointermove', safe(pointerMove));
  document.addEventListener(
    'pointerup',
    safe((e) => pointerEnd(e)),
  );
  document.addEventListener(
    'pointercancel',
    safe((e) => pointerEnd(e, true)),
  );
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) pause();
  });
  window.addEventListener('blur', () => {
    if (drag) pointerEnd({ pointerId: drag.id }, true);
  });
  document.addEventListener(
    'keydown',
    safe((e) => {
      if (e.isComposing || document.querySelector('dialog[open]') || busy) return;
      if (e.key === 'Escape') {
        if (root.classList.contains('expand')) {
          root.classList.remove('expand');
          return;
        }
        if (drag) {
          pointerEnd({ pointerId: drag.id }, true);
          return;
        }
        if (insidePreview) exitReview();
        return;
      }
      if (e.target.matches('input,select,textarea,[contenteditable=true]')) return;
      let cmd = e.ctrlKey || e.metaKey;
      if (e.code === 'Space' && !e.target.closest('a,summary')) {
        e.preventDefault();
        toggle();
        return;
      }
      if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        seekTo(e.key === 'Home' ? 0 : C.total(shown()) - 1, true, true);
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        seekTo(W.f + (e.shiftKey ? 30 : 1) * (e.key === 'ArrowLeft' ? -1 : 1), true, true);
        return;
      }
      if (insidePreview) return;
      if (cmd && e.code === 'KeyZ') {
        e.preventDefault();
        stepHistory(e.shiftKey ? 1 : -1);
      } else if (cmd && e.code === 'KeyS') {
        e.preventDefault();
        save();
      } else if (cmd && e.code === 'KeyD') {
        e.preventDefault();
        copySelect();
      } else if (e.code === 'KeyS' && !cmd) {
        e.preventDefault();
        splitSelect();
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        deleteSelect();
      } else if (e.target === $('sizer') && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        root.style.setProperty(
          '--bottom',
          C.step(
            $('timeline').clientHeight + (e.key === 'ArrowUp' ? 20 : -20),
            182,
            Math.max(230, innerHeight - 392),
          ) + 'px',
        );
      }
    }),
  );
  window.addEventListener('beforeunload', (e) => {
    if (Object.values(data).some((w) => w.dirty) || pendingRequest || Vision.running()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  let r = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(r);
    r = requestAnimationFrame(() => {
      if (W) {
        drawTimeline();
        positionCursor(true);
      }
    });
  }).observe($('timelineBody'));
}
async function boot() {
  install();
  installWorkspace();
  const a = initHost();
  gate(false);
  await openWork('A');
  await a;
  if (!W) throw Error('请在近期版本的 Chrome 打开剪辑台');
  root.dataset.host = connected ? 'ready' : 'offline';
  root.dataset.boot = 'ok';
}
boot().catch((e) => {
  gate(false);
  bad(e);
  root.dataset.boot = 'failed';
});
