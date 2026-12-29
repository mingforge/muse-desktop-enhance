'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DEFAULT_SETTINGS, sanitizeSettings, loadSettings, saveSettings } = require('../src/settings');

test('fresh install defaults: autoApprove is OFF', () => {
  assert.equal(DEFAULT_SETTINGS.autoApprove, false);
  assert.equal(sanitizeSettings(null).autoApprove, false);
  assert.equal(sanitizeSettings({}).autoApprove, false);
  assert.equal(sanitizeSettings('junk').autoApprove, false);
});

test('persisted toggle choice survives, junk values do not enable it', () => {
  assert.equal(sanitizeSettings({ autoApprove: true }).autoApprove, true);
  assert.equal(sanitizeSettings({ autoApprove: 'yes' }).autoApprove, false);
  assert.equal(sanitizeSettings({ autoApprove: 1 }).autoApprove, false);
});

test('bounds are validated', () => {
  assert.equal(sanitizeSettings({ bounds: { x: 0, y: 0, width: 100, height: 100 } }).bounds, null);
  assert.deepEqual(
    sanitizeSettings({ bounds: { x: 10.6, y: 20, width: 1280, height: 860 } }).bounds,
    { x: 11, y: 20, width: 1280, height: 860 },
  );
});

test('save/load round-trip in a temp dir; missing file gives defaults', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-shell-settings-'));
  const file = path.join(dir, 'settings.json');
  assert.equal(loadSettings(file).autoApprove, false);
  saveSettings(file, { autoApprove: true, maximized: true, bounds: null });
  const loaded = loadSettings(file);
  assert.equal(loaded.autoApprove, true);
  assert.equal(loaded.maximized, true);
  fs.writeFileSync(file, '{corrupt');
  assert.equal(loadSettings(file).autoApprove, false);
  fs.rmSync(dir, { recursive: true, force: true });
});
