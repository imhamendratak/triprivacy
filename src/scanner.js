'use strict';
const { chromium } = require('playwright');
const { createEgress } = require('./egress');
const { identify, VENDORS } = require('./vendors');

const BUDGET_MS = 70000, SETTLE_MS = 3500, MAX_PAGES = 4;
const MULTI = /\.(co|com|net|org|gov|ac|edu|res|gen|firm|ind|nic)\.[a-z]{2}$/;
const siteOf = (h) => h.split('.').slice(MULTI.test(h) ? -3 : -2).join('.');

// Runs inside the page. Returns facts only; judgement happens in assess().
function inspect() {
  const txt = (e) => (e ? (e.innerText || e.textContent || '') : '').replace(/\s+/g, ' ').trim();
  const visible = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const KINDS = [
    ['aadhaar', /aadha?ar|\buidai\b/], ['pan', /\bpan(\b|[-_ ]?(no|num|card))/], ['dob', /\b(dob|birth|bday)/], ['gender', /gender|\bsex\b/],
    ['email', /e-?mail/], ['phone', /phone|mobile|whats ?app|\btel\b|contact.?(no|num)/], ['address', /address|pin ?code|postcode|zip|landmark/],
    ['name', /\b(full|first|last|your|customer)[-_ ]?name\b|^name\b/],
  ];
  const fields = {}, preticked = [], bundled = [];
  for (const el of document.querySelectorAll('input,textarea,select')) {
    const type = (el.type || '').toLowerCase();
    if (/^(hidden|submit|button|search|image|reset)$/.test(type)) continue;
    const label = txt(el.labels && el.labels[0]) || txt(el.closest('label'));
    const hint = [el.name, el.id, el.placeholder, el.autocomplete, el.getAttribute('aria-label'), label].join(' ').toLowerCase();
    if (type === 'checkbox') {
      if (/(terms|privacy|conditions)/.test(hint) && /(offer|promo|market|newsletter|whats ?app|sms\b)/.test(hint)) bundled.push(label.slice(0, 140));
      if (el.defaultChecked && /offer|update|news|market|promo|whats ?app|sms|subscribe|consent|agree/.test(hint)) preticked.push((label || el.name || 'checkbox').slice(0, 120));
      continue;
    }
    if (type === 'radio') continue;
    const hit = type === 'email' ? 'email' : type === 'tel' ? 'phone' : (KINDS.find(([, re]) => re.test(hint)) || [])[0];
    if (hit) fields[hit] = (fields[hit] || 0) + 1;
  }
  const links = [...document.querySelectorAll('a[href]')].slice(0, 1500).map((a) => ({ href: a.href, text: txt(a).slice(0, 80) }));
  let banner = null;
  const roots = [document, ...[...document.querySelectorAll('*')].filter((e) => e.shadowRoot).map((e) => e.shadowRoot)];
  for (const root of roots) for (const el of root.querySelectorAll('div,section,aside,dialog,form')) {
    const t = txt(el);
    if (t.length < 25 || t.length > 2500 || !visible(el) || !/cookie|consent|privacy|personal data/i.test(t)) continue;
    const btns = [...el.querySelectorAll('button,a,[role=button],input[type=button]')].map((b) => txt(b) || b.value || '').filter((b) => b && b.length < 40);
    const accept = btns.find((b) => /^(accept|allow|agree|ok|okay|got it|i understand|i agree|yes)\b/i.test(b));
    if (!accept) continue;
    if (!banner || t.length < banner.len) banner = { len: t.length, text: t.slice(0, 200), accept, reject: btns.find((b) => /reject|decline|deny|refuse|only (necessary|essential)|(necessary|essential) only|^no\b/i.test(b)) || null };
  }
  const body = txt(document.body);
  return {
    title: document.title.slice(0, 120), fields, preticked, bundled, links, banner,
    triprivacy: !!(window.TriPrivacy && window.TriPrivacy.key) && window.TriPrivacy.key,
    grievance: /grievance|data protection officer|privacy officer|nodal officer/i.test(body),
    terms: { implied: (body.match(/[^.!?]{0,60}\bby (continuing|using|browsing|visiting|accessing)[^.!?]{0,220}[.!?]/gi) || []).map((x) => x.slice(x.search(/\bby (continuing|using|browsing|visiting|accessing)/i))).map((x) => x[0].toUpperCase() + x.slice(1)).find((x) => /\b(agree|consent|accept)/i.test(x) && /cookie|personal (data|information)|collection|tracking/i.test(x)) || null, board: /data protection board/i.test(body), rights: /(withdraw|delete|erase|correct)[^.]{0,60}(consent|personal (data|information)|your data)/i.test(body), replyTime: /grievance[^]{0,600}?\b\d{1,3}\s*(working |business )?(days|hours)/i.test(body), kids: /\b(kids|children'?s|toddler|baby|babies|toys?)\b/i.test([document.title, document.querySelector('meta[name=description]')?.content, txt(document.querySelector('nav'))].join(' ')) },
    indic: /[\u0900-\u0D7F]{4,}/.test(body),
    chars: body.length,
  };
}

const PAGE_HINTS = [/\/products?\//i, /checkout|\/cart\b/i, /login|sign-?in|sign-?up|register|account/i, /contact/i];
const PRIVACY = /privacy/i;

async function scan(target, { allowHosts = [], upstream = process.env.HTTPS_PROXY || null, settleMs = SETTLE_MS, onProgress = () => {} } = {}) {
  const egress = createEgress({ allowHosts, upstream });
  const port = await egress.listen();
  const started = Date.now();
  let browser, timer;
  const tell = (e) => { try { onProgress(e); } catch { /* a watcher that left must not stop the scan */ } };
  let seen = 0;
  const run = (async () => {
    tell({ step: 'start' });
    browser = await chromium.launch({
      executablePath: process.env.SCAN_BROWSER || undefined,
      env: { PATH: process.env.PATH, HOME: '/tmp', LANG: 'en_IN.UTF-8' }, // never hand our secrets to a browser that opens strangers' sites
      proxy: { server: `http://127.0.0.1:${port}`, bypass: '<-loopback>' },
      args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--disable-quic'],
    });
    const ctx = await browser.newContext({ locale: 'en-IN', timezoneId: 'Asia/Kolkata', viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', acceptDownloads: false });
    ctx.setDefaultTimeout(8000);
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    ctx.on('page', (p) => { if (p !== page) p.close().catch(() => {}); });
    const requests = new Map(); // host+vendor -> {url, page}
    ctx.on('request', (r) => {
      let u; try { u = new URL(r.url()); } catch { return; }
      if (!/^https?:$/.test(u.protocol)) return;
      const v = identify(u.href), k = v ? v.id : u.hostname; seen++;
      if (v && v.purpose !== 'infra' && !requests.has(k)) tell({ service: v.name, purpose: v.purpose, seen });
      if (!requests.has(k)) requests.set(k, { host: u.hostname, vendor: v && v.id, type: r.resourceType(), count: 0 });
      requests.get(k).count++;
    });
    const visit = async (url) => {
      const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await page.waitForLoadState('load', { timeout: 8000 }).catch(() => {});
      // What the owner sees while they wait: the page exactly as the scanner has it open. It is streamed, never stored.
      const shot = await page.screenshot({ type: 'jpeg', quality: 45, timeout: 4000, animations: 'disabled' }).catch(() => null);
      tell({ seen, title: await page.title().catch(() => ''), ...(shot ? { shot: shot.toString('base64') } : {}) });
      await page.evaluate(() => window.scrollTo(0, document.body ? document.body.scrollHeight / 2 : 0)).catch(() => {});
      await page.waitForTimeout(settleMs); tell({ seen });
      return { url: page.url(), status: res ? res.status() : 0, ...(await page.evaluate(inspect)) };
    };
    tell({ step: 'home', url: target });
    const home = await visit(target);
    if (home.status >= 400) throw new Error(`The site answered with an error (${home.status}). It may be blocking automated visits.`);
    const origin = new URL(home.url), own = siteOf(origin.hostname);
    const internal = home.links.filter((l) => { try { const u = new URL(l.href); return /^https?:$/.test(u.protocol) && u.hostname.replace(/^www\./, '') === origin.hostname.replace(/^www\./, ''); } catch { return false; } });
    // Prefer the link that is clearly the policy over any other page with "privacy" in its name.
    const privacyLink = [(l) => /^(our )?privacy( (policy|notice|statement))?$/i.test(l.text.trim()), (l) => /privacy[-_ ]?(policy|notice|statement)(\.\w+)?\/?([?#]|$)/i.test(l.href), (l) => PRIVACY.test(l.text) || PRIVACY.test(l.href)].map((f) => home.links.find(f)).find(Boolean);
    const queue = [];
    if (privacyLink && internal.includes(privacyLink)) queue.push(privacyLink.href);
    for (const re of PAGE_HINTS) { const l = internal.find((x) => re.test(new URL(x.href).pathname) && !/log-?out/i.test(x.href)); if (l && !queue.includes(l.href)) queue.push(l.href); }
    const pages = [home];
    const more = queue.slice(0, MAX_PAGES - 1);
    for (const [i, url] of more.entries()) {
      if (Date.now() - started > BUDGET_MS - 25000) break;
      tell({ step: 'pages', url, n: i + 1, of: more.length });
      try { pages.push(await visit(url)); } catch { /* one slow page should not sink the scan */ }
    }
    tell({ step: 'check', seen, pages: pages.length });
    const cookies = (await ctx.cookies()).map((c) => ({ name: c.name, domain: c.domain.replace(/^\./, ''), days: c.expires > 0 ? Math.round((c.expires - Date.now() / 1000) / 86400) : 0 }));
    return assess({ url: home.url, origin, own, pages, privacyLink, cookies, requests: [...requests.values()] });
  })();
  run.catch(() => {});
  try {
    return await Promise.race([run, new Promise((_, no) => { timer = setTimeout(() => no(new Error('The site took too long to load.')), BUDGET_MS); })]);
  } finally {
    clearTimeout(timer);
    if (browser) await browser.close().catch(() => {});
    egress.close();
  }
}

function assess({ url, origin, own, pages, privacyLink, cookies, requests }) {
  const BY = Object.fromEntries(VENDORS.map((v) => [v.id, v]));
  const found = requests.filter((r) => r.vendor).map((r) => ({ ...BY[r.vendor], requests: r.count, type: r.type }));
  const third = requests.filter((r) => !r.vendor && siteOf(r.host) !== own);
  const vendors = found.map((v) => ({ id: v.id, name: v.name, purpose: v.purpose, data: v.data, requests: v.requests, type: v.type }));
  const early = vendors.filter((v) => !['necessary', 'infra'].includes(v.purpose));
  const fields = {}; for (const p of pages) for (const [k, n] of Object.entries(p.fields)) fields[k] = (fields[k] || 0) + n;
  const preticked = [...new Set(pages.flatMap((p) => p.preticked))];
  const banner = pages.map((p) => p.banner).find(Boolean) || null;
  const triprivacy = pages.map((p) => p.triprivacy).find(Boolean) || null;
  const F = [];
  // `detail` is what the scanner saw. Pass { why } when it explains the rule instead.
  const add = (level, title, detail, rule, fix) => F.push({ level, title, detail: detail.why ? '' : detail, why: detail.why || '', rule, fix });

  if (early.length && triprivacy) for (const v of early) add('fix', `${v.name} still loads before consent`, `Seen as: ${v.type}`, 'Act s.6(1)',
    v.type === 'document' ? `Find its <iframe> tag. Change src= to data-src= and add data-triprivacy="${v.purpose}".`
      : v.type === 'script' ? `Check that both TriPrivacy lines come first in <head>. If they do, find its <script> tag, add type="text/plain" data-triprivacy="${v.purpose}" and change src= to data-src=.`
        : `Find its tag. Change src= to data-src= and add data-triprivacy="${v.purpose}".`);
  else if (early.length) add('fix', `${early.length} tracker${early.length > 1 ? 's' : ''} ran before the visitor agreed`, early.map((v) => v.name).join(', '), 'Act s.6(1)', 'Hold these back until the visitor says yes to that purpose.');
  else add('ok', 'No known tracker ran before consent', 'Checked against our list of ' + VENDORS.length + ' services used by Indian sites.', 'Act s.6(1)');
  if (triprivacy) add('ok', 'TriPrivacy consent notice is installed', '', 'Act s.5, Rule 3');
  else if (!banner) add(early.length || Object.keys(fields).length ? 'fix' : 'check', 'No consent notice found', 'We did not see a notice asking the visitor for permission.', 'Act s.5, Rule 3', 'Show an itemised notice before collecting data that needs consent.');
  else if (!banner.reject) add('fix', 'The notice has no way to say no', `We saw "${banner.accept}" but no reject option beside it.`, 'Act s.6(1), s.6(4)', 'Put reject next to accept, with the same weight.');
  else add('ok', 'Consent notice offers accept and reject', '', 'Act s.6(1)');
  if (preticked.length) add('fix', 'A consent box is ticked in advance', preticked.join(' · '), 'Act s.6(1)', 'Leave it empty. Consent has to be a clear action by the customer.');
  const bundled = [...new Set(pages.flatMap((p) => p.bundled))], implied = pages.map((p) => p.terms.implied).find(Boolean), any = (k) => pages.some((p) => p.terms[k]);
  if (bundled.length) add('fix', 'One tick box asks for two different things', bundled.join(' · '), 'Act s.6(1)', 'Give marketing its own box. Agreeing to your terms must not also mean agreeing to offers.');
  if (implied) add('fix', 'The site treats browsing as consent', `“${implied.length > 180 ? implied.slice(0, 180).replace(/\s+\S*$/, '') + ' …' : implied}”`, 'Act s.6(1)', 'Remove this line. Staying on a page is not a clear action to agree.');
  const ids = ['aadhaar', 'pan'].filter((k) => fields[k]);
  if (ids.length) add('check', `The site asks for ${ids.map((k) => (k === 'pan' ? 'PAN' : 'Aadhaar')).join(' and ')}`, { why: 'Collect it only if this specific purpose needs it.' }, 'Act s.6(1)', 'Remove it if you can fulfil the order without it.');
  const asked = Object.keys(fields).filter((k) => !ids.includes(k));
  if (asked.length) add('check', `Forms ask for ${asked.map((k) => ({ dob: 'date of birth' }[k] || k)).join(', ')}`, { why: 'Each form needs a notice saying what each item is used for.' }, 'Rule 3', 'Link the itemised notice beside the form, and ask separately for marketing.');
  if (third.length) add('check', `${third.length} other outside service${third.length > 1 ? 's' : ''} we could not identify`, third.slice(0, 12).map((r) => r.host).join(', '), 'Rule 3', 'Decide what each one is for, so it can be listed and controlled.');
  if (!privacyLink) add('fix', 'No privacy policy link on the home page', '', 'Act s.5', 'Link it in the footer of every page.'); else add('ok', 'Privacy policy is linked', '', 'Act s.5');
  if (pages.some((p) => p.grievance)) add('ok', 'A grievance or privacy contact is mentioned', '', 'Act s.8(9), Rule 9'); else add('fix', 'No grievance or privacy contact found', `Checked ${pages.length} page${pages.length > 1 ? 's' : ''}.`, 'Act s.8(9), Rule 9', 'Publish who answers questions about personal data, and how to reach them.');
  if (!triprivacy) {
    if (!any('replyTime')) add('check', 'No reply time for complaints found', { why: 'You must publish how long you take. The limit is 90 days.' }, 'Rule 14', 'State your reply time next to the grievance contact.');
    if (!any('rights')) add('check', 'No way to withdraw, correct or delete found', { why: 'Customers must be told how to use their rights.' }, 'Act s.6(4), Rule 14', 'Publish a request page and link it in the footer.');
    if (!any('board')) add('check', 'The Data Protection Board is not mentioned', { why: 'A consent notice must say how to complain to the Board.' }, 'Act s.5(1), Rule 3', 'Add it to your notice.');
  }
  if (any('kids') || fields.dob) add('check', 'Children may use this site', any('kids') ? 'The site mentions children or toys.' : 'A form asks for date of birth.', 'Act s.9, Rule 10', 'Under-18s need a parent’s verified consent, and must not be tracked or shown targeted ads.');
  if (!triprivacy && !pages.some((p) => p.indic)) add('check', 'No Indian-language text found', { why: 'Visitors must be able to choose English or any of the 22 Eighth Schedule languages for the notice.' }, 'Act s.5(3)', 'Offer the notice in Indian languages.');
  if (origin.protocol !== 'https:') add('fix', 'The site is not using HTTPS', '', 'Act s.8(5), Rule 6', 'Turn on a TLS certificate.');
  if (pages[0].chars < 200) add('check', 'The home page had very little text', 'The site may block automated visits, so this report could be incomplete.', '', 'Open the site yourself and compare.');
  const order = { fix: 0, check: 1, ok: 2 };
  F.sort((a, b) => order[a.level] - order[b.level]);
  return { url, domain: origin.hostname.replace(/^www\./, ''), title: pages[0].title, pages: pages.map((p) => p.url), vendors, unknown: third.map((r) => r.host), cookies, fields, triprivacy, findings: F, at: Date.now() };
}
module.exports = { scan, siteOf };
