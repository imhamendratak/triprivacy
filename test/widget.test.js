'use strict';
const { tempDb } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert');
const { chromium } = require('playwright');
const { createApp } = require('../src/server');
const { createShop } = require('../demo/shop');
const listen = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(s.address().port)));
const TRACK = /googletagmanager|facebook|moengage|youtube|evil/;
let app, shop, shopUrl, api, browser, cookie, site;

const call = async (m, p, b, h = {}) => { const r = await fetch(api + p, { method: m, headers: { ...(b ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...h }, body: b && JSON.stringify(b) }); if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]; return { status: r.status, body: await r.json().catch(() => null) }; };
async function visitor(opt = {}) {
  const ctx = await browser.newContext({ locale: 'en-IN', ...opt }), hits = [];
  await ctx.route((u) => !['127.0.0.1', 'localhost'].includes(u.hostname), (r) => { hits.push(r.request().url()); return r.fulfill({ contentType: 'text/javascript', body: `window.__ran=(window.__ran||[]).concat(${JSON.stringify(new URL(r.request().url()).hostname)});document.cookie='_fbp=1;path=/'` }); });
  return { ctx, page: await ctx.newPage(), hits, track: () => hits.filter((u) => TRACK.test(u)) };
}

test.before(async () => {
  const s0 = createShop(), port = await listen(s0); s0.close(); shopUrl = `http://localhost:${port}/`;
  app = await createApp({ db: tempDb(), secret: 'test', get publicUrl() { return api; }, allowHosts: [`localhost:${port}`] });
  api = `http://localhost:${await listen(app.server)}`;
  browser = await chromium.launch();
  await call('POST', '/api/signup', { email: 'owner@example.in', password: 'correct horse battery' });
  const { body } = await call('POST', '/api/sites', { url: shopUrl });
  await call('PATCH', `/api/sites/${body.id}`, { business: 'Neem & Nari', formOptIn: true, contactName: 'Asha Rao', vendors: ['ga', 'meta', 'moengage', 'youtube', 'razorpay'].map((id) => ({ id })) });
  site = (await call('GET', `/api/sites/${body.id}`)).body;
  shop = createShop({ tag: site.snippet });
  await new Promise((ok) => shop.listen(port, '127.0.0.1', ok));
});
test.after(async () => { await browser.close(); shop.closeAllConnections(); shop.close(); app.server.closeAllConnections(); app.server.close(); });
const records = async () => (await call('GET', `/api/sites/${site.id}/records`)).body;

