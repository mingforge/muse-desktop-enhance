'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseColor,
  firstColor,
  compositeOver,
  rgbToHex,
  isDarkColor,
  sanitizeTitlebarTheme,
  paletteForTheme,
  DEFAULT_TITLEBAR_THEME,
} = require('../src/theme');
const { sanitizeSettings } = require('../src/settings');

test('parseColor handles hex, rgb and rgba forms', () => {
  assert.deepEqual(parseColor('#f7f2ea'), { r: 247, g: 242, b: 234, a: 1 });
  assert.deepEqual(parseColor('#fff'), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseColor('rgb(23, 24, 28)'), { r: 23, g: 24, b: 28, a: 1 });
  assert.equal(parseColor('rgba(255, 255, 255, 0.6)').a, 0.6);
  assert.equal(parseColor('transparent'), null);
  assert.equal(parseColor('junk'), null);
  assert.deepEqual(firstColor('linear-gradient(180deg, #fdf8ef, #f3ead9)'), { r: 253, g: 248, b: 239, a: 1 });
});

test('translucent glass colors composite over the backdrop', () => {
  const out = compositeOver({ r: 255, g: 255, b: 255, a: 0.5 }, { r: 247, g: 242, b: 234, a: 1 });
  assert.equal(rgbToHex(out), '#fbf9f5');
});

test('light cream is light, near-black is dark', () => {
  assert.equal(isDarkColor(parseColor('#f7f2ea')), false);
  assert.equal(isDarkColor(parseColor('#17181c')), true);
  assert.deepEqual(sanitizeTitlebarTheme({ bg: '#f7f2ea', dark: true }), { bg: '#f7f2ea', dark: false });
  assert.deepEqual(sanitizeTitlebarTheme({ bg: 'rgb(23,24,28)' }), { bg: '#17181c', dark: true });
  assert.equal(sanitizeTitlebarTheme({ bg: 'transparent' }), null);
  assert.equal(sanitizeTitlebarTheme(null), null);
});

test('palette flips foreground for readability in both tones', () => {
  const light = paletteForTheme({ bg: '#f7f2ea' });
  assert.equal(light.dark, false);
  assert.equal(light.vars['--tb-bg'], '#f7f2ea');
  assert.equal(light.vars['--tb-fg'], '#26221e');
  const dark = paletteForTheme({ bg: '#17181c' });
  assert.equal(dark.dark, true);
  assert.equal(dark.vars['--tb-bg'], '#17181c');
  assert.equal(dark.vars['--tb-fg'], '#eeece8');
  assert.notEqual(light.vars['--tb-hover'], dark.vars['--tb-hover']);
  assert.equal(paletteForTheme(null).bg, DEFAULT_TITLEBAR_THEME.bg);
});

test('settings persist the titlebar theme and reject junk', () => {
  assert.deepEqual(sanitizeSettings({}).titlebarTheme, { ...DEFAULT_TITLEBAR_THEME });
  assert.deepEqual(
    sanitizeSettings({ titlebarTheme: { bg: '#1e1e2e', dark: true } }).titlebarTheme,
    { bg: '#1e1e2e', dark: true },
  );
  assert.deepEqual(
    sanitizeSettings({ titlebarTheme: { bg: 'evil; }' } }).titlebarTheme,
    { ...DEFAULT_TITLEBAR_THEME },
  );
  // Auto-approve default is untouched by theme handling.
  assert.equal(sanitizeSettings({ titlebarTheme: { bg: '#000000' } }).autoApprove, false);
});
