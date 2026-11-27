import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

/** Body of one top-level `function name(...)` in the template. */
function body(source, name) {
  const at = source.search(new RegExp(`function ${name}\\(`, 'u'));
  assert.notEqual(at, -1, `${name} is defined`);
  // Skip the parameter list: a destructured default (`{ size = 14 }`) opens a
  // brace that is not the function body.
  let index = source.indexOf('(', at);
  let params = 0;
  for (; index < source.length; index += 1) {
    if (source[index] === '(') params += 1;
    else if (source[index] === ')') {
      params -= 1;
      if (params === 0) break;
    }
  }
  const open = source.indexOf('{', index);
  let depth = 0;
  for (index = open; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    else if (source[index] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(open, index + 1);
    }
  }
  throw new Error(`${name} is unterminated`);
}

test('the skin draws from the product icon set, not its own copy of it', async () => {
  const source = await read('src/client.template.js');

  // The set is a platform seed word, so a factory may require it like React.
  assert.match(
    source,
    /const \{[\s\S]*?\} = require\('@deepseek-ai\/dsh-client-ui-primitives'\);/u,
    'the client requires the primitives module',
  );
  for (const name of [
    'IconCheckOutlineRegular',
    'IconChevronDownOutlineRegular',
    'IconClockOutlineRegular',
    'IconCordisPluginOutlineRegular',
    'IconDataOutlineRegular',
    'IconDownloadOutlineRegular',
    'IconLayersOutlineMedium',
    'IconPanelLeftOutlineRegular',
    'IconPinFillRegular',
    'IconPluginPinwheelOutlineRegular',
    'IconPlusOutlineRegular',
    'IconRefreshOutlineRegular',
    'IconSettingsOutlineRegular',
    'IconWarningTriangleOutlineRegular',
  ]) {
    assert.match(source, new RegExp(`\\b${name}\\b`, 'u'), `${name} is used`);
  }
});

test('every glyph the set carries renders a native icon component', async () => {
  const source = await read('src/client.template.js');
  const expected = {
    PanelGlyph: 'IconPanelLeftOutlineRegular',
    RightPanelGlyph: 'IconPanelLeftOutlineRegular',
    ModelGlyph: 'IconDataOutlineRegular',
    CheckGlyph: 'IconCheckOutlineRegular',
    ChevronGlyph: 'IconChevronDownOutlineRegular',
    ResetGlyph: 'IconRefreshOutlineRegular',
    DownloadGlyph: 'IconDownloadOutlineRegular',
    RestartGlyph: 'IconRefreshOutlineRegular',
    ClockGlyph: 'IconClockOutlineRegular',
    PluginsGlyph: 'IconPluginPinwheelOutlineRegular',
    PlugGlyph: 'IconCordisPluginOutlineRegular',
    PlusGlyph: 'IconPlusOutlineRegular',
    GearGlyph: 'IconSettingsOutlineRegular',
    PinGlyph: 'IconPinFillRegular',
    WarningGlyph: 'IconWarningTriangleOutlineRegular',
    IslandsSectionIcon: 'IconLayersOutlineMedium',
  };
  for (const [glyph, icon] of Object.entries(expected)) {
    const block = body(source, glyph);
    assert.match(block, new RegExp(`h\\(${icon},`, 'u'), `${glyph} renders ${icon}`);
    assert.doesNotMatch(block, /'svg'/u, `${glyph} no longer draws its own svg`);
  }
});

test('only artwork the set does not carry stays local', async () => {
  const source = await read('src/client.template.js');

  // The three exceptions, each for a documented reason.
  for (const [glyph, why] of [
    ['HouseGlyph', /house/u],
    ['LocateGlyph', /crosshair/u],
    ['IslandsLogo', /brand/u],
  ]) {
    const block = body(source, glyph);
    assert.match(block, /h\(\s*'svg',/u, `${glyph} is still local artwork`);
    assert.match(source, why, `${glyph}'s exception is documented`);
  }

  // The fifth site is the workspace icon picker: a user-chosen Lucide glyph
  // cannot come from the product set, so it draws one dynamic svg from the
  // skin's own palette (static build-time path data).
  const block = body(source, 'LucideGlyph');
  assert.match(block, /h\('svg',/u);
  assert.match(block, /dangerouslySetInnerHTML/u);

  // Nothing else may hand-draw a glyph: five inline svg sites remain — the
  // update ring, these three, and the Lucide workspace glyph.
  const inline = [...source.matchAll(/h\(\s*'svg',|^\s*'svg',$/gmu)];
  assert.equal(inline.length, 5, `expected 5 inline svg sites, found ${inline.length}`);
});

test('the right-hand toggle mirrors the one panel glyph', async () => {
  const css = await read('src/30-conversation.css');
  const rule = css.slice(css.indexOf('.isl-rightToggle svg {'), css.indexOf('}', css.indexOf('.isl-rightToggle svg {')));
  assert.match(rule, /transform: scaleX\(-1\);/u);
});

test('the footer handle references the sprite symbol instead of drawing a path', async () => {
  const footer = await read('src/host/footer.js');
  assert.match(footer, /href="#dsw-icon-chevron-up-outline-regular"/u);
  assert.doesNotMatch(footer, /<path d="M2 6\.5 5 3\.5l3 3"/u);
});
