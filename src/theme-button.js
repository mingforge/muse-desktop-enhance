'use strict';

/**
 * Shell 「主题」 button -> open muse-enhance's appearance settings.
 *
 * Enhance (v0.24.1) registers a capture-phase document keydown handler:
 * Alt+B (code "KeyB", altKey, no ctrl/meta/shift) calls
 * toggle("appearance"), which opens the settings panel on the 外观主题
 * tab, switches to it if another tab is open, or closes it if appearance
 * is already showing. It does not check isTrusted, but it DOES ignore
 * Alt+B when the event target is a textarea / contenteditable / input /
 * select — which the chat composer usually is. Dispatching the synthetic
 * event on `document` itself (target is not an Element) sidesteps that
 * editable-focus trap, which is why this is more reliable than
 * webContents.sendInputEvent with real keystrokes.
 *
 * The script runs in the page main world (via webContents.executeJavaScript
 * from the main process) and returns a small result object so the shell
 * can show a status hint instead of failing silently when enhance is not
 * ready yet. If the appearance tab is already open it does nothing
 * (button = open, not toggle-close).
 */
function buildOpenThemeScript() {
  return `(() => {
    const rootEl = document.documentElement;
    const marker = rootEl && rootEl.dataset && rootEl.dataset.museEnhanceUserscript;
    const settings = document.getElementById('mcb-settings');
    if (!marker || !settings || !settings.isConnected) {
      return { ok: false, reason: 'not-ready' };
    }
    if (document.getElementById('mcb-export')) {
      return { ok: false, reason: 'export-open' };
    }
    const appearanceState = () => {
      const tab = document.getElementById('mcb-v2-tab-appearance');
      const panel = document.getElementById('mcb-v2-panel-appearance');
      return {
        open: settings.isConnected && !settings.hidden,
        appearanceActive: Boolean(tab)
          && tab.getAttribute('aria-selected') === 'true'
          && (!panel || !panel.hidden),
      };
    };
    const before = appearanceState();
    if (before.open && before.appearanceActive) {
      return { ok: true, alreadyOpen: true, open: true, appearanceActive: true };
    }
    document.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'b',
      code: 'KeyB',
      altKey: true,
      bubbles: true,
      cancelable: true,
    }));
    const after = appearanceState();
    return {
      ok: after.open && after.appearanceActive,
      alreadyOpen: false,
      open: after.open,
      appearanceActive: after.appearanceActive,
      reason: after.open
        ? (after.appearanceActive ? null : 'appearance-not-active')
        : 'not-opened',
    };
  })()`;
}

/** Map an open-theme result to a titlebar status hint (null = stay quiet). */
function themeStatusText(result) {
  if (result && result.ok) return '已打开外观主题，点一张主题卡就能换';
  switch (result && result.reason) {
    case 'not-ready':
      return '主题还没加载好，等 Muse 页面打开后再点「主题」';
    case 'export-open':
      return '先关掉导出窗口，再点「主题」切换';
    case 'not-muse-page':
      return '当前不是 Muse 页面，回到聊天页再切换主题';
    default:
      return '主题设置没打开成功，可以按 Alt+B 试试';
  }
}

module.exports = { buildOpenThemeScript, themeStatusText };
