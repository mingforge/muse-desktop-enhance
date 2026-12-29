'use strict';

/**
 * Muse Enhance Desktop — Windows Electron shell for https://muse.ai
 * with the original muse-enhance (MIT, by RainbowRain9) injected so themes
 * can be replaced. Auto-approve is enhance's own feature, unchanged; the
 * shell only adds a toggle button (titlebar + tray), DEFAULT OFF.
 * Packaged builds are truly portable: data lives in `data/` next to the
 * exe (AppData fallback only when that folder is not writable).
 *
 * This is an unofficial client. Device pairing / computer use / file-system
 * access stay with the official Muse Windows app — keep it running for those.
 */

const path = require('node:path');
const fs = require('node:fs');
const {
  app,
  BrowserWindow,
  WebContentsView,
  Tray,
  Menu,
  Notification,
  ipcMain,
  shell,
  session,
  nativeImage,
  clipboard,
} = require('electron');
const { classifyUrl } = require('./approval-config');
const { resolveDataDir } = require('./data-dir');
const { loadSettings, saveSettings } = require('./settings');
const { sanitizeTitlebarTheme, paletteForTheme } = require('./theme');
const { buildOpenThemeScript, themeStatusText } = require('./theme-button');
const { loadIconImage } = require('./icon');
const { buildContextMenuTemplate } = require('./context-menu');

const TITLEBAR_HEIGHT = 42;
const HOME_URL = 'https://muse.ai/';
const PARTITION = 'persist:muse';

// Portable data dir: packaged builds keep settings + session cache/login
// in a `data` folder next to the exe. Must be set before app ready, before
// settings load / session creation, and before the single-instance lock
// (which is keyed on userData). Unwritable exe dir -> AppData fallback.
const dataDirInfo = resolveDataDir({
  isPackaged: app.isPackaged,
  exePath: app.getPath('exe'),
  defaultUserData: app.getPath('userData'),
});
if (dataDirInfo.portable) {
  app.setPath('userData', dataDirInfo.userData);
  app.setPath('sessionData', dataDirInfo.userData);
} else if (dataDirInfo.fallback) {
  console.warn(
    `[muse-desktop-enhance] exe dir not writable (${dataDirInfo.reason}); ` +
    `data falls back to ${dataDirInfo.userData}`,
  );
}

let settings = null;
let settingsPath = null;
let mainWindow = null;
let contentView = null;
let tray = null;
let quitting = false;

function persist() {
  try {
    settings = saveSettings(settingsPath, settings);
  } catch (err) {
    console.error('[muse-desktop-enhance] failed to save settings', err);
  }
}

function statePayload() {
  return {
    autoApprove: Boolean(settings.autoApprove),
    theme: paletteForTheme(settings.titlebarTheme),
  };
}

/** Content page reported its theme colors: recolor + persist the titlebar. */
function applyTitlebarTheme(input) {
  const theme = sanitizeTitlebarTheme(input);
  if (!theme) return;
  const prev = settings.titlebarTheme || {};
  if (prev.bg === theme.bg && prev.dark === theme.dark) return;
  settings.titlebarTheme = theme;
  persist(); // next launch starts in this tone: no black/cream flash
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setBackgroundColor(theme.bg);
    mainWindow.webContents.send('shell:theme', paletteForTheme(theme));
  }
  if (contentView && !contentView.webContents.isDestroyed()) {
    try { contentView.setBackgroundColor(theme.bg); } catch {}
  }
}

function broadcastState() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('shell:state', statePayload());
  }
  refreshTrayMenu();
}

function sendStatus(text) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('shell:status', text);
  }
}

/** Flip the shell toggle, persist it, and hot-apply it in the page. */
function setAutoApprove(on) {
  settings.autoApprove = Boolean(on);
  persist();
  if (contentView && !contentView.webContents.isDestroyed()) {
    contentView.webContents.send('shell:set-auto-approve', settings.autoApprove);
  }
  broadcastState();
  sendStatus(settings.autoApprove
    ? '自动审批已开启（只放行可信清单）'
    : '自动审批已关闭');
  return statePayload();
}

/**
 * Titlebar 「主题」 button: open muse-enhance's appearance tab in the
 * content view. Runs the trigger script directly in the page main world
 * (see theme-button.js for why synthetic Alt+B on document beats real
 * keystrokes when the composer has focus) and reports a status hint
 * instead of failing silently when enhance is not ready.
 */
async function openThemeSettings() {
  let result = { ok: false, reason: 'not-muse-page' };
  if (contentView && !contentView.webContents.isDestroyed()
    && classifyUrl(contentView.webContents.getURL()) === 'muse') {
    try {
      const raw = await contentView.webContents.executeJavaScript(buildOpenThemeScript(), false);
      if (raw && typeof raw === 'object') result = raw;
    } catch (err) {
      console.error('[muse-desktop-enhance] open theme failed', err);
      result = { ok: false, reason: 'error' };
    }
  }
  if (result.ok && contentView && !contentView.webContents.isDestroyed()) {
    contentView.webContents.focus();
  }
  sendStatus(themeStatusText(result));
  return result;
}

