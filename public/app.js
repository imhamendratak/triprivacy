const main = document.getElementById('main'), side = document.getElementById('side'), menuBtn = document.getElementById('menu'), body = document.body;
const menu = (open) => { body.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', open); if (open) (side.querySelector('[aria-current]') || side.querySelector('a')).focus(); };
menuBtn.addEventListener('click', () => menu(!body.classList.contains('open'))); document.getElementById('shade').addEventListener('click', () => menu(false));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && body.classList.contains('open')) { menu(false); menuBtn.focus(); } });
const NAV = { ready: ['Overview', 'list'], install: ['Install', 'code'], notice: ['Notice', 'file'], records: ['Records', 'data'], requests: ['Requests', 'inbox'], customers: ['Existing customers', 'people'], breach: ['Breach desk', 'alert'] };
function frame(me, s, tab) { // the menu: a sidebar on a computer, an icon rail on a tablet, a slide-out on a phone
  body.classList.toggle('bare', !me); if (!me) return;
  document.getElementById('where').textContent = s ? NAV[tab][0] : tab === 'account' ? 'Account' : 'Menu';
  const link = (href, ic, text, on, n) => h('a', { href, 'aria-current': on && 'page', onclick: () => menu(false) }, icon(ic), h('span', {}, text), n ? h('span', { className: 'n', 'aria-label': `${n} open` }, n) : null);
  side.replaceChildren(h('a', { className: 'brand', href: '/app', 'aria-label': 'TriPrivacy, your websites' }, h('img', { src: '/favicon.svg', alt: '' }), h('span', {}, 'TriPrivacy')),
    s && h('div', { className: 'here' }, h('b', {}, s.config.business), h('span', {}, s.domain)) || '',
    h('nav', { 'aria-label': 'Main' }, s && Object.entries(NAV).map(([k, [t, ic]]) => link(`#/${s.id}/${k}`, ic, t, k === tab, k === 'requests' && s.openRequests)), s && h('hr'), link('#', 'globe', 'All websites', !s && tab !== 'account'), link('#/account', 'lock', 'Your account', tab === 'account')),
    h('div', { className: 'acct' }, h('div', { className: 'who' }, me.email), h('button', { className: 'link', onclick: async () => { await api('POST', '/api/logout'); location.href = '/'; } }, 'Log out')));
}
let META;
const show = (...k) => main.replaceChildren(...k.flat(Infinity).filter(Boolean));
const note = () => h('p', { className: 'msg', role: 'status' });
const say = (el, text, bad) => { el.className = 'msg ' + (bad ? 'bad' : 'good'); el.textContent = text; };
const when = (t) => new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const day = (t) => new Date(t).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const label = (k) => (META.purposes.find((p) => p.key === k) || { label: k }).label;
const copyBox = (text) => { const b = h('button', { className: 'btn quiet', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { b.textContent = 'Select the text and copy it'; } setTimeout(() => { b.textContent = 'Copy'; }, 2000); } }, 'Copy'); return h('div', {}, h('pre', {}, text), h('p', { style: 'margin-top:10px' }, b)); };

function authView(mode) {
  const m = note(), up = mode === 'signup', scan = new URLSearchParams(location.search).get('scan');
  const f = h('form', { className: 'panel', onsubmit: async (e) => { e.preventDefault(); const b = f.querySelector('.btn'); b.disabled = true; try { const x = await api('POST', up ? '/api/signup' : '/api/login', Object.fromEntries(new FormData(f))); if (x.recoveryCode) codeView(x.recoveryCode); else route(); } catch (x) { say(m, x.message, true); b.disabled = false; } } },
    h('h2', {}, up ? 'Create your account' : 'Log in'), up && scan && h('p', { className: 'dim' }, 'Your scan is saved. Next you will see your notice.'),
    h('label', {}, 'Work email', h('input', { type: 'email', name: 'email', required: true, autocomplete: 'email' })),
    h('label', {}, 'Password', h('input', { type: 'password', name: 'password', required: true, minLength: up ? 10 : 1, autocomplete: up ? 'new-password' : 'current-password' })), up && h('p', { className: 'dim' }, 'At least 10 characters.'),
    h('button', { className: 'btn' }, up ? 'Create account' : 'Log in'), m, h('button', { type: 'button', className: 'link', onclick: () => authView(up ? 'login' : 'signup') }, up ? 'I already have an account' : 'Create a new account'),
    up ? h('p', { className: 'dim', style: 'margin-top:14px' }, 'We use your email to run your account. ', h('a', { href: '/privacy' }, 'Privacy notice')) : h('p', {}, h('button', { type: 'button', className: 'link', onclick: forgotView }, 'Forgot your password?')));
  frame(null); show(h('div', { className: 'auth' }, f)); f.querySelector('input').focus();
}

