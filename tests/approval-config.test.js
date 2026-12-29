'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {
  STORE_KEY,
  modeForToggle,
  patchApprovalMode,
  readApprovalMode,
  buildPatchScript,
  classifyUrl,
} = require('../src/approval-config');

test('toggle mapping: on -> trusted (original default), off -> off', () => {
  assert.equal(modeForToggle(true), 'trusted');
  assert.equal(modeForToggle(false), 'off');
});

test('fresh install preset: empty storage becomes envelope with approvalMode off', () => {
  const { raw, changed, corrupt } = patchApprovalMode(null, 'off');
  assert.equal(changed, true);
  assert.equal(corrupt, false);
  assert.deepEqual(JSON.parse(raw), { v: 2, cfg: { approvalMode: 'off' } });
  assert.equal(readApprovalMode(raw), 'off');
});

test('envelope patch preserves other keys incl. unknown future keys', () => {
  const before = JSON.stringify({
    v: 2,
    cfg: { approvalMode: 'trusted', activeThemeId: 'claude', futureKey: { a: 1 } },
    extraTop: true,
  });
  const { raw, changed } = patchApprovalMode(before, 'off');
  assert.equal(changed, true);
  const after = JSON.parse(raw);
  assert.equal(after.cfg.approvalMode, 'off');
  assert.equal(after.cfg.activeThemeId, 'claude');
  assert.deepEqual(after.cfg.futureKey, { a: 1 });
  assert.equal(after.extraTop, true);
});

test('legacy bare-object config keeps its shape', () => {
  const before = JSON.stringify({ approvalMode: 'all', timeline: true });
  const { raw } = patchApprovalMode(before, 'trusted');
  assert.deepEqual(JSON.parse(raw), { approvalMode: 'trusted', timeline: true });
});

test('no-op when mode already matches', () => {
  const before = JSON.stringify({ v: 2, cfg: { approvalMode: 'off', x: 1 } });
  const result = patchApprovalMode(before, 'off');
  assert.equal(result.changed, false);
  assert.equal(result.raw, before);
});

test('corrupt config is replaced with requested mode (never upstream trusted when off)', () => {
  for (const bad of ['{not json', '[1,2]', '"str"', '42']) {
    const { raw, corrupt } = patchApprovalMode(bad, 'off');
    assert.equal(corrupt, true, bad);
    assert.equal(readApprovalMode(raw), 'off', bad);
  }
});

test('only off/trusted are accepted from the shell toggle', () => {
  assert.throws(() => patchApprovalMode(null, 'all'));
  assert.throws(() => buildPatchScript('all'));
});

/** Run buildPatchScript in a fake page world and capture what enhance would see. */
function runPatchScript(initialRaw, mode, notify = true) {
  const store = new Map();
  if (initialRaw != null) store.set(STORE_KEY, initialRaw);
  const events = [];
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  class StorageEvent {
    constructor(type, init) { this.type = type; Object.assign(this, init); }
  }
  class CustomEvent {
    constructor(type) { this.type = type; }
  }
  const sandbox = {
    localStorage,
    location: { href: 'https://muse.ai/' },
    StorageEvent,
    CustomEvent,
    window: { dispatchEvent: (e) => events.push(e) },
    document: { dispatchEvent: (e) => events.push(e) },
  };
  const result = vm.runInNewContext(buildPatchScript(mode, { notify }), sandbox);
  return { store, events, result, localStorage };
}

test('page patch script: presets off on fresh storage without notify', () => {
  const { store, events, result } = runPatchScript(null, 'off', false);
  assert.equal(result.changed, true);
  assert.equal(readApprovalMode(store.get(STORE_KEY)), 'off');
  assert.equal(events.length, 0);
});