test('before any choice: no tracker code runs, payment still loads', async () => {
  const v = await visitor(); await v.page.goto(shopUrl); await v.page.getByRole('dialog').waitFor(); await v.page.waitForTimeout(500);
  assert.deepEqual(await v.page.evaluate(() => window.__ran), ['checkout.razorpay.com']);
  assert.deepEqual(v.track(), [], 'no request may even leave the browser');
  await v.ctx.close();
});
test('reject keeps everything off and is remembered', async () => {
  const v = await visitor(); await v.page.goto(shopUrl); await v.page.getByRole('button', { name: 'Reject all' }).click();
  await v.page.goto(shopUrl + 'products/kurta'); await v.page.waitForTimeout(500);
  assert.equal(await v.page.getByRole('dialog').count(), 0); assert.deepEqual(v.track(), []);
  await v.page.getByRole('button', { name: 'Chat, video and maps · Choose' }).click(); await v.page.getByRole('button', { name: 'Allow all' }).click(); await v.page.waitForTimeout(400);
  assert.ok(v.hits.some((u) => /youtube/.test(u))); assert.equal(await v.page.locator('.triprivacy-hold').count(), 0);
  await v.ctx.close();
});
test('allow all releases trackers; withdrawing stops them and clears cookies', async () => {
  const v = await visitor(); await v.page.goto(shopUrl); await v.page.getByRole('button', { name: 'Allow all' }).click();
  await v.page.waitForFunction(() => (window.__ran || []).length >= 4);
  const ran = await v.page.evaluate(() => window.__ran);
  for (const h of ['www.googletagmanager.com', 'connect.facebook.net', 'cdn.moengage.com']) assert.ok(ran.includes(h), h);
  assert.ok((await v.page.evaluate(() => document.cookie)).includes('_fbp'));
  await v.page.getByRole('button', { name: 'Privacy choices' }).click();
  await Promise.all([v.page.waitForEvent('load'), v.page.getByRole('button', { name: 'Reject all' }).click()]);
  v.hits.length = 0; await v.page.reload(); await v.page.waitForTimeout(500);
  assert.deepEqual(v.track(), []);
  const r = await records(); assert.equal(r.recent[0].action, 'withdraw'); assert.ok(r.chain.ok);
  await v.ctx.close();
});
test('choosing one purpose releases only that one, and switches start off', async () => {
  const v = await visitor(); await v.page.goto(shopUrl); await v.page.getByRole('button', { name: 'Choose' }).click();
  const sw = v.page.getByRole('switch'); assert.equal(await sw.count(), 4);
  for (let i = 0; i < 4; i++) assert.equal(await sw.nth(i).isChecked(), false);
  await v.page.getByRole('switch', { name: 'Measuring site use' }).check(); await v.page.getByRole('button', { name: 'Save my choices' }).click();
  await v.page.waitForTimeout(500);
  assert.ok(v.track().length && v.track().every((u) => /googletagmanager/.test(u)), v.track().join());
  await v.ctx.close();
});
test('a tracker the notice does not mention stays blocked after Allow all', async () => {
  const v = await visitor(); await v.page.goto(shopUrl); await v.page.getByRole('button', { name: 'Allow all' }).click(); await v.page.waitForTimeout(300);
  await v.page.evaluate(() => { const s = document.createElement('script'); s.src = 'https://static.hotjar.com/c/hotjar.js'; document.head.append(s); new Image().src = 'https://bat.bing.com/a.gif'; });
  await v.page.waitForTimeout(300); assert.ok(!v.hits.some((u) => /hotjar|bing/.test(u)));
  await v.ctx.close();
});
test('Hindi phone gets Hindi; Urdu is right to left', async () => {
  const v = await visitor({ locale: 'hi-IN' }); await v.page.goto(shopUrl);
  await v.page.getByRole('button', { name: 'सभी को मना करें' }).waitFor();
  await v.page.getByRole('combobox').selectOption('ur'); await v.page.getByRole('button', { name: 'سب کو مسترد کریں' }).waitFor();
  assert.equal(await v.page.getByRole('dialog').getAttribute('dir'), 'rtl');
  await v.ctx.close();
});
test('form opt-in starts empty, records the number as a hash, and can be withdrawn by the customer', async () => {
  const v = await visitor(); await v.page.goto(shopUrl); await v.page.getByRole('button', { name: 'Reject all' }).click();
  const cb = v.page.locator('.triprivacy-optin input'); assert.equal(await cb.isChecked(), false);
  await v.page.locator('[name=phone]').fill('098765 43210'); await cb.check();
  await Promise.all([v.page.waitForURL(/thanks/), v.page.getByRole('button', { name: 'Sign up' }).click()]); await v.page.waitForTimeout(400);
  const look = async (c) => (await call('POST', `/api/sites/${site.id}/lookup`, { contact: c })).body;
  assert.equal((await look('+91 98765-43210')).granted.messaging, true);
  assert.ok(!JSON.stringify((await app.db.all('SELECT * FROM consents'))).includes('9876543210'));
  await v.page.goto(`${api}/p/${site.key}`); await v.page.getByLabel('Withdraw my consent').check(); await v.page.getByLabel('Your name').fill('Asha'); await v.page.getByLabel('Mobile number or email', { exact: true }).fill('9876543210');
  await v.page.getByRole('button', { name: 'Send request' }).click(); await v.page.getByText(/TP-[0-9A-F]{10}/).waitFor();
  assert.equal((await look('9876543210')).granted.messaging, false);
  await v.ctx.close();
});
test('changing the notice asks again; restyling does not', async () => {
  const v = await visitor(); await v.page.goto(shopUrl); await v.page.getByRole('button', { name: 'Reject all' }).click();
  await call('PATCH', `/api/sites/${site.id}`, { accent: '#113355' }); await v.page.waitForTimeout(100);
  await v.ctx.clearCookies(); const fresh = async () => { const p = await v.ctx.newPage(); await p.route('**/w/*.js', async (r) => r.fulfill({ response: await r.fetch() })); await p.goto(shopUrl); await p.waitForTimeout(500); const n = await p.getByRole('dialog').count(); await p.close(); return n; };
  const cdp = await v.ctx.newCDPSession(v.page); await cdp.send('Network.clearBrowserCache');
  assert.equal(await fresh(), 0);
  await call('PATCH', `/api/sites/${site.id}`, { vendors: [...site.config.vendors, { id: 'clarity' }] }); await cdp.send('Network.clearBrowserCache');
  assert.equal(await fresh(), 1);
  await v.ctx.close();
});
test('the first screen names a contact, as section 6(3) asks', async () => {
  const v = await visitor(); await v.page.goto(shopUrl); await v.page.getByRole('dialog').getByText('Asha Rao').waitFor(); await v.ctx.close();
});
test('under 18: tracking stays off, nothing is sent to us, and the page code cannot override it', async () => {
  const v = await visitor(), before = (await app.db.get('SELECT count(*) n FROM consents')).n; await v.page.goto(shopUrl);
  await v.page.getByRole('button', { name: 'I am under 18' }).click(); await v.page.evaluate(() => window.TriPrivacy.set({ analytics: true, advertising: true }));
  await v.page.goto(shopUrl + 'products/kurta'); await v.page.waitForTimeout(400);
  assert.equal(await v.page.getByRole('dialog').count(), 0); assert.deepEqual(v.track(), []); assert.equal((await app.db.get('SELECT count(*) n FROM consents')).n, before);
  await v.page.goto(shopUrl); assert.equal(await v.page.locator('.triprivacy-optin').count(), 0);
  await v.page.getByRole('button', { name: 'Privacy choices' }).click(); assert.equal(await v.page.getByRole('switch').count(), 0); assert.equal(await v.page.getByRole('button', { name: 'Allow all' }).count(), 0);
  await v.page.getByRole('button', { name: 'I am 18 or older' }).click(); await v.page.getByRole('button', { name: 'Allow all' }).waitFor();
  await v.ctx.close();
});
