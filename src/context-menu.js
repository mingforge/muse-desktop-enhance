'use strict';

/**
 * Right-click context menu for the content view and auth popups.
 * Electron ships no default context menu, so without this the composer
 * cannot paste copied text via right-click like the official app can.
 *
 * buildContextMenuTemplate is pure (handlers injected) so the menu logic
 * is unit-testable without Electron. Edit actions use native roles, which
 * act on the focused webContents and respect the page's edit flags.
 */

function buildContextMenuTemplate(params, handlers = {}) {
  const p = params || {};
  const flags = p.editFlags || {};
  const items = [];
  const separator = () => {
    if (items.length && items[items.length - 1].type !== 'separator') {
      items.push({ type: 'separator' });
    }
  };

  if (p.isEditable) {
    items.push(
      { label: '剪切', role: 'cut', enabled: flags.canCut !== false },
      { label: '复制', role: 'copy', enabled: flags.canCopy !== false },
      { label: '粘贴', role: 'paste', enabled: flags.canPaste !== false },
      { type: 'separator' },
      { label: '全选', role: 'selectAll', enabled: flags.canSelectAll !== false },
    );
  } else if (typeof p.selectionText === 'string' && p.selectionText.trim()) {
    items.push({ label: '复制', role: 'copy', enabled: flags.canCopy !== false });
  }

  if (typeof p.linkURL === 'string' && /^https?:\/\//i.test(p.linkURL)) {
    separator();
    items.push(
      {
        label: '在系统浏览器打开链接',
        click: () => handlers.openExternal && handlers.openExternal(p.linkURL),
      },
      {
        label: '复制链接',
        click: () => handlers.copyText && handlers.copyText(p.linkURL),
      },
    );
  }

  if (p.mediaType === 'image' && typeof p.srcURL === 'string' && p.srcURL) {
    separator();
    items.push(
      {
        label: '复制图片',
        click: () => handlers.copyImage && handlers.copyImage(p.x, p.y),
      },
      {
        label: '保存图片',
        click: () => handlers.saveImage && handlers.saveImage(p.srcURL),
      },
      {
        label: '复制图片地址',
        click: () => handlers.copyText && handlers.copyText(p.srcURL),
      },
    );
  }

  while (items.length && items[items.length - 1].type === 'separator') items.pop();
  return items;
}

module.exports = { buildContextMenuTemplate };
