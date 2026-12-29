'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { buildOpenThemeScript, themeStatusText } = require('../src/theme-button');

/**
 * Run the trigger script against a fake page that mimics muse-enhance
 * v0.24.1: marker dataset, #mcb-settings (hidden + data-state),
 * appearance tab/panel, and a document keydown handler that only reacts
 * to Alt+KeyB like enhance's capture handler does.
 */
function runScript({ marker = '0.24.1', settings = true, open = false, tab = 'appearance', exportOpen = false } = {}) {
  const dispatched = [];
  const settingsEl = settings
    ? { isConnected: true, hidden: !open, dataset: { state: open ? 'open' : 'closed' } }
    : null;
  const tabEl = {
    getAttribute: (name) => (name === 'aria-selected' ? String(tab === 'appearance') : null),
  };
  const panelEl = { hidden: tab !== 'appearance' };
  const document = {
    documentElement: { dataset: marker ? { museEnhanceUserscript: marker } : {} },
    getElementById(id) {
      if (id === 'mcb-settings') return settingsEl;
      if (id === 'mcb-export') return exportOpen ? {} : null;
      if (id === 'mcb-v2-tab-appearance') return tabEl;
      if (id === 'mcb-v2-panel-appearance') return panelEl;
      return null;
    },
    dispatchEvent(event) {
      dispatched.push(event);
      // Enhance's handler: Alt+KeyB toggles appearance open / switches tab.
      if (event.altKey && event.code === 'KeyB' && settingsEl) {
        if (settingsEl.hidden) {
          settingsEl.hidden = false;
          settingsEl.dataset.state = 'open';
          tab = 'appearance';
          panelEl.hidden = false;
        } else if (tab !== 'appearance') {
          tab = 'appearance';
          panelEl.hidden = false;
        } else {
          settingsEl.hidden = true; // toggle-close, script must avoid this
        }
      }
      return true;
    },
  };
  class KeyboardEvent {
    constructor(type, init) { this.type = type; Object.assign(this, init); }
  }
  const result = vm.runInNewContext(buildOpenThemeScript(), { document, KeyboardEvent });
  return { result, dispatched, settingsEl };
}

test('closed panel: dispatches Alt+KeyB on document and opens appearance', () => {
  const { result, dispatched } = runScript();
  assert.equal(result.ok, true);
  assert.equal(result.open, true);
  assert.equal(result.appearanceActive, true);
  assert.equal(dispatched.length, 1);
  assert.equal(dispatched[0].type, 'keydown');
  assert.equal(dispatched[0].code, 'KeyB');
  assert.equal(dispatched[0].altKey, true);
});

test('already open on appearance: no dispatch, stays open (not toggle-close)', () => {
  const { result, dispatched, settingsEl } = runScript({ open: true, tab: 'appearance' });
  assert.equal(result.ok, true);
  assert.equal(result.alreadyOpen, true);
  assert.equal(dispatched.length, 0);
  assert.equal(settingsEl.hidden, false);
});

test('open on another tab: dispatches and switches to appearance', () => {
  const { result, dispatched } = runScript({ open: true, tab: 'bubbles' });
  assert.equal(result.ok, true);
  assert.equal(result.appearanceActive, true);
  assert.equal(dispatched.length, 1);
});

test('enhance not ready: not-ready, no dispatch', () => {
  for (const opts of [{ marker: null }, { settings: false }]) {
    const { result, dispatched } = runScript(opts);
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'not-ready');
    assert.equal(dispatched.length, 0);
  }
});

test('export dialog open: refuses with export-open', () => {
  const { result, dispatched } = runScript({ exportOpen: true });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'export-open');
  assert.equal(dispatched.length, 0);
});

test('status hints cover ok and failure reasons', () => {
  assert.match(themeStatusText({ ok: true }), /外观主题/);
  assert.match(themeStatusText({ ok: false, reason: 'not-ready' }), /还没加载好/);
  assert.match(themeStatusText({ ok: false, reason: 'export-open' }), /导出/);
  assert.match(themeStatusText({ ok: false, reason: 'not-muse-page' }), /不是 Muse 页面/);
  assert.match(themeStatusText(null), /Alt\+B/);
});
