'use strict';
const { tempDb } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const nodeCrypto = require('node:crypto');
const { createApp } = require('../src/server');
const { normaliseContact } = require('../src/ledger');
const { createEgress, isPublic } = require('../src/egress');
const { cleanConfig, buildNotice } = require('../src/notice');
const uuid = () => crypto.randomUUID();
let app, api; const jar = {};
const call = async (who, m, p, b, h = {}) => { const r = await fetch(api + p, { method: m, headers: { ...(b ? { 'Content-Type': 'application/json' } : {}), ...(jar[who] ? { cookie: jar[who] } : {}), ...h }, body: b && JSON.stringify(b) }); const c = r.headers.get('set-cookie'); if (c) jar[who] = c.split(';')[0]; return { status: r.status, body: await r.json().catch(() => null) }; };
let site;
test.before(async () => {
  app = await createApp({ db: tempDb(), secret: 's', publicUrl: 'https://triprivacy.test', scan: async () => ({}), allowHosts: ['localhost:39555'], webhookUpstream: null });
  await new Promise((ok) => app.server.listen(0, '127.0.0.1', ok)); api = 'http://127.0.0.1:' + app.server.address().port;
  await call('a', 'POST', '/api/signup', { email: 'a@x.in', password: 'long enough pw' }); await call('b', 'POST', '/api/signup', { email: 'b@x.in', password: 'long enough pw' });
  const { body } = await call('a', 'POST', '/api/sites', { url: 'https://www.shop.in/home' });
  await call('a', 'PATCH', '/api/sites/' + body.id, { vendors: [{ id: 'ga' }, { id: 'meta' }], formOptIn: true });
  site = (await call('a', 'GET', '/api/sites/' + body.id)).body;
});
test.after(() => { app.server.closeAllConnections(); app.server.close(); });
const rec = (o = {}) => ({ id: uuid(), subject: uuid(), version: site.notice.version, lang: 'hi', decisions: { analytics: true, advertising: false }, page: '/x?email=a@b.c', ...o });
const post = (b, origin = 'https://www.shop.in') => call('', 'POST', `/v1/${site.key}/consents`, b, { origin });

