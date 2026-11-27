import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('the pinned header reads title first, then the chevron, then the count', async () => {
  const source = await read('src/client.template.js');
  const title = source.indexOf("className: 'isl-pinnedTitle'");
  const chevron = source.indexOf("className: 'isl-pinnedChevron'");
  const count = source.indexOf("className: 'isl-pinnedCount'");
  assert.notEqual(title, -1);
  assert.notEqual(chevron, -1);
  assert.notEqual(count, -1);
  // The title is the first child, so its text starts at the row's left edge;
  // the disclosure chevron follows the label instead of leading it.
  assert.ok(title < chevron, 'title precedes chevron');
  assert.ok(chevron < count, 'chevron precedes the right-aligned count');
});
