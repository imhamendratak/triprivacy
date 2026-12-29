document.querySelectorAll('[data-law]').forEach((c) => c.replaceChildren(law(c.textContent)));
document.querySelectorAll('.step .r').forEach((c) => c.replaceChildren(law(c.textContent)));
const $ = (id) => document.getElementById(id);
api('GET', '/api/preview').then((L) => {
  const show = (c) => {
    const { s, dir } = L[c], t = (k) => s[k].replace('{site}', 'yourshop.in');
    $('card').replaceChildren(h('h3', {}, t('title')), h('p', {}, t('intro')), h('ul', {}, ['p_analytics', 'p_advertising', 'p_messaging'].map((k) => h('li', {}, t(k)))), h('p', {}, t('free')), h('div', { className: 'two' }, h('span', {}, t('reject')), h('span', {}, t('allow'))));
    $('card').dir = dir; $('card').lang = c;
    for (const b of $('langs').children) b.setAttribute('aria-pressed', b.value === c);
  };
  $('langs').append(...Object.entries(L).map(([c, l]) => h('button', { type: 'button', value: c, lang: c, onclick: () => show(c) }, l.name)));
  show('hi');
}).catch(() => { document.querySelector('.sample').hidden = true; });

$('scan').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button'), box = $('report'), msg = $('msg'); btn.disabled = true; msg.className = 'msg'; msg.textContent = '';
  try {
    const { id } = await api('POST', '/api/scan', { url: $('url').value.trim() });
    box.hidden = false; box.replaceChildren(busy('Opening your site as a first-time visitor. This can take up to a minute.')); box.scrollIntoView({ block: 'center' });
    const r = await waitScan(id), n = (l) => r.findings.filter((f) => f.level === l).length;
    box.replaceChildren(h('h2', {}, `${r.domain}: ${n('fix')} to fix, ${n('check')} to check`), h('p', { className: 'dim' }, `We looked at ${r.pages.length} page${r.pages.length > 1 ? 's' : ''}. A scan sees only what loads in the browser, so it is a starting point and not a compliance certificate.`),
      findings(r.findings), h('div', { className: 'next' }, h('p', {}, h('b', {}, 'Your notice is ready to edit. '), 'We have filled it in with the services we found. The duties start on 13 May 2027.'), h('a', { className: 'btn', href: '/app?scan=' + id }, 'Add TriPrivacy to this site')));
    box.scrollIntoView();
  } catch (x) { box.hidden = true; msg.className = 'msg bad'; msg.textContent = x.message; msg.scrollIntoView({ block: 'center' }); }
  btn.disabled = false;
});
