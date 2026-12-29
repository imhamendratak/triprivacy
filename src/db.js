'use strict';
// SQLite on your own machine or server, Turso (hosted SQLite) where there is no disk, such as Vercel. Same SQL for both.
const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('@libsql/client');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, pass TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sites(id TEXT PRIMARY KEY, key TEXT UNIQUE NOT NULL, user_id TEXT NOT NULL REFERENCES users(id),
  domain TEXT NOT NULL, config TEXT NOT NULL, api_key_hash TEXT, installed INTEGER, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS scans(id TEXT PRIMARY KEY, url TEXT NOT NULL, site_id TEXT, status TEXT NOT NULL, result TEXT, created INTEGER NOT NULL, started INTEGER);
CREATE TABLE IF NOT EXISTS notices(site_id TEXT NOT NULL, version TEXT NOT NULL, content TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(site_id, version));
CREATE TABLE IF NOT EXISTS wording(rev TEXT PRIMARY KEY, content TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS consents(seq INTEGER PRIMARY KEY AUTOINCREMENT, site_id TEXT NOT NULL REFERENCES sites(id), id TEXT NOT NULL, ts INTEGER NOT NULL,
  kind TEXT NOT NULL, subject TEXT NOT NULL, notice_version TEXT NOT NULL, wording_rev TEXT NOT NULL, lang TEXT NOT NULL,
  decisions TEXT NOT NULL, action TEXT NOT NULL, page TEXT NOT NULL, prev_hash TEXT NOT NULL, hash TEXT NOT NULL, UNIQUE(site_id, id));
-- Two records can never follow the same one, so the chain cannot fork even when many servers write at once.
CREATE UNIQUE INDEX IF NOT EXISTS consents_chain ON consents(site_id, prev_hash);
CREATE INDEX IF NOT EXISTS consents_subject ON consents(site_id, subject, seq);
CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY, ref TEXT UNIQUE NOT NULL, site_id TEXT NOT NULL REFERENCES sites(id), type TEXT NOT NULL,
  name TEXT NOT NULL, contact TEXT NOT NULL, details TEXT NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, due INTEGER NOT NULL, closed INTEGER);
CREATE TABLE IF NOT EXISTS notice_details(seq INTEGER PRIMARY KEY AUTOINCREMENT, site_id TEXT NOT NULL, version TEXT NOT NULL, details TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS outbox(id TEXT PRIMARY KEY, site_id TEXT NOT NULL, url TEXT NOT NULL, payload TEXT, attempts INTEGER NOT NULL, next INTEGER NOT NULL, created INTEGER NOT NULL, error TEXT);
CREATE TABLE IF NOT EXISTS breaches(id TEXT PRIMARY KEY, site_id TEXT NOT NULL REFERENCES sites(id), aware INTEGER NOT NULL, data TEXT NOT NULL, created INTEGER NOT NULL, closed INTEGER);
CREATE TABLE IF NOT EXISTS access_log(seq INTEGER PRIMARY KEY AUTOINCREMENT, site_id TEXT NOT NULL, who TEXT NOT NULL, action TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS recovery(user_id TEXT PRIMARY KEY REFERENCES users(id), code_hash TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS resets(token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS hits(k TEXT PRIMARY KEY, n INTEGER NOT NULL, reset INTEGER NOT NULL);
-- The proof tables are append-only, enforced by the database and not just by the app.
CREATE TRIGGER IF NOT EXISTS consents_no_update BEFORE UPDATE ON consents BEGIN SELECT RAISE(ABORT,'consents are append-only'); END;
CREATE TRIGGER IF NOT EXISTS consents_no_delete BEFORE DELETE ON consents BEGIN SELECT RAISE(ABORT,'consents are append-only'); END;
CREATE TRIGGER IF NOT EXISTS notices_no_update BEFORE UPDATE ON notices BEGIN SELECT RAISE(ABORT,'notices are append-only'); END;
CREATE TRIGGER IF NOT EXISTS notices_no_delete BEFORE DELETE ON notices BEGIN SELECT RAISE(ABORT,'notices are append-only'); END;
`;
const VERSION = 'v1-' + require('node:crypto').createHash('sha256').update(SCHEMA).digest('hex').slice(0, 12);

async function open({ url, authToken }) {
  const local = url.startsWith('file:');
  if (local) fs.mkdirSync(path.dirname(url.slice(5)), { recursive: true });
  const client = createClient({ url, authToken });
  if (local) { await client.execute('PRAGMA journal_mode=WAL'); await client.execute('PRAGMA busy_timeout=5000'); }
  const exec = async (sql, args) => {
    for (let i = 0; ; i++) {
      try { return await client.execute({ sql, args: args.length === 1 && args[0] && typeof args[0] === 'object' ? args[0] : args }); } catch (e) {
        if (i >= 5 || !/SQLITE_BUSY|database is locked/i.test(`${e.code} ${e.message}`)) throw e;
        await new Promise((r) => setTimeout(r, 20 * 2 ** i * (1 + Math.random())));
      }
    }
  };
  const row = (rs, r) => Object.fromEntries(rs.columns.map((c, i) => [c, r[i]]));
  const db = {
    client, local,
    async get(sql, ...args) { const rs = await exec(sql, args); return rs.rows.length ? row(rs, rs.rows[0]) : undefined; },
    async all(sql, ...args) { const rs = await exec(sql, args); return rs.rows.map((r) => row(rs, r)); },
    async run(sql, ...args) { return { changes: (await exec(sql, args)).rowsAffected }; },
    close: () => client.close(),
  };
  // Skip the schema when it is already there: a new server should not spend its first second on it.
  const have = await db.get('SELECT v FROM meta WHERE k=?', 'schema').catch(() => null);
  if (!have || have.v !== VERSION) {
    await client.executeMultiple(SCHEMA);
    await db.run('CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    await db.run('INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', 'schema', VERSION);
  }
  return db;
}
module.exports = { open };
