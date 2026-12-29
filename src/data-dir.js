'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Portable data directory resolution.
 *
 * Packaged build: all app data (settings.json, the persist:muse session
 * partition with its cache / Local Storage / IndexedDB / login cookies)
 * lives in a `data` folder NEXT TO the exe, so the whole folder can be
 * moved or deleted as one unit. If that folder cannot be created or
 * written (e.g. the exe sits in Program Files), fall back to Electron's
 * default userData (AppData) instead of crashing, and report the fallback
 * so the shell can tell the user.
 *
 * Dev mode (`electron .`): keep Electron's default userData so local
 * testing never pollutes the repo with a data folder.
 */
function resolveDataDir({ isPackaged, exePath, defaultUserData, fsImpl = fs, pathImpl = path }) {
  if (!isPackaged) {
    return { userData: defaultUserData, portable: false, fallback: false, mode: 'dev' };
  }
  const candidate = pathImpl.join(pathImpl.dirname(exePath), 'data');
  try {
    fsImpl.mkdirSync(candidate, { recursive: true });
    // Prove writability with a real write; a directory can exist yet be
    // read-only (Program Files, read-only media, restrictive ACLs).
    const probe = pathImpl.join(candidate, `.write-test-${process.pid}`);
    fsImpl.writeFileSync(probe, 'ok', 'utf8');
    fsImpl.unlinkSync(probe);
    return { userData: candidate, portable: true, fallback: false, mode: 'portable' };
  } catch (err) {
    return {
      userData: defaultUserData,
      portable: false,
      fallback: true,
      mode: 'fallback',
      candidate,
      reason: (err && (err.code || err.message)) || String(err),
    };
  }
}

module.exports = { resolveDataDir };
