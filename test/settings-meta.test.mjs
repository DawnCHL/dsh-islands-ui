import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('the settings meta row shows the built package version', async () => {
  const manifest = JSON.parse(await read('package.json'));
  const source = await read('src/client.template.js');
  const client = await read('client.js');

  assert.match(source, /\/\*__PLUGIN_VERSION__\*\//u);
  assert.match(source, /copy\.pluginVersion/u);
  assert.match(source, /PLUGIN_VERSION/u);
  // The built artifact carries the version read from package.json, so the
  // settings row reports the actually installed package rather than a
  // hand-maintained duplicate.
  assert.ok(
    client.includes(`const PLUGIN_VERSION = ${JSON.stringify(manifest.version)};`),
    `client.js should carry package version ${manifest.version}`,
  );
});
