'use strict';
// Facts about the DPDP Act, 2023 and DPDP Rules, 2025 that the product depends on. Written in our own words.
// Checked on 29 December 2026 against the Gazette PDF of the Act and the rule texts published on www.dpdpa.com.
const CHECKED = '2026-12-29';
// Rule 1(4): eighteen months after publication. The Gazette is dated 13 November 2025 (its signature is dated the 14th), so we use the earlier day.
const STARTS = '2027-05-13';
const MAX_REPLY_DAYS = 90; // Rule 14(3): outer limit for grievances. The Act sets no separate limit for other requests.
const OPTIONAL = ['functional', 'analytics', 'advertising', 'messaging'];

// `auto` items are worked out from settings and the last scan. The rest are the owner's own word.
const MANUAL = [
  ['m_contracts', 'Contracts are signed with every company that handles data for you', 'You stay responsible for what they do with it. The contract must cover security.', 'Act s.8(2), Rule 6'],
  ['m_security', 'Basic security is in place', 'Encryption or masking, limited staff access, access logs that someone reads, tested backups, and logs kept for a year.', 'Act s.8(5), Rule 6'],
  ['m_breach', 'Staff know what to do if data leaks', 'Tell the Board and every affected customer without delay, then send the Board details within 72 hours. There is no exception for small leaks.', 'Act s.8(6), Rule 7'],
  ['m_retention', 'You delete data you no longer need', 'Keep data and logs for at least one year from use, then erase them unless another law says otherwise. Shops with 2 crore or more registered users must also erase after three years of silence, with 48 hours of warning.', 'Act s.8(7), Rule 8'],
  ['m_erase', 'You can find, correct and delete one customer’s data', 'Including in your CRM, courier and support tools.', 'Act s.11, s.12'],
  ['m_legacy', 'Existing customers have been sent a notice', 'People who agreed before 13 May 2027 must be told what you hold and why. Send it as soon as you can after that date.', 'Act s.5(2)'],
];
function readiness(site, scan, overdue) {
  const c = site.config, live = !!scan && scan.triprivacy === site.key;
  const leaks = scan ? scan.vendors.filter((v) => OPTIONAL.includes(v.purpose)).length : 0;
  const unsorted = c.vendors.filter((v) => v.purpose === 'unsorted').length;
  const item = (key, ok, title, why, law, tab) => ({ key, state: ok ? 'done' : 'todo', title, why, law, tab });
  const list = [
    item('blocking', live && !leaks, 'Trackers wait for consent on your live site', live ? (leaks ? `${leaks} still load before the visitor agrees.` : 'Confirmed by the last check.') : 'Add the code, then run “Check my site”.', 'Act s.6(1)', 'install'),
    item('contact', !!(c.contactName && c.contactEmail), 'Your notice says who answers privacy questions', 'A name or job title, with an email. Mention it in every reply too.', 'Act s.6(3), s.8(9), Rule 9', 'notice'),
    item('services', !!c.services, 'Your notice says what you sell or provide', 'The law asks for a specific description, not “to improve your experience”.', 'Rule 3', 'notice'),
    item('vendors', !unsorted, 'Every outside service has a purpose', unsorted ? `${unsorted} not sorted yet, so not blocked and not in your notice.` : 'All sorted.', 'Rule 3', 'notice'),
    item('replies', !overdue, 'Customer requests are answered on time', overdue ? `${overdue} overdue.` : `You promise a reply within ${c.replyDays} days. The limit for complaints is ${MAX_REPLY_DAYS}.`, 'Act s.13, Rule 14', 'requests'),
    item('webhook', !!c.webhookUrl || !!c.manual.m_stop, 'Withdrawals reach your marketing tools', 'When someone withdraws, you and your service providers must stop. Connect a webhook, or tick this if you remove people by hand.', 'Act s.6(6)', 'notice'),
    { key: 'languages', state: 'part', title: 'Your notice can be read in every scheduled language', why: `${c.langs.length - 1} of 22 Indian languages are switched on. TriPrivacy has 12 so far, all waiting for a fluent reader’s check.`, law: 'Act s.5(3)', tab: 'notice' },
  ];
  if (!c.webhookUrl) list.find((x) => x.key === 'webhook').manual = 'm_stop';
  const manual = [...MANUAL];
  if (c.audience !== 'adults') manual.push(['m_parents', 'You get a parent’s consent before opening an account for a child', 'Under 18 counts as a child. Check that the parent is an identifiable adult. A tick box saying “my parent agrees” is not enough. TriPrivacy does not do this check.', 'Act s.9(1), Rule 10']);
  for (const [key, title, why, law] of manual) list.push({ key, manual: key, state: c.manual[key] ? 'done' : 'todo', title, why, law });
  return { starts: STARTS, checked: CHECKED, done: list.filter((x) => x.state === 'done').length, total: list.length, items: list };
}
module.exports = { CHECKED, STARTS, MAX_REPLY_DAYS, OPTIONAL, MANUAL_KEYS: [...MANUAL.map((m) => m[0]), 'm_parents', 'm_stop'], readiness };
