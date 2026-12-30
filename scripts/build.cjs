'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const { html } = require('../lib/bundle.cjs');
const target = path.join(__dirname, '../dist/CUTRIFT.html');
fs.mkdirSync(path.dirname(target), { recursive: true });
const content = html({ offline: true });
fs.writeFileSync(target, content);
console.log('dist/CUTRIFT.html', Buffer.byteLength(content), 'bytes');
