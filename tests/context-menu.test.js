'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildContextMenuTemplate } = require('../src/context-menu');

const labels = (items) => items.map((i) => i.label || i.type);

test('editable field gets cut/copy/paste/select-all honoring edit flags', () => {
  const items = buildContextMenuTemplate({
    isEditable: true,
    editFlags: { canCut: true, canCopy: true, canPaste: true, canSelectAll: true },
  });
  assert.deepEqual(labels(items), ['剪切', '复制', '粘贴', 'separator', '全选']);
  assert.deepEqual(items.filter((i) => i.role).map((i) => i.role),
    ['cut', 'copy', 'paste', 'selectAll']);
  assert.ok(items.every((i) => i.enabled !== false));

  const restricted = buildContextMenuTemplate({
    isEditable: true,
    editFlags: { canCut: false, canCopy: false, canPaste: true, canSelectAll: true },
  });
  assert.equal(restricted[0].enabled, false); // 剪切
  assert.equal(restricted[1].enabled, false); // 复制
  assert.equal(restricted[2].enabled, true); // 粘贴 still available
});

test('selected text gets copy; empty selection gets no menu', () => {
  const items = buildContextMenuTemplate({ selectionText: 'hello', editFlags: { canCopy: true } });
  assert.deepEqual(labels(items), ['复制']);
  assert.equal(items[0].role, 'copy');
  assert.deepEqual(buildContextMenuTemplate({ selectionText: '   ' }), []);
  assert.deepEqual(buildContextMenuTemplate({}), []);
  assert.deepEqual(buildContextMenuTemplate(null), []);
});

test('link gets open-external and copy-link wired to handlers', () => {
  const calls = [];
  const items = buildContextMenuTemplate(
    { linkURL: 'https://example.com/page' },
    { openExternal: (u) => calls.push(['open', u]), copyText: (t) => calls.push(['copy', t]) },
  );
  assert.deepEqual(labels(items), ['在系统浏览器打开链接', '复制链接']);
  items[0].click();
  items[1].click();
  assert.deepEqual(calls, [
    ['open', 'https://example.com/page'],
    ['copy', 'https://example.com/page'],
  ]);
  // Non-http links are not offered.
  assert.deepEqual(buildContextMenuTemplate({ linkURL: 'javascript:alert(1)' }), []);
});

test('image gets copy/save/copy-address wired to handlers', () => {
  const calls = [];
  const items = buildContextMenuTemplate(
    { mediaType: 'image', srcURL: 'https://example.com/a.png', x: 12, y: 34 },
    {
      copyImage: (x, y) => calls.push(['copyImage', x, y]),
      saveImage: (u) => calls.push(['save', u]),
      copyText: (t) => calls.push(['copy', t]),
    },
  );
  assert.deepEqual(labels(items), ['复制图片', '保存图片', '复制图片地址']);
  items.forEach((i) => i.click());
  assert.deepEqual(calls, [
    ['copyImage', 12, 34],
    ['save', 'https://example.com/a.png'],
    ['copy', 'https://example.com/a.png'],
  ]);
});

test('editable link field combines edit and link actions with one separator', () => {
  const items = buildContextMenuTemplate({
    isEditable: true,
    editFlags: { canCut: true, canCopy: true, canPaste: true, canSelectAll: true },
    linkURL: 'https://example.com/',
  }, { openExternal() {}, copyText() {} });
  assert.deepEqual(labels(items),
    ['剪切', '复制', '粘贴', 'separator', '全选', 'separator', '在系统浏览器打开链接', '复制链接']);
});
