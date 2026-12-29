'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { LANGS } = require('../src/i18n');
const SCRIPT = { en: 'Latin', hi: 'Devanagari', mr: 'Devanagari', bn: 'Bengali', as: 'Bengali', te: 'Telugu', ta: 'Tamil', gu: 'Gujarati', kn: 'Kannada', ml: 'Malayalam', pa: 'Gurmukhi', or: 'Oriya', ur: 'Arabic' };
const LATIN_OK = /WhatsApp|SMS|IP|dpbi\.gov\.in|\{\w+\}/g;
test('every language uses only its own script', () => {
  for (const [code, l] of Object.entries(LANGS)) {
    const ok = new RegExp(`^[\\p{Script=${SCRIPT[code]}}\\p{Script=Common}\\p{Script=Inherited}]*$`, 'u');
    for (const [k, v] of Object.entries(l.s)) {
      const bad = [...v.replace(LATIN_OK, '')].filter((c) => !ok.test(c));
      assert.deepEqual(bad, [], `${code}.${k}: ${v}`);
    }
  }
});
