'use strict';

/**
 * Guard against muse-enhance theme presets resetting other settings tabs.
 *
 * Upstream, applying a built-in theme writes a full preset patch
 * (BASE defaults + theme) over every THEME_KEYS entry — including the
 * 气泡材质 / 字体排版 / MD风格 / 布局导航 values the user customized in
 * other tabs. The shell's own approvalMode patch preserves all keys; this
 * reset is upstream theme behavior, reproduced in E2E.
 *
 * Shell-side guard: wrap localStorage.setItem for the enhance config key.
 * Only when a write changes `activeThemeId` to a different non-empty theme
 * (a theme switch — not a manual reset, which clears it, and not ordinary
 * settings edits) do we merge back the user's previous non-color settings
 * (font, bubble material dims, panel/timeline layout, MD toggles). Theme
 * colors/backgrounds still apply in full. After the write we dispatch a
 * synthetic storage event so enhance re-reads the merged config and its
 * in-memory state/UI match storage.
 */

const STORE_KEY = 'muse-chat-beautify:v1';

const PRESERVE_KEYS = [
  // 字体排版
  'fontPreset', 'customFont', 'monoPreset', 'customMono', 'fontScope',
  'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing',
  'loadWebFont', 'customFontUrl',
  // 气泡材质 (material dims, not theme colors/modes)
  'bubbles', 'polish', 'msgPreset', 'msgAiOpacity', 'msgUserOpacity',
  'msgBlur', 'msgSaturate', 'msgRadius', 'msgBorder', 'msgShadow',
  'msgSyncComposer',
  // 布局导航： side panel + timeline layout (not colors)
  'panelEnabled', 'panelFollow', 'panelOpacity', 'panelBlur',
  'panelSaturate', 'panelRadius', 'panelBorder', 'panelShadow',
  'rowActive', 'rowActiveStyle', 'rowActiveOpacity',
  'timelineStyle', 'timelineFollow', 'timelineOpacity', 'timelineBlur',
  'timelineSaturate', 'timelineRadius', 'timelineBorder', 'timelineShadow',
  // MD风格 toggles/layout (not phycat color theme)
  'phycat', 'phycatH1Align', 'phycatH2Style', 'phycatCallout',
  'phycatMark', 'phycatHeading', 'phycatWatermark',
];

function parseCfg(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const isEnvelope = typeof parsed.v === 'number'
      && parsed.cfg && typeof parsed.cfg === 'object' && !Array.isArray(parsed.cfg);
    return { parsed, cfg: isEnvelope ? parsed.cfg : parsed, isEnvelope };
  } catch {
    return null;
  }
}

/**
 * Merge preserved keys from oldRaw into newRaw when the write is a theme
 * switch. Returns { raw, changed, preserved } — raw is newRaw unchanged
 * when this is not a theme switch or nothing differed.
 */
function mergePreservedConfig(oldRaw, newRaw) {
  const unchanged = { raw: newRaw, changed: false, preserved: [] };
  const oldParsed = parseCfg(oldRaw);
  const newParsed = parseCfg(newRaw);
  if (!oldParsed || !newParsed) return unchanged;
  const oldTheme = oldParsed.cfg.activeThemeId || '';
  const newTheme = newParsed.cfg.activeThemeId || '';
  if (!newTheme || newTheme === oldTheme) return unchanged;
  const preserved = [];
  for (const key of PRESERVE_KEYS) {
    if (key in oldParsed.cfg
      && JSON.stringify(oldParsed.cfg[key]) !== JSON.stringify(newParsed.cfg[key])) {
      newParsed.cfg[key] = oldParsed.cfg[key];
      preserved.push(key);
    }
  }
  if (!preserved.length) return unchanged;
  return { raw: JSON.stringify(newParsed.parsed), changed: true, preserved };
}

/**
 * Self-contained main-world script installing the setItem guard.
 * Idempotent; must run before muse-enhance boots.
 */
function buildThemePreserveGuardScript() {
  return `(() => {
  if (window.__museShellThemePreserve) return 'already';
  window.__museShellThemePreserve = true;
  const KEY = ${JSON.stringify(STORE_KEY)};
  const PRESERVE_KEYS = ${JSON.stringify(PRESERVE_KEYS)};
  const parseCfg = ${parseCfg.toString()};
  const mergePreservedConfig = ${mergePreservedConfig.toString()};
  const original = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    if (key !== KEY || this !== window.localStorage) {
      return original.call(this, key, value);
    }
    let oldRaw = null;
    try { oldRaw = window.localStorage.getItem(KEY); } catch {}
    const merged = mergePreservedConfig(oldRaw, String(value));
    const result = original.call(this, key, merged.raw);
    if (merged.changed) {
      setTimeout(() => {
        try {
          window.dispatchEvent(new StorageEvent('storage', {
            key: KEY, oldValue: oldRaw, newValue: merged.raw,
            storageArea: window.localStorage,
          }));
        } catch {}
      }, 0);
    }
    return result;
  };
  return 'installed';
})()`;
}

module.exports = {
  STORE_KEY,
  PRESERVE_KEYS,
  mergePreservedConfig,
  buildThemePreserveGuardScript,
};
