'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {
  mergePreservedConfig,
  buildThemePreserveGuardScript,
} = require('../src/theme-preserve');

const raw = (cfg) => JSON.stringify({ v: 2, cfg });

test('theme switch preserves non-color settings, theme colors still apply', () => {
  const oldRaw = raw({
    activeThemeId: '', bgColor: '#262624', fontSize: 19, fontPreset: 'lxgw-wenkai',
    msgRadius: 8, panelRadius: 6, phycatH1Align: 'center', approvalMode: 'off',
  });
  const newRaw = raw({
    activeThemeId: 'gemini', bgColor: '#131314', fontSize: 15, fontPreset: 'noto-sans',
    msgRadius: 22, panelRadius: 16, phycatH1Align: 'left', approvalMode: 'off',
  });
  const merged = mergePreservedConfig(oldRaw, newRaw);
  assert.equal(merged.changed, true);
  const cfg = JSON.parse(merged.raw).cfg;
  assert.equal(cfg.activeThemeId, 'gemini');
  assert.equal(cfg.bgColor, '#131314'); // theme color applies
  assert.equal(cfg.fontSize, 19); // user font preserved
  assert.equal(cfg.fontPreset, 'lxgw-wenkai');
  assert.equal(cfg.msgRadius, 8);
  assert.equal(cfg.panelRadius, 6);
  assert.equal(cfg.phycatH1Align, 'center');
  assert.ok(merged.preserved.includes('fontSize'));
});

test('manual reset and ordinary edits are not intercepted', () => {
  const oldRaw = raw({ activeThemeId: 'claude', fontSize: 19 });
  // Reset clears activeThemeId: intentional, leave alone.
  const reset = mergePreservedConfig(oldRaw, raw({ activeThemeId: '', fontSize: 15 }));
  assert.equal(reset.changed, false);
  // Same theme, user edits font: leave alone.
  const edit = mergePreservedConfig(oldRaw, raw({ activeThemeId: 'claude', fontSize: 16 }));
  assert.equal(edit.changed, false);
  // Corrupt/missing values: leave alone.
  assert.equal(mergePreservedConfig(null, raw({ activeThemeId: 'gemini' })).changed, false);
  assert.equal(mergePreservedConfig(oldRaw, 'junk').changed, false);
});

test('guard script wraps setItem once and merges on theme switch', async () => {
  const store = new Map();
  class FakeStorage {
    getItem(k) { return store.has(k) ? store.get(k) : null; }
    setItem(k, v) { store.set(k, String(v)); }
  }
  const localStorage = new FakeStorage();
  const events = [];
  const sandbox = {
    Storage: FakeStorage,
    StorageEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init); } },
    setTimeout,
    console,
  };
  sandbox.window = {
    localStorage,
    dispatchEvent: (e) => { events.push(e); return true; },
  };
  vm.createContext(sandbox);
  const script = buildThemePreserveGuardScript();
  assert.equal(vm.runInContext(script, sandbox), 'installed');
  assert.equal(vm.runInContext(script, sandbox), 'already');

  const key = 'muse-chat-beautify:v1';
  localStorage.setItem(key, raw({ activeThemeId: '', fontSize: 19, bgColor: '#262624' }));
  localStorage.setItem(key, raw({ activeThemeId: 'gemini', fontSize: 15, bgColor: '#131314' }));
  const cfg = JSON.parse(store.get(key)).cfg;
  assert.equal(cfg.fontSize, 19);
  assert.equal(cfg.bgColor, '#131314');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(events.length, 1);
  assert.equal(events[0].key, key);
  assert.equal(JSON.parse(events[0].newValue).cfg.fontSize, 19);
});
