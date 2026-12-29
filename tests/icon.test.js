'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { decodeIconBuffer, loadIconImage } = require('../src/icon');

const assetsDir = path.join(__dirname, '..', 'assets');

test('icon.png.b64 decodes to a PNG', () => {
  const buffer = decodeIconBuffer(fs.readFileSync(path.join(assetsDir, 'icon.png.b64'), 'utf8'));
  assert.deepEqual([...buffer.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(buffer.length > 1000);
});

test('loadIconImage falls back to base64 when icon.png is absent', () => {
  const calls = [];
  const fakeNativeImage = {
    createFromPath: (p) => { calls.push(['path', p]); return { isEmpty: () => true }; },
    createFromBuffer: (b) => { calls.push(['buffer', b.length]); return { isEmpty: () => false, buffer: b }; },
  };
  const image = loadIconImage(fakeNativeImage, assetsDir);
  assert.equal(image.isEmpty(), false);
  assert.equal(calls[calls.length - 1][0], 'buffer');
});
