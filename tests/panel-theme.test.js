'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  PANEL_STYLE_ID,
  buildPanelThemeCss,
  panelColorForTheme,
  ensurePanelThemeStyle,
  applyPanelTheme,
} = require('../src/panel-theme');
const { parseColor, luminance } = require('../src/theme');

test('dark warm theme yields a warm tinted panel, not pure black', () => {
  const palette = panelColorForTheme({ bg: '#2a2926', dark: true });
  assert.equal(palette.dark, true);
  assert.notEqual(palette.bg, '#000000');
  const rgb = parseColor(palette.bg);
  // Warm tint preserved (r >= g >= b) and clearly above native black.
  assert.ok(rgb.r >= rgb.g && rgb.g >= rgb.b, palette.bg);
  assert.ok(rgb.r > 24, palette.bg);
  assert.equal(palette.fg, '#eeece8');
});

test('light cream theme yields a light panel with dark text', () => {
  const palette = panelColorForTheme({ bg: '#f7f2ea', dark: false });
  assert.equal(palette.dark, false);
  assert.ok(luminance(parseColor(palette.bg)) > 0.7, palette.bg);
  assert.equal(palette.fg, '#26221e');
  assert.equal(panelColorForTheme(null), null);
  assert.equal(panelColorForTheme({ bg: 'junk' }), null);
});

test('stylesheet targets side surfaces only, with enhance-var fallback', () => {
  const css = buildPanelThemeCss();
  assert.match(css, /\[data-hatch-status-panel-surface\]/);
  assert.match(css, /\[data-mcb-bg-side="1"\]/);
  assert.match(css, /hatch-side-chats-panel-shell/);
  assert.match(css, /color-mix\(in srgb/);
  assert.match(css, /--mcb-side-bg/);
  assert.match(css, /--mcb-glass-side/);
  assert.match(css, /background-color: var\(--muse-shell-panel-bg\) !important/);
  // Panel descendants inherit the harmonized foreground (light-theme
  // black-panel/dark-text bug), rail icons included via svg.
  assert.match(css, /color: inherit !important/);
  assert.match(css, /svg, button/);
  // Composer editable text forced to theme foreground with accent caret.
  assert.match(css, /data-hatch-chat-composer-anchor/);
  assert.match(css, /textarea, \[contenteditable="true"\]/);
  assert.match(css, /color: var\(--mcb-fg, var\(--muse-shell-panel-fg\)\) !important/);
  assert.match(css, /caret-color: var\(--mcb-accent/);
  assert.match(css, /::placeholder/);
  // Must not repaint enhance settings or approval cards.
  assert.doesNotMatch(css, /mcb-settings|approval/);
});

function fakeDoc() {
  const elements = new Map();
  const doc = {
    head: {
      children: [],
      appendChild(el) {
        el.isConnected = true;
        this.children.push(el);
        if (el.id) elements.set(el.id, el);
        return el;
      },
    },
    documentElement: {
      style: {
        vars: {},
        setProperty(name, value) { this.vars[name] = value; },
      },
    },
    createElement(tag) {
      return { tagName: tag.toUpperCase(), id: '', textContent: '', isConnected: false };
    },
    getElementById(id) { return elements.get(id) || null; },
  };
  return doc;
}

test('style injection is idempotent and survives removal', () => {
  const doc = fakeDoc();
  const first = ensurePanelThemeStyle(doc);
  assert.equal(first.id, PANEL_STYLE_ID);
  assert.equal(doc.head.children.length, 1);
  const second = ensurePanelThemeStyle(doc);
  assert.equal(second, first);
  assert.equal(doc.head.children.length, 1);
  // SPA dropped the node: re-ensure reattaches the same element.
  first.isConnected = false;
  doc.head.children.length = 0;
  assert.equal(ensurePanelThemeStyle(doc), first);
  assert.equal(first.isConnected, true);
  assert.equal(ensurePanelThemeStyle(null), null);
});

test('applyPanelTheme points shell vars at the detected theme', () => {
  const doc = fakeDoc();
  const palette = applyPanelTheme(doc, { bg: '#2a2926', dark: true });
  assert.equal(doc.documentElement.style.vars['--muse-shell-panel-bg'], palette.bg);
  assert.equal(doc.documentElement.style.vars['--muse-shell-panel-fg'], '#eeece8');
  assert.ok(doc.getElementById(PANEL_STYLE_ID));
  // Theme switch to light updates the same vars in place.
  const light = applyPanelTheme(doc, { bg: '#f7f2ea', dark: false });
  assert.equal(doc.documentElement.style.vars['--muse-shell-panel-bg'], light.bg);
  assert.equal(applyPanelTheme(doc, null), null);
});
