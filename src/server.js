'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const { open } = require('./db');
const makeLedger = require('./ledger');
const { LANGS, MISSING, REV } = require('./i18n');
const { cleanConfig, buildNotice, buildRules, buildCookies, HOST } = require('./notice');
const { BY_ID, PURPOSES, DATA_ITEMS, matchRule } = require('./vendors');
const { privacyCentre } = require('./centre');
const { readiness, OPTIONAL } = require('./law');
const makeWebhooks = require('./webhook');
const makeMailer = require('./mail');
const { COMPANY, fill } = require('./pages');
const scrypt = promisify(crypto.scrypt);
const ROOT = path.join(__dirname, '..');
const DAY = 86400e3;
const TYPES = ['access', 'correct', 'erase', 'withdraw', 'grievance', 'nominate'];
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const id = (n = 12) => crypto.randomBytes(n).toString('base64url');

class Fail extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function createApp(opt = {}) {
  const dataDir = opt.dataDir || process.env.DATA_DIR || path.join(ROOT, 'data');
  const E = process.env, onVercel = !!E.VERCEL;
  const host = E.VERCEL_ENV === 'production' ? E.VERCEL_PROJECT_PRODUCTION_URL : E.VERCEL_URL;
  const publicUrl = () => (opt.publicUrl || E.PUBLIC_URL || (host ? `https://${host}` : `http://localhost:${opt.port || E.PORT || 4000}`)).replace(/\/$/, '');
  const trustProxy = opt.trustProxy ?? (onVercel || E.TRUST_PROXY === '1');
  const allowHosts = opt.allowHosts || (process.env.SCAN_ALLOW_HOSTS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const runScan = opt.scan || ((url, o) => require('./scanner').scan(url, { allowHosts, ...o }));
  // Losing this secret makes phone and email lookups impossible, so it is created once and kept.
  const secret = opt.secret || E.TRIPRIVACY_SECRET || (() => {
    if (onVercel) throw new Error('Set TRIPRIVACY_SECRET. There is no disk here to keep a generated one.');
    const f = path.join(dataDir, 'secret');
    fs.mkdirSync(dataDir, { recursive: true });
    if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
    return fs.readFileSync(f, 'utf8').trim();
  })();
  const dbUrl = opt.db || E.TURSO_DATABASE_URL;
  if (!dbUrl && onVercel) throw new Error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN. There is no disk here to keep a local database.');
  const db = await open({ url: dbUrl || 'file:' + path.join(dataDir, 'triprivacy.db'), authToken: opt.db ? undefined : E.TURSO_AUTH_TOKEN });
  const ledger = makeLedger(db, secret);
  const hooks = makeWebhooks(db, secret, { allowHosts, ...(opt.webhookUpstream !== undefined ? { upstream: opt.webhookUpstream } : {}) });
  await db.run('INSERT OR IGNORE INTO wording VALUES(?,?,?)', REV, JSON.stringify(LANGS), Date.now());
  const mail = makeMailer(opt.mail), pause = opt.resetPause ?? 2000;
  const widgetSrc = fs.readFileSync(path.join(ROOT, 'widget/widget.js'), 'utf8');

  /* ---------- helpers ---------- */
  // Sign-in, scans and requests are counted in the database, so the limit holds across servers.
  // Consent is counted in memory: it is frequent, harmless, and must stay fast.
  const buckets = new Map();
  async function limit(req, name, max, windowMs) {
    const now = Date.now(), k = name + '|' + sha(secret + clientIp(req)).slice(0, 24); let n;
    if (name === 'consent') {
      const b = buckets.get(k);
      if (!b || b.reset < now) { if (buckets.size > 50000) buckets.clear(); buckets.set(k, { n: n = 1, reset: now + windowMs }); } else n = ++b.n;
    } else n = (await db.get('INSERT INTO hits VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN reset<? THEN 1 ELSE n+1 END, reset=CASE WHEN reset<? THEN excluded.reset ELSE reset END RETURNING n', k, now + windowMs, now, now)).n;
    if (n > max) throw new Fail(429, 'Too many attempts. Please wait a few minutes and try again.');
  }
  // Behind one reverse proxy, the last X-Forwarded-For entry is the one our proxy wrote.
  const clientIp = (req) => (trustProxy && (req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress;
  async function body(req, max = 64 * 1024) {
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) throw new Fail(415, 'Send JSON.');
    let n = 0; const chunks = [];
    for await (const c of req) { n += c.length; if (n > max) throw new Fail(413, 'That is too large.'); chunks.push(c); }
    try { const j = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (j && typeof j === 'object' && !Array.isArray(j)) return j; } catch { /* below */ }
    throw new Fail(400, 'That is not valid JSON.');
  }
  const send = (res, status, data, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }); res.end(JSON.stringify(data)); };
  const siteByKey = async (key) => { const s = await db.get('SELECT * FROM sites WHERE key=?', key); if (!s) throw new Fail(404, 'Unknown site key.'); s.config = cleanConfig(JSON.parse(s.config), s.domain); return s; };
  async function currentNotice(site) {
    const n = buildNotice(site.config);
    await db.run('INSERT OR IGNORE INTO notices VALUES(?,?,?,?)', site.id, n.version, JSON.stringify(n.content), Date.now());
    // Contact, reply time and languages do not change what people agreed to, but section 6(10) proof needs them on file.
    const c = site.config, details = JSON.stringify({ contactName: c.contactName, contactEmail: c.contactEmail, contactPhone: c.contactPhone, replyDays: c.replyDays, audience: c.audience, langs: c.langs });
    const last = await db.get('SELECT version, details FROM notice_details WHERE site_id=? ORDER BY seq DESC LIMIT 1', site.id);
    if (!last || last.version !== n.version || last.details !== details) await db.run('INSERT INTO notice_details(site_id,version,details,created) VALUES(?,?,?,?)', site.id, n.version, details, Date.now());
    return n;
  }
  const onDomain = (host, domain) => host === domain || host.endsWith('.' + domain);
  const domainOf = (raw) => {
    let u; try { u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw); } catch { throw new Fail(400, 'Enter a website address, like yourshop.in'); }
    if (u.username || u.password || !/^https?:$/.test(u.protocol)) throw new Fail(400, 'Enter a website address, like yourshop.in');
    const h = u.hostname.toLowerCase();
    if (!HOST.test(h) && !allowHosts.includes(`${h}:${u.port}`)) throw new Fail(400, 'Enter a public website address, like yourshop.in');
    return { url: u.href, domain: h.replace(/^www\./, '') };
  };

  /* ---------- scans ---------- */
  // A scan runs inside POST /api/scan/:id/run, which stays open until it finishes. That works on a normal server
  // and on Vercel, where work left over after an answer is not reliable. Anyone else asking for the same scan just polls.
  const STALE = 150e3; let active = 0; const waiting = [];
  const slot = () => new Promise((ok) => { const take = () => { active++; ok(() => { active--; if (waiting.length) waiting.shift()(); }); }; if (active < 2) take(); else waiting.push(take); });
  async function enqueue(url, site) {
    const scanId = id();
    await db.run('INSERT INTO scans(id,url,site_id,status,created) VALUES(?,?,?,?,?)', scanId, url, site ? site.id : null, 'queued', Date.now());
    return { id: scanId };
  }
  async function scanState(scanId) {
    const s = await db.get('SELECT id,url,status,result,created,started FROM scans WHERE id=?', scanId);
    if (!s) throw new Fail(404, 'Scan not found.');
    const dead = (s.status === 'running' && s.started < Date.now() - STALE) || (s.status === 'queued' && s.created < Date.now() - 600e3);
    return { id: s.id, url: s.url, status: dead ? 'failed' : s.status, result: dead ? { error: 'The scan was interrupted. Please run it again.' } : s.result && JSON.parse(s.result) };
  }
  async function perform(scanId, onProgress) {
    if (waiting.length >= 10) throw new Fail(503, 'Many scans are running right now. Please try again in a minute.');
    if (active >= 2) onProgress({ step: 'queue' });
    const release = await slot();
    try {
      const job = await db.get("UPDATE scans SET status='running', started=? WHERE id=? AND status='queued' RETURNING url, site_id", Date.now(), scanId);
      if (!job) return;
      try {
        const r = await runScan(job.url, { onProgress });
        await db.run("UPDATE scans SET status='done', result=? WHERE id=?", JSON.stringify(r), scanId);
        if (job.site_id && r.triprivacy) await db.run('UPDATE sites SET installed=? WHERE id=? AND key=?', Date.now(), job.site_id, r.triprivacy);
      } catch (e) {
        const m = /ERR_(NAME|TUNNEL|CONNECTION|ADDRESS|PROXY)/.test(e.message) ? 'We could not reach that site. Check the address and that it is live.' : /ERR_CERT|ERR_SSL/.test(e.message) ? 'The site has a certificate problem, so we did not open it.' : /launch|executable|browser has been closed/i.test(e.message) ? (console.error(e), 'The scanner could not start. Please try again in a minute.') : e.message.split('\n')[0].slice(0, 200);
        await db.run("UPDATE scans SET status='failed', result=? WHERE id=?", JSON.stringify({ error: m }), scanId);
      }
    } finally { release(); }
  }
  const vendorsFromScan = (r) => [...r.vendors.filter((v) => v.purpose !== 'infra').map((v) => ({ id: v.id })), ...r.unknown.map((h) => ({ id: h }))];

  /* ---------- accounts ---------- */
  const hashPw = async (pw, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + (await scrypt(pw, salt, 64)).toString('hex');
  const DUMMY = 'x:' + '0'.repeat(128);
  async function checkPw(pw, stored) { const h = await hashPw(pw, stored.split(':')[0]); return h.length === stored.length && crypto.timingSafeEqual(Buffer.from(h), Buffer.from(stored)); }
  const cookieFlags = () => `; Path=/; HttpOnly; SameSite=Lax${publicUrl().startsWith('https') ? '; Secure' : ''}`;
  async function login(res, userId, email, extra = {}) {
    const tok = id(32); await db.run('DELETE FROM sessions WHERE expires<?', Date.now());
    await db.run('INSERT INTO sessions VALUES(?,?,?)', sha(tok), userId, Date.now() + 14 * DAY);
    send(res, 200, { email, ...extra }, { 'Set-Cookie': `tp_session=${tok}; Max-Age=${14 * 86400}${cookieFlags()}` });
  }
  const goodPw = (pw) => { if (pw.length < 10 || pw.length > 200) throw new Fail(400, 'Use a password with at least 10 characters.'); return pw; };
  // 80 random bits, in letters that are hard to misread. Only a hash is kept.
  const plainCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  async function newRecoveryCode(userId) {
    const code = [...crypto.randomBytes(16)].map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b & 31]).join('').replace(/(.{4})(?=.)/g, '$1-');
    await db.run('INSERT INTO recovery VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash, created=excluded.created', userId, sha(plainCode(code)), Date.now());
    return code;
  }
  // A new password ends every session and every unused reset link.
  async function setPassword(userId, email, pw) {
    await db.run('UPDATE users SET pass=? WHERE id=?', await hashPw(pw), userId);
    await db.run('DELETE FROM sessions WHERE user_id=?', userId); await db.run('DELETE FROM resets WHERE user_id=?', userId);
    if (mail.ready) await mail.send(email, 'Your TriPrivacy password was changed', `The password for your TriPrivacy account was just changed, and every device was signed out.\n\nIf this was not you, write to ${COMPANY.email} straight away.`).catch((e) => console.error(e.message));
  }
  const sessionTok = (req) => (/(?:^|;\s*)tp_session=([\w-]+)/.exec(req.headers.cookie || '') || [])[1];
  async function user(req) {
    const tok = sessionTok(req);
    const u = tok && await db.get('SELECT u.id, u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>?', sha(tok), Date.now());
    if (!u) throw new Fail(401, 'Please log in.');
    return u;
  }
  async function ownSite(req, siteId) {
    const s = await db.get('SELECT * FROM sites WHERE id=? AND user_id=?', siteId, (await user(req)).id);
    if (!s) throw new Fail(404, 'Site not found.');
    s.config = cleanConfig(JSON.parse(s.config), s.domain); return s;
  }
  // The meta line restricts nothing. It makes Chrome hold its preload scanner, which would otherwise fetch
  // hard-coded tracker tags while this script is still downloading. Measured in test/widget.test.js.
  const snippet = (s) => `<meta http-equiv="Content-Security-Policy" content="object-src * data: blob:">\n<script src="${publicUrl()}/w/${s.key}.js"></script>`;
  const lastScan = async (s) => { const l = await db.get("SELECT result FROM scans WHERE site_id=? AND status='done' ORDER BY created DESC LIMIT 1", s.id); return l && JSON.parse(l.result); };
  const log = async (req, s, action) => await db.run('INSERT INTO access_log(site_id,who,action,ts) VALUES(?,?,?,?)', s.id, (await user(req)).email, action, Date.now()); // Rule 6(1)(c)
  const siteView = async (s) => {
    const scan = await lastScan(s), n = await currentNotice(s), overdue = (await db.get("SELECT count(*) n FROM requests WHERE site_id=? AND status='open' AND due<?", s.id, Date.now())).n;
    return { id: s.id, key: s.key, domain: s.domain, config: s.config, installed: s.installed, hasApiKey: !!s.api_key_hash, notice: { version: n.version, ...n.content }, base: publicUrl(), snippet: snippet(s), readiness: readiness(s, scan, overdue), lastCheck: scan && { at: scan.at, leaks: scan.vendors.filter((v) => OPTIONAL.includes(v.purpose)).length }, webhook: { secret: hooks.secretFor(s.id), ...await hooks.health(s.id) },
      openRequests: (await db.get("SELECT count(*) n FROM requests WHERE site_id=? AND status='open'", s.id)).n };
  };

  /* ---------- consent intake ---------- */
  async function takeConsent(site, b, { trusted }) {
    if (typeof b.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(b.id)) throw new Fail(400, 'id must be a UUID.');
    const n = await db.get('SELECT content FROM notices WHERE site_id=? AND version=?', site.id, String(b.version || (trusted ? (await currentNotice(site)).version : '')));
    if (!n) throw new Fail(400, 'Unknown notice version.');
    const version = b.version ? String(b.version) : (await currentNotice(site)).version;
    const offered = JSON.parse(n.content).purposes.map((p) => p.key).filter((k) => k !== 'necessary');
    const decisions = {};
    for (const k of offered) if (b.decisions && typeof b.decisions[k] === 'boolean') decisions[k] = b.decisions[k];
    if (!Object.keys(decisions).length) throw new Fail(400, 'No decision for a purpose in this notice.');
    let subject, kind;
    if (b.contact !== undefined) {
      kind = trusted ? 'api' : 'form';
      if (!trusted && Object.values(decisions).includes(false)) throw new Fail(400, 'Forms can only record a yes.');
      subject = ledger.subjectFor(site.id, b.contact);
      if (!subject) throw new Fail(400, 'Enter a valid mobile number or email address.');
    } else {
      kind = 'visitor';
      if (typeof b.subject !== 'string' || !/^[0-9a-f-]{36}$/i.test(b.subject)) throw new Fail(400, 'subject must be a UUID.');
      subject = 'v_' + b.subject.toLowerCase();
    }
    const vals = Object.values(decisions);
    const action = b.action === 'withdraw' && vals.includes(false) ? 'withdraw' : vals.every(Boolean) ? 'grant' : vals.some(Boolean) ? 'partial' : 'deny';
    const page = typeof b.page === 'string' ? b.page.split(/[?#]/)[0].slice(0, 300) : '';
    const known = await db.get('SELECT 1 FROM consents WHERE site_id=? AND id=?', site.id, b.id.toLowerCase());
    const r = await ledger.append({ site_id: site.id, id: b.id.toLowerCase(), kind, subject, notice_version: version, wording_rev: REV, lang: LANGS[b.lang] ? b.lang : 'en', decisions, action, page });
    // Withdrawals only: a "yes" from a public form could be faked to push strangers into a shop's CRM.
    if (b.contact !== undefined && !known && vals.includes(false)) await hooks.send(site, { event: 'consent.withdrawn', contact: makeLedger.normaliseContact(b.contact), decisions, source: kind, recordId: r.id, noticeVersion: version, at: new Date(r.ts).toISOString() });
    return { id: r.id, ts: r.ts, hash: r.hash };
  }
  async function apiSite(req, key) {
    const site = await siteByKey(key), tok = (/^Bearer (\S+)$/.exec(req.headers.authorization || '') || [])[1];
    if (!tok || !site.api_key_hash || !crypto.timingSafeEqual(Buffer.from(sha(tok)), Buffer.from(site.api_key_hash))) throw new Fail(401, 'Missing or wrong API key.');
    return site;
  }
  const inlineJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  async function widgetFor(site) {
    const c = site.config, n = await currentNotice(site), pick = [...new Set(['en', c.defaultLang])];
    const conf = { key: site.key, api: publicUrl(), version: n.version, rev: REV, business: c.business, contact: [c.contactName, c.contactEmail, c.contactPhone].filter(Boolean).join(', '), services: c.services, askAge: c.audience === 'mixed', accent: c.accent, defaultLang: c.defaultLang, formOptIn: c.formOptIn && c.audience !== 'children',
      langs: c.langs.map((l) => [l, LANGS[l].name, LANGS[l].dir]), strings: Object.fromEntries(pick.map((l) => [l, LANGS[l].s])), purposes: n.content.purposes, rules: buildRules(c).map(([p, k, d]) => [p, [k, d]]), cookies: buildCookies(c) };
    return widgetSrc.replace('/*CONFIG*/', () => inlineJson(conf)).replace('/*MATCH*/', () => matchRule.toString());
  }
  const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };

  /* ---------- routes ---------- */
  const R = [];
  const on = (method, pattern, fn) => R.push([method, new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[\\w-]+)').replace(/\.(?=\w+$)/, '\\.') + '$'), fn]);

  on('POST', '/api/scan', async (req, res) => { await limit(req, 'scan', 8, 10 * 60e3); const b = await body(req); send(res, 202, await enqueue(domainOf(String(b.url || '')).url)); });
  on('GET', '/api/scan/:id', async (req, res, p) => send(res, 200, await scanState(p.id)));
  on('POST', '/api/scan/:id/run', async (req, res, p) => {
    // One JSON object per line: progress as it happens, then the finished scan as { state }.
    const line = (o) => { if (res.destroyed) return; if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' }); res.write(JSON.stringify(o) + '\n'); };
    await perform(p.id, line); line({ state: await scanState(p.id) }); res.end();
  });

  on('POST', '/api/signup', async (req, res) => {
    await limit(req, 'auth', 20, 10 * 60e3);
    const b = await body(req), email = String(b.email || '').trim().toLowerCase(), pw = String(b.password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new Fail(400, 'Enter a valid email address.');
    goodPw(pw);
    if (await db.get('SELECT 1 FROM users WHERE email=?', email)) throw new Fail(409, 'That email already has an account. Log in instead.');
    const pass = await hashPw(pw), uid = id();
    try { await db.run('INSERT INTO users VALUES(?,?,?,?)', uid, email, pass, Date.now()); } catch { throw new Fail(409, 'That email already has an account. Log in instead.'); }
    await login(res, uid, email, { recoveryCode: await newRecoveryCode(uid) });
  });
  on('POST', '/api/login', async (req, res) => {
    await limit(req, 'auth', 20, 10 * 60e3);
    const b = await body(req), u = await db.get('SELECT * FROM users WHERE email=?', String(b.email || '').trim().toLowerCase());
    const ok = await checkPw(String(b.password || '').slice(0, 200), u ? u.pass : DUMMY);
    if (!u || !ok) throw new Fail(401, 'Wrong email or password.');
    await login(res, u.id, u.email);
  });
  // Always the same answer after the same wait, so nobody can use this to find out who has an account.
  on('POST', '/api/forgot', async (req, res) => {
    await limit(req, 'forgot', 5, 60 * 60e3);
    if (!mail.ready) throw new Fail(503, 'Reset by email is not switched on yet. Use your recovery code instead.');
    const email = String((await body(req)).email || '').trim().toLowerCase(), wait = new Promise((r) => setTimeout(r, pause));
    const work = (async () => {
      const u = await db.get('SELECT id FROM users WHERE email=?', email); if (!u) return;
      const tok = id(32); await db.run('DELETE FROM resets WHERE user_id=?', u.id);
      await db.run('INSERT INTO resets VALUES(?,?,?)', sha(tok), u.id, Date.now() + 3600e3);
      await mail.send(email, 'Reset your TriPrivacy password', `Someone asked to reset the password for your TriPrivacy account.\n\nChoose a new password here. The link works once, for one hour:\n${publicUrl()}/app#/reset/${tok}\n\nIf this was not you, ignore this email. Your password has not changed.`);
    })().catch((e) => console.error(e.message));
    await Promise.all([wait, Promise.race([work, wait])]); send(res, 200, { ok: true });
  });
  on('POST', '/api/reset', async (req, res) => {
    await limit(req, 'auth', 20, 10 * 60e3);
    const b = await body(req), pw = goodPw(String(b.password || ''));
    const r = await db.get('DELETE FROM resets WHERE token_hash=? AND expires>? RETURNING user_id', sha(String(b.token || '')), Date.now());
    if (!r) throw new Fail(400, 'This link has expired or was already used. Ask for a new one.');
    const u = await db.get('SELECT id,email FROM users WHERE id=?', r.user_id); await setPassword(u.id, u.email, pw); await login(res, u.id, u.email);
  });
  on('POST', '/api/recover', async (req, res) => {
    await limit(req, 'recover', 10, 60 * 60e3);
    const b = await body(req), pw = goodPw(String(b.password || ''));
    const u = await db.get('SELECT u.id, u.email FROM users u JOIN recovery r ON r.user_id=u.id WHERE u.email=? AND r.code_hash=?', String(b.email || '').trim().toLowerCase(), sha(plainCode(b.code)));
    if (!u) throw new Fail(400, 'That email and recovery code do not match.');
    await setPassword(u.id, u.email, pw); await login(res, u.id, u.email, { recoveryCode: await newRecoveryCode(u.id) }); // each code works once
  });
  // From the account page. Both ask for the current password, so an unlocked laptop is not enough.
  const confirmPw = async (req, b) => { await limit(req, 'auth', 20, 10 * 60e3); const me = await user(req), u = await db.get('SELECT * FROM users WHERE id=?', me.id); if (!(await checkPw(String(b.current || '').slice(0, 200), u.pass))) throw new Fail(400, 'Your current password is not right.'); return u; };
  on('POST', '/api/password', async (req, res) => { const b = await body(req), pw = goodPw(String(b.password || '')), u = await confirmPw(req, b); await setPassword(u.id, u.email, pw); await login(res, u.id, u.email); });
  on('POST', '/api/recovery', async (req, res) => { const u = await confirmPw(req, await body(req)); send(res, 200, { recoveryCode: await newRecoveryCode(u.id) }); });
  on('POST', '/api/logout', async (req, res) => { const t = sessionTok(req); if (t) await db.run('DELETE FROM sessions WHERE token_hash=?', sha(t)); send(res, 200, {}, { 'Set-Cookie': `tp_session=; Max-Age=0${cookieFlags()}` }); });
  on('GET', '/api/me', async (req, res) => { const u = await user(req), r = await db.get('SELECT created FROM recovery WHERE user_id=?', u.id); send(res, 200, { email: u.email, recovery: r ? r.created : null }); });
  on('GET', '/api/meta', async (req, res) => send(res, 200, { mail: mail.ready, contact: COMPANY.email, langs: Object.entries(LANGS).map(([code, l]) => ({ code, name: l.name, dir: l.dir, reviewed: l.reviewed })), missing: MISSING, purposes: PURPOSES.map((k) => ({ key: k, label: LANGS.en.s['p_' + k], about: LANGS.en.s['d_' + k] })), data: DATA_ITEMS.map((k) => ({ key: k, label: LANGS.en.s['x_' + k] })) }));
  on('GET', '/api/preview', async (req, res) => send(res, 200, Object.fromEntries(Object.entries(LANGS).map(([c, l]) => [c, { name: l.name, dir: l.dir, s: l.s }])), { 'Cache-Control': 'public, max-age=3600' }));

  on('GET', '/api/sites', async (req, res) => { const u = await user(req); send(res, 200, await Promise.all((await db.all('SELECT * FROM sites WHERE user_id=? ORDER BY created', u.id)).map(async (s) => { s.config = cleanConfig(JSON.parse(s.config), s.domain); const v = await siteView(s); return { id: v.id, domain: v.domain, business: v.config.business, installed: v.installed, openRequests: v.openRequests, unsorted: v.config.vendors.filter((x) => x.purpose === 'unsorted').length }; }))); });
  on('POST', '/api/sites', async (req, res) => {
    const u = await user(req), b = await body(req);
    const scan = b.scanId && await db.get("SELECT * FROM scans WHERE id=? AND status='done'", String(b.scanId)), r = scan && JSON.parse(scan.result);
    const { domain } = domainOf(r ? r.url : String(b.url || ''));
    const dup = await db.get('SELECT id FROM sites WHERE user_id=? AND domain=?', u.id, domain);
    if (dup) return send(res, 200, { id: dup.id });
    if ((await db.get('SELECT count(*) n FROM sites WHERE user_id=?', u.id)).n >= 50) throw new Fail(400, 'You have reached the limit of 50 sites.');
    const siteId = id(), cfg = cleanConfig({ vendors: r ? vendorsFromScan(r) : [], contactEmail: u.email }, domain);
    await db.run('INSERT INTO sites(id,key,user_id,domain,config,created) VALUES(?,?,?,?,?,?)', siteId, 'tp_' + id(9).replace(/[-_]/g, 'x'), u.id, domain, JSON.stringify(cfg), Date.now());
    if (scan) await db.run('UPDATE scans SET site_id=? WHERE id=? AND site_id IS NULL', siteId, scan.id);
    await currentNotice({ id: siteId, config: cfg });
    send(res, 201, { id: siteId });
  });
  on('GET', '/api/sites/:id', async (req, res, p) => { send(res, 200, await siteView(await ownSite(req, p.id))); });
  on('PATCH', '/api/sites/:id', async (req, res, p) => { const s = await ownSite(req, p.id), b = await body(req);
    if (b.webhookUrl) { let u; try { u = new URL(b.webhookUrl); } catch { throw new Fail(400, 'Enter the full webhook address, starting with https://'); } if (u.protocol !== 'https:' && !allowHosts.includes(u.host)) throw new Fail(400, 'The webhook address must start with https://'); }
    s.config = cleanConfig({ ...s.config, ...b }, s.domain); await db.run('UPDATE sites SET config=? WHERE id=?', JSON.stringify(s.config), s.id); send(res, 200, await siteView(s)); });
  on('POST', '/api/sites/:id/scan', async (req, res, p) => {
    const s = await ownSite(req, p.id); await limit(req, 'scan', 8, 10 * 60e3);
    const prev = await db.get('SELECT url FROM scans WHERE site_id=? ORDER BY created DESC LIMIT 1', s.id);
    send(res, 202, await enqueue(prev ? prev.url : domainOf(s.domain).url, s));
  });
  on('POST', '/api/sites/:id/key', async (req, res, p) => { const s = await ownSite(req, p.id); await log(req, s, 'Created an API key'); const k = 'tpsk_' + id(24); await db.run('UPDATE sites SET api_key_hash=? WHERE id=?', sha(k), s.id); send(res, 200, { apiKey: k }); });
  on('GET', '/api/sites/:id/records', async (req, res, p) => {
    const s = await ownSite(req, p.id); await log(req, s, 'Opened consent records'); const latest = {}, yes = {}, asked = {}, langs = {};
    for (const r of (await db.all("SELECT subject, decisions, lang FROM consents WHERE site_id=? AND kind='visitor' AND ts>? ORDER BY seq", s.id, Date.now() - 30 * DAY))) latest[r.subject] = r;
    for (const r of Object.values(latest)) { langs[r.lang] = (langs[r.lang] || 0) + 1; for (const [k, v] of Object.entries(JSON.parse(r.decisions))) { asked[k] = (asked[k] || 0) + 1; if (v) yes[k] = (yes[k] || 0) + 1; } }
    send(res, 200, { chain: await ledger.verify(s.id), access: await db.all('SELECT who,action,ts FROM access_log WHERE site_id=? ORDER BY seq DESC LIMIT 20', s.id), visitors: Object.keys(latest).length, asked, yes, langs, recent: (await db.all('SELECT id,ts,kind,subject,action,decisions,lang,page,notice_version,hash FROM consents WHERE site_id=? ORDER BY seq DESC LIMIT 50', s.id)).map((r) => ({ ...r, decisions: JSON.parse(r.decisions) })) });
  });
  on('POST', '/api/sites/:id/lookup', async (req, res, p) => { const s = await ownSite(req, p.id); await log(req, s, 'Looked up a customer'); const r = await ledger.status(s.id, (await body(req)).contact); if (!r) throw new Fail(400, 'Enter a valid mobile number or email address.'); send(res, 200, r); });
  on('GET', '/api/sites/:id/records.csv', async (req, res, p) => {
    const s = await ownSite(req, p.id); await log(req, s, 'Downloaded all records'); const cols = ['id', 'ts', 'kind', 'subject', 'action', 'decisions', 'lang', 'page', 'notice_version', 'wording_rev', 'prev_hash', 'hash'];
    const cell = (v) => { v = String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="consents-${s.domain}.csv"`, 'Cache-Control': 'no-store' });
    res.write(cols.join(',') + '\n');
    for await (const r of ledger.records(s.id)) res.write(cols.map((c) => cell(c === 'ts' ? new Date(r.ts).toISOString() : r[c])).join(',') + '\n');
    res.end();
  });
  on('GET', '/api/sites/:id/requests', async (req, res, p) => { const s = await ownSite(req, p.id); await log(req, s, 'Opened customer requests'); send(res, 200, await db.all("SELECT * FROM requests WHERE site_id=? ORDER BY status='open' DESC, due LIMIT 500", s.id)); });
  on('PATCH', '/api/sites/:id/requests/:rid', async (req, res, p) => {
    const s = await ownSite(req, p.id), b = await body(req), done = b.status === 'closed';
    const r = await db.run('UPDATE requests SET status=?, note=?, closed=? WHERE id=? AND site_id=?', done ? 'closed' : 'open', String(b.note || '').slice(0, 2000), done ? Date.now() : null, p.rid, s.id);
    if (!r.changes) throw new Fail(404, 'Request not found.'); send(res, 200, {});
  });

  // Section 8(6) and Rule 7: what happened, when we knew, and what was sent.
  const BREACH = ['what', 'when', 'where', 'people', 'data', 'effect', 'done', 'advice', 'cause', 'who', 'prevent'];
  const breachData = (b) => Object.fromEntries(BREACH.map((k) => [k, String((b.data || {})[k] || '').slice(0, 4000)]));
  const breachView = (r) => ({ ...r, data: JSON.parse(r.data) });
  on('GET', '/api/sites/:id/breaches', async (req, res, p) => { const s = await ownSite(req, p.id); send(res, 200, (await db.all('SELECT id,aware,data,created,closed FROM breaches WHERE site_id=? ORDER BY aware DESC', s.id)).map(breachView)); });
  on('POST', '/api/sites/:id/breaches', async (req, res, p) => {
    const s = await ownSite(req, p.id), b = await body(req), aware = Number(b.aware);
    if (!Number.isFinite(aware) || aware > Date.now() + 3600e3 || aware < Date.now() - 3650 * DAY) throw new Fail(400, 'Enter when you found out. It cannot be in the future.');
    const bid = id(); await db.run('INSERT INTO breaches(id,site_id,aware,data,created) VALUES(?,?,?,?,?)', bid, s.id, aware, JSON.stringify(breachData(b)), Date.now()); await log(req, s, 'Recorded a data breach'); send(res, 201, { id: bid });
  });
  on('PATCH', '/api/sites/:id/breaches/:bid', async (req, res, p) => {
    const s = await ownSite(req, p.id), b = await body(req), r = await db.get('SELECT * FROM breaches WHERE id=? AND site_id=?', p.bid, s.id); if (!r) throw new Fail(404, 'Breach not found.');
    await db.run('UPDATE breaches SET data=?, closed=? WHERE id=?', b.data ? JSON.stringify(breachData(b)) : r.data, b.closed === true ? Date.now() : b.closed === false ? null : r.closed, r.id); send(res, 200, {});
  });

  // --- used by the visitor's browser
  on('GET', '/w/:key.js', async (req, res, p) => { const js = await widgetFor(await siteByKey(p.key)), gz = /\bgzip\b/.test(req.headers['accept-encoding'] || ''); res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'Vercel-CDN-Cache-Control': 'max-age=60, stale-while-revalidate=300, stale-if-error=86400', 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin', Vary: 'Accept-Encoding', ...(gz ? { 'Content-Encoding': 'gzip' } : {}) }); res.end(gz ? zlib.gzipSync(js) : js); });
  on('GET', '/v1/lang/:code.json', async (req, res, p) => { if (!LANGS[p.code]) throw new Fail(404, 'Unknown language.'); send(res, 200, LANGS[p.code].s, { ...CORS, 'Cache-Control': 'public, max-age=86400' }); });
  on('POST', '/v1/:key/consents', async (req, res, p) => {
    if (req.headers.authorization) return send(res, 201, await takeConsent(await apiSite(req, p.key), await body(req), { trusted: true }));
    await limit(req, 'consent', 60, 60e3);
    const site = await siteByKey(p.key); let host; try { host = new URL(req.headers.origin).hostname; } catch { throw new Fail(403, 'Unknown origin.'); }
    if (!onDomain(host, site.domain)) throw new Fail(403, 'This key belongs to another website.');
    const out = await takeConsent(site, await body(req, 8192), { trusted: false });
    if (!site.installed) await db.run('UPDATE sites SET installed=? WHERE id=?', Date.now(), site.id);
    send(res, 201, out, CORS);
  });
  on('GET', '/v1/:key/notice', async (req, res, p, u) => {
    const site = await siteByKey(p.key), n = await currentNotice(site), l = LANGS[u.searchParams.get('lang')] ? u.searchParams.get('lang') : site.config.defaultLang, s = LANGS[l].s, fill = (x) => x.replace(/\{site\}/g, () => site.config.business);
    send(res, 200, { version: n.version, lang: l, dir: LANGS[l].dir, languages: site.config.langs, title: s.title, intro: fill(s.intro), decline: s.free, withdraw: s.withdraw, afterWithdrawal: s.after, complain: s.complain, services: site.config.services, askAge: site.config.audience === 'mixed' ? { under18: s.child, adult: s.adult } : null, replyWithinDays: site.config.replyDays, formLabel: fill(s.form), contact: { name: site.config.contactName, email: site.config.contactEmail, phone: site.config.contactPhone }, privacyCentre: `${publicUrl()}/p/${site.key}?lang=${l}`,
      purposes: n.content.purposes.map((x) => ({ key: x.key, title: s['p_' + x.key], description: s['d_' + x.key], optional: x.key !== 'necessary', data: x.data.map((d) => s['x_' + d]), sharedWith: x.vendors })) }, CORS);
  });
  on('POST', '/v1/:key/lookup', async (req, res, p) => { const s = await apiSite(req, p.key), r = await ledger.status(s.id, (await body(req)).contact); if (!r) throw new Fail(400, 'Enter a valid mobile number or email address.'); send(res, 200, r); });
  on('POST', '/v1/:key/requests', async (req, res, p) => {
    await limit(req, 'request', 6, 60 * 60e3);
    const site = await siteByKey(p.key), b = await body(req, 16384), contact = makeLedger.normaliseContact(b.contact), name = String(b.name || '').trim().slice(0, 120);
    if (!TYPES.includes(b.type)) throw new Fail(400, 'Choose what you want to do.');
    if (!name) throw new Fail(400, 'Enter your name.');
    if (!contact) throw new Fail(400, 'Enter a valid mobile number or email address.');
    let details = String(b.details || '').slice(0, 4000);
    if (b.type === 'nominate') {
      const who = String(b.nomineeName || '').trim().slice(0, 120), how = makeLedger.normaliseContact(b.nomineeContact);
      if (!who || !how) throw new Fail(400, 'Enter the name and the mobile number or email of the person you nominate.');
      details = `Nominee: ${who}, ${how}\n${details}`.trim();
    }
    const now = Date.now(), ref = 'TP-' + crypto.randomBytes(5).toString('hex').toUpperCase(), due = now + site.config.replyDays * DAY;
    await db.run('INSERT INTO requests(id,ref,site_id,type,name,contact,details,status,created,due) VALUES(?,?,?,?,?,?,?,?,?,?)', id(), ref, site.id, b.type, name, contact, details, 'open', now, due);
    // Withdrawing must be as easy as agreeing, so it takes effect on the record straight away.
    if (b.type === 'withdraw') {
      const n = await currentNotice(site), off = n.content.purposes.map((x) => x.key).filter((k) => k !== 'necessary');
      const r = await ledger.append({ site_id: site.id, id: crypto.randomUUID(), kind: 'request', subject: ledger.subjectFor(site.id, contact), notice_version: n.version, wording_rev: REV, lang: LANGS[b.lang] ? b.lang : 'en', decisions: Object.fromEntries([...new Set([...off, 'messaging'])].map((k) => [k, false])), action: 'withdraw', page: '/p/' + site.key });
      await hooks.send(site, { event: 'consent.withdrawn', contact, decisions: JSON.parse(r.decisions), source: 'request', recordId: r.id, noticeVersion: n.version, at: new Date(r.ts).toISOString() });
    }
    send(res, 201, { ref, due });
  });
  on('GET', '/p/:key', async (req, res, p, u) => {
    const site = await siteByKey(p.key), q = u.searchParams.get('lang'), lang = site.config.langs.includes(q) ? q : site.config.defaultLang;
    html(res, privacyCentre({ site, notice: await currentNotice(site), lang, LANGS, types: TYPES }));
  });

  // The real widget on a blank page, for the dashboard. Its records are refused by the origin check, so previews never pollute the ledger.
  on('GET', '/preview/:key', async (req, res, p) => {
    await siteByKey(p.key); res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'"), 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Notice preview</title><script src="/preview.js"></script><script src="/w/${p.key}.js?t=${Date.now()}"></script></head><body style="margin:0;background:#e9eeec"></body></html>`);
  });

  on('GET', '/.well-known/security.txt', async (req, res) => { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400' }); res.end(`Contact: mailto:${COMPANY.email}\nExpires: ${new Date(Date.now() + 180 * DAY).toISOString()}\nPolicy: ${COMPANY.site}/responsible-disclosure\nPreferred-Languages: en, hi\n`); });

  /* ---------- static ---------- */
  const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
  const html = (res, s) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP, 'Cache-Control': 'no-cache' }); res.end(s); };
  const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.zip': 'application/zip' };
  function statics(p, res) {
    const f = { '/': 'index.html', '/app': 'app.html', '/pricing': 'pricing.html', '/security': 'security.html', '/privacy': 'privacy.html' }[p] || p.slice(1);
    if (!/^[\w-]+(\/[\w-]+)?\.(html|css|js|woff2|svg|zip)$/.test(f)) return false;
    const full = path.join(ROOT, 'public', f); if (!fs.existsSync(full)) return false;
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)], 'Content-Security-Policy': CSP, 'Cache-Control': f.endsWith('.woff2') ? 'public, max-age=31536000' : 'no-cache', 'Vercel-CDN-Cache-Control': 'max-age=86400' });
    res.end(f.endsWith('.html') ? fill(fs.readFileSync(full, 'utf8')) : fs.readFileSync(full)); return true;
  }

  // Rule 8(3): keep for a year, then erase. Closed requests lose their personal details, and access logs are dropped.
  async function housekeeping(now = Date.now()) {
    await db.run('DELETE FROM hits WHERE reset<?', now); await db.run('DELETE FROM resets WHERE expires<?', now);
    await db.run("UPDATE requests SET name='Erased', contact='', details='', note='' WHERE status='closed' AND closed<? AND contact<>''", now - 365 * DAY);
    await db.run('DELETE FROM access_log WHERE ts<?', now - 365 * DAY); await db.run('DELETE FROM sessions WHERE expires<?', now);
    await db.run('DELETE FROM scans WHERE site_id IS NULL AND created<?', now - 30 * DAY); await db.run('DELETE FROM outbox WHERE payload IS NULL AND created<?', now - 30 * DAY);
  }
  // A normal server does its own rounds. Vercel calls this address once a day instead (vercel.json).
  on('GET', '/api/cron', async (req, res) => {
    const got = Buffer.from(req.headers.authorization || ''), want = Buffer.from('Bearer ' + (E.CRON_SECRET || ''));
    if (!E.CRON_SECRET || got.length !== want.length || !crypto.timingSafeEqual(got, want)) throw new Fail(401, 'Not allowed.');
    await housekeeping(); await hooks.flush(); send(res, 200, { ok: true });
  });
  if (!onVercel) {
    const quiet = (f) => () => f().catch((e) => console.error(e));
    quiet(housekeeping)(); setInterval(quiet(housekeeping), 6 * 3600e3).unref(); setInterval(hooks.flush, 30e3).unref();
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    let u; try { u = new URL(req.url, 'http://x'); } catch { return send(res, 400, { error: 'Bad address.' }); }
    const isV1 = u.pathname.startsWith('/v1/');
    try {
      if (req.method === 'OPTIONS' && isV1) { res.writeHead(204, CORS); return res.end(); }
      // Dashboard calls carry a cookie, so refuse any write that another website started.
      if (u.pathname.startsWith('/api/') && req.method !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new Fail(403, 'Cross-site request refused.');
      for (const [m, re, fn] of R) { const hit = m === req.method && re.exec(u.pathname); if (hit) return await fn(req, res, hit.groups || {}, u); }
      if (req.method === 'GET' && statics(u.pathname, res)) return;
      throw new Fail(404, 'Not found.');
    } catch (e) {
      if (!e.status) console.error(e);
      if (res.headersSent) return res.destroy();
      send(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong on our side. Please try again.' }, isV1 ? CORS : {});
    }
  });
  return { server, db, ledger, housekeeping };
}
module.exports = { createApp };
if (require.main === module) {
  const port = Number(process.env.PORT) || 4000;
  createApp({ port }).then(({ server }) => {
    server.listen(port, () => console.log(`TriPrivacy is listening on port ${port}`));
    process.on('SIGTERM', () => { server.close(() => process.exit(0)); server.closeIdleConnections(); });
  }, (e) => { console.error(e); process.exit(1); });
}
