'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DEFAULT_TITLEBAR_THEME, sanitizeTitlebarTheme } = require('./theme');

/**
 * Shell settings persisted in Electron userData/settings.json.
 * Fresh install defaults: autoApprove = false (button starts OFF).
 */
const DEFAULT_SETTINGS = Object.freeze({
  autoApprove: false,
  bounds: null, // { x, y, width, height }
  maximized: false,
  // Last content-theme colors, applied at startup so the titlebar does not
  // flash black over a light theme (or cream over a dark one).
  titlebarTheme: { ...DEFAULT_TITLEBAR_THEME },
});

function sanitizeSettings(input) {
  const out = { ...DEFAULT_SETTINGS, titlebarTheme: { ...DEFAULT_TITLEBAR_THEME } };
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  if (typeof input.autoApprove === 'boolean') out.autoApprove = input.autoApprove;
  if (typeof input.maximized === 'boolean') out.maximized = input.maximized;
  const theme = sanitizeTitlebarTheme(input.titlebarTheme);
  if (theme) out.titlebarTheme = theme;
  const b = input.bounds;
  if (
    b && typeof b === 'object' &&
    ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(b[k])) &&
    b.width >= 800 && b.height >= 560
  ) {
    out.bounds = { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
  }
  return out;
}

function loadSettings(filePath) {
  try {
    return sanitizeSettings(JSON.parse(fs.readFileSync(filePath, 'utf8')));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(filePath, settings) {
  const clean = sanitizeSettings(settings);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(clean, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, filePath);
  return clean;
}

module.exports = { DEFAULT_SETTINGS, sanitizeSettings, loadSettings, saveSettings };
