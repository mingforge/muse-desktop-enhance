'use strict';

/**
 * Preload for the muse.ai content view (sandbox: false, contextIsolation: true).
 *
 * Runs at document-start, before page scripts, on the top frame only:
 *   1. Preset enhance's approvalMode from the shell toggle (fresh install: 'off',
 *      overriding muse-enhance's upstream default 'trusted') — BEFORE enhance boots.
 *   2. Inject the bundled muse-enhance.web.js (original, unmodified) into the
 *      page main world via webFrame.executeJavaScript (bypasses page CSP).
 *   3. Inject the shell panel stylesheet so the left rail and right status
 *      panel follow the theme instead of staying native pure black.
 * Only on muse.ai / museai.com. Auth pages get no injection.
 *
 * Later toggles arrive over IPC from the main process and are applied in the
 * main world with a synthetic StorageEvent + 'mcb:aa-scan' (hot toggle).
 */

const fs = require('node:fs');
const path = require('node:path');
const { ipcRenderer, webFrame } = require('electron');
const { buildPatchScript, modeForToggle, isMuseHost } = require('./approval-config');
const { parseColor, firstColor, compositeOver, rgbToHex, isDarkColor } = require('./theme');
const { ensurePanelThemeStyle, applyPanelTheme } = require('./panel-theme');
const { buildThemePreserveGuardScript } = require('./theme-preserve');

function initialAutoApprove() {
  const arg = process.argv.find((a) => a.startsWith('--muse-shell-auto-approve='));
  return arg ? arg.endsWith('=on') : false; // default OFF
}

let enhanceCode = null;
function loadEnhanceCode() {
  if (enhanceCode == null) {
    enhanceCode = fs.readFileSync(path.join(__dirname, '..', 'assets', 'muse-enhance.web.js'), 'utf8');
  }
  return enhanceCode;
}

function applyToggle(on, notify) {
  const script = buildPatchScript(modeForToggle(Boolean(on)), { notify });
  return webFrame.executeJavaScript(script, false).catch(() => null);
}

/**
 * Titlebar theme sync: report the page's effective background (enhance
 * theme) to the main process, which recolors the shell titlebar to match.
 * Runs after injection and keeps watching: enhance theme switches mutate
 * <html> class/style (CSS vars), light/dark toggles flip `mcb-dark`, and a
 * slow poll catches anything the observers miss. Deduplicated by color.
 */
let lastThemeSent = '';
function detectTheme() {
  try {
    const root = document.documentElement;
    if (!root) return null;
    const rootStyle = getComputedStyle(root);
    const bodyStyle = document.body ? getComputedStyle(document.body) : null;
    const varColor = (name) => firstColor(rootStyle.getPropertyValue(name));
    // A solid theme background (--mcb-bg-paint as a plain color, e.g.
    // Claude dark #262624) is the truest chat tone: use it as the backdrop
    // and first candidate so titlebar/panels keep the warm tint instead of
    // compositing translucent glass over a neutral near-black guess.
    // Gradient/image paints are not plain colors and fall through to the
    // ambient-hint backdrop below.
    const paintColor = parseColor(rootStyle.getPropertyValue('--mcb-bg-paint'));
    // Backdrop for translucent glass header/side colors.
    let backdrop = paintColor && paintColor.a >= 0.9 ? paintColor : varColor('--mcb-side-bg');
    if (!backdrop || backdrop.a < 0.9) {
      const bodyBg = bodyStyle ? firstColor(bodyStyle.backgroundColor) : null;
      if (bodyBg && bodyBg.a >= 0.9) backdrop = bodyBg;
    }
    if (!backdrop || backdrop.a < 0.9) {
      try {
        const hints = JSON.parse(localStorage.getItem('muse-chat-beautify:hints:v1') || 'null');
        if (hints && Array.isArray(hints.ambientRgb) && hints.ambientRgb.length === 3) {
          backdrop = { r: hints.ambientRgb[0], g: hints.ambientRgb[1], b: hints.ambientRgb[2], a: 1 };
        }
      } catch {}
    }
    const darkHint = root.classList.contains('mcb-dark');
    if (!backdrop || backdrop.a < 0.9) {
      backdrop = darkHint ? { r: 22, g: 22, b: 25, a: 1 } : { r: 247, g: 242, b: 234, a: 1 };
    }
    const candidates = [
      paintColor,
      varColor('--mcb-header-bg'),
      varColor('--mcb-side-bg'),
      bodyStyle ? firstColor(bodyStyle.backgroundColor) : null,
      firstColor(rootStyle.backgroundColor),
    ];
    for (const candidate of candidates) {
      if (candidate && candidate.a > 0.25) {
        const opaque = compositeOver(candidate, backdrop);
        return { bg: rgbToHex(opaque), dark: isDarkColor(opaque) };
      }
    }
    const opaque = compositeOver(backdrop, backdrop);
    return { bg: rgbToHex(opaque), dark: isDarkColor(opaque) };
  } catch {
    return null;
  }
}

