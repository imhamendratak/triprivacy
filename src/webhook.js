'use strict';
// Section 6(6): after a withdrawal the business must stop, and make its processors stop. The ledger only holds a
// hashed contact, so this is the one moment we can tell the business who withdrew. Payloads are deleted once delivered.
const crypto = require('node:crypto');
const https = require('node:https');
const http = require('node:http');
const tls = require('node:tls');
const { createEgress } = require('./egress');
const WAITS = [60, 300, 1800, 7200, 21600, 86400, 172800].map((s) => s * 1000);

module.exports = function webhooks(db, secret, { allowHosts = [], upstream = process.env.HTTPS_PROXY || null } = {}) {
  const egress = createEgress({ allowHosts, upstream });
  const secretFor = (siteId) => 'whsec_' + crypto.createHmac('sha256', secret).update('webhook\n' + siteId).digest('hex').slice(0, 40);
  async function post(url, body, siteId) {
    const u = new URL(url), secure = u.protocol === 'https:', port = Number(u.port) || (secure ? 443 : 80), t = Math.floor(Date.now() / 1000);
    const sock = await egress.dial(u.hostname, port);
    const sig = crypto.createHmac('sha256', secretFor(siteId)).update(`${t}.${body}`).digest('hex');
    return new Promise((ok, no) => {
      const req = (secure ? https : http).request({ method: 'POST', path: u.pathname + u.search, timeout: 10000, createConnection: () => (secure ? tls.connect({ socket: sock, servername: u.hostname }) : sock),
        headers: { Host: u.host, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'User-Agent': 'TriPrivacy-Webhook/1', 'X-TriPrivacy-Signature': `t=${t},v1=${sig}` } },
      (res) => { res.resume(); res.on('end', () => (res.statusCode >= 200 && res.statusCode < 300 ? ok() : no(new Error('HTTP ' + res.statusCode)))); });
      req.on('timeout', () => req.destroy(new Error('timeout'))).on('error', no).end(body);
    });
  }
  let running = null;
  async function run() {
    for (const j of await db.all('SELECT * FROM outbox WHERE payload IS NOT NULL AND next<=? ORDER BY next LIMIT 50', Date.now())) {
      // Claim it by moving its time forward, so two servers do not both send it.
      if (!(await db.run('UPDATE outbox SET next=? WHERE id=? AND next=?', Date.now() + 60e3, j.id, j.next)).changes) continue;
      try { await post(j.url, j.payload, j.site_id); await db.run('DELETE FROM outbox WHERE id=?', j.id); } catch (e) {
        const wait = WAITS[j.attempts]; // after the last try, forget the contact but keep the failure visible
        await db.run('UPDATE outbox SET attempts=attempts+1, next=?, error=?, payload=? WHERE id=?', Date.now() + (wait || 0), String(e.message).slice(0, 200), wait ? j.payload : null, j.id);
      }
    }
  }
  const flush = () => (running = running || run().catch((e) => console.error(e)).finally(() => { running = null; }));
  return {
    secretFor, flush,
    // Tries once before we answer, because on Vercel nothing runs reliably after the answer is sent.
    async send(site, event) {
      if (!site.config.webhookUrl) return;
      await db.run('INSERT INTO outbox(id,site_id,url,payload,attempts,next,created) VALUES(?,?,?,?,0,?,?)', crypto.randomUUID(), site.id, site.config.webhookUrl, JSON.stringify(event), Date.now(), Date.now());
      let timer; await Promise.race([flush(), new Promise((r) => { timer = setTimeout(r, 4000); })]); clearTimeout(timer);
    },
    health: (siteId) => db.get('SELECT count(payload) waiting, count(*)-count(payload) failed, max(error) error FROM outbox WHERE site_id=?', siteId),
  };
};
