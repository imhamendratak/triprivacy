'use strict';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
// The standing page each business links to: full notice plus the request form, in the visitor's language.
function privacyCentre({ site, notice, lang, LANGS, types }) {
  const { s, dir } = LANGS[lang], c = site.config, t = (k) => esc(s[k]).replace(/\{site\}/g, () => esc(c.business)).replace('{days}', c.replyDays).replace('dpbi.gov.in', '<a href="https://dpbi.gov.in/" rel="noopener">dpbi.gov.in</a>');
  return `<!doctype html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t('notice')} · ${esc(c.business)}</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/style.css"></head>
<body class="centre" style="--brand:${esc(c.accent)}"><main>
<header><strong>${esc(c.business)}</strong><label class="inline">${t('language')} <select id="lang">${c.langs.map((l) => `<option value="${l}"${l === lang ? ' selected' : ''}>${LANGS[l].name}</option>`).join('')}</select></label></header>
<h1>${t('title')}</h1><p class="lede">${t('intro')} ${t('free')}</p>
${c.services ? `<p><b>${t('services')}:</b> ${esc(c.services)}</p>` : ''}
${notice.content.purposes.map((p) => `<section class="purpose"><h2>${t('p_' + p.key)}</h2><p>${t('d_' + p.key)}</p><dl><dt>${t('data')}</dt><dd>${p.data.map((d) => t('x_' + d)).join(', ')}</dd>${p.vendors.length ? `<dt>${t('shared')}</dt><dd>${p.vendors.map(esc).join(', ')}</dd>` : ''}</dl></section>`).join('')}
<p>${t('withdraw')} ${t('after')}</p>
<form id="request" class="panel" data-key="${esc(site.key)}" data-lang="${lang}" data-sent="${t('sent')}"><h2>${t('reqTitle')}</h2><p>${t('identify')} ${t('reply')}</p>
<fieldset><legend class="sr">${t('reqTitle')}</legend>${types.map((x, i) => `<label class="radio"><input type="radio" name="type" value="${x}"${i ? '' : ' required'}> ${t('r_' + x)}</label>`).join('')}</fieldset>
<label>${t('name')}<input name="name" required maxlength="120" autocomplete="name"></label>
<label>${t('contactField')}<input name="contact" required maxlength="120"></label>
<div id="nominee" hidden><label>${t('nomName')}<input name="nomineeName" maxlength="120"></label><label>${t('nomContact')}<input name="nomineeContact" maxlength="120"></label></div>
<label>${t('details')}<textarea name="details" rows="4" maxlength="4000"></textarea></label>
<button class="btn">${t('send')}</button><p class="msg" role="status" id="msg"></p></form>
<footer>${c.contactName || c.contactEmail || c.contactPhone ? `<p>${t('contact')}: ${esc([c.contactName, c.contactEmail, c.contactPhone].filter(Boolean).join(', '))}</p>` : ''}<p>${t('complain')}</p><p class="ver" dir="ltr">${notice.version}</p></footer>
</main><script src="/centre.js"></script></body></html>`;
}
module.exports = { privacyCentre };