test('Indian numbers in any format are one person', () => {
  for (const s of ['9876543210', '09876543210', '+91 98765 43210', '91-98765-43210']) assert.equal(normaliseContact(s), '+919876543210', s);
  assert.equal(normaliseContact('+1 415 555 2671'), '+14155552671'); assert.equal(normaliseContact('+9876543210'), '+9876543210'); assert.equal(normaliseContact('12345'), null); assert.equal(normaliseContact(' A@B.in '), 'a@b.in');
});
test('scanner cannot reach private networks', async () => {
  for (const ip of ['127.0.0.1', '10.1.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::ffff:10.0.0.1', '64:ff9b::a00:1', 'fd00::1', 'fe80::1', '2002:a00:1::']) assert.equal(isPublic(ip), false, ip);
  assert.ok(isPublic('8.8.8.8') && isPublic('2606:4700::1111'));
  const e = createEgress(); for (const [h, p] of [['169.254.169.254', 80], ['localhost', 80], ['metadata.google.internal', 80], ['[::1]', 443], ['example.com', 22], ['2130706433', 80]]) await assert.rejects(e.dial(h, p), undefined, h);
  for (const url of ['http://127.0.0.1/', 'http://localhost:4000', 'file:///etc/passwd', 'http://a:b@shop.in']) assert.equal((await call('', 'POST', '/api/scan', { url })).status, 400, url);
});
test('consent intake checks origin, notice version, and strips the query string', async () => {
  assert.equal((await post(rec())).status, 201); assert.equal((await app.db.get('SELECT page FROM consents ORDER BY seq DESC')).page, '/x');
  assert.equal((await post(rec(), 'https://evil.in')).status, 403); assert.equal((await post(rec(), 'https://notshop.in')).status, 403); assert.equal((await post(rec(), undefined)).status, 201);
  assert.equal((await post(rec({ version: 'nope' }))).status, 400); assert.equal((await post(rec({ decisions: { necessary: true } }))).status, 400);
  const r = rec(); const x = await post(r), y = await post(r); assert.equal(x.body.hash, y.body.hash);
});
test('ledger refuses edits, and detects them if the guard is removed', async () => {
  const v = () => app.ledger.verify(site.id); assert.ok((await v()).ok);
  await assert.rejects(app.db.run("UPDATE consents SET action='grant'"), /append-only/); await assert.rejects(app.db.run('DELETE FROM consents'), /append-only/);
  const guard = (await app.db.get("SELECT sql FROM sqlite_master WHERE name='consents_no_update'")).sql, first = await app.db.get('SELECT seq, decisions FROM consents ORDER BY seq LIMIT 1');
  const set = (d) => app.db.run('UPDATE consents SET decisions=? WHERE seq=?', d, first.seq);
  await app.db.run('DROP TRIGGER consents_no_update'); await set('{"analytics":true,"advertising":true}');
  assert.equal((await v()).ok, false); await set(first.decisions); await app.db.run(guard); assert.ok((await v()).ok);
});
test('many consents at once, on two servers sharing a database, still make one unbroken chain', async () => {
  const url = tempDb(), two = [await createApp({ db: url, secret: 's' }), await createApp({ db: url, secret: 's' })];
  await two[0].db.run("INSERT INTO users VALUES('u','u@x.in','p',0)"); await two[0].db.run("INSERT INTO sites(id,key,user_id,domain,config,created) VALUES('s','k','u','a.in','{}',0)");
  const add = (a) => a.ledger.append({ site_id: 's', id: uuid(), kind: 'visitor', subject: 'v', notice_version: 'n', wording_rev: 'w', lang: 'en', decisions: { analytics: true }, action: 'grant', page: '/' });
  await Promise.all(Array.from({ length: 60 }, (_, i) => add(two[i % 2])));
  const r = await two[0].ledger.verify('s'); assert.deepEqual([r.ok, r.count], [true, 60]);
});
test('one account cannot see or change another account\'s site', async () => {
  for (const [m, p, b] of [['GET', ''], ['PATCH', '', { business: 'x' }], ['GET', '/records'], ['GET', '/requests'], ['POST', '/key'], ['POST', '/lookup', { contact: '9876543210' }], ['POST', '/scan', {}], ['GET', '/records.csv']]) { assert.equal((await call('b', m, `/api/sites/${site.id}${p}`, b)).status, 404, p); assert.equal((await call('', m, `/api/sites/${site.id}${p}`, b)).status, 401, p); }
  assert.equal((await call('a', 'PATCH', '/api/sites/' + site.id, { business: 'x' }, { origin: 'https://evil.in' })).status, 403);
});
test('server API needs the key; apps can record a yes and a no', async () => {
  const p = `/v1/${site.key}/`, h = { authorization: 'Bearer ' + (await call('a', 'POST', `/api/sites/${site.id}/key`)).body.apiKey };
  assert.equal((await call('', 'POST', p + 'lookup', { contact: '9876543210' })).status, 401); assert.equal((await call('', 'POST', p + 'consents', { id: uuid(), contact: '9876543210', decisions: { messaging: true } }, { authorization: 'Bearer bad' })).status, 401);
  for (const val of [true, false]) { assert.equal((await call('', 'POST', p + 'consents', { id: uuid(), contact: '9876543210', decisions: { messaging: val } }, h)).status, 201); assert.equal((await call('', 'POST', p + 'lookup', { contact: '+919876543210' }, h)).body.granted.messaging, val); }
});
test('settings cannot inject code into the widget or the privacy page', async () => {
  const bad = '</script><img src=x onerror=alert(1)>';
  await call('a', 'PATCH', '/api/sites/' + site.id, { business: bad, contactName: bad, accent: 'red;}</style>', vendors: [{ id: 'ga' }, { id: 'cdn.odd-host.in', name: bad, purpose: 'analytics' }, { id: 'javascript:alert(1)' }] });
  const js = await (await fetch(`${api}/w/${site.key}.js`)).text(); assert.ok(!js.includes('</script>')); new Function(js);
  const page = await (await fetch(`${api}/p/${site.key}`)).text(); assert.ok(!page.includes('<img')); assert.ok(!js.includes('javascript:alert'));
});
test('notice version follows meaning, not looks', () => {
  const c = cleanConfig({ vendors: [{ id: 'ga' }] }, 'a.in'), v = (x) => buildNotice(cleanConfig({ ...c, ...x }, 'a.in')).version;
  assert.equal(v({ accent: '#ffffff', defaultLang: 'hi' }), v({})); assert.notEqual(v({ vendors: [{ id: 'ga', data: ['phone'] }] }), v({}));
});
test('a site for children has no optional tracking to agree to', () => {
  const n = (a) => buildNotice(cleanConfig({ vendors: [{ id: 'ga' }, { id: 'meta' }, { id: 'razorpay' }], formOptIn: true, audience: a }, 'a.in')).content.purposes.map((p) => p.key);
  assert.deepEqual(n('children'), ['necessary']); assert.deepEqual(n('mixed'), ['necessary', 'analytics', 'advertising', 'messaging']);
});
test('reply time is capped at 90 days, and the goods or services are part of the notice', () => {
  const c = (x) => cleanConfig(x, 'a.in'); assert.equal(c({ replyDays: 91 }).replyDays, 30); assert.equal(c({ replyDays: 90 }).replyDays, 90); assert.equal(c({ replyDays: '7' }).replyDays, 30);
  assert.notEqual(buildNotice(c({ services: 'Sarees' })).version, buildNotice(c({})).version); assert.equal(buildNotice(c({ replyDays: 7 })).version, buildNotice(c({})).version);
});
test('a withdrawal reaches the webhook, signed, and the contact is then forgotten', async () => {
  const got = []; const hook = http.createServer((q, r) => { let b = ''; q.on('data', (d) => { b += d; }).on('end', () => { got.push({ b, sig: q.headers['x-triprivacy-signature'] }); r.end('ok'); }); }); await new Promise((ok) => hook.listen(39555, '127.0.0.1', ok));
  const cfg = '/api/sites/' + site.id; assert.equal((await call('a', 'PATCH', cfg, { webhookUrl: 'http://169.254.169.254/x' })).status, 400);
  const s = (await call('a', 'PATCH', cfg, { webhookUrl: 'http://localhost:39555/hook' })).body, ask = { type: 'withdraw', name: 'Asha', contact: '98765 43210' };
  assert.equal((await call('', 'POST', `/v1/${site.key}/requests`, ask)).status, 201);
  for (let i = 0; i < 40 && !got.length; i++) await new Promise((r) => setTimeout(r, 50));
  const p = JSON.parse(got[0].b), [, t, v1] = /^t=(\d+),v1=(\w+)$/.exec(got[0].sig); assert.equal(p.event, 'consent.withdrawn'); assert.equal(p.contact, '+919876543210'); assert.equal(p.decisions.messaging, false);
  assert.equal(v1, nodeCrypto.createHmac('sha256', s.webhook.secret).update(`${t}.${got[0].b}`).digest('hex'));
  await new Promise((r) => setTimeout(r, 100)); assert.equal((await app.db.get('SELECT count(*) n FROM outbox')).n, 0);
  hook.closeAllConnections(); hook.close(); await call('a', 'PATCH', cfg, { webhookUrl: '' });
});
test('a nomination needs the nominee, and closed requests lose personal details after a year', async () => {
  const p = `/v1/${site.key}/requests`, base = { type: 'nominate', name: 'Rao', contact: 'rao@x.in' }; assert.equal((await call('', 'POST', p, base)).status, 400);
  assert.equal((await call('', 'POST', p, { ...base, nomineeName: 'Meera', nomineeContact: '9812345678' })).status, 201);
  const row = async () => (await app.db.get("SELECT * FROM requests WHERE type='nominate'")); assert.match((await row()).details, /Meera, \+919812345678/);
  await call('a', 'PATCH', `/api/sites/${site.id}/requests/${(await row()).id}`, { status: 'closed' });
  await app.housekeeping(); assert.equal((await row()).contact, 'rao@x.in'); await app.housekeeping(Date.now() + 366 * 86400e3); assert.equal((await row()).contact, ''); assert.equal((await row()).details, '');
});
test('breach records belong to one account, and contact details of each notice are kept as proof', async () => {
  const p = `/api/sites/${site.id}/breaches`; for (const w of ['a', 'b']) { delete jar[w]; await call(w, 'POST', '/api/login', { email: w + '@x.in', password: 'long enough pw' }); }
  assert.equal((await call('a', 'POST', p, { aware: Date.now() + 864e5 })).status, 400); const { body } = await call('a', 'POST', p, { aware: Date.now(), data: { what: 'Laptop lost', extra: 'x' } });
  assert.equal((await call('a', 'GET', p)).body[0].data.what, 'Laptop lost'); assert.equal((await call('b', 'GET', p)).status, 404); assert.equal((await call('b', 'PATCH', `${p}/${body.id}`, { closed: true })).status, 404);
  await call('a', 'PATCH', '/api/sites/' + site.id, { contactName: 'New Person' }); assert.match((await app.db.get('SELECT details FROM notice_details ORDER BY seq DESC')).details, /New Person/);
});
test('password reset by email: one use, one hour, same answer for strangers, and it ends old sessions', async () => {
  const sent = [], a = await createApp({ db: tempDb(), secret: 's', publicUrl: 'https://t.test', resetPause: 30, mail: async (m) => { sent.push(m); } });
  await new Promise((ok) => a.server.listen(0, '127.0.0.1', ok)); const base = 'http://127.0.0.1:' + a.server.address().port;
  const go = async (p, b, cookie) => { const r = await fetch(base + p, { method: b ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: b && JSON.stringify(b) }); return { status: r.status, body: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };
  const up = await go('/api/signup', { email: 'o@x.in', password: 'first password' }); assert.match(up.body.recoveryCode, /^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/);
  const known = await go('/api/forgot', { email: 'O@x.in' }), unknown = await go('/api/forgot', { email: 'nobody@x.in' }); assert.deepEqual([known.status, known.body], [unknown.status, unknown.body]); assert.equal(sent.length, 1);
  const token = /https:\/\/t\.test\/app#\/reset\/([\w-]+)/.exec(sent[0].text)[1]; assert.ok(!JSON.stringify(await a.db.all('SELECT * FROM resets')).includes(token), 'only a hash is stored');
  assert.equal((await go('/api/reset', { token, password: 'short' })).status, 400); assert.equal((await go('/api/reset', { token, password: 'second password' })).status, 200);
  assert.equal((await go('/api/reset', { token, password: 'third password' })).status, 400); assert.equal((await go('/api/me', null, up.cookie)).status, 401);
  assert.equal((await go('/api/login', { email: 'o@x.in', password: 'first password' })).status, 401); assert.equal((await go('/api/login', { email: 'o@x.in', password: 'second password' })).status, 200);
  await go('/api/forgot', { email: 'o@x.in' }); const late = /reset\/([\w-]+)/.exec(sent.at(-1).text)[1]; await a.db.run('UPDATE resets SET expires=1'); assert.equal((await go('/api/reset', { token: late, password: 'fourth password' })).status, 400);
  // recovery code: any spacing or case, works once, then a new one replaces it
  const typed = up.body.recoveryCode.toLowerCase().replaceAll('-', ' '); assert.equal((await go('/api/recover', { email: 'other@x.in', code: typed, password: 'fifth password' })).status, 400);
  const rec = await go('/api/recover', { email: 'o@x.in', code: typed, password: 'fifth password' }); assert.equal(rec.status, 200); assert.notEqual(rec.body.recoveryCode, up.body.recoveryCode); assert.equal((await go('/api/recover', { email: 'o@x.in', code: typed, password: 'sixth password' })).status, 400);
  assert.equal((await go('/api/password', { current: 'wrong', password: 'seventh password' }, rec.cookie)).status, 400); assert.equal((await go('/api/password', { current: 'fifth password', password: 'seventh password' }, rec.cookie)).status, 200); assert.equal((await go('/api/me', null, rec.cookie)).status, 401);
  a.server.closeAllConnections(); a.server.close();
});
test('without an email service the app says so, and the public pages carry the company details', async () => {
  assert.equal((await call('', 'POST', '/api/forgot', { email: 'a@x.in' })).status, 503); assert.equal((await call('', 'GET', '/api/meta')).body.mail, false);
  for (const [p, re] of [['/pricing', /₹999/], ['/security', /responsible-disclosure/], ['/privacy', /Grievance Officer/], ['/', /Trinetrix Intelligence/], ['/.well-known/security.txt', /Contact: mailto:/]]) { const t = await (await fetch(api + p)).text(); assert.match(t, re, p); assert.ok(!t.includes('{{'), p); }
});
