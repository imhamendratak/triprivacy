'use strict';
const crypto = require('node:crypto');
const { VENDORS, BY_ID, PURPOSES, DATA_ITEMS } = require('./vendors');
const { LANGS } = require('./i18n');
const { MAX_REPLY_DAYS, MANUAL_KEYS } = require('./law');

const str = (v, max, d = '') => (typeof v === 'string' ? v.trim().slice(0, max) : d);
const HOST = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}$/;

function webhook(v) { try { const u = new URL(str(v, 500)); return /^https?:$/.test(u.protocol) && !u.username ? u.href : ''; } catch { return ''; } }

// Single gate for site settings, whatever the source (dashboard, scan, import).
function cleanConfig(c, domain) {
  c = c && typeof c === 'object' ? c : {};
  const seen = new Set();
  const vendors = (Array.isArray(c.vendors) ? c.vendors : []).slice(0, 200).flatMap((v) => {
    if (!v || typeof v !== 'object') return [];
    const known = BY_ID[v.id];
    const id = known ? v.id : str(v.id, 100).toLowerCase();
    if ((!known && !HOST.test(id)) || seen.has(id)) return [];
    if (known && known.purpose === 'infra') return [];
    // An unknown host stays 'unsorted' until a person decides what it is for.
    const purpose = PURPOSES.includes(v.purpose) ? v.purpose : known ? known.purpose : 'unsorted';
    const data = (Array.isArray(v.data) ? v.data : known ? known.data : ['device', 'location']).filter((d) => DATA_ITEMS.includes(d));
    seen.add(id);
    return [{ id, name: known ? known.name : str(v.name, 80) || id, purpose, data: [...new Set(data)] }];
  });
  const langs = (Array.isArray(c.langs) ? c.langs : Object.keys(LANGS)).filter((l) => LANGS[l]);
  if (!langs.includes('en')) langs.unshift('en');
  return {
    business: str(c.business, 80) || domain,
    contactName: str(c.contactName, 80),
    contactPhone: /^[+\d][\d\s()-]{5,20}$/.test(str(c.contactPhone, 24)) ? str(c.contactPhone, 24) : '',
    services: str(c.services, 300),
    replyDays: Number.isInteger(c.replyDays) && c.replyDays >= 1 && c.replyDays <= MAX_REPLY_DAYS ? c.replyDays : 30,
    // Section 9(3) bans tracking and targeted ads for under-18s even if a parent agrees, so 'children' removes those purposes altogether.
    audience: ['adults', 'mixed', 'children'].includes(c.audience) ? c.audience : 'mixed',
    webhookUrl: webhook(c.webhookUrl),
    manual: Object.fromEntries(MANUAL_KEYS.filter((k) => c.manual && c.manual[k] === true).map((k) => [k, true])),
    contactEmail: /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(c.contactEmail || '') ? str(c.contactEmail, 120) : '',
    accent: /^#[0-9a-f]{6}$/i.test(c.accent || '') ? c.accent : '#0b5d4b',
    defaultLang: langs.includes(c.defaultLang) ? c.defaultLang : 'en',
    langs: [...new Set(langs)],
    formOptIn: c.formOptIn === true,
    collects: (Array.isArray(c.collects) ? c.collects : ['name', 'phone', 'email', 'address', 'payment', 'purchases']).filter((d) => DATA_ITEMS.includes(d)),
    vendors,
  };
}

// What the visitor is told. Its hash is the notice version: change a vendor, purpose or data item
// and earlier consent no longer covers it, so the visitor is asked again. Restyling does not re-ask.
function buildNotice(cfg) {
  const purposes = PURPOSES.map((key) => {
    const vs = cfg.vendors.filter((v) => v.purpose === key);
    const data = new Set(vs.flatMap((v) => v.data));
    if (key === 'necessary') cfg.collects.forEach((d) => data.add(d));
    if (cfg.audience === 'children' && key !== 'necessary') return null;
    const forForms = key === 'messaging' && cfg.formOptIn;
    if (forForms) ['phone', 'email'].forEach((d) => data.add(d));
    if (key !== 'necessary' && !vs.length && !forForms) return null;
    return { key, vendors: vs.map((v) => v.name).sort(), data: DATA_ITEMS.filter((d) => data.has(d)), formOnly: forForms && !vs.length };
  }).filter(Boolean);
  const content = { business: cfg.business, services: cfg.services, purposes };
  return { version: crypto.createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 12), content };
}

// Blocking rules cover every known tracker, not only the ones on this site's list.
// [pattern, purpose, disclosed]: a tracker missing from the notice stays blocked even after "Allow all".
function buildRules(cfg) {
  const listed = Object.fromEntries(cfg.vendors.map((v) => [v.id, v.purpose]));
  const rules = [];
  for (const v of VENDORS) for (const p of v.patterns) {
    const purpose = listed[v.id] || (v.purpose === 'infra' ? 'necessary' : v.purpose);
    rules.push([p, purpose, listed[v.id] || purpose === 'necessary' ? 1 : 0]);
  }
  for (const v of cfg.vendors) if (!BY_ID[v.id] && v.purpose !== 'unsorted') rules.push([v.id, v.purpose, 1]);
  return rules;
}
function buildCookies(cfg) {
  const out = {};
  for (const v of VENDORS) {
    const purpose = (cfg.vendors.find((x) => x.id === v.id) || v).purpose;
    if (v.cookies.length && purpose !== 'necessary' && purpose !== 'infra') (out[purpose] = out[purpose] || []).push(...v.cookies);
  }
  return out;
}
module.exports = { cleanConfig, buildNotice, buildRules, buildCookies, HOST };