test('page patch script: hot toggle on dispatches storage sync + aa-scan', () => {
  const before = JSON.stringify({ v: 2, cfg: { approvalMode: 'off', activeThemeId: 'aurora' } });
  const { store, events, localStorage } = runPatchScript(before, 'trusted', true);
  assert.equal(readApprovalMode(store.get(STORE_KEY)), 'trusted');
  assert.equal(JSON.parse(store.get(STORE_KEY)).cfg.activeThemeId, 'aurora');
  const storageEvent = events.find((e) => e.type === 'storage');
  assert.ok(storageEvent, 'storage event dispatched');
  assert.equal(storageEvent.key, STORE_KEY);
  assert.equal(storageEvent.oldValue, before);
  assert.equal(storageEvent.newValue, store.get(STORE_KEY));
  assert.equal(storageEvent.storageArea, localStorage);
  assert.ok(events.some((e) => e.type === 'mcb:aa-scan'), 'aa-scan dispatched');
});

test('page patch script: corrupt value is backed up, then set to off', () => {
  const { store } = runPatchScript('{broken', 'off', true);
  assert.equal(store.get(`${STORE_KEY}:shell-corrupt-backup`), '{broken');
  assert.equal(readApprovalMode(store.get(STORE_KEY)), 'off');
});

test('page patch script: no-op does not dispatch events', () => {
  const before = JSON.stringify({ v: 2, cfg: { approvalMode: 'trusted' } });
  const { events, result } = runPatchScript(before, 'trusted', true);
  assert.equal(result.changed, false);
  assert.equal(events.length, 0);
});

test('classifyUrl: muse/auth stay in-app, others external or blocked', () => {
  assert.equal(classifyUrl('https://muse.ai/chat/1'), 'muse');
  assert.equal(classifyUrl('https://museai.com/'), 'muse');
  assert.equal(classifyUrl('https://accounts.google.com/o/oauth2'), 'auth');
  assert.equal(classifyUrl('https://example.com/page'), 'external');
  assert.equal(classifyUrl('http://example.com/'), 'external');
  assert.equal(classifyUrl('file:///C:/Windows/win.ini'), 'blocked');
  assert.equal(classifyUrl('javascript:alert(1)'), 'blocked');
  assert.equal(classifyUrl('not a url'), 'blocked');
  // Look-alike hosts must not be treated as muse.
  assert.equal(classifyUrl('https://muse.ai.evil.example/'), 'external');
  assert.equal(classifyUrl('https://evilmuse.ai/'), 'external');
});

test('classifyUrl: Meta login chain stays in-app (bootstrap POST must not go external)', () => {
  // Regression: v0.1.0 sent the OTP form POST to auth.meta.com to the
  // system browser as a GET, which 404'd on /hatch/session/bootstrap/.
  assert.equal(classifyUrl('https://auth.meta.com/hatch/session/bootstrap/'), 'auth');
  assert.equal(classifyUrl('https://auth.muse.ai/'), 'auth');
  assert.equal(classifyUrl('https://accounts.meta.com/'), 'auth');
  assert.equal(classifyUrl('https://accountscenter.meta.com/'), 'auth');
  assert.equal(classifyUrl('https://www.meta.com/'), 'auth');
  assert.equal(classifyUrl('https://meta.com/'), 'auth');
  assert.equal(classifyUrl('https://www.facebook.com/login'), 'auth');
  assert.equal(classifyUrl('https://facebook.com/'), 'auth');
  assert.equal(classifyUrl('https://m.facebook.com/'), 'auth');
  assert.equal(classifyUrl('https://www.instagram.com/accounts/login/'), 'auth');
  // Look-alike Meta hosts must stay external.
  assert.equal(classifyUrl('https://auth.meta.com.evil.example/hatch/session/bootstrap/'), 'external');
  assert.equal(classifyUrl('https://evilaith.meta.com/'), 'external');
  assert.equal(classifyUrl('https://authmeta.com/'), 'external');
  assert.equal(classifyUrl('https://facebook.com.evil.example/'), 'external');
});
