import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const flatten = s => Object.assign({}, ...[s].flat(Infinity).filter(Boolean));
const createElement = (type, props, ...children) => ({ type, props: { ...props, children: children.flat() } });
let ambient = false;
let paneWidth = 440, fontScale = 1;
const mocks = {
  react: { createElement },
  '../localization/react-native': { Image: 'Image', RawText: 'RawText', Text: 'Text', View: 'View', StyleSheet: { create: s => s }, useWindowDimensions: () => ({ width: 440, height: 956, fontScale }) },
  '../theme/responsiveLayout': { useResponsiveLayout: () => ({
    width: paneWidth, contentMaxWidth: 640, screenHorizontalPadding: paneWidth < 380 ? 16 : paneWidth >= 430 ? 28 : 20,
  }) },
  './AmbientReadingSurface': { useAmbientReadingSurface: () => ambient },
  './FeedbackPressable': { FeedbackPressable: 'Pressable' },
  './OutfitMotion': {OutfitMotionImage:'Image'},
  './AmbientReveal': { AmbientReveal: 'View' },
  '../assets': { getOutfitImageSource: () => null },
  '../theme/AppThemeContext': { useAppTheme: () => ({}) },
  '../theme/pageStyles': { pageStyles: { unboxed: { backgroundColor: 'transparent', borderWidth: 0 } } },
  '../theme/tokens': { semanticColor:()=> '#ccc', radius: { md: 18 }, spacing: { xs: 6, sm: 10, md: 14 } },
};
const exports = {};
vm.runInNewContext(ts.transpileModule(readFileSync('apps/mobile/src/components/OutfitGrid.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
}).outputText, { exports, require: name => { assert.ok(name in mocks, name); return mocks[name]; } });
const outfit = { items: { bottom: { name: '슬림 슬랙스' } } };
const tree = exports.OutfitGrid({ outfit, dense: true });
const card = tree.props.children[0];
const style = flatten(card.props.style);
// Native capture: card [66,767][530,1108], name [66,1067][530,1107].
// Android FeedbackPressable clips to its rounded outline; the name reaches x=0,
// 1px above its bottom, inside the corner cutout whenever the radius is nonzero.
console.log(`Unboxed outfit card clipping radius: ${style.borderRadius ?? 0}dp`);
assert.equal(style.borderRadius ?? 0, 0, 'Rounded parent clips the left/bottom of clothing names');
for (const readingSurface of [false, true]) {
  ambient = readingSurface;
for (const options of [{}, { dense: true }, { compact: true }, { singleRow: true }, { onePage: true }, { mainVisual: true, dense: true }]) {
  const cell = exports.OutfitGrid({ outfit, ...options }).props.children[0];
  const name = cell.props.children.find(n => n?.type === 'Text' && n.props.children[0] === '슬림 슬랙스');
  assert.ok(name, 'Clothing name is rendered');
  assert.equal(flatten(cell.props.style).borderRadius ?? 0, 0, 'Rounded parent clips clothing names');
  assert.equal(name.props.numberOfLines, undefined, 'Long clothing names must wrap');
}
}
console.log('PASS: clothing names have no rounded clipping or one-line truncation');

// Keep the window fixed while changing the usable pane, as in a split view.
const items = Object.fromEntries(['outer', 'top', 'bottom', 'shoes', 'accessory'].map(slot =>
  [slot, { name: '에스프레소 코듀로이 팬츠', source: 'photo' }]));
for (const [width, scale, stacked, inline] of [
  [440, 1, false, false], [375, 1, false, false], [440, 1.3, true, true],
  [324.5, 1, true, true], [181, 1, true, true], [181, 1.3, true, false],
]) {
  paneWidth = width;
  fontScale = scale;
  const grid = exports.OutfitGrid({ outfit: { items }, mainVisual: true, compact: width === 181 });
  assert.equal(flatten(grid.props.style).flexDirection, stacked ? 'column' : 'row');
  const [outer, top, bottom, extras] = grid.props.children;
  for (const cell of [outer, top, bottom]) {
    const [well, copy, name] = cell.props.children;
    assert.equal(flatten(cell.props.style).flexDirection === 'row', inline);
    const image = flatten(well.props.style);
    if (stacked) {
      assert.equal(image.width, image.height);
      assert.ok(image.height <= 54, 'Narrow stacks should use thumbnails');
    } else {
      assert.ok(image.height >= 116 && image.height <= 156);
      assert.ok(flatten(cell.props.style).gap >= 6);
    }
    const label = inline ? copy.props.children[1] : name;
    assert.equal(label.type, 'RawText');
    assert.equal(label.props.numberOfLines, undefined);
  }
  assert.equal(extras.props.children.length, 2);
  if (width < 360) assert.equal(flatten(extras.props.style).flexDirection, 'column');
}
console.log('PASS: outfit columns and thumbnail labels respect split panes and enlarged text.');
