'use strict';

/**
 * Reassemble assets/muse-enhance.web.js from its stored parts.
 *
 * The original unmodified muse-enhance v0.24.1 web build (748 KB) is stored
 * in the repository as gzip+base64 split into three text parts, because a
 * single 748 KB file could not be uploaded through the GitHub contents API
 * used to publish this repo. This script joins the parts, gunzips, verifies
 * the SHA-256 against assets/muse-enhance.provenance.json, and writes
 * assets/muse-enhance.web.js (gitignored build artifact).
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const root = path.join(__dirname, '..');
const provenance = JSON.parse(
  fs.readFileSync(path.join(root, 'assets', 'muse-enhance.provenance.json'), 'utf8')
);

const b64 = [1, 2, 3]
  .map((n) => fs.readFileSync(path.join(root, 'assets', `muse-enhance.web.js.gz.b64.part${n}`), 'utf8'))
  .join('')
  .replace(/\s+/g, '');

const data = zlib.gunzipSync(Buffer.from(b64, 'base64'));
const sha256 = crypto.createHash('sha256').update(data).digest('hex');
if (sha256 !== provenance.sha256) {
  console.error(`muse-enhance bundle hash mismatch: got ${sha256}, expected ${provenance.sha256}`);
  process.exit(1);
}

fs.writeFileSync(path.join(root, 'assets', 'muse-enhance.web.js'), data);
console.log(`assembled assets/muse-enhance.web.js (${data.length} bytes, sha256 verified)`);
