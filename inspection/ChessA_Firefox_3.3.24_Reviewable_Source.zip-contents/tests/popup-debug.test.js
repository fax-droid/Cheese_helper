'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'extension', 'popup.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'extension', 'popup.css'), 'utf8');
const js = fs.readFileSync(path.join(__dirname, '..', 'extension', 'popup.js'), 'utf8');

test('transient diagnostics are collapsed behind a tiny bottom Debug button', () => {
  assert.match(html, /id="debugToggle"[^>]*>Debug<\/button>/);
  assert.match(html, /id="debugPanel"[^>]*hidden/);
  const panelStart = html.indexOf('id="debugPanel"');
  for (const id of ['state','searchStats','latencyStats','clockStatus','tabGuard','postGameStatus','diag','source','lastmove']) {
    assert.ok(html.indexOf(`id="${id}"`, panelStart) > panelStart, `${id} should live inside debug panel`);
  }
  assert.match(css, /\.debug-toggle\{[^}]*font-size:9px/);
  assert.match(css, /\.debug-panel\[hidden\]\{display:none\}/);
  assert.match(js, /\$\('debugToggle'\)\.addEventListener\('click'/);
});
