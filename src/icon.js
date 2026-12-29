'use strict';

/**
 * App/tray icon loading.
 *
 * The repo stores the icon as base64 text (assets/icon.png.b64) so the
 * source tree stays text-only; CI decodes it to assets/icon.png before
 * building (electron-builder needs a real file for the exe icon), and at
 * runtime we decode the .b64 directly when no .png is present.
 */

const fs = require('node:fs');
const path = require('node:path');

const ASSETS_DIR = path.join(__dirname, '..', 'assets');

function decodeIconBuffer(b64Text) {
  return Buffer.from(String(b64Text).replace(/\s+/g, ''), 'base64');
}

function loadIconImage(nativeImage, assetsDir = ASSETS_DIR) {
  const pngPath = path.join(assetsDir, 'icon.png');
  if (fs.existsSync(pngPath)) {
    const image = nativeImage.createFromPath(pngPath);
    if (!image.isEmpty()) return image;
  }
  const b64Path = path.join(assetsDir, 'icon.png.b64');
  const buffer = decodeIconBuffer(fs.readFileSync(b64Path, 'utf8'));
  return nativeImage.createFromBuffer(buffer);
}

module.exports = { decodeIconBuffer, loadIconImage };
