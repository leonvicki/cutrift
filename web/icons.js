'use strict';
const marks = {
  search: 'M18.2 10.4a7.7 7.7 0 1 1-15.4 0 7.7 7.7 0 0 1 15.4 0ZM16 16l5 5',
  grid: 'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
  list: 'M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1',
  info: 'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0ZM12 11v5m0-9v.2',
  drive: 'M4 15h16l-2-10H6zM4 15v4h16v-4M16 17h1',
  sliders: 'M3 7h9m4 0h5M3 17h4m4 0h10M16 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  down: 'm6 9 6 6 6-6',
  up: 'M12 20V4m-7 7 7-7 7 7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'm5 5 14 14M5 19 19 5',
  undo: 'M4 10h11c7 0 7 10 0 10H9M9 5l-5 5 5 5',
  redo: 'M20 10H9c-7 0-7 10 0 10h6M15 5l5 5-5 5',
  folder: 'M3 19V5h7l2 3h9v11H3Z M3 11h18',
  save: 'M4 3h13l4 4v14H3V3Zm3 17v-7h10v7M8 4v5h8V4',
  downfile: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  swap: 'M4 8h16l-4-4M20 16H4l4 4',
  home: 'M4 5v14M20 4 9 12l11 8Z',
  end: 'M20 5v14M4 4l11 8-11 8Z',
  next: 'M19 5v14M6 5v14l10-7Z',
  prev: 'M5 5v14M18 5v14L8 12Z',
  play: 'M6 4v16l14-8Z',
  pause: 'M6 4h4v16H6zM15 4h4v16h-4z',
  sound: 'M11 4 6 9H3v6h3l5 5ZM15 8q4 4 0 8M18 5q7 7 0 14',
  silent: 'M11 4 6 9H3v6h3l5 5ZM16 9l6 6m-6 0 6-6',
  safe: 'M4 4h16v16H4ZM8 8h8v8H8Z',
  full: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  spark: 'M10 3q0 9-8 10 8 1 8 9 1-8 9-9-8-1-9-10ZM19 2v6M16 5h6',
  trash: 'M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  target: 'M3 8V4h5m8 0h5v4M3 16v4h5m8 0h5v-4M8 12h8m-4-4v8',
  scissors:
    'M9 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8.5 7.5l12 10M8 16l12.5-11',
  copy: 'M9 9h12v12H9zM4 16H3V3h13v2',
  link: 'M9 8 6 8a4 4 0 0 0 0 8h3m6 0h3a4 4 0 0 0 0-8h-3m-8 4h10',
  magnet: 'M4 4v9a8 8 0 0 0 16 0V4h-5v9a3 3 0 0 1-6 0V4ZM4 9h5m6 0h5',
  ripple: 'M3 5h6v14H3zM12 5v14m9-7h-6m3-3-3 3 3 3',
  fit: 'M4 5v14M20 5v14M7 12h10m-7-3-3 3 3 3m4-6 3 3-3 3',
  lock: 'M5 10h14v11H5zM8 10V7C8 1 16 1 16 7v3M12 14v3',
  unlock: 'M5 10h14v11H5zM8 10V7q0-6 7-3M12 14v3',
  eye: 'M2 12Q12-3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  blind: 'M3 3l18 18M2 12q2-3 4-4m4-3q8-1 12 7l-3 4M5 15q6 7 12 2',
  video: 'M3 5h12v14H3ZM15 10l6-4v12l-6-4',
  note: 'M9 17V5l11-2v12m-11-6 11-2M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0m11-2a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  text: 'M4 7V4h16v3M12 4v16M8 20h8',
  film: 'M3 4h18v16H3zM7 4v16M17 4v16M7 12h10',
  check: 'm4 12 5 5L20 6',
  more: 'M5 11v2M12 11v2M19 11v2',
  photo: 'M3 4h18v16H3zM4 18l6-7 4 4 2-2 4 4M17 8a1 1 0 1 0-2 0 1 1 0 1 0 2 0',
  arrow: 'M5 12h14m-5-5 5 5-5 5',
  stop: 'M5 5h14v14H5z',
};
function icon(k) {
  return (
    '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="' +
    (['play', 'pause', 'stop'].includes(k) ? 'currentColor' : 'none') +
    '" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="' +
    (marks[k] || marks.more) +
    '"/></svg>'
  );
}
document.querySelectorAll('i[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