function reportTheme() {
  const theme = detectTheme();
  if (!theme) return;
  // Side panels follow the same detected theme (opaque, harmonized);
  // re-ensuring here also restores the style if the SPA dropped it.
  try { applyPanelTheme(document, theme); } catch {}
  const key = `${theme.bg}:${theme.dark ? 'dark' : 'light'}`;
  if (key === lastThemeSent) return;
  lastThemeSent = key;
  try { ipcRenderer.send('shell:theme', theme); } catch {}
}

let themeWatcherStarted = false;
function startThemeWatcher() {
  if (themeWatcherStarted) return;
  themeWatcherStarted = true;
  const schedule = () => {
    reportTheme();
    setTimeout(reportTheme, 120);
    setTimeout(reportTheme, 450);
  };
  schedule();
  const observe = () => {
    const observer = new MutationObserver(schedule);
    if (document.documentElement) {
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
    }
    if (document.body) {
      observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
    }
  };
  if (document.body) observe();
  else document.addEventListener('DOMContentLoaded', observe, { once: true });
  window.addEventListener('storage', schedule);
  // Enhance applies some theme changes without touching html/body attrs
  // (background layers); a cheap deduped poll covers those.
  setInterval(reportTheme, 800);
}


function boot() {
  if (window.top !== window.self) return; // top frame only
  if (!isMuseHost(window.location.hostname)) return;

  // 1) Preset approvalMode before enhance reads its config. No notify needed:
  //    enhance has not booted yet and will read the patched value directly.
  //    Calls are queued in order on the same frame.
  applyToggle(initialAutoApprove(), false);

  // 1b) Theme-preserve guard: upstream theme presets overwrite other
  // tabs' settings; merge the user's non-color settings back on theme
  // switches. Must be installed before enhance boots.
  webFrame.executeJavaScript(buildThemePreserveGuardScript(), false).catch(() => null);

  // 2) Inject original muse-enhance (themes etc.), unmodified.
  //    Electron preloads run earlier than userscript document-start:
  //    document.documentElement can still be null here, and enhance's boot
  //    touches document.documentElement.dataset immediately. Wait for the
  //    <html> element to appear (MutationObserver fires before body paint),
  //    with DOMContentLoaded as a fallback.
  let injected = false;
  const injectEnhance = () => {
    if (injected) return;
    injected = true;
    try {
      webFrame.executeJavaScript(loadEnhanceCode(), false).then(() => {
        // Shell panel stylesheet goes in after enhance's own styles.
        try { ensurePanelThemeStyle(document); } catch {}
        reportTheme();
      }).catch((err) => {
        console.error('[muse-desktop-enhance] enhance injection failed', err);
      });
    } catch (err) {
      console.error('[muse-desktop-enhance] enhance asset unreadable', err);
    }
  };
  if (document.documentElement) {
    injectEnhance();
  } else {
    const observer = new MutationObserver(() => {
      if (document.documentElement) {
        observer.disconnect();
        injectEnhance();
      }
    });
    observer.observe(document, { childList: true });
    document.addEventListener('DOMContentLoaded', () => {
      observer.disconnect();
      injectEnhance();
    }, { once: true });
  }

  // 3) Keep the shell titlebar colored like the content theme.
  startThemeWatcher();

  // 4) Hot-toggle from titlebar button / tray menu.
  ipcRenderer.on('shell:set-auto-approve', (_event, on) => {
    applyToggle(on, true);
  });
}

boot();
