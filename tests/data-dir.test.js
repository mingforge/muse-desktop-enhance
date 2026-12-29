'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveDataDir } = require('../src/data-dir');

function tempExeDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-shell-datadir-'));
  return { dir, exePath: path.join(dir, 'Muse Enhance Desktop.exe') };
}

test('packaged + writable exe dir: data folder next to the exe', () => {
  const { dir, exePath } = tempExeDir();
  const fallback = path.join(dir, 'AppData', 'Muse Enhance Desktop');
  const out = resolveDataDir({ isPackaged: true, exePath, defaultUserData: fallback });
  assert.equal(out.userData, path.join(dir, 'data'));
  assert.equal(out.portable, true);
  assert.equal(out.fallback, false);
  assert.equal(fs.statSync(path.join(dir, 'data')).isDirectory(), true);
  // Write probe must not leave litter behind.
  assert.deepEqual(fs.readdirSync(path.join(dir, 'data')), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('packaged + unwritable exe dir: falls back to default AppData, no crash', () => {
  const { dir, exePath } = tempExeDir();
  const fallback = path.join(dir, 'AppData', 'Muse Enhance Desktop');
  const denied = Object.assign(new Error('permission denied'), { code: 'EACCES' });
  const fsImpl = {
    mkdirSync() { throw denied; },
    writeFileSync() { throw denied; },
    unlinkSync() {},
  };
  const out = resolveDataDir({ isPackaged: true, exePath, defaultUserData: fallback, fsImpl });
  assert.equal(out.userData, fallback);
  assert.equal(out.portable, false);
  assert.equal(out.fallback, true);
  assert.equal(out.candidate, path.join(dir, 'data'));
  assert.equal(out.reason, 'EACCES');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('packaged + data path blocked by a file: falls back', () => {
  const { dir, exePath } = tempExeDir();
  fs.writeFileSync(path.join(dir, 'data'), 'not a directory');
  const fallback = path.join(dir, 'AppData', 'Muse Enhance Desktop');
  const out = resolveDataDir({ isPackaged: true, exePath, defaultUserData: fallback });
  assert.equal(out.userData, fallback);
  assert.equal(out.fallback, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('dev mode keeps the default userData and creates nothing', () => {
  const { dir, exePath } = tempExeDir();
  const fallback = path.join(dir, 'AppData', 'Muse Enhance Desktop');
  const out = resolveDataDir({ isPackaged: false, exePath, defaultUserData: fallback });
  assert.equal(out.userData, fallback);
  assert.equal(out.portable, false);
  assert.equal(out.fallback, false);
  assert.equal(fs.existsSync(path.join(dir, 'data')), false);
  fs.rmSync(dir, { recursive: true, force: true });
});
