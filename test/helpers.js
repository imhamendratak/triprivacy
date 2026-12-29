'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
// Each test file gets its own throwaway database file.
exports.tempDb = () => 'file:' + path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tp-')), 'test.db');
