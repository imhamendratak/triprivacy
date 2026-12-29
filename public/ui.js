// Shared by the landing page and the dashboard. Text always goes in as text, never as HTML.
window.h = (tag, props, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && !['list', 'form'].includes(k)) e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat(Infinity).filter((x) => x != null && x !== false)); return e;
};
const PATHS = {
  list: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2', code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14', file: 'M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h6',
  data: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3', inbox: 'M3 13l3-8h12l3 8v6H3zM3 13h5l1.5 3h5l1.5-3h5',
  people: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 010 6M18 14.5c2.100.8 3.5 2.8 3.5 5.500', alert: 'M12 4L2.5 20h19zM12 10v4.5M12 17.5v.1',
  globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c2.5 2.5 3.5 5.7 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.7-3.5-9s1-6.5 3.5-9', menu: 'M4 7h16M4 12h16M4 17h16', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.500',
  back: 'M15 6l-6 6 6 6', next: 'M9 6l6 6-6 6', down: 'M6 9l6 6 6-6', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3',
};
window.icon = (name) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', PATHS[name]); s.append(p); return s; };
document.querySelectorAll('[data-icon]').forEach((e) => e.replaceWith(icon(e.dataset.icon)));

window.api = async (method, path, body) => {
  let r; try { r = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) }); } catch { throw new Error('No connection. Check your internet and try again.'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong. Please try again.'), { status: r.status }); return j;
};

// Runs a scan and reports real progress. The server sends one line per event; if the connection drops we ask how it went.
window.runScan = async (id, onEvent) => {
  let state = null;
  try {
    const r = await fetch(`/api/scan/${id}/run`, { method: 'POST' });
    if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error || 'The scan could not start. Please try again.'), { told: true });
    const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) { const { done, value } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true }); const lines = buf.split('\n'); buf = lines.pop(); for (const l of lines) { if (!l) continue; const e = JSON.parse(l); if (e.state) state = e.state; else onEvent(e); } }
  } catch (e) { if (e.told) throw e; }
  while (!state || !['done', 'failed'].includes(state.status)) { await new Promise((r) => setTimeout(r, 2000)); state = await api('GET', '/api/scan/' + id); }
  if (state.status === 'failed') throw new Error(state.result.error);
  return state.result;
};
// The live view: the page the scanner has open, what it is doing, and what it has found so far.
window.scanView = (address) => {
  const STEPS = [['start', 'Start a clean browser', 'No cookies and no saved choices, like a first-time visitor'], ['home', 'Open the home page', 'Watching what loads before anyone clicks'], ['pages', 'Read other key pages', 'Privacy, product, checkout, login and contact'], ['check', 'Compare with the DPDP Act and Rules', 'Trackers, forms, notice, contacts and children']];
  const url = h('span', {}, address), empty = h('div', { className: 'empty' }, 'Your site will appear here'), view = h('div', { className: 'view live' }, empty), items = {}, count = h('b', {}, '0'), secs = h('b', {}, '0'), chips = h('ul'), none = h('p', { className: 'dim', style: 'font-weight:400' }, 'None yet'), say = h('p', { className: 'sr', role: 'status' }), t0 = Date.now(); let next = '';
  const steps = h('ol', { className: 'prog' }, STEPS.map(([k, t, d]) => { const s = h('span', {}, d); items[k] = { li: h('li', {}, h('i', {}, icon('check')), h('b', {}, t), s), s }; return items[k].li; }));
  const timer = setInterval(() => { secs.textContent = Math.round((Date.now() - t0) / 1000); }, 500);
  const at = (key) => { let past = true; for (const [k, t] of STEPS) { if (k === key) { past = false; items[k].li.className = 'now'; say.textContent = t; } else items[k].li.className = past ? 'done' : ''; } };
  const short = (u) => { try { const x = new URL(u); return x.pathname === '/' ? x.hostname : x.pathname; } catch { return u; } };
  const el = h('div', { className: 'scanbox' }, h('div', { className: 'frame' }, h('div', { className: 'bar' }, icon('globe'), url), view),
    h('div', {}, h('h2', {}, 'Scanning your site'), steps, h('div', { className: 'count' }, h('div', {}, count, h('span', {}, 'requests watched')), h('div', {}, secs, h('span', {}, 'seconds'))), h('div', { className: 'found' }, h('p', {}, 'Services found so far'), none, chips), say));
  return { el, stop: () => clearInterval(timer), event(e) {
    if (e.step === 'queue') { items.start.s.textContent = 'Waiting for a free scanner'; at('start'); } else if (e.step) at(e.step);
    if (e.step === 'start') items.start.s.textContent = STEPS[0][2];
    if (e.step === 'pages') { items.pages.s.textContent = `${short(e.url)} (${e.n} of ${e.of})`; next = e.url.replace(/^https?:\/\//, ''); }
    if (e.step === 'check') { items.pages.s.textContent = `${e.pages} page${e.pages > 1 ? 's' : ''} read in total`; view.classList.remove('live'); }
    if (e.seen) count.textContent = e.seen.toLocaleString('en-IN');
    if (e.shot) { if (next) url.textContent = next; const img = h('img', { alt: 'The page the scanner has open' + (e.title ? ': ' + e.title : ''), src: 'data:image/jpeg;base64,' + e.shot }); view.replaceChildren(img); }
    if (e.service) { none.remove(); chips.append(h('li', { className: 'tag ' + (e.purpose === 'necessary' ? 'ok' : 'fix') }, e.service)); }
  } };
};
// Shows the live view inside `box`, resolves with the result, and always stops the clock.
window.liveScan = async (box, id, address) => { const v = scanView(address); let shot = null; box.replaceChildren(v.el); try { const result = await runScan(id, (e) => { shot = shot || e.shot; v.event(e); }); return { result, shot }; } finally { v.stop(); } };

// "Act s.6(3), s.8(9), Rule 9" -> "DPDP Act, Sections 6(3) and 8(9); Rule 9"
window.law = (text) => {
  if (!text) return '';
  const S = [], R = []; text.split(', ').forEach((p) => (/Rule/.test(p) ? R : S).push(p.replace(/^(Act )?(s\.|Rule )/, '')));
  const say = (w, l) => (l.length ? `${w}${l.length > 1 ? 's' : ''}\u00a0${l.join(' and ')}` : '');
  return S.length ? 'DPDP Act, ' + [say('Section', S), say('Rule', R)].filter(Boolean).join('; ') : 'DPDP ' + say('Rule', R);
};

// The scan report as a document: it reads the same on screen, on a phone, and as a PDF.
const PURPOSE = { necessary: 'Running the site', functional: 'Chat, video and maps', analytics: 'Measuring site use', advertising: 'Ads', messaging: 'Offers and reminders', infra: 'Hosting and fonts' };
const DATA = { device: 'device', location: 'IP address', pages: 'pages visited', purchases: 'products viewed', ids: 'cookie IDs', phone: 'mobile number', email: 'email', name: 'name', address: 'address', payment: 'payment details', chat: 'chat messages' };
window.report = (r, shot, next) => {
  const by = (l) => r.findings.filter((f) => f.level === l), fix = by('fix'), check = by('check'), ok = by('ok'), N = r.findings.length, s = (n) => (n === 1 ? '' : 's');
  const verdict = fix.length ? `${fix.length} thing${s(fix.length)} to fix before 13 May 2027` : check.length ? `Nothing urgent found, ${check.length} thing${s(check.length)} to check` : 'No problems found in this scan';
  const early = r.vendors.filter((v) => !['necessary', 'infra'].includes(v.purpose)), when = new Date(r.at).toLocaleString('en-IN', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
  const tidy = (u) => { try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + (x.pathname === '/' ? '' : x.pathname); } catch { return u; } };
  const group = (list, letter, title, about) => list.length ? h('section', { className: 'rsec' }, h('h3', {}, title), h('p', { className: 'dim' }, about), h('ol', { className: 'items' }, list.map((f, i) => h('li', {},
    h('span', { className: 'no ' + f.level, 'aria-hidden': 'true' }, letter + (i + 1)), h('div', {}, h('h4', {}, f.title), h('dl', {}, f.detail && [h('dt', {}, 'What we saw'), h('dd', {}, f.detail)], f.why && [h('dt', {}, 'Why it matters'), h('dd', {}, f.why)], f.fix && [h('dt', {}, 'What to do'), h('dd', {}, f.fix)], f.rule && [h('dt', {}, 'Law'), h('dd', {}, law(f.rule))])))))) : null;
  const services = [...r.vendors].sort((a, b) => (early.includes(b) - early.includes(a)) || (a.purpose === 'infra') - (b.purpose === 'infra'));
  const seg = (cls, n) => n ? h('i', { className: cls, style: `flex:${n}` }) : null, tally = (cls, n, t) => h('div', { className: 'tally ' + cls }, h('b', {}, n), h('span', {}, t));
  return h('article', { className: 'report', 'aria-label': 'Scan report for ' + r.domain },
    h('header', { className: 'rhead' }, h('div', { className: 'brand' }, h('img', { src: '/favicon.svg', alt: '' }), 'TriPrivacy'), h('span', {}, 'DPDP Act website report')),
    h('div', { className: 'rtop' }, h('div', {}, h('h2', {}, r.domain), h('p', { className: 'verdict' }, verdict), h('p', { className: 'dim' }, `Scanned on ${when} (IST), as a first-time visitor who had not clicked anything.`),
      h('button', { className: 'btn quiet noprint', type: 'button', onclick: () => { const t = document.title; document.title = `DPDP report, ${r.domain}`; print(); document.title = t; } }, icon('file'), 'Save as PDF or print')),
      shot && h('img', { className: 'shot', src: 'data:image/jpeg;base64,' + shot, alt: `Home page of ${r.domain} when scanned` })),
    h('section', { className: 'rsum', 'aria-label': 'Summary' }, h('div', { className: 'segs', 'aria-hidden': 'true' }, seg('fix', fix.length), seg('check', check.length), seg('ok', ok.length)), h('div', { className: 'tallies' }, tally('fix', fix.length, 'to fix'), tally('check', check.length, 'to check'), tally('ok', ok.length, 'in place'), tally('', N, 'checks made'))),
    group(fix, 'F', 'To fix', 'These are likely gaps against the Act or Rules.'), group(check, 'C', 'To check', 'A scan cannot decide these. Someone who knows the business should.'),
    ok.length ? h('section', { className: 'rsec' }, h('h3', {}, 'In place'), h('ul', { className: 'oks' }, ok.map((f) => h('li', {}, icon('check'), h('span', {}, f.title, f.rule && h('small', {}, law(f.rule))))))) : null,
    services.length ? h('section', { className: 'rsec' }, h('h3', {}, 'Services that received data'), h('p', { className: 'dim' }, early.length ? `${early.length} of ${services.length} loaded for a purpose that needs the visitor to agree first.` : 'None of these is a tracker that needs consent first.'),
      h('table', { className: 'cards' }, h('thead', {}, h('tr', {}, ['Service', 'Used for', 'Data it usually gets', 'Before consent'].map((x) => h('th', {}, x)))), h('tbody', {}, services.map((v) => h('tr', {}, h('td', {}, v.name), h('td', { 'data-l': 'Used for' }, PURPOSE[v.purpose]), h('td', { 'data-l': 'Usually gets' }, v.data.map((d) => DATA[d]).join(', ')), h('td', { 'data-l': 'Before consent' }, early.includes(v) ? h('span', { className: 'tag fix' }, 'Should wait') : v.purpose === 'infra' ? 'Technical' : 'Needed')))))) : null,
    r.cookies.length ? h('section', { className: 'rsec' }, h('h3', {}, 'Cookies set before any choice'), h('table', { className: 'cards' }, h('thead', {}, h('tr', {}, ['Cookie', 'Set for', 'Lasts'].map((x) => h('th', {}, x)))), h('tbody', {}, r.cookies.slice(0, 40).map((c) => h('tr', {}, h('td', {}, h('code', {}, c.name)), h('td', { 'data-l': 'Set for' }, c.domain), h('td', { 'data-l': 'Lasts' }, c.days ? `${c.days} day${s(c.days)}` : 'Until the browser closes')))))) : null,
    h('section', { className: 'rsec' }, h('h3', {}, 'What we looked at'), h('ul', { className: 'plain' }, [...new Set(r.pages)].map((u) => h('li', {}, tidy(u)))),
      h('p', { className: 'dim' }, 'This report covers only what loads in a browser on these pages. It cannot see your servers, contracts, staff access or apps. It is a starting point, not a compliance certificate or legal advice. The main duties under the Digital Personal Data Protection Act, 2023 and the DPDP Rules, 2025 begin on 13 May 2027.')),
    next && h('div', { className: 'next noprint' }, next));
};
