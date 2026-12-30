'use strict';
const { check, text, float } = require('./vault.cjs');
function hints(o, req) {
  check(o && Array.isArray(o.entries) && o.entries.length === req.media.length, '素材数量与分析不符');
  const beats = Array.isArray(o.beats) ? o.beats.slice(0, 200).map((x) => float(x, 0, 600000)) : [];
  const entries = o.entries.map((a, i) => {
    check(a.id === req.media[i].id);
    return {
      id: a.id,
      visual: text(a.visual, 350),
      speech: text(a.speech, 850),
      sounds: Array.isArray(a.sounds) ? a.sounds.slice(0, 32).map((t) => float(t, 0, 600000)) : [],
      used: text(a.used, 245),
    };
  });
  return { beats, entries };
}
module.exports = { hints };
