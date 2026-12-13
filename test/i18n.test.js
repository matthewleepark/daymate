// Every language has every key, with the same {placeholders}.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { en } from '../web/js/i18n-en.js';
import { es } from '../web/js/i18n-es.js';
import { ko } from '../web/js/i18n-ko.js';

const holes = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

for (const [name, dict] of [['Spanish', es], ['Korean', ko]]) {
  test(`${name} has every English key, with the same placeholders`, () => {
    const missing = Object.keys(en).filter((k) => !(k in dict));
    const extra = Object.keys(dict).filter((k) => !(k in en));
    assert.deepEqual(missing, [], 'missing translations');
    assert.deepEqual(extra, [], 'keys English does not have');
    const wrong = Object.keys(en).filter((k) => holes(en[k]) !== holes(dict[k]));
    assert.deepEqual(wrong, [], 'placeholders differ');
    const empty = Object.keys(dict).filter((k) => !String(dict[k]).trim());
    assert.deepEqual(empty, []);
  });
}
