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
window.liveScan = async (box, id, address) => { const v = scanView(address); box.replaceChildren(v.el); try { return await runScan(id, v.event); } finally { v.stop(); } };

window.findings = (list) => h('ul', { className: 'findings' }, list.map((f) => h('li', {},
  h('span', { className: 'tag ' + f.level }, { fix: 'Fix', check: 'Check', ok: 'Good' }[f.level]), h('b', { className: 't' }, f.title), h('span', { className: 'r' }, law(f.rule)),
  f.detail && h('p', { className: 'd' }, f.detail), f.fix && h('p', { className: 'f' }, f.fix))));
// "Act s.6(1), Rule 3" -> links to the section and rule text
window.law = (text) => { if (!text) return null; const out = []; let kind = '';
  const page = (n) => { const ch = n <= 3 ? 1 : n <= 10 ? 2 : n <= 15 ? 3 : n <= 17 ? 4 : n <= 26 ? 5 : n <= 28 ? 6 : n <= 32 ? 7 : n <= 34 ? 8 : 9; return `dpdpa2023/chapter-${ch}/section${n}.html`; };
  text.split(', ').forEach((part, i) => { if (i) out.push(', '); if (/Rule/.test(part)) kind = 'r'; else kind = 's'; const n = Number(/\d+/.exec(part)[0]);
    out.push(h('a', { href: 'https://www.dpdpa.com/' + (kind === 'r' ? `dpdparules/rule${n}.html` : page(n)), target: '_blank', rel: 'noopener' }, part)); });
  return h('span', {}, out); };
