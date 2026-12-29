'use strict';

/**
 * Harmonize Muse's side surfaces (left rail / chat list and the right
 * status panel) with the active muse-enhance theme.
 *
 * Enhance paints those surfaces with a translucent panel material that
 * follows the AI bubble opacity. With low-opacity themes (e.g. Claude dark,
 * 24%) that layer sits over Muse's native pure-black chrome and reads as
 * black, even though the chat area is warm dark. The shell therefore
 * injects one small stylesheet that repaints only those side surfaces with
 * an opaque color derived from the detected theme background. The preload
 * keeps `--muse-shell-panel-bg` updated as themes switch; the stylesheet's
 * color-mix fallback covers the brief window before the first detection.
 */

const { parseColor, rgbToHex, isDarkColor } = require('./theme');

const PANEL_STYLE_ID = 'muse-shell-panel-theme';

const PANEL_SELECTORS = [
  '[data-hatch-status-panel-surface]',
  '[data-mcb-bg-side="1"]',
  '[data-testid="hatch-side-chats-panel-shell"] nav',
  'aside:not([role="dialog"] aside)',
];

function buildPanelThemeCss() {
  const surfaces = PANEL_SELECTORS.join(',\n  ');
  return `
html {
  --muse-shell-panel-bg: color-mix(in srgb,
    var(--mcb-side-bg, var(--mcb-glass-side, #f7f2ea)) 72%,
    var(--mcb-header-bg, var(--mcb-glass-header, #ffffff)) 28%);
  --muse-shell-panel-border: var(--mcb-side-border,
    var(--mcb-glass-border, rgb(127 127 127 / .18)));
  --muse-shell-panel-fg: var(--mcb-side-fg, inherit);
}
html:is(.mcb-bg-on, .mcb-panel-on) :is(
  ${surfaces}
) {
  background-color: var(--muse-shell-panel-bg) !important;
  background-image: none !important;
  color: var(--muse-shell-panel-fg) !important;
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}
html:is(.mcb-bg-on, .mcb-panel-on) [data-hatch-status-panel-surface] {
  border-color: var(--muse-shell-panel-border) !important;
}
/* Native panel descendants carry explicit colors tuned for the native
   (pure black in dark, mismatched in light) surface — e.g. dark text on a
   black panel in light themes. Force them to inherit the harmonized
   panel foreground so text and rail icons stay readable in both tones. */
html:is(.mcb-bg-on, .mcb-panel-on) :is(
  ${surfaces}
) :is(p, span, div, a, li, h1, h2, h3, h4, label, small, strong, svg, button):not(
  #mcb-root, #mcb-root *, [role="dialog"], [role="dialog"] *,
  [role="tablist"], [role="tablist"] *
) {
  color: inherit !important;
}
/* Composer editable text: native color can be near-invisible on themed
   cream backgrounds in light mode. Force theme foreground + caret. */
html:is(.mcb-bg-on, .mcb-panel-on) :is(
  [data-hatch-chat-composer-anchor],
  [data-mcb-composer-dock="1"]
) :is(textarea, [contenteditable="true"], [contenteditable=""]) {
  color: var(--mcb-fg, var(--muse-shell-panel-fg)) !important;
  caret-color: var(--mcb-accent, var(--muse-shell-panel-fg)) !important;
}
html:is(.mcb-bg-on, .mcb-panel-on) :is(
  [data-hatch-chat-composer-anchor],
  [data-mcb-composer-dock="1"]
) :is(textarea, [contenteditable="true"], [contenteditable=""])::placeholder {
  color: var(--mcb-muted, color-mix(in srgb, var(--muse-shell-panel-fg) 55%, transparent)) !important;
}
`.trim();
}

function mixRgb(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return {
    r: a.r + (b.r - a.r) * k,
    g: a.g + (b.g - a.g) * k,
    b: a.b + (b.b - a.b) * k,
    a: 1,
  };
}

/**
 * Opaque panel color for a detected theme background ({ bg, dark }).
 * Dark themes get a slightly deeper shade of the chat background (warm
 * tint preserved, never the native pure black); light themes get a
 * slightly deeper cream so panels read as chrome, not content.
 */
function panelColorForTheme(theme) {
  const bg = theme && parseColor(typeof theme.bg === 'string' ? theme.bg : '');
  if (!bg) return null;
  const dark = typeof theme.dark === 'boolean' ? theme.dark : isDarkColor(bg);
  const panel = dark
    ? mixRgb(bg, { r: 0, g: 0, b: 0 }, 0.1)
    : mixRgb(bg, { r: 0, g: 0, b: 0 }, 0.045);
  const ink = dark ? { r: 238, g: 236, b: 232 } : { r: 38, g: 34, b: 30 };
  return {
    bg: rgbToHex(panel),
    dark,
    border: `rgba(${ink.r}, ${ink.g}, ${ink.b}, ${dark ? 0.14 : 0.12})`,
    fg: rgbToHex(ink),
  };
}

/** Create or refresh the shell stylesheet; safe to call repeatedly. */
function ensurePanelThemeStyle(doc) {
  if (!doc || typeof doc.createElement !== 'function') return null;
  const parent = doc.head || doc.documentElement;
  if (!parent || typeof parent.appendChild !== 'function') return null;
  let style = typeof doc.getElementById === 'function'
    ? doc.getElementById(PANEL_STYLE_ID)
    : null;
  if (!style) {
    style = doc.createElement('style');
    style.id = PANEL_STYLE_ID;
    parent.appendChild(style);
  } else if (!style.isConnected && typeof parent.appendChild === 'function') {
    parent.appendChild(style);
  }
  const css = buildPanelThemeCss();
  if (style.textContent !== css) style.textContent = css;
  return style;
}

/**
 * Ensure the stylesheet exists and point its variables at the current
 * theme. Called by the preload's theme watcher, so SPA navigation and
 * theme switches keep panels harmonized. Returns the palette or null.
 */
function applyPanelTheme(doc, theme) {
  const palette = panelColorForTheme(theme);
  if (!palette || !doc || !doc.documentElement) return null;
  ensurePanelThemeStyle(doc);
  const rootStyle = doc.documentElement.style;
  if (rootStyle && typeof rootStyle.setProperty === 'function') {
    rootStyle.setProperty('--muse-shell-panel-bg', palette.bg);
    rootStyle.setProperty('--muse-shell-panel-border', palette.border);
    rootStyle.setProperty('--muse-shell-panel-fg', palette.fg);
  }
  return palette;
}

module.exports = {
  PANEL_STYLE_ID,
  PANEL_SELECTORS,
  buildPanelThemeCss,
  panelColorForTheme,
  ensurePanelThemeStyle,
  applyPanelTheme,
};
