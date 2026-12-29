'use strict';
const crypto = require('node:crypto');
const GENESIS = '0'.repeat(64);

// Everything that makes a record meaningful goes into the hash, plus the previous record's hash.
const digest = (r) => crypto.createHash('sha256').update(JSON.stringify([
  r.prev_hash, r.site_id, r.id, r.ts, r.kind, r.subject, r.notice_version, r.wording_rev, r.lang, r.decisions, r.action, r.page,
])).digest('hex');

// Indian mobiles arrive as 98765 43210, 09876543210, +91-98765-43210. Same person, same subject.
function normaliseContact(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return s;
  const hasPlus = s.startsWith('+');
  if (!/^[+\d][\d\s().-]{6,20}$/.test(s)) return null;
  let d = s.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10 && /^[6-9]/.test(d) && !(hasPlus && !/^\+\s*91/.test(s))) return '+91' + d;
  return hasPlus && d.length >= 8 ? '+' + d : null;
}

module.exports = function ledger(db, secret) {
  const last = db.prepare('SELECT hash FROM consents WHERE site_id=? ORDER BY seq DESC LIMIT 1');
  const exists = db.prepare('SELECT * FROM consents WHERE site_id=? AND id=?');
  const insert = db.prepare(`INSERT INTO consents(site_id,id,ts,kind,subject,notice_version,wording_rev,lang,decisions,action,page,prev_hash,hash)
    VALUES(:site_id,:id,:ts,:kind,:subject,:notice_version,:wording_rev,:lang,:decisions,:action,:page,:prev_hash,:hash)`);
  return {
    // Keyed hash, scoped to the site: the same phone number cannot be linked across two businesses.
    subjectFor(siteId, contact) {
      const c = normaliseContact(contact);
      return c && 'c_' + crypto.createHmac('sha256', secret).update(siteId + '\n' + c).digest('hex').slice(0, 40);
    },
    append(rec) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const dup = exists.get(rec.site_id, rec.id); // client retries are idempotent
        if (dup) { db.exec('COMMIT'); return dup; }
        const r = { ...rec, ts: Date.now(), decisions: JSON.stringify(rec.decisions) };
        r.prev_hash = (last.get(rec.site_id) || { hash: GENESIS }).hash;
        r.hash = digest(r);
        insert.run(r);
        db.exec('COMMIT');
        return r;
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    verify(siteId) {
      let prev = GENESIS, count = 0;
      for (const r of db.prepare('SELECT * FROM consents WHERE site_id=? ORDER BY seq').iterate(siteId)) {
        if (r.prev_hash !== prev || digest(r) !== r.hash) return { ok: false, count, brokenAt: r.id };
        prev = r.hash; count++;
      }
      return { ok: true, count, head: prev };
    },
    // Current state = latest record per purpose wins.
    status(siteId, contact) {
      const subject = this.subjectFor(siteId, contact);
      if (!subject) return null;
      const history = db.prepare('SELECT id,ts,action,decisions,notice_version,lang,page FROM consents WHERE site_id=? AND subject=? ORDER BY seq').all(siteId, subject)
        .map((r) => ({ ...r, decisions: JSON.parse(r.decisions) }));
      return { granted: Object.assign({}, ...history.map((r) => r.decisions)), history };
    },
  };
};
module.exports.normaliseContact = normaliseContact;
