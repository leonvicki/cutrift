'use strict';
// Single-user loopback endpoint. Launch proof is held in the browser tab only.
const http = require('node:http'),
  crypto = require('node:crypto');
const svc = require('./planner.cjs');
const { html } = require('../lib/bundle.cjs');
function start({ port = 0, quiet = true, offline = false } = {}) {
  const page = html();
  const policy = page.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i)?.[1];
  if (!policy) throw Error('CSP not found');
  const secret = crypto.randomBytes(32).toString('base64url');
  let origin,
    job = null,
    activeAt = Date.now(),
    sweep;
  const safe = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': policy + "; frame-ancestors 'none'",
  };
  const server = http.createServer(
    { maxHeaderSize: 12288, requestTimeout: 130000, headersTimeout: 10000 },
    async (q, r) => {
      function json(n, obj) {
        if (!r.destroyed && !r.writableEnded) {
          r.writeHead(n, { ...safe, 'Content-Type': 'application/json; charset=utf-8' });
          r.end(JSON.stringify(obj));
        }
      }
      const fail = (n, msg) => json(n, { error: msg });
      const from = q.headers.origin;
      if (
        'http://' + q.headers.host !== origin ||
        q.socket.remoteAddress !== '127.0.0.1' ||
        (from && from !== origin)
      )
        return fail(403, '仅接受本机剪辑台。');
      if (q.url === '/' && q.method === 'GET') {
        r.writeHead(200, { ...safe, 'Content-Type': 'text/html; charset=utf-8' });
        r.end(page);
        return;
      }
      if (q.url === '/favicon.ico') {
        r.writeHead(204, safe);
        r.end();
        return;
      }
      const more = {
        '/watch-pack': (...args) => require('./watch-pack.cjs').pack(...args),
        '/autoedit': (...args) => require('./autodirect.cjs').direct(...args),
        '/shelf': (...args) => require('./vault.cjs').catalog(...args),
        '/design': (...args) => require('./director.cjs').design(...args),
        '/sculpt': (...args) => require('./director.cjs').sculpt(...args),
        '/styles': (...args) => require('./director.cjs').styles(...args),
        '/describe': (...args) => require('./vision.cjs').describe(...args),
      };
      if (
        !Object.hasOwn(more, q.url) &&
        !['/status', '/vision', '/plan', '/ping', '/close'].includes(q.url)
      )
        return fail(404, '没有此操作。');
      if (
        q.method !== 'POST' ||
        from !== origin ||
        q.headers['x-cutrift-session'] !== secret ||
        q.headers['content-type'] !== 'application/json'
      )
        return fail(403, '授权已过期。请使用本机启动器重新进入。');
      activeAt = Date.now();
      const ac = new AbortController();
      r.on('close', () => {
        if (!r.writableFinished) ac.abort();
      });
      let size = 0,
        chunks = [];
      const limit =
        q.url === '/autoedit'
          ? 79500000
          : ['/watch-pack', '/shelf'].includes(q.url)
            ? 136000000
            : ['/vision', '/describe'].includes(q.url)
              ? 8000000
              : q.url === '/design'
                ? 1700000
                : 64000;
      try {
        if (+q.headers['content-length'] > limit) return fail(413, '请求内容太长。');
        for await (let a of q) {
          size += a.length;
          if (size > limit) return fail(413, '请求内容太长。');
          chunks.push(a);
        }
        let body;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          return fail(400, '无效请求。');
        }
        if (q.url === '/ping') return json(200, { ok: true });
        if (q.url === '/status')
          return json(
            200,
            offline ? { ready: false, reason: '已选择离线模式。' } : await svc.status(ac.signal),
          );
        if (offline && ['/plan', '/design', '/describe', '/vision', '/autoedit'].includes(q.url))
          return fail(403, '本次使用离线模式，无法请求模型。');
        if (q.url === '/close') {
          json(200, { closed: true });
          setImmediate(shut);
          return;
        }
        if (job) return fail(409, '另一个剪辑请求尚在进行，请稍后再试。');
        job = ac;
        try {
          json(
            200,
            await (
              Object.hasOwn(more, q.url)
                ? more[q.url]
                : q.url === '/vision'
                  ? require('./vision.cjs').suggest
                  : svc.plan
            )(body, ac.signal),
          );
        } finally {
          if (job === ac) job = null;
          activeAt = Date.now();
        }
      } catch (e) {
        if (!ac.signal.aborted) fail(422, String(e.message || '当前没有可用的方案。').slice(0, 180));
      }
    },
  );
  const shut = () => {
    if (job) job.abort();
    clearInterval(sweep);
    server.close();
    server.closeAllConnections?.();
  };
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      origin = 'http://127.0.0.1:' + server.address().port;
      const url = origin + '/#' + secret;
      sweep = setInterval(() => {
        if (Date.now() - activeAt > 15 * 60000 && !job) shut();
      }, 60 * 1000);
      sweep.unref();
      if (!quiet) console.log('CUTRIFT running on loopback. Press Ctrl+C to stop.');
      resolve({ origin, url, shut, server });
    });
  });
}
module.exports = { start };
