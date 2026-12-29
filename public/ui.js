// Tiny DOM helper shared by the landing page and the dashboard. Text always goes in as text, never as HTML.
window.h = (tag, props, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && !['list', 'form'].includes(k)) e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat(Infinity).filter((x) => x != null && x !== false)); return e;
};
window.api = async (method, path, body) => {
  let r; try { r = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) }); } catch { throw new Error('No connection. Check your internet and try again.'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong. Please try again.'), { status: r.status }); return j;
};
// The run request does the work and stays open; if it drops, we fall back to asking how the scan is going.
window.waitScan = async (id) => { const run = await api('POST', `/api/scan/${id}/run`, {}).catch((e) => { if (e.status === 503 || e.status === 429) throw e; }); if (run && run.status === 'done') return run.result; for (;;) { const s = await api('GET', '/api/scan/' + id); if (s.status === 'done') return s.result; if (s.status === 'failed') throw new Error(s.result.error); await new Promise((r) => setTimeout(r, 2000)); } };
window.busy = (text) => h('div', { className: 'busy', role: 'status' }, h('i'), text);
window.findings = (list) => h('ul', { className: 'findings' }, list.map((f) => h('li', {},
  h('span', { className: 'tag ' + f.level }, { fix: 'Fix', check: 'Check', ok: 'Good' }[f.level]), h('b', { className: 't' }, f.title), h('span', { className: 'r' }, law(f.rule)),
  f.detail && h('p', { className: 'd' }, f.detail), f.fix && h('p', { className: 'f' }, f.fix))));
// "Act s.6(1), Rule 3" -> links to the section and rule text
window.law = (text) => { if (!text) return null; const out = []; let kind = '';
  const page = (n) => { const ch = n <= 3 ? 1 : n <= 10 ? 2 : n <= 15 ? 3 : n <= 17 ? 4 : n <= 26 ? 5 : n <= 28 ? 6 : n <= 32 ? 7 : n <= 34 ? 8 : 9; return `dpdpa2023/chapter-${ch}/section${n}.html`; };
  text.split(', ').forEach((part, i) => { if (i) out.push(', '); if (/Rule/.test(part)) kind = 'r'; else kind = 's'; const n = Number(/\d+/.exec(part)[0]);
    out.push(h('a', { href: 'https://www.dpdpa.com/' + (kind === 'r' ? `dpdparules/rule${n}.html` : page(n)), target: '_blank', rel: 'noopener' }, part)); });
  return h('span', {}, out); };
