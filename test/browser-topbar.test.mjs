import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { SURFACE_ATTR, isBrowserSurface, markSurface } from '../src/host/runtime.js';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('the browser surface needs both halves of the desktop identity to be absent', () => {
  const bridge = { protocolVersion: 1 };
  const cases = [
    [{ protocol: 'http:', bridge: undefined }, true],
    [{ protocol: 'https:', bridge: undefined }, true],
    [{ protocol: 'http:', bridge: null }, true],
    // The shell serves this UI from its own protocol and hands the page a
    // bridge; either mark alone is enough to keep a page on the desktop side.
    [{ protocol: 'dsh-app:', bridge: undefined }, false],
    [{ protocol: 'dsh-app:', bridge }, false],
    [{ protocol: 'http:', bridge }, false],
    [{ protocol: 'file:', bridge: undefined }, false],
  ];
  for (const [input, expected] of cases) {
    assert.equal(isBrowserSurface(input), expected, JSON.stringify(input));
  }
});

test('markSurface writes the mark on <html> only for a browser', () => {
  const make = (protocol, bridge) => {
    const attrs = new Map();
    const root = {
      setAttribute: (name, value) => attrs.set(name, value),
      removeAttribute: (name) => attrs.delete(name),
    };
    return { attrs, win: { location: { protocol }, dshDesktop: bridge, document: { documentElement: root } } };
  };

  const browser = make('http:', undefined);
  assert.equal(markSurface(browser.win), true);
  assert.equal(browser.attrs.get(SURFACE_ATTR), '');

  const shell = make('dsh-app:', { protocolVersion: 1 });
  shell.attrs.set(SURFACE_ATTR, 'stale');
  assert.equal(markSurface(shell.win), false);
  assert.equal(shell.attrs.has(SURFACE_ATTR), false, 'a shell clears the browser mark');

  const bare = make('http:', undefined);
  bare.win.document = {};
  assert.equal(markSurface(bare.win), false, 'a document without a root element is not marked');
  assert.equal(markSurface(null), false, 'no window at all');
});

/** Comments never reach the cascade; keep the scans below on real rules. */
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//gu, '');

/** One rule lookup: selector fragment, then its declaration block. */
function ruleBlock(css, selector) {
  const pattern = new RegExp(`${selector} \\{([\\s\\S]*?)\\}`, 'u');
  const match = stripComments(css).match(pattern);
  return match === null ? null : match[1];
}

test('the browser top bar borrows the island grid and keeps both shell leads', async () => {
  const css = await read('src/15-topbar.css');

  // The browser's lead is the rail column plus the workspace island's own row
  // inset, so the toggle lands over the island's first row. The assertion stops
  // at the two tokens the geometry is built from: the inset may become a token,
  // or the declaration may be reformatted, without turning this test red.
  const browserLead = ruleBlock(css, "html\\[data-islands-web\\] body\\[data-islands-ui\\] \\.isl-topbar");
  assert.ok(browserLead !== null, 'the browser lead rule exists');
  assert.match(browserLead, /padding-left: calc\(/u, 'the browser lead is computed');
  assert.match(browserLead, /var\(--isl-gap\)/u, 'the browser lead starts at the canvas gutter');
  assert.match(browserLead, /var\(--isl-rail-width\)/u, 'the browser lead clears the rail');

  // The macOS rules are the ones they always were, now explicitly excluded on
  // the browser surface so the two branches can never both apply.
  const darwinBar = ruleBlock(css, "html\\[data-platform='darwin'\\]:not\\(\\[data-islands-web\\]\\) body\\[data-islands-ui\\] \\.isl-topbar");
  assert.ok(darwinBar !== null, 'the macOS lead is mutually exclusive with the browser lead');
  assert.match(darwinBar, /padding-left: 88px;/u, 'the macOS lead still clears the traffic lights');

  const darwinLead = ruleBlock(css, "html\\[data-platform='darwin'\\]:not\\(\\[data-islands-web\\]\\) body\\[data-islands-ui\\] \\.isl-topbarLead");
  assert.ok(darwinLead !== null, 'the traffic-light strip is mutually exclusive with the browser lead');
  assert.match(darwinLead, /width: 88px;/u, 'the traffic-light strip is unchanged');

  assert.match(css, /body\[data-islands-ui\] \.isl-topbar \{[^}]*padding: 10px 10px 0 8px;/u, 'the shared base lead is unchanged');
});

test('nothing but the top bar keys a layout on the browser mark', async () => {
  const files = (await readdir(new URL('../src/', import.meta.url)))
    .filter((name) => name.endsWith('.css'))
    .sort();
  const positives = [];
  const guards = [];
  for (const file of files) {
    const css = stripComments(await read(`src/${file}`));
    for (const _ of css.matchAll(/html\[data-islands-web\]/gu)) positives.push(file);
    for (const _ of css.matchAll(/:not\(\[data-islands-web\]\)/gu)) guards.push(file);
  }

  // One positive rule: the browser layout lives in the top bar and nowhere
  // else. A second one would mean a browser branch leaked into another sheet.
  assert.deepEqual(positives, ['15-topbar.css']);
  // Guards are the only other legal use, and they exist to keep the macOS lead
  // from ever stacking with the browser one.
  assert.ok(guards.length >= 2, 'both macOS rules are excluded on the browser surface');
  assert.ok(guards.every((file) => file === '15-topbar.css'), 'guards stay in the top bar sheet');
});

test('the client marks the surface before the stylesheet lands', async () => {
  const source = await read('src/client.template.js');
  const mark = source.indexOf('markSurface();');
  const style = source.indexOf("document.head.appendChild(tag);");
  assert.notEqual(mark, -1, 'the client calls markSurface');
  assert.ok(mark < style, 'the mark is written before the stylesheet is injected');
});

test('the stylesheet gate recognises the browser mark', async () => {
  const gate = await read('scripts/check-css.mjs');
  assert.match(gate, /'data-islands-web',/u, 'the CSS gate allows the skin\'s own mark');
});
