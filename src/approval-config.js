'use strict';

/**
 * Pure logic for controlling muse-enhance's ORIGINAL auto-approve feature.
 *
 * We do not reimplement or alter any of enhance's approval rules. The shell
 * only writes `approvalMode` in enhance's own config (localStorage key
 * `muse-chat-beautify:v1`, stored as a `{ v: 2, cfg: { ... } }` envelope;
 * a legacy bare object is also read by enhance) and notifies enhance through
 * the same `storage` sync channel it already listens to.
 *
 * Toggle on  -> approvalMode 'trusted' (enhance's original default mode)
 * Toggle off -> approvalMode 'off'
 * Fresh install -> off (preset before enhance boots, overriding upstream)
 */

const STORE_KEY = 'muse-chat-beautify:v1';
const MUSE_HOSTS = new Set(['muse.ai', 'museai.com']);
const AUTH_HOSTS = new Set([
  // Meta / Muse login chain: muse.ai hands off to auth.meta.com, whose
  // OTP form POSTs to /hatch/session/bootstrap/ — that POST must stay
  // in-app; sending it to the system browser as a GET 404s.
  'auth.meta.com',
  'auth.muse.ai',
  'accounts.meta.com',
  'accountscenter.meta.com',
  'www.meta.com',
  'meta.com',
  'www.facebook.com',
  'facebook.com',
  'm.facebook.com',
  'www.instagram.com',
  'instagram.com',
  'accounts.instagram.com',
  'accounts.google.com',
  'appleid.apple.com',
  'login.microsoftonline.com',
  'login.live.com',
  'github.com',
]);

function modeForToggle(on) {
  return on ? 'trusted' : 'off';
}

function assertMode(mode) {
  if (mode !== 'off' && mode !== 'trusted') {
    throw new Error(`Unsupported approvalMode for shell toggle: ${String(mode)}`);
  }
  return mode;
}

/**
 * Patch only `approvalMode` in a stored enhance config string.
 * Preserves every other key, including keys this shell does not know about.
 * Returns { raw, changed, corrupt } where `raw` is the new stored string.
 * Corrupt input is replaced with a minimal envelope carrying the requested
 * mode (so a corrupt config can never fall back to upstream 'trusted' when
 * the shell toggle is off); the caller in the page keeps a backup copy.
 */
function patchApprovalMode(raw, mode) {
  assertMode(mode);
  if (raw == null || raw === '') {
    return { raw: JSON.stringify({ v: 2, cfg: { approvalMode: mode } }), changed: true, corrupt: false };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { raw: JSON.stringify({ v: 2, cfg: { approvalMode: mode } }), changed: true, corrupt: true };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { raw: JSON.stringify({ v: 2, cfg: { approvalMode: mode } }), changed: true, corrupt: true };
  }
  const isEnvelope = typeof parsed.v === 'number' && parsed.cfg && typeof parsed.cfg === 'object' && !Array.isArray(parsed.cfg);
  if (isEnvelope) {
    if (parsed.cfg.approvalMode === mode) return { raw, changed: false, corrupt: false };
    const next = { ...parsed, cfg: { ...parsed.cfg, approvalMode: mode } };
    return { raw: JSON.stringify(next), changed: true, corrupt: false };
  }
  // Legacy bare-object config: enhance reads it as-is, keep the same shape.
  if (parsed.approvalMode === mode) return { raw, changed: false, corrupt: false };
  return { raw: JSON.stringify({ ...parsed, approvalMode: mode }), changed: true, corrupt: false };
}

function readApprovalMode(raw) {
  if (raw == null || raw === '') return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const cfg = typeof parsed.v === 'number' && parsed.cfg && typeof parsed.cfg === 'object' ? parsed.cfg : parsed;
    return typeof cfg.approvalMode === 'string' ? cfg.approvalMode : null;
  } catch {
    return null;
  }
}

/**
 * Build a self-contained script string to run in the page's main world.
 * It patches localStorage, then (when `notify` is true) dispatches the
 * synthetic StorageEvent enhance's watchConfigSync accepts, plus the
 * 'mcb:aa-scan' event its auto-approve plugin already listens for, so the
 * toggle takes effect without a reload.
 */
function buildPatchScript(mode, { notify = true } = {}) {
  assertMode(mode);
  // NOTE: this body is serialized into the page; keep it dependency-free.
  return `(() => {
  const KEY = ${JSON.stringify(STORE_KEY)};
  const MODE = ${JSON.stringify(mode)};
  const NOTIFY = ${notify ? 'true' : 'false'};
  try {
    const oldRaw = localStorage.getItem(KEY);
    let nextRaw = null;
    let corrupt = false;
    if (oldRaw == null || oldRaw === '') {
      nextRaw = JSON.stringify({ v: 2, cfg: { approvalMode: MODE } });
    } else {
      let parsed = null;
      try { parsed = JSON.parse(oldRaw); } catch { corrupt = true; }
      if (!corrupt && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) corrupt = true;
      if (corrupt) {
        try { localStorage.setItem(KEY + ':shell-corrupt-backup', oldRaw); } catch {}
        nextRaw = JSON.stringify({ v: 2, cfg: { approvalMode: MODE } });
      } else if (typeof parsed.v === 'number' && parsed.cfg && typeof parsed.cfg === 'object' && !Array.isArray(parsed.cfg)) {
        if (parsed.cfg.approvalMode !== MODE) {
          nextRaw = JSON.stringify({ ...parsed, cfg: { ...parsed.cfg, approvalMode: MODE } });
        }
      } else if (parsed.approvalMode !== MODE) {
        nextRaw = JSON.stringify({ ...parsed, approvalMode: MODE });
      }
    }
    if (nextRaw == null) return { changed: false, mode: MODE };
    localStorage.setItem(KEY, nextRaw);
    if (NOTIFY) {
      try {
        window.dispatchEvent(new StorageEvent('storage', {
          key: KEY,
          oldValue: oldRaw,
          newValue: nextRaw,
          url: location.href,
          storageArea: localStorage,
        }));
      } catch {}
      try { document.dispatchEvent(new CustomEvent('mcb:aa-scan')); } catch {}
    }
    return { changed: true, mode: MODE };
  } catch (err) {
    return { changed: false, mode: MODE, error: String(err && err.message || err) };
  }
})()`;
}

function isMuseHost(hostname) {
  return MUSE_HOSTS.has(String(hostname || '').toLowerCase());
}

function isAuthHost(hostname) {
  return AUTH_HOSTS.has(String(hostname || '').toLowerCase());
}

/** Classify a URL for navigation / window-open handling. */
function classifyUrl(urlString) {
  let url;
  try {
    url = new URL(urlString);
  } catch {
    return 'blocked';
  }
  if (url.protocol === 'about:' || url.protocol === 'blob:' || url.protocol === 'data:') return 'internal';
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'blocked';
  if (isMuseHost(url.hostname)) return 'muse';
  if (isAuthHost(url.hostname)) return 'auth';
  return 'external';
}

module.exports = {
  STORE_KEY,
  MUSE_HOSTS,
  AUTH_HOSTS,
  modeForToggle,
  patchApprovalMode,
  readApprovalMode,
  buildPatchScript,
  isMuseHost,
  isAuthHost,
  classifyUrl,
};
