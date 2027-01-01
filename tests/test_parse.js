const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'script.js'), 'utf8');
const holder = { exports: {} };
new Function('module', source)(holder);
const api = holder.exports;

test('listUrl encodes query and omits first-page suffix', () => {
  assert.equal(api.listUrl('3d papercraft', 1), 'https://www.supercoloring.com/search/paper-craft/3d%20papercraft');
  assert.equal(api.listUrl('paper & craft', 2), 'https://www.supercoloring.com/search/paper-craft/paper%20%26%20craft/2');
});

test('script parses as a new Function body', () => {
  assert.doesNotThrow(() => new Function('pluginId', 'container', source));
});
