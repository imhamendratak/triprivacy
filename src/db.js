'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, pass TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sites(id TEXT PRIMARY KEY, key TEXT UNIQUE NOT NULL, user_id TEXT NOT NULL REFERENCES users(id),
  domain TEXT NOT NULL, config TEXT NOT NULL, api_key_hash TEXT, installed INTEGER, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS scans(id TEXT PRIMARY KEY, url TEXT NOT NULL, site_id TEXT, status TEXT NOT NULL, result TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS notices(site_id TEXT NOT NULL, version TEXT NOT NULL, content TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(site_id, version));
CREATE TABLE IF NOT EXISTS wording(rev TEXT PRIMARY KEY, content TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS consents(seq INTEGER PRIMARY KEY AUTOINCREMENT, site_id TEXT NOT NULL REFERENCES sites(id), id TEXT NOT NULL, ts INTEGER NOT NULL,
  kind TEXT NOT NULL, subject TEXT NOT NULL, notice_version TEXT NOT NULL, wording_rev TEXT NOT NULL, lang TEXT NOT NULL,
  decisions TEXT NOT NULL, action TEXT NOT NULL, page TEXT NOT NULL, prev_hash TEXT NOT NULL, hash TEXT NOT NULL, UNIQUE(site_id, id));
CREATE INDEX IF NOT EXISTS consents_subject ON consents(site_id, subject, seq);
CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY, ref TEXT UNIQUE NOT NULL, site_id TEXT NOT NULL REFERENCES sites(id), type TEXT NOT NULL,
  name TEXT NOT NULL, contact TEXT NOT NULL, details TEXT NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, due INTEGER NOT NULL, closed INTEGER);
CREATE TABLE IF NOT EXISTS notice_details(seq INTEGER PRIMARY KEY AUTOINCREMENT, site_id TEXT NOT NULL, version TEXT NOT NULL, details TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS outbox(id TEXT PRIMARY KEY, site_id TEXT NOT NULL, url TEXT NOT NULL, payload TEXT, attempts INTEGER NOT NULL, next INTEGER NOT NULL, created INTEGER NOT NULL, error TEXT);
CREATE TABLE IF NOT EXISTS breaches(id TEXT PRIMARY KEY, site_id TEXT NOT NULL REFERENCES sites(id), aware INTEGER NOT NULL, data TEXT NOT NULL, created INTEGER NOT NULL, closed INTEGER);
CREATE TABLE IF NOT EXISTS access_log(seq INTEGER PRIMARY KEY AUTOINCREMENT, site_id TEXT NOT NULL, who TEXT NOT NULL, action TEXT NOT NULL, ts INTEGER NOT NULL);
-- The proof tables are append-only, enforced by the database and not just by the app.
CREATE TRIGGER IF NOT EXISTS consents_no_update BEFORE UPDATE ON consents BEGIN SELECT RAISE(ABORT,'consents are append-only'); END;
CREATE TRIGGER IF NOT EXISTS consents_no_delete BEFORE DELETE ON consents BEGIN SELECT RAISE(ABORT,'consents are append-only'); END;
CREATE TRIGGER IF NOT EXISTS notices_no_update BEFORE UPDATE ON notices BEGIN SELECT RAISE(ABORT,'notices are append-only'); END;
CREATE TRIGGER IF NOT EXISTS notices_no_delete BEFORE DELETE ON notices BEGIN SELECT RAISE(ABORT,'notices are append-only'); END;
`);
  return db;
}
module.exports = { open };