function layoutContent() {
  if (!mainWindow || !contentView || mainWindow.isDestroyed()) return;
  const { width, height } = mainWindow.getContentBounds();
  contentView.setBounds({
    x: 0,
    y: TITLEBAR_HEIGHT,
    width,
    height: Math.max(0, height - TITLEBAR_HEIGHT),
  });
}

function rememberBounds() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  settings.maximized = mainWindow.isMaximized();
  if (!mainWindow.isMaximized() && !mainWindow.isMinimized()) {
    settings.bounds = mainWindow.getBounds();
  }
  persist();
}

function openExternal(url) {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {});
}

/**
 * Right-click menu (Electron has none by default): editable fields get
 * 剪切/复制/粘贴/全选， selections get 复制， links/images get their actions.
 * Registered for the content view and every auth popup via guardNavigation.
 */
const contextMenuRegistered = new WeakSet();
function registerContextMenu(webContents) {
  if (contextMenuRegistered.has(webContents)) return;
  contextMenuRegistered.add(webContents);
  webContents.on('context-menu', (_event, params) => {
    const template = buildContextMenuTemplate(params, {
      openExternal,
      copyText: (text) => clipboard.writeText(text),
      copyImage: (x, y) => webContents.copyImageAt(x, y),
      saveImage: (url) => webContents.downloadURL(url),
    });
    if (!template.length) return;
    const win = BrowserWindow.fromWebContents(webContents) || mainWindow;
    Menu.buildFromTemplate(template).popup(win ? { window: win } : {});
  });
}

/** Navigation policy: muse + auth hosts stay in-app, everything else external. */
function guardNavigation(webContents) {
  registerContextMenu(webContents);
  webContents.on('will-navigate', (event, url) => {
    const kind = classifyUrl(url);
    if (kind === 'muse' || kind === 'auth' || kind === 'internal') return;
    event.preventDefault();
    if (kind === 'external') openExternal(url);
  });
  webContents.setWindowOpenHandler(({ url }) => {
    const kind = classifyUrl(url);
    if (kind === 'muse') {
      contentView.webContents.loadURL(url).catch(() => {});
      return { action: 'deny' };
    }
    if (kind === 'auth') {
      // Login popup (e.g. Google): real window sharing the persistent session.
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 720,
          autoHideMenuBar: true,
          webPreferences: { partition: PARTITION, contextIsolation: true, nodeIntegration: false },
        },
      };
    }
    if (kind === 'external') openExternal(url);
    return { action: 'deny' };
  });
  webContents.on('did-create-window', (child) => {
    guardNavigation(child.webContents);
    child.webContents.on('did-navigate', (_e, url) => {
      if (classifyUrl(url) === 'muse') {
        contentView.webContents.loadURL(url).catch(() => {});
        child.close();
      }
    });
  });
}

function setupSession() {
  const ses = session.fromPartition(PARTITION);

  // Voice dictation / notifications / clipboard are part of the web app;
  // everything else (geolocation, midi, ...) is denied by default.
  const allowed = new Set(['media', 'notifications', 'clipboard-sanitized-write', 'fullscreen', 'pointerLock']);
  ses.setPermissionRequestHandler((_wc, permission, callback) => callback(allowed.has(permission)));
  ses.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));

  ses.on('will-download', (_event, item) => {
    const downloads = app.getPath('downloads');
    let target = path.join(downloads, item.getFilename());
    const ext = path.extname(target);
    const base = target.slice(0, target.length - ext.length);
    for (let i = 1; fs.existsSync(target); i += 1) target = `${base} (${i})${ext}`;
    item.setSavePath(target);
    sendStatus(`正在下载 ${item.getFilename()}…`);
    item.once('done', (_e, state) => {
      if (state === 'completed') {
        sendStatus(`已下载到 ${target}`);
        if (Notification.isSupported()) {
          const note = new Notification({ title: '下载完成', body: item.getFilename() });
          note.on('click', () => shell.showItemInFolder(target));
          note.show();
        }
      } else {
        sendStatus(`下载未完成（${state}）`);
      }
    });
  });
}

