/* TriPrivacy consent notice. Must be the first script in <head>, without async or defer. */
(function (C, matchRule) {
  'use strict';
  if (window.TriPrivacy) return;
  var D = document, W = window, KEY = 'triprivacy_' + C.key, OPT = C.purposes.filter(function (p) { return p.key !== 'necessary' && !p.formOnly; }).map(function (p) { return p.key; });
  var realFetch = W.fetch && W.fetch.bind(W);

  /* ---------- stored choice ---------- */
  function read() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  var saved = read(), state = saved && saved.v === C.version ? saved : null;
  if (saved && saved.child) state = saved; // under-18s are never asked again, whatever the notice says
  var granted = state ? state.d : {};
  function uuid() {
    if (W.crypto.randomUUID) return W.crypto.randomUUID();
    var b = W.crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    return [].map.call(b, function (x, i) { return ([4, 6, 8, 10].indexOf(i) > -1 ? '-' : '') + (x + 256).toString(16).slice(1); }).join('');
  }

  /* ---------- blocking ---------- */
  var queue = [], warned = {};
  function verdict(url) { // true = may load
    var u; try { u = new URL(url, D.baseURI); } catch (e) { return true; }
    if (!/^https?:$/.test(u.protocol)) return true;
    var hit = matchRule(u.hostname, u.pathname, C.rules);
    if (!hit || hit[0] === 'necessary') return true;
    if (!hit[1] && !warned[u.hostname]) { warned[u.hostname] = 1; if (W.console) console.warn('[TriPrivacy] ' + u.hostname + ' is blocked because your notice does not mention it. Scan the site again in TriPrivacy to add it.'); }
    return !!(granted[hit[0]] && hit[1]);
  }
  function patchSrc(Ctor) {
    var proto = Ctor && Ctor.prototype, d = proto && Object.getOwnPropertyDescriptor(proto, 'src');
    if (!d || !d.set) return;
    Object.defineProperty(proto, 'src', {
      configurable: true, enumerable: d.enumerable,
      get: function () { return this.__triprivacy || d.get.call(this); },
      set: function (v) { if (verdict(v)) { this.__triprivacy = null; d.set.call(this, v); } else hold(this, String(v)); }
    });
  }
  function hold(el, url) { el.__triprivacy = url; queue.push(el); }
  patchSrc(W.HTMLScriptElement); patchSrc(W.HTMLIFrameElement); patchSrc(W.HTMLImageElement);
  var setAttr = Element.prototype.setAttribute, TAGS = /^(SCRIPT|IFRAME|IMG)$/;
  Element.prototype.setAttribute = function (n, v) {
    if (TAGS.test(this.tagName) && String(n).toLowerCase() === 'src' && !verdict(v)) return hold(this, String(v));
    return setAttr.apply(this, arguments);
  };
  function check(el) { // tags written straight into the HTML
    if (!TAGS.test(el.tagName)) return;
    var s = el.getAttribute('src');
    if (s && !verdict(s)) { hold(el, s); el.removeAttribute('src'); }
  }
  new MutationObserver(function (ms) {
    ms.forEach(function (m) { m.addedNodes.forEach(function (n) {
      if (n.nodeType !== 1) return;
      check(n); if (n.firstElementChild) n.querySelectorAll('script[src],iframe[src],img[src]').forEach(check);
    }); });
  }).observe(D.documentElement, { childList: true, subtree: true });

  function blocked(url) { return !verdict(url && url.url || url); }
  if (realFetch) W.fetch = function (i) { return blocked(i) ? Promise.reject(new TypeError('Blocked until the visitor consents')) : realFetch.apply(null, arguments); };
  if (navigator.sendBeacon) { var sb = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = function (u) { return blocked(u) ? false : sb.apply(null, arguments); }; }
  var xo = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { if (blocked(u)) arguments[1] = 'data:,'; return xo.apply(this, arguments); };

  function release() {
    var q = queue; queue = [];
    q.forEach(function (el) {
      var url = el.__triprivacy; if (!url) return;
      if (!verdict(url)) return queue.push(el);
      el.__triprivacy = null;
      if (el.tagName === 'SCRIPT') el.async = false; // keep the page's original order
      if (el.isConnected || el.tagName !== 'IMG') setAttr.call(el, 'src', url);
    });
    D.querySelectorAll('script[type="text/plain"][data-triprivacy]').forEach(function (old) {
      if (!granted[old.getAttribute('data-triprivacy')]) return;
      var s = D.createElement('script');
      [].forEach.call(old.attributes, function (a) { if (a.name !== 'type' && a.name !== 'data-triprivacy' && a.name !== 'data-src') s.setAttribute(a.name, a.value); });
      if (old.getAttribute('data-src')) { s.async = false; setAttr.call(s, 'src', old.getAttribute('data-src')); } else s.text = old.text;
      old.replaceWith(s);
    });
    D.querySelectorAll('iframe[data-triprivacy][data-src],img[data-triprivacy][data-src]').forEach(function (el) {
      if (!granted[el.getAttribute('data-triprivacy')]) return;
      setAttr.call(el, 'src', el.getAttribute('data-src')); el.removeAttribute('data-src');
    });
    D.querySelectorAll('.triprivacy-hold').forEach(function (b) { var f = b.nextElementSibling; if (!f || f.getAttribute('src')) b.remove(); });
  }
  function placeholders() { // a held video or map says why it is empty, instead of leaving a blank box
    D.querySelectorAll('iframe').forEach(function (f) {
      if (!(f.__triprivacy || (f.getAttribute('data-triprivacy') && f.getAttribute('data-src'))) || f.__triprivacyNote || f.offsetWidth < 60) return; f.__triprivacyNote = 1;
      var b = h('button', { type: 'button', className: 'triprivacy-hold', lang: lang, textContent: t('p_functional') + ' · ' + t('choose'), onclick: function () { open(true); } });
      b.style.cssText = 'display:block;margin:0 0 6px;padding:10px 14px;font:inherit;font-size:14px;border:1px solid currentColor;border-radius:8px;background:transparent;color:inherit;cursor:pointer';
      f.before(b);
    });
  }

  /* ---------- tell Google and Shopify ---------- */
  function gtag() { (W.dataLayer = W.dataLayer || []).push(arguments); }
  function modes() {
    var g = function (k) { return granted[k] ? 'granted' : 'denied'; };
    return { ad_storage: g('advertising'), ad_user_data: g('advertising'), ad_personalization: g('advertising'), analytics_storage: g('analytics'), functionality_storage: g('functional'), personalization_storage: g('functional'), security_storage: 'granted' };
  }
  gtag('consent', 'default', modes());
  function tellShopify() {
    if (!W.Shopify || !W.Shopify.loadFeatures) return;
    W.Shopify.loadFeatures([{ name: 'consent-tracking-api', version: '0.1' }], function (err) {
      if (!err && W.Shopify.customerPrivacy) W.Shopify.customerPrivacy.setTrackingConsent({ analytics: !!granted.analytics, marketing: !!granted.advertising, preferences: !!granted.functional, sale_of_data: !!granted.advertising }, function () {});
    });
  }

  /* ---------- records ---------- */
  var OUT = KEY + '_outbox';
  function outbox(f) { try { var a = f(JSON.parse(localStorage.getItem(OUT) || '[]')); localStorage.setItem(OUT, JSON.stringify(a.slice(-20))); return a; } catch (e) { return []; } }
  function deliver(rec) {
    if (!realFetch) return Promise.resolve();
    return realFetch(C.api + '/v1/' + C.key + '/consents', { method: 'POST', keepalive: true, credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rec) })
      .then(function (r) { if (r.ok || (r.status >= 400 && r.status < 500 && r.status !== 429)) outbox(function (a) { return a.filter(function (x) { return x.id !== rec.id; }); }); }).catch(function () {});
  }
  function record(rec) {
    rec.id = uuid(); rec.version = C.version; rec.lang = lang; rec.page = location.pathname.slice(0, 300);
    outbox(function (a) { return a.concat(rec); });
    return deliver(rec);
  }
  outbox(function (a) { setTimeout(function () { a.forEach(deliver); }, 1500); return a; }); // resend anything that never arrived

  function clearCookies(list) {
    list.forEach(function (k) { (C.cookies[k] || []).forEach(function (pat) {
      var re = new RegExp('^' + pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\*/g, '.*') + '$');
      D.cookie.split(';').forEach(function (c) {
        var n = c.split('=')[0].trim(); if (!re.test(n)) return;
        var h = location.hostname.split('.'), end = '=; Path=/; Max-Age=0'; D.cookie = n + end;
        for (var i = 0; i < h.length - 1; i++) D.cookie = n + end + '; Domain=' + h.slice(i).join('.');
      });
      try { Object.keys(localStorage).forEach(function (n) { if (re.test(n)) localStorage.removeItem(n); }); } catch (e) {}
    }); });
  }

  // "I am under 18": everything optional goes off, for good, and nothing about the child is sent to the server.
  function setChild() {
    var off = OPT.filter(function (k) { return granted[k]; });
    granted = {}; state = saved = { v: C.version, d: {}, child: 1, t: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    D.cookie = 'triprivacy_consent=' + encodeURIComponent(JSON.stringify({ v: C.version, d: {} })) + '; Path=/; Max-Age=31536000; SameSite=Lax';
    D.querySelectorAll('.triprivacy-optin').forEach(function (l) { var f = l.closest('form'); if (f) f.__triprivacyForm = 0; l.remove(); });
    gtag('consent', 'update', modes()); close(); toast(t('childOn'));
    if (off.length) { clearCookies(off); setTimeout(function () { location.reload(); }, 1200); }
  }
  function unsetChild() { state = saved = null; try { localStorage.removeItem(KEY); } catch (e) {} detail = false; draw(true); D.querySelectorAll('form[data-triprivacy-form]').forEach(wireForm); }

  function decide(d) {
    if (state && state.child) return;
    var before = granted, first = !state, off = OPT.filter(function (k) { return before[k] && !d[k]; }), on = OPT.filter(function (k) { return d[k]; });
    var visitor = (saved && saved.s) || uuid();
    granted = {}; OPT.forEach(function (k) { granted[k] = !!d[k]; });
    state = saved = { v: C.version, s: visitor, d: granted, t: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    D.cookie = 'triprivacy_consent=' + encodeURIComponent(JSON.stringify({ v: C.version, d: granted })) + '; Path=/; Max-Age=31536000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
    var sent = record({ kind: 'visitor', subject: visitor, decisions: granted, action: off.length ? 'withdraw' : on.length === OPT.length ? 'grant' : on.length ? 'partial' : 'deny' });
    gtag('consent', 'update', modes()); (W.dataLayer).push({ event: 'triprivacy_consent', triprivacy: granted }); tellShopify();
    D.dispatchEvent(new CustomEvent('triprivacy:consent', { detail: { decisions: granted, first: first } }));
    close();
    if (off.length) { // code that is already running can only be stopped by a fresh page
      clearCookies(off);
      Promise.race([sent, new Promise(function (r) { setTimeout(r, 2000); })]).then(function () { location.reload(); });
    } else { release(); toast(t('saved')); }
  }

  /* ---------- language ---------- */
  var L = C.strings, names = {}, lang = 'en';
  C.langs.forEach(function (x) { names[x[0]] = x; });
  function t(k) { return ((L[lang] && L[lang][k]) || L.en[k] || k).replace(/\{site\}/g, C.business); }
  function loadLang(code) {
    if (L[code]) return Promise.resolve();
    return realFetch(C.api + '/v1/lang/' + code + '.json?r=' + C.rev).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (s) { L[code] = s; });
  }
  function firstLang() {
    var stored; try { stored = localStorage.getItem(KEY + '_lang'); } catch (e) {}
    var code = function (l) { return (l || '').slice(0, 2).replace(/^en$/, ''); }; // English pages and phones are the norm, so they say nothing about the reader
    var wants = [stored, code(D.documentElement.lang), code(navigator.language), C.defaultLang, 'en'];
    return wants.filter(function (l) { return l && names[l]; })[0] || 'en';
  }

  /* ---------- interface ---------- */
  var host, root, box, opener, draft = {}, detail = false;
  function h(tag, props) {
    var e = D.createElement(tag), p = props || {};
    Object.keys(p).forEach(function (k) { if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), p[k]); else if (k in e && k !== 'role' && k !== 'lang') e[k] = p[k]; else setAttr.call(e, k, p[k]); });
    [].slice.call(arguments, 2).forEach(function (c) { if (c != null) e.append(c); });
    return e;
  }
  var CSS = ':host{all:initial}*{box-sizing:border-box}.w{font:400 15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans","Nirmala UI",sans-serif;color:#1b2321}' +
    '.box{position:fixed;z-index:2147483647;left:16px;bottom:16px;width:440px;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);display:flex;flex-direction:column;background:#fff;border-radius:14px;box-shadow:0 0 0 1px rgba(20,35,30,.1),0 12px 40px rgba(20,35,30,.22);overflow:hidden}' +
    '.top{display:flex;align-items:flex-start;gap:12px;padding:18px 20px 0}.top h2{flex:1;margin:0;font-size:18px;line-height:1.35;font-weight:650;outline:none}' +
    'select{font:inherit;font-size:14px;max-width:130px;height:36px;padding:0 6px;border:1px solid #b9c3bf;border-radius:8px;background:#fff;color:inherit}' +
    '.mid{padding:8px 20px 4px;overflow:auto;flex:1 1 auto;min-height:0}p{margin:0 0 10px}.sum{margin:0 0 10px;padding-inline-start:20px}.sum li{margin:2px 0}' +
    '.p{border-top:1px solid #e3e8e6;padding:12px 0}.row{display:flex;align-items:flex-start;gap:12px}.row label,.row b{flex:1;font-weight:600}.row i{font-style:normal;font-size:13px;color:#52605b;white-space:nowrap}' +
    '.p p{margin:4px 0 6px;color:#3c4945;font-size:14px}dl{margin:0;font-size:13px;color:#3c4945}dt{display:inline;font-weight:600}dt:after{content:": "}dd{display:inline;margin:0}dd:after{content:"";display:block}' +
    'input[type=checkbox]{appearance:none;-webkit-appearance:none;position:relative;flex:none;width:44px;height:26px;margin:0;border-radius:13px;background:#7d8a85;cursor:pointer;transition:background .15s}input[type=checkbox]:after{content:"";position:absolute;top:3px;inset-inline-start:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:inset-inline-start .15s}input:checked{background:var(--a)}input:checked:after{inset-inline-start:21px}' +
    '.act{padding:12px 20px 14px;border-top:1px solid #e3e8e6;display:grid;grid-template-columns:1fr 1fr;gap:10px}button{font:inherit;cursor:pointer}.b{min-height:44px;padding:8px 10px;border:0;border-radius:9px;background:var(--a);color:var(--on);font-weight:600}.b.wide{grid-column:1/-1}' +
    '.b.o{background:#fff;color:inherit;box-shadow:inset 0 0 0 1px #8b9893}.links{display:flex;flex-wrap:wrap;gap:4px 16px;padding:0 20px 14px;font-size:13px}.links a,.links button{color:#3c4945;font-size:13px}.links button{border:0;background:none;padding:0;text-decoration:underline}.c{font-size:13px;color:#3c4945}.mid a{color:inherit}' +
    '.x{border:0;background:none;width:36px;height:36px;font-size:22px;line-height:1;color:#3c4945;border-radius:8px}.fab{position:fixed;z-index:2147483646;left:14px;bottom:14px;width:42px;height:42px;padding:0;border:0;border-radius:50%;background:var(--a);color:var(--on);box-shadow:0 2px 10px rgba(20,35,30,.3)}.fab svg{display:block;margin:auto}' +
    '.toast{position:fixed;z-index:2147483647;left:66px;bottom:16px;padding:9px 14px;border-radius:9px;background:#1b2321;color:#fff;font-size:14px}' +
    ':focus-visible{outline:3px solid #f2a900;outline-offset:2px}@media(max-width:520px){.box{left:0;bottom:0;width:100%;max-width:none;max-height:88vh;max-height:88dvh;border-radius:16px 16px 0 0}}@media(prefers-reduced-motion:reduce){*{transition:none!important}}@media print{.w{display:none}}';
  function mount() {
    if (host) return;
    host = h('div', { id: 'triprivacy-root' }); root = host.attachShadow({ mode: 'open' });
    var n = parseInt(C.accent.slice(1), 16), lum = [n >> 16, n >> 8 & 255, n & 255].map(function (c) { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); });
    var on = .2126 * lum[0] + .7152 * lum[1] + .0722 * lum[2] > .3 ? '#111' : '#fff';
    root.append(h('style', { textContent: CSS }), box = h('div', { className: 'w' }));
    box.style.setProperty('--a', C.accent); box.style.setProperty('--on', on);
    D.body.append(host);
  }
  function close() { if (!box) return; box.replaceChildren(launcher()); if (opener && opener.focus) opener.focus(); opener = null; }
  function launcher() {
    var b = h('button', { className: 'fab', type: 'button', 'aria-label': t('settings'), title: t('settings'), onclick: function () { open(true); } });
    b.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>';
    return b;
  }
  function linked(text) { // turns the Board's address into a link
    var at = text.indexOf('dpbi.gov.in'), p = h('p'); if (at < 0) { p.append(text); return p; }
    p.append(text.slice(0, at), h('a', { href: 'https://dpbi.gov.in/', target: '_blank', rel: 'noopener', textContent: 'dpbi.gov.in' }), text.slice(at + 11)); return p;
  }
  function toast(m) { if (!box) return; var e = h('div', { className: 'toast', role: 'status', textContent: m }); box.append(e); setTimeout(function () { e.remove(); }, 2600); }
  function all(v) { var d = {}; OPT.forEach(function (k) { d[k] = v; }); return d; }

  function purposeRow(p) {
    var on = p.key === 'necessary', id = 'tp-' + p.key, sw = null;
    if (!on && !p.formOnly) sw = h('input', { type: 'checkbox', id: id, role: 'switch', checked: !!draft[p.key], onchange: function (e) { draft[p.key] = e.target.checked; } });
    return h('div', { className: 'p' },
      h('div', { className: 'row' }, sw ? h('label', { htmlFor: id, textContent: t('p_' + p.key) }) : h('b', { textContent: t('p_' + p.key) }), sw || (on ? h('i', { textContent: t('always') }) : null)),
      h('p', { textContent: t('d_' + p.key) }),
      h('dl', {}, h('dt', { textContent: t('data') }), h('dd', { textContent: p.data.map(function (x) { return t('x_' + x); }).join(', ') }),
        p.vendors.length ? h('dt', { textContent: t('shared') }) : null, p.vendors.length ? h('dd', { textContent: p.vendors.join(', ') }) : null));
  }
  function draw(focus) {
    var kid = !!(state && state.child);
    var dir = names[lang][2], title = h('h2', { id: 'tp-t', tabIndex: -1, textContent: t('title') });
    var pick = C.langs.length > 1 ? h('select', { 'aria-label': t('language'), onchange: function (e) { var to = e.target.value; loadLang(to).then(function () { lang = to; try { localStorage.setItem(KEY + '_lang', to); } catch (x) {} draw(); root.querySelector('select').focus(); }, function () { e.target.value = lang; }); } }) : null;
    if (pick) C.langs.forEach(function (l) { pick.append(h('option', { value: l[0], textContent: l[1], selected: l[0] === lang })); });
    var optional = C.purposes.filter(function (p) { return OPT.indexOf(p.key) > -1; });
    var mid = h('div', { className: 'mid' }, h('p', { textContent: t('intro') }));
    if (kid) mid.replaceChildren(h('p', { textContent: t('childOn') }));
    else if (detail) { if (C.services) mid.append(h('p', {}, h('b', { textContent: t('services') + ': ' }), C.services)); C.purposes.forEach(function (p) { mid.append(purposeRow(p)); }); mid.append(h('p', { textContent: t('withdraw') + ' ' + t('after') }), linked(t('complain'))); }
    else { var ul = h('ul', { className: 'sum' }); optional.forEach(function (p) { ul.append(h('li', { textContent: t('p_' + p.key) })); }); mid.append(ul, h('p', { textContent: t('free') })); }
    if (C.contact) mid.append(h('p', { className: 'c' }, t('contact') + ': ', C.contact)); // section 6(3): shown with every request for consent
    var centre = C.api + '/p/' + C.key + '?lang=' + lang;
    var act = kid ? h('div', { className: 'act' }, h('button', { type: 'button', className: 'b o wide', textContent: t('adult'), onclick: unsetChild })) : h('div', { className: 'act' },
      h('button', { type: 'button', className: 'b', textContent: t('reject'), onclick: function () { decide(all(false)); } }),
      h('button', { type: 'button', className: 'b', textContent: t('allow'), onclick: function () { decide(all(true)); } }),
      h('button', { type: 'button', className: 'b o wide', textContent: t(detail ? 'save' : 'choose'), onclick: function () { if (detail) decide(draft); else { detail = true; draw(true); } } }));
    box.replaceChildren(h('section', { className: 'box', role: 'dialog', 'aria-labelledby': 'tp-t', lang: lang, dir: dir, onkeydown: function (e) { if (e.key === 'Escape' && state) close(); } },
      h('div', { className: 'top' }, title, pick, state ? h('button', { type: 'button', className: 'x', 'aria-label': t('close'), textContent: '×', onclick: close }) : null), mid, act,
      h('div', { className: 'links' }, h('a', { href: centre, target: '_blank', rel: 'noopener', textContent: t('notice') }), h('a', { href: centre + '#request', target: '_blank', rel: 'noopener', textContent: t('rights') }), C.askAge && !kid ? h('button', { type: 'button', textContent: t('child'), onclick: setChild }) : null)));
    if (focus) title.focus();
  }
  function open(full) { mount(); opener = D.activeElement; detail = !!full; draft = {}; OPT.forEach(function (k) { draft[k] = !!granted[k]; }); draw(!!full); }

  /* ---------- WhatsApp / SMS / email opt-in on forms marked data-triprivacy-form ---------- */
  function wireForm(f) {
    if (f.__triprivacyForm || !C.formOptIn || (state && state.child)) return; f.__triprivacyForm = 1;
    var cb = h('input', { type: 'checkbox', name: 'triprivacy_offers', value: '1' });
    var lab = h('label', { lang: lang, dir: names[lang][2] }, cb, ' ' + t('form') + ' ', h('a', { href: C.api + '/p/' + C.key + '?lang=' + lang, target: '_blank', rel: 'noopener', textContent: t('notice') }));
    lab.className = 'triprivacy-optin'; lab.style.cssText = 'display:block;margin:10px 0;font-size:14px;line-height:1.45';
    var btn = f.querySelector('[type=submit],button:not([type=button])');
    if (btn) btn.before(lab); else f.append(lab);
    f.addEventListener('submit', function () {
      if (!cb.checked || !cb.isConnected) return;
      var seen = {};
      f.querySelectorAll('input').forEach(function (i) {
        var m = (i.type + ' ' + i.name + ' ' + i.id + ' ' + i.autocomplete).toLowerCase(), v = i.value.trim();
        if (v && !seen[v] && /(^| )(tel|email)|phone|mobile|whatsapp|e-?mail/.test(m) && !/^(checkbox|radio|hidden|password)/.test(m)) { seen[v] = 1; record({ kind: 'form', contact: v, decisions: { messaging: true }, action: 'grant' }); }
      });
    });
  }

  /* ---------- start ---------- */
  function start() {
    lang = firstLang();
    loadLang(lang).catch(function () { lang = 'en'; }).then(function () {
      mount();
      if (!state && OPT.length) open(false); else { close(); }
      D.querySelectorAll('form[data-triprivacy-form]').forEach(wireForm);
      new MutationObserver(function () { D.querySelectorAll('form[data-triprivacy-form]').forEach(wireForm); }).observe(D.body, { childList: true, subtree: true });
      D.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('[data-triprivacy-open]'); if (a) { e.preventDefault(); open(true); } });
      if (state) { release(); tellShopify(); }
      placeholders();
    });
  }
  W.TriPrivacy = { key: C.key, version: C.version, open: function () { open(true); }, get: function () { return Object.assign({}, granted); }, has: function (k) { return k === 'necessary' || !!granted[k]; }, set: function (d) { decide(d || {}); } };
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start); else start();
})(/*CONFIG*/, /*MATCH*/);
