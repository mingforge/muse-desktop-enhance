'use strict';

// Syntax-check every shell JS file and validate JSON config files.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const jsFiles = [
  'src/main.js',
  'src/content-preload.js',
  'src/titlebar-preload.js',
  'src/approval-config.js',
  'src/data-dir.js',
  'src/settings.js',
  'src/theme.js',
  'src/theme-button.js',
  'src/panel-theme.js',
  'src/context-menu.js',
  'src/theme-preserve.js',
  'src/icon.js',
  'tests/approval-config.test.js',
  'tests/theme-button.test.js',
  'tests/data-dir.test.js',
  'tests/settings.test.js',
  'tests/theme.test.js',
  'tests/panel-theme.test.js',
  'tests/context-menu.test.js',
  'tests/theme-preserve.test.js',
  'tests/icon.test.js',
  'scripts/check.js',
];
for (const rel of jsFiles) {
  execFileSync(process.execPath, ['--check', path.join(root, rel)], { stdio: 'inherit' });
  console.log(`ok  node --check ${rel}`);
}

for (const rel of ['package.json', 'assets/muse-enhance.provenance.json']) {
  JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
  console.log(`ok  valid JSON ${rel}`);
}

// Bundled enhance asset must match its recorded provenance hash.
const crypto = require('node:crypto');
const provenance = JSON.parse(fs.readFileSync(path.join(root, 'assets/muse-enhance.provenance.json'), 'utf8'));
const asset = fs.readFileSync(path.join(root, 'assets/muse-enhance.web.js'));
const sha = crypto.createHash('sha256').update(asset).digest('hex');
if (sha !== provenance.sha256) {
  console.error(`FAIL enhance asset sha256 ${sha} != provenance ${provenance.sha256}`);
  process.exit(1);
}
console.log(`ok  muse-enhance.web.js sha256 matches provenance (${provenance.version} @ ${provenance.commit.slice(0, 7)})`);

// Icon is stored as base64 text in the repo; it must decode to a real PNG.
const iconBuffer = Buffer.from(
  fs.readFileSync(path.join(root, 'assets/icon.png.b64'), 'utf8').replace(/\s+/g, ''),
  'base64',
);
if (iconBuffer.subarray(0, 4).toString('hex') !== '89504e47') {
  console.error('FAIL assets/icon.png.b64 does not decode to a PNG');
  process.exit(1);
}
console.log('ok  assets/icon.png.b64 decodes to PNG');