function createWindow() {
  const bounds = settings.bounds || { width: 1280, height: 860 };
  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    show: false,
    // Start in the last known content tone (fresh install: light cream),
    // never a hardcoded black bar over a light theme.
    backgroundColor: (settings.titlebarTheme && settings.titlebarTheme.bg) || '#f7f2ea',
    title: 'Muse Enhance Desktop',
    icon: loadIconImage(nativeImage),
    webPreferences: {
      preload: path.join(__dirname, 'titlebar-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  Menu.setApplicationMenu(null);
  mainWindow.loadFile(path.join(__dirname, 'shell.html'));

  contentView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'content-preload.js'),
      // Pass the persisted toggle into the preload so the very first
      // document-start preset matches the button state (fresh install: off).
      additionalArguments: [`--muse-shell-auto-approve=${settings.autoApprove ? 'on' : 'off'}`],
      partition: PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false, // preload reads the bundled enhance asset from disk
    },
  });
  mainWindow.contentView.addChildView(contentView);
  layoutContent();
  guardNavigation(contentView.webContents);
  contentView.webContents.loadURL(HOME_URL).catch(() => {});

  // Re-sync the toggle after each navigation (e.g. returning from auth),
  // in case it was flipped while a non-muse page was showing.
  contentView.webContents.on('did-finish-load', () => {
    if (classifyUrl(contentView.webContents.getURL()) === 'muse') {
      contentView.webContents.send('shell:set-auto-approve', settings.autoApprove);
    }
  });

  // Reload shortcuts while the web app has focus.
  contentView.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const key = String(input.key || '').toLowerCase();
    if ((input.control || input.meta) && key === 'r') {
      event.preventDefault();
      if (input.shift) contentView.webContents.reloadIgnoringCache();
      else contentView.webContents.reload();
    } else if (key === 'f5') {
      event.preventDefault();
      contentView.webContents.reload();
    }
  });

  mainWindow.on('resize', layoutContent);
  mainWindow.on('maximize', () => { layoutContent(); rememberBounds(); });
  mainWindow.on('unmaximize', () => { layoutContent(); rememberBounds(); });
  mainWindow.on('moved', rememberBounds);
  mainWindow.on('resized', rememberBounds);

  // Close hides to tray (like the official app); quit from the tray menu.
  mainWindow.on('close', (event) => {
    rememberBounds();
    if (!quitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (settings.maximized) mainWindow.maximize();
    layoutContent();
    mainWindow.show();
    contentView.webContents.focus();
    if (dataDirInfo.fallback) {
      // Tell the user once, in the titlebar status area, that data did
      // not follow the exe (e.g. Program Files is not writable).
      setTimeout(() => sendStatus('程序目录不可写，缓存/登录数据已回退到 AppData'), 800);
    }
  });
}

function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  if (contentView) contentView.webContents.focus();
}

function refreshTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '打开 Muse Enhance Desktop', click: showWindow },
    {
      label: '切换主题（外观主题）',
      click: () => { showWindow(); openThemeSettings(); },
    },
    {
      label: '自动审批（只放行可信清单）',
      type: 'checkbox',
      checked: Boolean(settings.autoApprove),
      click: (item) => setAutoApprove(item.checked),
    },
    { label: '刷新页面', click: () => contentView && contentView.webContents.reload() },
    {
      label: dataDirInfo.portable
        ? '数据目录：exe 旁 data 文件夹'
        : '数据目录：AppData（程序目录不可写或开发模式）',
      enabled: false,
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        quitting = true;
        app.quit();
      },
    },
  ]));
  tray.setToolTip(`Muse Enhance Desktop · 自动审批${settings.autoApprove ? '开' : '关'}`);
}

function createTray() {
  let image = loadIconImage(nativeImage);
  if (!image.isEmpty()) image = image.resize({ width: 16, height: 16 });
  tray = new Tray(image);
  tray.on('click', showWindow);
  tray.on('double-click', showWindow);
  refreshTrayMenu();
}

function registerIpc() {
  ipcMain.handle('shell:get-state', () => statePayload());
  // Theme reports only from the content view preload, never the titlebar.
  ipcMain.on('shell:theme', (event, theme) => {
    if (contentView && event.sender === contentView.webContents) applyTitlebarTheme(theme);
  });
  ipcMain.handle('shell:toggle-auto-approve', () => setAutoApprove(!settings.autoApprove));
  ipcMain.handle('shell:open-theme', (event) => {
    // Only the shell titlebar may trigger this, never page content.
    if (!mainWindow || event.sender !== mainWindow.webContents) {
      return { ok: false, reason: 'forbidden' };
    }
    return openThemeSettings();
  });
  ipcMain.handle('shell:reload', () => contentView && contentView.webContents.reload());
  ipcMain.handle('shell:minimize', () => mainWindow && mainWindow.minimize());
  ipcMain.handle('shell:toggle-maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.handle('shell:close', () => mainWindow && mainWindow.close());
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', showWindow);

  app.whenReady().then(() => {
    settingsPath = path.join(app.getPath('userData'), 'settings.json');
    settings = loadSettings(settingsPath); // fresh install: autoApprove=false
    setupSession();
    registerIpc();
    createWindow();
    createTray();
  });

  app.on('before-quit', () => {
    quitting = true;
    rememberBounds();
  });

  // Window close hides to tray, so this normally does not fire on Windows;
  // keep the app alive in the tray instead of quitting.
  app.on('window-all-closed', () => {});
}
