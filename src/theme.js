'use strict';

/**
 * Titlebar theme sync: derive a readable titlebar palette from the content
 * page's effective background (muse-enhance theme), so the shell titlebar
 * matches the chat instead of staying hardcoded dark.
 */

const DEFAULT_TITLEBAR_THEME = Object.freeze({ bg: '#f7f2ea', dark: false });

function clamp255(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

/** Parse #rgb/#rrggbb/#rrggbbaa, rgb()/rgba() (incl. space/slash syntax). */
function parseColor(value) {
  if (typeof value !== 'string') return null;
  const s = value.trim().toLowerCase();
  if (!s || s === 'transparent' || s === 'none') return null;
  const hex = s.match(/^#([0-9a-f]{3,8})$/);
  if (hex) {
    const h = hex[1];
    if (h.length === 3 || h.length === 4) {
      return {
        r: parseInt(h[0] + h[0], 16),
        g: parseInt(h[1] + h[1], 16),
        b: parseInt(h[2] + h[2], 16),
        a: h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1,
      };
    }
    if (h.length === 6 || h.length === 8) {
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
        a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
      };
    }
    return null;
  }
  const rgb = s.match(/rgba?\(([^)]+)\)/);
  if (rgb) {
    const parts = rgb[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const channel = (p) => (p.endsWith('%') ? (parseFloat(p) / 100) * 255 : parseFloat(p));
    const r = channel(parts[0]);
    const g = channel(parts[1]);
    const b = channel(parts[2]);
    if (![r, g, b].every(Number.isFinite)) return null;
    let a = 1;
    if (parts.length >= 4) {
      a = parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
      if (!Number.isFinite(a)) a = 1;
    }
    return { r: clamp255(r), g: clamp255(g), b: clamp255(b), a: Math.max(0, Math.min(1, a)) };
  }
  return null;
}

/** First parseable color inside a CSS value (gradients, color-mix leftovers). */
function firstColor(value) {
  if (typeof value !== 'string') return null;
  const direct = parseColor(value);
  if (direct) return direct;
  const m = value.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]+\)/i);
  return m ? parseColor(m[0]) : null;
}

function rgbToHex({ r, g, b }) {
  const p = (n) => clamp255(n).toString(16).padStart(2, '0');
  return `#${p(r)}${p(g)}${p(b)}`;
}

/** Composite a possibly translucent color over an opaque backdrop. */
function compositeOver(fg, backdrop) {
  if (!fg) return null;
  if (fg.a >= 0.999) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
  const bg = backdrop && backdrop.a > 0 ? backdrop : { r: 255, g: 255, b: 255 };
  const a = fg.a;
  return {
    r: clamp255(fg.r * a + bg.r * (1 - a)),
    g: clamp255(fg.g * a + bg.g * (1 - a)),
    b: clamp255(fg.b * a + bg.b * (1 - a)),
    a: 1,
  };
}

/** WCAG relative luminance 0..1. */
function luminance({ r, g, b }) {
  const f = (n) => {
    const c = n / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function isDarkColor(color) {
  return luminance(color) < 0.22;
}

/** Validate a { bg, dark } theme coming from the page or from settings. */
function sanitizeTitlebarTheme(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const color = firstColor(typeof input.bg === 'string' ? input.bg : '');
  if (!color || color.a < 0.5) return null;
  const opaque = compositeOver(color, input.dark ? { r: 16, g: 16, b: 18 } : { r: 255, g: 255, b: 255 });
  return { bg: rgbToHex(opaque), dark: isDarkColor(opaque) };
}

function rgba({ r, g, b }, a) {
  return `rgba(${clamp255(r)}, ${clamp255(g)}, ${clamp255(b)}, ${a})`;
}

/**
 * CSS variables for the titlebar, derived from the content background.
 * Foreground flips between near-black warm ink and near-white by luminance,
 * so brand text, the auto-approve button and window controls stay readable
 * on both cream light themes and dark themes.
 */
function paletteForTheme(theme) {
  const clean = sanitizeTitlebarTheme(theme) || { ...DEFAULT_TITLEBAR_THEME };
  const bg = parseColor(clean.bg);
  const ink = clean.dark ? { r: 238, g: 236, b: 232 } : { r: 38, g: 34, b: 30 };
  return {
    bg: clean.bg,
    dark: clean.dark,
    vars: {
      '--tb-bg': clean.bg,
      '--tb-fg': rgbToHex(ink),
      '--tb-muted': rgba(ink, 0.58),
      '--tb-border': rgba(ink, clean.dark ? 0.14 : 0.12),
      '--tb-hover': rgba(ink, clean.dark ? 0.1 : 0.07),
      '--tb-active': rgba(ink, clean.dark ? 0.16 : 0.12),
      '--tb-btn-bg': rgba(ink, clean.dark ? 0.05 : 0.04),
      '--tb-btn-border': rgba(ink, clean.dark ? 0.2 : 0.18),
      '--tb-dot-off': rgba(ink, 0.42),
      // Keep a whisper of the content hue in the bar itself.
      '--tb-bg-tint': rgba(bg, 1),
    },
  };
}

module.exports = {
  DEFAULT_TITLEBAR_THEME,
  parseColor,
  firstColor,
  rgbToHex,
  compositeOver,
  luminance,
  isDarkColor,
  sanitizeTitlebarTheme,
  paletteForTheme,
};
