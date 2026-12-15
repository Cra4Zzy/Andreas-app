'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');

test('Administration keeps name editing without displaying or loading prior names', () => {
  const read = file => readFileSync('dist/' + file, 'utf8');
  const portal = read('portal.js');
  assert.match(portal, /id="admin-name-form"/);
  assert.match(portal, /B\.setName\(/);
  for (const file of ['portal.js', 'backend.js', 'verwaltung.html', 'admin-workspace.css']) {
    assert.doesNotMatch(read(file), /abbate_admin_participant_name_history|data-name-history|abbate-name-history|nameHistory|Namensverlauf/i, file);
  }
});
