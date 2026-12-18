import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

/** The one rule for a selector that also contains `marker`. */
function rule(css, selector, marker) {
  let from = 0;
  for (;;) {
    const at = css.indexOf(selector, from);
    assert.notEqual(at, -1, `${selector} rule containing ${marker}`);
    const open = css.indexOf('{', at);
    const close = css.indexOf('}', open);
    const block = css.slice(at, close + 1);
    if (block.includes(marker)) return block;
    from = close + 1;
  }
}

test('the ds-harness-remote adapter only touches the rail seat or its portal', async () => {
  const css = (await read('src/60-peers.css')).replace(/\/\*[\s\S]*?\*\//gu, '');
  const selectors = [...css.matchAll(/([^{}]+)\{/gu)]
    .map((match) => match[1].trim())
    .filter((selector) => /\.(?:dshRemote|bt-settings-row)/u.test(selector));

  assert.ok(selectors.length > 0);
  for (const selector of selectors) {
    assert.match(selector, /^body\[data-islands-ui\] /u);
    assert.match(selector, /\[data-islands-part~='settings-area'\]/u);
    // The footer's label-form guest has neither an account-row class nor this
    // seat; the peer adapter must not restyle it.
    assert.doesNotMatch(selector, /footer-actions/u);
    assert.doesNotMatch(selector, /\.dshRemoteSidebarEntry\.isWide,/u);
  }
});

test('DS Bot replacement row and the native trigger row are both normalized', async () => {
  const css = await read('src/60-peers.css');
  const row = rule(css, `[data-islands-part~='settings-area'] .bt-settings-row {`, 'flex-direction: column');
  assert.match(row, /flex: none/u);
  assert.match(row, /align-items: center/u);
  assert.match(row, /justify-content: center/u);
  assert.match(row, /gap: 2px/u);
  assert.match(row, /width: auto/u);
  assert.match(row, /height: auto/u);
  assert.match(row, /min-width: 0/u);
  assert.match(row, /margin: 4px 0 2px/u);

  const portal = rule(
    css,
    `:is([data-islands-part~='settings-trigger-row'], .bt-settings-row) > span:has(`,
    'flex-direction: column',
  );
  assert.match(portal, /\.dshRemoteAccountEntry,/u);
  assert.match(portal, /\.dshRemoteSidebarEntry\.isAccountRow/u);
  assert.match(portal, /width: 36px/u);
  assert.match(portal, /min-width: 0/u);
});

test('the compact account entry becomes a centred 36px rail tile', async () => {
  const css = await read('src/60-peers.css');
  const host = rule(
    css,
    `:is([data-islands-part~='settings-trigger-row'], .bt-settings-row) > span:has(> :is(.dshRemoteAccountEntry, .dshRemoteSidebarEntry.isAccountRow))`,
    'flex-direction: column',
  );
  assert.match(host, /flex: none/u);
  assert.match(host, /align-self: center/u);
  assert.match(host, /width: 36px/u);
  assert.match(host, /min-width: 0/u);
  assert.match(host, /max-width: 36px/u);

  const entry = rule(css, `.dshRemoteAccountEntry {`, 'height: 36px');
  assert.match(entry, /display: flex/u);
  assert.match(entry, /justify-content: center/u);

  const button = rule(css, `.dshRemoteAccountEntry .dshRemoteAccountEntryButton {`, 'border-radius');
  assert.match(button, /width: 36px/u);
  assert.match(button, /min-width: 0/u);
  assert.match(button, /height: 36px/u);
  assert.match(button, /padding: 0/u);
  assert.match(button, /border-radius: var\(--isl-radius-md\)/u);
});

test('an active remote rail entry stacks its exit without losing its text', async () => {
  const css = await read('src/60-peers.css');
  const entry = rule(css, '.dshRemoteSidebarEntry.isAccountRow {', 'flex-direction: column');
  assert.match(entry, /flex: none/u);
  assert.match(entry, /align-items: center/u);
  assert.match(entry, /width: 36px/u);
  assert.match(entry, /min-width: 0/u);
  assert.match(entry, /height: auto/u);
  assert.match(entry, /margin: 0/u);

  const icon = rule(css, `.dshRemoteSidebarEntry.isAccountRow .dshRemoteModeButton {`, 'height: 36px');
  assert.match(icon, /flex: none/u);
  assert.match(icon, /justify-content: center/u);
  assert.match(icon, /width: 36px/u);
  assert.match(icon, /padding: 0/u);
  assert.match(icon, /gap: 0/u);

  // A visual label becomes an accessibility-only label; an update suffix
  // must not escape the tile either.
  const label = rule(css, `:is(.dshRemoteSidebarLabel, .dshRemoteUpdateSuffix) {`, 'clip');
  assert.match(label, /position: absolute/u);
  assert.match(label, /width: 1px/u);
  assert.match(label, /height: 1px/u);
  assert.match(label, /overflow: hidden/u);
  assert.doesNotMatch(label, /display: none/u);

  const exit = rule(css, `.dshRemoteExitLink {`, 'min-height: 24px');
  assert.match(exit, /flex: none/u);
  assert.match(exit, /width: 36px/u);
  assert.match(exit, /min-width: 0/u);
  assert.match(exit, /overflow-wrap: anywhere/u);
  assert.doesNotMatch(exit, /display: none/u);
  assert.doesNotMatch(exit, /visibility: hidden/u);
});
