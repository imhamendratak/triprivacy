'use strict';
const { tempDb } = require('./helpers');
const { describe, it: test } = require('node:test');
const assert = require('node:assert');
const { createShop } = require('../demo/shop');
const { scan } = require('../src/scanner');
describe('scanner', { concurrency: 2 }, () => {
test('scan finds trackers, the pre-ticked box, PAN and the missing notice', async () => {
  const shop = createShop(); await new Promise((ok) => shop.listen(0, '127.0.0.1', ok)); const p = shop.address().port;
  const r = await scan(`http://localhost:${p}/`, { allowHosts: [`localhost:${p}`], upstream: null, settleMs: 800 }), ids = r.vendors.map((v) => v.id);
  for (const v of ['ga', 'meta', 'moengage', 'youtube', 'razorpay']) assert.ok(ids.includes(v), v + ' in ' + ids);
  const titles = r.findings.map((f) => f.title).join('\n');
  assert.match(titles, /ran before the visitor agreed/); assert.match(titles, /ticked in advance/); assert.match(titles, /asks for PAN/); assert.match(titles, /No consent notice found/);
  assert.match(r.findings.find((f) => /treats browsing/.test(f.title)).detail, /^“By continuing/);
  assert.ok(r.pages.some((u) => u.endsWith('/privacy')) && !r.pages.some((u) => u.includes('tips')), 'reads the policy, not just any page about privacy');
  assert.match(titles, /two different things/); assert.match(titles, /treats browsing as consent/); assert.match(titles, /No reply time/); assert.match(titles, /Board is not mentioned/);
  shop.closeAllConnections(); shop.close();
});
test('after install, the scan recognises TriPrivacy and names tags that still leak', async () => {
  const { createApp } = require('../src/server'); let api;
  const app = await createApp({ db: tempDb(), secret: 's', get publicUrl() { return api; }, allowHosts: ['localhost:1'] });
  await new Promise((ok) => app.server.listen(0, '127.0.0.1', ok)); const ap = app.server.address().port; api = `http://localhost:${ap}`;
  let cookie; const call = async (m, p, b) => { const r = await fetch(api + p, { method: m, headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: b && JSON.stringify(b) }); cookie = cookie || r.headers.get('set-cookie').split(';')[0]; return r.json(); };
  await call('POST', '/api/signup', { email: 'o@x.in', password: 'long enough pw' });
  const site = await call('GET', '/api/sites/' + (await call('POST', '/api/sites', { url: 'http://localhost:1' })).id);
  const run = async (tag) => { const shop = createShop({ tag }); await new Promise((ok) => shop.listen(0, '127.0.0.1', ok)); const p = shop.address().port; const r = await scan(`http://localhost:${p}/`, { allowHosts: [`localhost:${p}`, `localhost:${ap}`], upstream: null, settleMs: 800 }); shop.closeAllConnections(); shop.close(); return r; };
  const [good, late] = await Promise.all([run(site.snippet), run(site.snippet.split('\n')[1])]);
  assert.equal(good.triprivacy, site.key); assert.deepEqual(good.vendors.filter((v) => !['necessary', 'infra'].includes(v.purpose)), []);
  assert.ok(good.findings.some((f) => f.level === 'ok' && /No known tracker/.test(f.title)));
  assert.ok(late.findings.some((f) => /still loads before consent/.test(f.title)), 'the one-line install leaks, and the scan must say so');
  app.server.closeAllConnections(); app.server.close();
});
});
test('a scan reports what it is really doing, line by line, and ends with the result', async () => {
  const { createApp } = require('../src/server'), shop = createShop(); await new Promise((ok) => shop.listen(0, '127.0.0.1', ok)); const p = shop.address().port;
  const app = await createApp({ db: tempDb(), secret: 's', allowHosts: [`localhost:${p}`], scan: (u, o) => scan(u, { allowHosts: [`localhost:${p}`], upstream: null, settleMs: 300, ...o }) });
  await new Promise((ok) => app.server.listen(0, '127.0.0.1', ok)); const api = 'http://localhost:' + app.server.address().port;
  const { id } = await (await fetch(api + '/api/scan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: `http://localhost:${p}/` }) })).json();
  const lines = (await (await fetch(`${api}/api/scan/${id}/run`, { method: 'POST' })).text()).trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual([...new Set(lines.map((l) => l.step).filter(Boolean))], ['start', 'home', 'pages', 'check']);
  assert.ok(lines.some((l) => l.service === 'Google Analytics')); assert.ok(lines.filter((l) => l.shot).length >= 2);
  assert.equal(lines.at(-1).state.status, 'done'); assert.ok(!JSON.stringify(await app.db.all('SELECT * FROM scans')).includes('/9j/'), 'page pictures are never stored');
  shop.closeAllConnections(); shop.close(); app.server.closeAllConnections(); app.server.close();
});