const pwField = (name, text, hint) => [h('label', {}, text, h('input', { type: 'password', name, required: true, minLength: hint ? 10 : 1, autocomplete: hint ? 'new-password' : 'current-password' })), hint && h('p', { className: 'dim' }, 'At least 10 characters.')];
const card = (...k) => { frame(null); show(h('div', { className: 'auth' }, k)); (main.querySelector('input') || main).focus(); };
const form = (title, intro, fields, button, go) => { const m = note(), f = h('form', { className: 'panel', onsubmit: async (e) => { e.preventDefault(); const b = f.querySelector('.btn'); b.disabled = true; say(m, ''); try { await go(Object.fromEntries(new FormData(f)), m, f); } catch (x) { say(m, x.message, true); } b.disabled = false; } }, h('h2', {}, title), intro && h('p', { className: 'dim' }, intro), fields, h('button', { className: 'btn' }, button), m); return f; };
// Shown once, right after it is made.
function codeView(code, done = route) {
  const copy = h('button', { className: 'btn quiet', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(code); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select the code and copy it'; } } }, 'Copy');
  card(h('section', { className: 'panel' }, h('h2', {}, 'Save your recovery code'), h('p', {}, 'If you forget your password, this code lets you choose a new one. Keep it somewhere safe, away from your password. We cannot show it again.'), h('p', { className: 'code' }, code), h('div', { style: 'display:flex;flex-wrap:wrap;gap:10px' }, h('button', { className: 'btn', type: 'button', onclick: done }, 'I have saved it'), copy)));
}
function forgotView() {
  const email = h('label', {}, 'Work email', h('input', { type: 'email', name: 'email', required: true, autocomplete: 'email' }));
  card(META.mail ? form('Reset your password', 'We will email you a link. It works once, for one hour.', email, 'Send the link', async (d, m) => { await api('POST', '/api/forgot', d); say(m, 'If that email has an account, the link is on its way. Check your spam folder too.'); }) : null,
    form(META.mail ? 'Or use your recovery code' : 'Use your recovery code', 'You were given it when you created your account.', [email.cloneNode(true), h('label', {}, 'Recovery code', h('input', { name: 'code', required: true, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'XXXX-XXXX-XXXX-XXXX' })), pwField('password', 'New password', true)], 'Set new password', async (d) => { codeView((await api('POST', '/api/recover', d)).recoveryCode); }),
    h('p', { className: 'dim' }, 'No code? Write to ', h('a', { href: 'mailto:' + META.contact }, META.contact), ' from the email you signed up with.'), h('button', { type: 'button', className: 'link', onclick: () => authView('login') }, 'Back to log in'));
}
const resetView = (token) => card(form('Choose a new password', 'This signs out every device.', pwField('password', 'New password', true), 'Save and log in', async (d) => { await api('POST', '/api/reset', { token, ...d }); history.replaceState(null, '', '/app'); route(); }));
function accountView(me) {
  show(h('div', { className: 'head' }, h('h1', {}, 'Your account'), h('p', { className: 'sub' }, me.email)),
    form('Change your password', 'Every other device will be signed out.', [pwField('current', 'Current password'), pwField('password', 'New password', true)], 'Change password', async (d, m, f) => { await api('POST', '/api/password', d); f.reset(); say(m, 'Password changed. Other devices are signed out.'); }),
    form('Recovery code', me.recovery ? `Made on ${day(me.recovery)}. A new code replaces the old one.` : 'You do not have one yet. It lets you back in if you forget your password.', pwField('current', 'Current password'), me.recovery ? 'Make a new code' : 'Make a recovery code', async (d) => { const { recoveryCode } = await api('POST', '/api/recovery', d); codeView(recoveryCode, () => { route(); }); }));
}

async function listView() {
  const sites = await api('GET', '/api/sites'), m = note(), live = h('div', { style: 'margin-top:8px' });
  const add = h('form', { className: 'inline-form', onsubmit: async (e) => { e.preventDefault(); const b = add.querySelector('.btn'); b.disabled = true; try { const { id } = await api('POST', '/api/scan', { url: add.url.value.trim() }); say(m, ''); await liveScan(live, id, add.url.value.trim().replace(/^https?:\/\//, '')); const s = await api('POST', '/api/sites', { scanId: id }); location.hash = `#/${s.id}/notice`; } catch (x) { live.replaceChildren(); say(m, x.message, true); b.disabled = false; } } }, h('label', {}, 'Website address', h('input', { name: 'url', required: true, placeholder: 'yourshop.in', autocapitalize: 'none' })), h('button', { className: 'btn' }, 'Scan and add'));
  show(h('div', { className: 'head' }, h('h1', {}, 'Your websites')), sites.length ? h('section', { className: 'panel' }, h('ul', { className: 'rows' }, sites.map((s) => h('li', {}, h('a', { className: 'site', href: `#/${s.id}/ready` }, h('div', {}, h('b', {}, s.business), h('div', { className: 'dim' }, s.domain)), h('span', { className: 'reqs dim' }, s.openRequests ? `${s.openRequests} open request${s.openRequests > 1 ? 's' : ''}` : ''), h('span', { className: 'tag ' + (s.installed ? 'ok' : 'check') }, s.installed ? 'Live' : 'Not installed'), icon('next')))))) : null,
    h('section', { className: 'panel' }, h('h2', {}, sites.length ? 'Add another website' : 'Add your first website'), h('p', { className: 'dim' }, 'We scan it first, so your notice starts out filled in.'), add, m, live));
}

function readyView(s) {
  const r = s.readiness, days = Math.ceil((new Date(r.starts + 'T00:00:00+05:30') - Date.now()) / 864e5), tag = { done: ['ok', 'Done'], todo: ['fix', 'To do'], part: ['check', 'Partly'] };
  const order = { todo: 0, part: 1, done: 2 };
  const c = s.lastCheck, tile = (label, big, small, href, extra) => h('a', { className: 'tile', href }, h('span', {}, label), h('b', {}, big, small && h('small', {}, ' ' + small)), extra);
  return [h('div', { className: 'tiles' },
      tile('Checklist done', String(r.done), `of ${r.total}`, `#/${s.id}/ready`, h('div', { className: 'track' }, h('i', { style: `width:${Math.round(100 * r.done / r.total)}%` }))),
      tile('Days until duties begin', days > 0 ? String(days) : '0', '', `#/${s.id}/customers`, h('span', {}, days > 0 ? '13 May 2027' : 'Now in force')),
      tile('Trackers before consent', c ? String(c.leaks) : '–', '', `#/${s.id}/install`, h('span', {}, c ? 'At the last check, ' + day(c.at) : 'Not checked yet')),
      tile('Open requests', String(s.openRequests), '', `#/${s.id}/requests`, h('span', {}, s.openRequests ? `Reply within ${s.config.replyDays} days` : 'Nothing waiting'))),
    h('section', { className: 'panel' }, h('h2', {}, 'Your checklist'), h('ul', { className: 'findings ready' }, [...r.items].sort((a, b) => order[a.state] - order[b.state]).map((x) => h('li', {}, h('span', { className: 'tag ' + tag[x.state][0] }, tag[x.state][1]), h('b', { className: 't' }, x.title), h('span', { className: 'r' }, law(x.law)), h('p', { className: 'd' }, x.why),
      h('p', { className: 'f' }, x.manual && h('label', { className: 'pick' }, h('input', { type: 'checkbox', checked: !!s.config.manual[x.manual], onchange: async (e) => { const manual = { ...s.config.manual, [x.manual]: e.target.checked }; try { await api('PATCH', `/api/sites/${s.id}`, { manual }); route(); } catch { e.target.checked = !e.target.checked; } } }), 'We have done this'),
        x.key === 'm_legacy' && h('a', { href: `#/${s.id}/customers` }, 'Write the notice'), x.key === 'm_breach' && h('a', { href: `#/${s.id}/breach` }, 'Open the breach desk'), x.tab && x.state !== 'done' && h('a', { href: `#/${s.id}/${x.tab}` }, 'Go to ' + { install: 'Install', notice: 'Notice', requests: 'Requests' }[x.tab])))))),
    h('p', { className: 'dim' }, 'Penalties can reach ₹250 crore for poor security, ₹200 crore for not reporting a breach or for breaking the children’s rules, and ₹50 crore for notice, consent and rights. The Board must first find the breach significant. ', `These limits are in the Schedule to the Act. Law checked on ${day(r.checked)}. This list is a guide, not legal advice.`)];
}

let STRINGS;
async function customersView(s) {
  STRINGS = STRINGS || await api('GET', '/api/preview');
  let lang = s.config.defaultLang, kind = 'short'; const out = h('div');
  const text = () => {
    const t = (k) => STRINGS[lang].s[k].replaceAll('{site}', s.config.business).replaceAll('{days}', s.config.replyDays), link = `${s.base}/p/${s.key}?lang=${lang}`, short = t('legacy').replace('{link}', link);
    if (kind === 'short') return short;
    return [short, '', ...(s.config.services ? [`${t('services')}: ${s.config.services}`, ''] : []), ...s.notice.purposes.flatMap((p) => [`• ${t('p_' + p.key)}: ${t('d_' + p.key)}`, `  ${t('data')}: ${p.data.map((d) => t('x_' + d)).join(', ')}`, ...(p.vendors.length ? [`  ${t('shared')}: ${p.vendors.join(', ')}`] : []), '']), t('after'), t('reply'), t('complain'), '', `${t('contact')}: ${[s.config.contactName, s.config.contactEmail, s.config.contactPhone].filter(Boolean).join(', ')}`].join('\n');
  };
  const draw = () => { out.replaceChildren(copyBox(text())); out.firstChild.firstChild.dir = STRINGS[lang].dir; out.firstChild.firstChild.lang = lang; };
  draw();
  return h('section', { className: 'panel' }, h('h2', {}, 'Tell customers who joined before 13 May 2027'), h('p', {}, 'If people agreed earlier, you can keep using their data, but you must tell them what you use and why, and how to withdraw or complain. Send this as soon as you reasonably can after that date. ', `(${law('Act s.5(2)')})`),
    h('p', { className: 'dim' }, 'If you have no record that someone ever agreed, this notice does not fix that. Ask them afresh or delete the data. SMS also needs a template approved under TRAI’s rules.'),
    h('div', { className: 'cols' }, h('label', {}, 'Language', h('select', { onchange: (e) => { lang = e.target.value; draw(); } }, s.config.langs.map((l) => h('option', { value: l, selected: l === lang }, STRINGS[l].name)))), h('label', {}, 'Length', h('select', { onchange: (e) => { kind = e.target.value; draw(); } }, h('option', { value: 'short' }, 'Short, for WhatsApp or SMS'), h('option', { value: 'long' }, 'Full, for email')))), out);
}

function breachDrafts(s, b) {
  const v = (k) => b.data[k] || '[fill in]', c = s.config, who = [c.contactName, c.contactEmail, c.contactPhone].filter(Boolean).join(', ') || '[fill in]';
  return {
    customers: ['Customers: send without delay', `From ${c.business}: some of your personal data was affected by a security incident.\n\nWhat happened: ${v('what')}\nWhen: ${v('when')}\nData affected: ${v('data')}\nWhat this could mean for you: ${v('effect')}\nWhat we are doing: ${v('done')}\nWhat you can do: ${v('advice')}\n\nQuestions? Contact ${who}.`],
    first: ['Data Protection Board, first report: send without delay', `Personal data breach: first intimation under Rule 7(2)(a)\n\nOrganisation: ${c.business} (${s.domain})\nWe became aware on: ${when(b.aware)}\nWhat happened: ${v('what')}\nWhen it happened: ${v('when')}\nWhere it happened: ${v('where')}\nExtent: ${v('people')} people; data: ${v('data')}\nLikely impact: ${v('effect')}\nContact: ${who}`],
    full: [`Data Protection Board, detailed report: due ${when(b.aware + 72 * 36e5)}`, `Personal data breach: detailed report under Rule 7(2)(b)\n\nOrganisation: ${c.business} (${s.domain})\n\n1. Updated description: ${v('what')} (when: ${v('when')}; where: ${v('where')}; people: ${v('people')}; data: ${v('data')})\n2. Events and reasons that led to it: ${v('cause')}\n3. Steps taken or planned to reduce harm: ${v('done')}\n4. Findings about who caused it: ${v('who')}\n5. Steps to stop it happening again: ${v('prevent')}\n6. Messages sent to affected customers: [how many, how and when]\n\nContact: ${who}`],
  };
}
async function breachView(s) {
  const list = await api('GET', `/api/sites/${s.id}/breaches`), F = [['what', 'What happened'], ['when', 'When did it happen'], ['where', 'Where did it happen (system or office)'], ['people', 'About how many people are affected'], ['data', 'Which data was affected'], ['effect', 'What could this mean for them'], ['done', 'What have you done so far'], ['advice', 'What should customers do to stay safe'], ['cause', 'What led to it'], ['who', 'Who caused it, if known'], ['prevent', 'How will you stop it happening again']];
  const form = (b) => { const m = note(), f = h('form', { onsubmit: async (e) => { e.preventDefault(); const d = Object.fromEntries(new FormData(f)), aware = d.aware ? new Date(d.aware).getTime() : 0; delete d.aware; try { if (b) await api('PATCH', `/api/sites/${s.id}/breaches/${b.id}`, { data: d }); else await api('POST', `/api/sites/${s.id}/breaches`, { aware, data: d }); route(); } catch (x) { say(m, x.message, true); } } },
    !b && h('label', {}, 'When did you find out', h('input', { type: 'datetime-local', name: 'aware', required: true })), (b ? F : F.slice(0, 1)).map(([k, l]) => h('label', {}, l, h('textarea', { name: k, rows: 2, maxLength: 4000, value: b ? b.data[k] : '' }))), h('button', { className: 'btn' }, b ? 'Save and update drafts' : 'Start'), m); return f; };
  return [h('p', { className: 'warn' }, 'From 13 May 2027 every personal data breach must be reported, however small: to each affected customer and to the Board without delay, with details to the Board within 72 hours of finding out. Many cyber incidents must already be reported to CERT-In within six hours.'),
    list.map((b) => { const left = Math.ceil((b.aware + 72 * 36e5 - Date.now()) / 36e5);
      return h('section', { className: 'panel' }, h('div', { className: 'head' }, h('h2', { style: 'margin-right:auto' }, 'Found out ' + when(b.aware)), h('span', { className: 'tag ' + (b.closed ? 'ok' : 'fix') }, b.closed ? 'Closed ' + day(b.closed) : left > 0 ? `${left} hours left for the detailed report` : 'The 72 hours have passed')),
        Object.values(breachDrafts(s, b)).map(([title, text]) => h('details', {}, h('summary', {}, title), copyBox(text))), h('details', { open: !b.data.data }, h('summary', {}, 'Details'), form(b)),
        h('p', { style: 'margin-top:12px' }, h('button', { className: 'btn quiet', onclick: async () => { await api('PATCH', `/api/sites/${s.id}/breaches/${b.id}`, { closed: !b.closed }); route(); } }, b.closed ? 'Reopen' : 'Close this breach'))); }),
    h('section', { className: 'panel' }, h('h2', {}, 'Record a breach'), h('p', { className: 'dim' }, 'A hacked account, a lost laptop, an email sent to the wrong customer or a staff member looking up records without reason can all count. ', `(${law('Act s.8(6), Rule 7')})`), form(null)), h('p', { className: 'dim' }, 'TriPrivacy writes the drafts and keeps the record. It does not send anything. Check dpbi.gov.in for how the Board takes reports.')];
}

function installView(s) {
  const out = h('div'), m = note();
  const verify = h('button', { className: 'btn', onclick: async () => {
    verify.disabled = true; m.textContent = '';
    try {
      const { result: r, shot } = await liveScan(out, (await api('POST', `/api/sites/${s.id}/scan`, {})).id, s.domain);
      const have = new Set(s.config.vendors.map((v) => v.id)), fresh = [...r.vendors.filter((v) => v.purpose !== 'infra').map((v) => ({ id: v.id, name: v.name })), ...r.unknown.map((x) => ({ id: x, name: x }))].filter((v) => !have.has(v.id));
      out.replaceChildren(...[h('p', { className: 'msg ' + (r.triprivacy === s.key ? 'good' : 'bad') }, r.triprivacy === s.key ? 'TriPrivacy is running on your site.' : r.triprivacy ? 'Your site is using a different TriPrivacy key. Copy the lines above again.' : 'We did not find TriPrivacy on your site. Check that both lines are in the head section and that the change is live.'),
        fresh.length ? h('div', { className: 'next' }, h('p', {}, h('b', {}, 'New since your last scan: '), fresh.map((v) => v.name).join(', ')), h('button', { className: 'btn', onclick: async () => { await api('PATCH', `/api/sites/${s.id}`, { vendors: [...s.config.vendors, ...fresh.map((v) => ({ id: v.id }))] }); location.hash = `#/${s.id}/notice`; } }, 'Add to my notice')) : null, report(r, shot)].filter(Boolean));
    } catch (x) { out.replaceChildren(); say(m, x.message, true); } verify.disabled = false;
  } }, 'Check my site');
  const keyOut = h('div'), url = `${s.base}/v1/${s.key}`;
  return [h('section', { className: 'panel' }, h('h2', {}, 'Add these two lines to your site'), h('p', {}, 'They must come first inside <head>, before any other script. Do not add async or defer.'), copyBox(s.snippet),
    h('p', {}, h('b', {}, 'Shopify: '), 'Online Store → Themes → Edit code → theme.liquid. Paste right after <head>. Checkout pages and app pixels follow Shopify’s own privacy settings, so also turn on customer privacy there.'),
    h('p', {}, h('b', {}, 'WordPress and WooCommerce: '), h('a', { href: '/triprivacy-consent.zip', download: true }, 'download the plugin'), `, upload it under Plugins, then enter the address ${s.base} and the key ${s.key} under Settings.`), h('p', {}, h('b', {}, 'Google Tag Manager: '), 'do not load TriPrivacy through it. It has to run before Tag Manager does.')),
  h('section', { className: 'panel' }, h('h2', {}, 'Check that it works'), h('p', {}, 'We open your live site as a new visitor and look for anything that still loads before consent.'), verify, m, h('div', { style: 'margin-top:20px' }, out)),
  h('section', { className: 'panel' }, h('h2', {}, 'WhatsApp, SMS and email opt-in'), h('p', {}, 'Turn on the form opt-in under Notice. Then add data-triprivacy-form to a form. TriPrivacy adds an empty tick box and saves a record when the customer ticks it.'), h('pre', {}, '<form data-triprivacy-form> … </form>')),
  h('section', { className: 'panel' }, h('h2', {}, 'Mobile app and server API'), h('p', {}, 'Show the same notice in your Android or iOS app, save choices from your backend, and check consent before you send a campaign. Keep the API key on your server.'),
    h('pre', {}, `# Notice text for your app screen\ncurl "${url}/notice?lang=hi"\n\n# Save a choice\ncurl -X POST ${url}/consents \\\n  -H "Authorization: Bearer $TRIPRIVACY_KEY" -H "Content-Type: application/json" \\\n  -d '{"id":"<new UUID>","contact":"+919876543210","decisions":{"messaging":true},"lang":"hi"}'\n\n# Check before sending\ncurl -X POST ${url}/lookup \\\n  -H "Authorization: Bearer $TRIPRIVACY_KEY" -H "Content-Type: application/json" \\\n  -d '{"contact":"+919876543210"}'`),
    h('p', { style: 'margin-top:14px' }, h('button', { className: 'btn quiet', onclick: async () => { if (s.hasApiKey && !confirm('This replaces your current API key. Apps using the old key will stop working.')) return; const { apiKey } = await api('POST', `/api/sites/${s.id}/key`); s.hasApiKey = true; keyOut.replaceChildren(h('p', {}, 'Copy this now. We do not show it again.'), copyBox(apiKey)); } }, s.hasApiKey ? 'Replace API key' : 'Create API key')), keyOut)];
}

function noticeView(s) {
  const c = structuredClone(s.config), m = note(), list = h('ul', { className: 'rows' }), prev = h('iframe', { title: 'Preview of your notice', src: `/preview/${s.key}` });
  const field = (name, text, type = 'text', max = 120) => h('label', {}, text, h('input', { type, value: c[name], maxLength: max, oninput: (e) => { c[name] = e.target.value; } }));
  const pick = (arr, key, text, locked) => h('label', { className: 'pick' }, h('input', { type: 'checkbox', checked: arr.includes(key), disabled: locked, onchange: (e) => { const i = arr.indexOf(key); if (e.target.checked && i < 0) arr.push(key); if (!e.target.checked && i >= 0) arr.splice(i, 1); } }), text);
  const rows = () => list.replaceChildren(...[...c.vendors].sort((a, b) => (b.purpose === 'unsorted') - (a.purpose === 'unsorted')).map((v) => h('li', { className: v.purpose === 'unsorted' ? 'unsorted' : '' }, h('div', { className: 'vend' }, h('div', {}, h('b', {}, v.name), v.name !== v.id && v.id.includes('.') && h('div', { className: 'dim' }, v.id)),
    h('select', { 'aria-label': 'Purpose of ' + v.name, onchange: (e) => { v.purpose = e.target.value; rows(); } }, v.purpose === 'unsorted' && h('option', { value: 'unsorted', selected: true }, 'Choose a purpose'), META.purposes.map((p) => h('option', { value: p.key, selected: p.key === v.purpose }, p.label))),
    h('button', { type: 'button', className: 'link', 'aria-label': 'Remove ' + v.name, onclick: () => { c.vendors = c.vendors.filter((x) => x !== v); rows(); } }, 'Remove')),
    h('details', {}, h('summary', {}, `Data shared: ${v.data.length} item${v.data.length === 1 ? '' : 's'}`), h('div', { className: 'cols' }, META.data.map((d) => pick(v.data, d.key, d.label)))))));
  rows();
  const addHost = h('input', { placeholder: 'cdn.example.com', 'aria-label': 'Address of a service to add' }), uns = c.vendors.filter((v) => v.purpose === 'unsorted').length;
  const save = async (e) => { e.preventDefault(); try { const n = await api('PATCH', `/api/sites/${s.id}`, c), changed = n.notice.version !== s.notice.version; Object.assign(s, n); side.querySelector('.here b').textContent = n.config.business; prev.src = `/preview/${s.key}?${Date.now()}`; say(m, changed ? 'Saved. Live within 10 minutes. Because the notice now says something different, returning visitors will be asked again.' : 'Saved. Live within 10 minutes.'); } catch (x) { say(m, x.message, true); } };
  return h('div', { className: 'edit' }, h('form', { onsubmit: save },
    uns ? h('p', { className: 'warn' }, `${uns} service${uns > 1 ? 's are' : ' is'} not sorted yet. Until you choose a purpose, ${uns > 1 ? 'they are' : 'it is'} not blocked and not in your notice.`) : null,
    h('section', { className: 'panel' }, h('h2', {}, 'Your business'), field('business', 'Name customers know you by'), field('contactName', 'Person who answers privacy questions'), field('contactEmail', 'Their email', 'email'), field('contactPhone', 'Their phone (optional)', 'tel'),
      h('label', {}, 'What you sell or provide', h('textarea', { rows: 2, maxLength: 300, placeholder: 'Handmade kurtas and sarees, delivered across India', value: c.services, oninput: (e) => { c.services = e.target.value; } })), h('p', { className: 'dim' }, 'Shown exactly as you type it, so use the language most of your customers read. ', `(${law('Rule 3')})`),
      h('label', {}, 'Days you take to answer requests and complaints (at most 90)', h('input', { type: 'number', min: 1, max: 90, required: true, value: c.replyDays, oninput: (e) => { c.replyDays = Number(e.target.value); } })), h('label', {}, 'Button colour', h('br'), h('input', { type: 'color', value: c.accent, oninput: (e) => { c.accent = e.target.value; } }))),
    h('section', { className: 'panel' }, h('h2', {}, 'Services that receive data'), h('p', { className: 'dim' }, 'Ads, analytics, chat and CRM services wait for consent. Use “Running the site” only for what an order or login cannot work without.'), list,
      h('div', { className: 'inline-form' }, addHost, h('button', { type: 'button', className: 'btn quiet', onclick: () => { const id = addHost.value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*/, ''); if (!id.includes('.') || c.vendors.some((v) => v.id === id)) return; c.vendors.push({ id, name: id, purpose: 'unsorted', data: ['device', 'location'] }); addHost.value = ''; rows(); } }, 'Add service'))),
    h('section', { className: 'panel' }, h('h2', {}, 'Data you collect to fulfil orders'), h('div', { className: 'cols' }, META.data.map((d) => pick(c.collects, d.key, d.label)))),
    h('section', { className: 'panel' }, h('h2', {}, 'Children'), h('p', { className: 'dim' }, 'Anyone under 18 is a child. Tracking them or showing them targeted ads is banned, even if a parent agrees. ', `(${law('Act s.9')})`),
      h('fieldset', {}, [['mixed', 'Anyone can visit. Show an “I am under 18” option that turns tracking off.'], ['children', 'The site is meant for children. Turn off all optional tracking for everyone.'], ['adults', 'Adults only. Do not show the option.']].map(([k, l]) => h('label', { className: 'radio' }, h('input', { type: 'radio', name: 'audience', checked: c.audience === k, onchange: () => { c.audience = k; } }), l)))),
    h('section', { className: 'panel' }, h('h2', {}, 'When someone withdraws'), h('p', { className: 'dim' }, 'We send the mobile number or email to this address at once, so your CRM and WhatsApp tools can stop. ', `(${law('Act s.6(6)')})`), field('webhookUrl', 'Webhook address (optional)', 'url', 500), s.config.webhookUrl ? h('details', {}, h('summary', {}, 'Signing secret'), h('p', {}, 'Check the X-TriPrivacy-Signature header: HMAC-SHA256 of “t.body” with this secret.'), h('pre', {}, s.webhook.secret)) : null,
      s.webhook.failed ? h('p', { className: 'msg bad' }, `${s.webhook.failed} withdrawal${s.webhook.failed > 1 ? 's' : ''} could not be delivered (${s.webhook.error}). See Requests and Records, and remove those people by hand.`) : s.webhook.waiting ? h('p', { className: 'dim' }, `${s.webhook.waiting} waiting to be delivered.`) : null),
    h('section', { className: 'panel' }, h('h2', {}, 'Forms'), h('label', { className: 'pick' }, h('input', { type: 'checkbox', checked: c.formOptIn, onchange: (e) => { c.formOptIn = e.target.checked; } }), 'Ask for WhatsApp, SMS and email offers on my forms')),
    h('section', { className: 'panel' }, h('h2', {}, 'Languages'), h('p', { className: 'warn' }, `The translations are machine drafts. Have a fluent reader check each one before you rely on it. Not available yet: ${META.missing.join(', ')}.`), h('div', { className: 'cols' }, META.langs.map((l) => pick(c.langs, l.code, l.name, l.code === 'en'))), h('br'),
      h('label', {}, 'Language to show first when we cannot tell', h('select', { onchange: (e) => { c.defaultLang = e.target.value; } }, META.langs.map((l) => h('option', { value: l.code, selected: l.code === c.defaultLang }, l.name))))),
    h('div', { className: 'save' }, h('button', { className: 'btn' }, 'Save notice'), m)),
  h('aside', { className: 'preview' }, h('div', { className: 'frame' }, h('div', { className: 'bar' }, icon('lock'), h('span', {}, s.domain)), prev), h('p', { style: 'margin-top:10px' }, h('a', { href: `/p/${s.key}`, target: '_blank' }, 'Open your privacy page'))));
}

async function recordsView(s) {
  const r = await api('GET', `/api/sites/${s.id}/records`), out = h('div'), m = note();
  const f = h('form', { className: 'inline-form', onsubmit: async (e) => { e.preventDefault(); m.textContent = ''; try { const x = await api('POST', `/api/sites/${s.id}/lookup`, { contact: f.contact.value }); out.replaceChildren(x.history.length ? h('div', {}, h('p', { className: 'msg good' }, Object.entries(x.granted).map(([k, v]) => `${label(k)}: ${v ? 'yes' : 'no'}`).join(' · ')), h('ul', {}, x.history.map((y) => h('li', {}, `${when(y.ts)}: ${y.action}, notice ${y.notice_version}`)))) : h('p', { className: 'msg' }, 'No consent recorded for this contact. Do not send them offers.')); } catch (x) { out.replaceChildren(); say(m, x.message, true); } } }, h('label', {}, 'Mobile number or email', h('input', { name: 'contact', required: true })), h('button', { className: 'btn' }, 'Look up'));
  return [r.chain.ok ? null : h('p', { className: 'warn' }, `The record chain is broken after ${r.chain.count} records. Someone may have changed the database. Keep a copy and investigate.`),
    h('section', { className: 'panel' }, h('h2', {}, r.visitors ? `${r.visitors.toLocaleString('en-IN')} visitor${r.visitors > 1 ? 's' : ''} answered in the last 30 days` : 'No answers yet'), r.visitors ? Object.entries(r.asked).map(([k, n]) => h('div', { className: 'meter' }, h('span', {}, label(k)), h('div', { className: 'track' }, h('i', { style: `width:${Math.round(100 * (r.yes[k] || 0) / n)}%` })), h('span', {}, `${Math.round(100 * (r.yes[k] || 0) / n)}% said yes`))) : h('p', { className: 'dim' }, 'Records appear here once visitors use the notice on your live site.')),
    h('section', { className: 'panel' }, h('h2', {}, 'Did this customer agree?'), h('p', { className: 'dim' }, 'Checks form, app and API records. We store a scrambled version of the number, not the number itself.'), f, m, out),
    r.recent.length ? h('section', { className: 'panel' }, h('div', { className: 'head' }, h('h2', { style: 'margin-right:auto' }, 'Latest records'), h('a', { className: 'btn quiet', href: `/api/sites/${s.id}/records.csv` }, 'Download all as CSV')), r.chain.ok && h('p', { className: 'dim' }, `All ${r.chain.count.toLocaleString('en-IN')} records are intact. Latest seal: ${r.chain.head.slice(0, 16)}. Note it somewhere outside TriPrivacy from time to time. It lets you show later that nothing before it was changed.`),
      h('div', { className: 'scroll' }, h('table', { className: 'cards' }, h('thead', {}, h('tr', {}, ['Time', 'Source', 'Result', 'Said yes to', 'Language', 'Page', 'Notice'].map((x) => h('th', {}, x)))), h('tbody', {}, r.recent.map((x) => h('tr', {}, h('td', { className: 'nw' }, when(x.ts)), h('td', { 'data-l': 'Source' }, { visitor: 'Notice', form: 'Form', api: 'App or API', request: 'Privacy page' }[x.kind]), h('td', { 'data-l': 'Result' }, { grant: 'Agreed', deny: 'Refused', partial: 'Some', withdraw: 'Withdrawn' }[x.action]), h('td', { 'data-l': 'Said yes to' }, Object.entries(x.decisions).filter(([, v]) => v).map(([k]) => label(k)).join(', ') || 'Nothing'), h('td', { 'data-l': 'Language' }, (META.langs.find((l) => l.code === x.lang) || {}).name), h('td', { 'data-l': 'Page' }, x.page), h('td', { 'data-l': 'Notice' }, h('code', {}, x.notice_version)))))))) : null,
    h('details', {}, h('summary', {}, 'Who opened these records'), h('ul', {}, r.access.map((a) => h('li', {}, `${when(a.ts)}: ${a.action.toLowerCase()}, ${a.who}`))))];
}

function replyDraft(s, r) {
  const c = s.config, by = new Date(Date.now() + 365 * 864e5), uses = s.notice.purposes.map((p) => `- ${label(p.key)}: ${p.data.map((d) => META.data.find((x) => x.key === d).label.toLowerCase()).join(', ')}${p.vendors.length ? `. Shared with ${p.vendors.join(', ')}` : ''}`).join('\n');
  const body = {
    access: `Here is a summary of the personal data we hold about you:\n[list the data from your systems]\n\nWhat we use it for and who receives it (keep only what applies to this customer):\n${uses}`,
    correct: 'We have updated [item] from [old] to [new], and told the companies that process it for us.\n\n[Or: we could not change this because … ]',
    erase: `We have stopped using your personal data and deleted [list].\n\nWe must keep [order records and logs] until [${day(by)}, or the date another law requires] under Rule 8(3) of the DPDP Rules. We will not use them for marketing, and will delete them after that date.`,
    withdraw: 'We have recorded that you withdrew your consent and have stopped the processing it covered. We have told our service providers to stop too. Orders you have already paid for will still be completed.',
    grievance: 'We looked into your complaint. [What you found] [What you have done]\n\nIf you are not satisfied, you can complain to the Data Protection Board of India: https://dpbi.gov.in',
    nominate: 'We have recorded your nomination. The person you named can use your rights only if you die or become unable to act. You can change or cancel this at any time.',
  }[r.type];
  return `Dear ${r.name},\n\nThank you for your request of ${day(r.created)} (reference ${r.ref}).\n\n${body}\n\nQuestions about this reply or your personal data? Contact ${[c.contactName, c.contactEmail, c.contactPhone].filter(Boolean).join(', ') || '[name and contact]'}, quoting ${r.ref}.\n\n${c.business}`;
}

async function requestsView(s) {
  const list = await api('GET', `/api/sites/${s.id}/requests`), T = { access: 'See their data', correct: 'Correct their data', erase: 'Delete their data', withdraw: 'Withdraw consent', grievance: 'Complaint', nominate: 'Nominate someone' };
  return [h('p', {}, 'Customers send these from ', h('a', { href: `/p/${s.key}#request`, target: '_blank' }, 'your privacy page'), '. Confirm who is asking before you share or delete anything.'), list.length ? h('section', { className: 'panel' }, h('ul', { className: 'rows' }, list.map((r) => {
    const m = note(), left = Math.ceil((r.due - Date.now()) / 864e5), n = h('textarea', { rows: 2, value: r.note, placeholder: 'What you did, for your records', 'aria-label': 'Note' });
    const set = async (status) => { try { await api('PATCH', `/api/sites/${s.id}/requests/${r.id}`, { status, note: n.value }); route(); } catch (x) { say(m, x.message, true); } };
    return h('li', {}, h('div', { className: 'head', style: 'margin:0 0 6px' }, h('h3', { style: 'margin-right:auto' }, T[r.type]), h('span', { className: 'tag ' + (r.status === 'closed' ? 'ok' : left < 15 ? 'fix' : 'check') }, r.status === 'closed' ? 'Closed ' + day(r.closed) : left < 0 ? 'Overdue' : `Reply by ${day(r.due)}`)),
      h('p', {}, `${r.name}, ${r.contact}`, h('span', { className: 'dim' }, ` · ${r.ref} · ${when(r.created)}`)), r.details && h('p', { className: 'dim', style: 'white-space:pre-wrap' }, r.details), r.type === 'withdraw' && h('p', {}, 'Already marked as withdrawn in your records. Remove this contact from your campaign lists too.'), r.contact && h('details', {}, h('summary', {}, 'Draft a reply'), copyBox(replyDraft(s, r))), n, h('p', { style: 'margin-top:8px' }, h('button', { className: 'btn quiet', onclick: () => set(r.status === 'closed' ? 'open' : 'closed') }, r.status === 'closed' ? 'Reopen' : 'Mark as done')), m);
  }))) : h('section', { className: 'panel' }, h('p', { className: 'dim' }, 'No requests yet.'))];
}

async function route() {
  try {
    META = META || await api('GET', '/api/meta');
    const reset = /^#\/reset\/([\w-]+)$/.exec(location.hash); if (reset) return resetView(reset[1]);
    const me = await api('GET', '/api/me');
    const scan = new URLSearchParams(location.search).get('scan');
    if (scan) { const s = await api('POST', '/api/sites', { scanId: scan }); history.replaceState(null, '', `/app#/${s.id}/notice`); }
    const [, id, tab] = location.hash.split('/');
    if (id === 'account') { frame(me, null, 'account'); return accountView(me); }
    if (!id) { frame(me); return await listView(); }
    const s = await api('GET', '/api/sites/' + id), views = { ready: readyView, install: installView, notice: noticeView, records: recordsView, requests: requestsView, customers: customersView, breach: breachView }, t = views[tab] ? tab : 'ready';
    frame(me, s, t); const view = await views[t](s);
    show(h('div', { className: 'head' }, h('h1', {}, NAV[t][0]), t === 'ready' && h('span', { className: 'tag ' + (s.installed ? 'ok' : 'check') }, s.installed ? 'Live on your site' : 'Not installed yet'), h('p', { className: 'shop' }, `${s.config.business} (${s.domain})`)), view);
    document.title = `${NAV[t][0]}, ${s.config.business} | TriPrivacy`;
  } catch (x) { if (x.status === 401) return authView(new URLSearchParams(location.search).get('scan') ? 'signup' : 'login'); show(h('h1', {}, 'That did not load'), h('p', { className: 'msg bad' }, x.message), h('a', { href: '/app' }, 'Back to your websites')); }
}
addEventListener('hashchange', () => { route(); scrollTo(0, 0); main.focus({ preventScroll: true }); });
route();
