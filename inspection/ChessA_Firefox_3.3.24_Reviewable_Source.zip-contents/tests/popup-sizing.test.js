'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = path.join(__dirname, '..', 'extension');
const css = fs.readFileSync(path.join(base, 'popup.css'), 'utf8');
const html = fs.readFileSync(path.join(base, 'popup.html'), 'utf8');
const js = fs.readFileSync(path.join(base, 'popup.js'), 'utf8');

test('desktop popup does not use circular viewport sizing and maintains fixed width', () => {
  assert.match(css, /body\{[^}]*width:348px;min-width:348px;max-width:none/);
  assert.doesNotMatch(css, /max-width:100vw/);
  assert.match(css, /body\{[^}]*height:540px;min-height:540px/);
  assert.match(css, /main\{[^}]*overflow-y:auto;overflow-x:hidden/);
});

test('Android popup remains responsive without shrinking desktop popup', () => {
  assert.match(css, /html\.android-popup body\{[^}]*width:100%;min-width:0;/);
  assert.match(css, /html\.android-popup main\{[^}]*height:auto;overflow:visible/);
  assert.match(js, /Android\/i\.test\(navigator\.userAgent/);
  assert.match(js, /classList\.add\('android-popup'\)/);
});

test('key controls remain reachable in HTML after the sizing fix', () => {
  for (const id of ['enabled','engineType','skill','think','forceChess960','side','automove','autoNewGame','autoNewGameLimit','playSelected','debugToggle']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
});
