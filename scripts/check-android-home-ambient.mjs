import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const home = readFileSync("apps/mobile/src/screens/HomeScreen.tsx", "utf8");
const ast = ts.createSourceFile("HomeScreen.tsx", home, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const compile = (source, jsx = false) => ts.transpileModule(source, {
  compilerOptions: { jsx: jsx ? ts.JsxEmit.React : undefined, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const preview = { exports: {} };
vm.runInNewContext(compile(readFileSync("apps/mobile/src/utils/homeOutfitSummary.ts", "utf8")), {
  exports: preview.exports, require: () => ({}),
});
const find = (name) => ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name).getText(ast);
const render = (name) => compile(find(name) + "\n" + name + "(input);", true);
const densityHelpers = {};
vm.runInNewContext(compile(readFileSync("apps/mobile/src/theme/homeViewport.ts", "utf8")), { exports: densityHelpers });
const daily = {};
vm.runInNewContext(compile(readFileSync("apps/mobile/src/utils/iosDailyForecast.ts", "utf8")), { exports: daily });
const minMax = weather => vm.runInNewContext(render("getTodayMinMax"), { input: weather, ...daily });
assert.equal(minMax({daily: [{minTempC: 0, maxTempC: 1, available: {minTemp: false}}]}), null);
assert.equal(minMax({hourly: [{tempC: NaN}, {tempC: 0, available: {temp: false}}]}), null);
assert.equal(minMax({hourly: [{tempC: 0}, {tempC: 7}, {tempC: NaN}]}).minTempC, 0);
const hero = render("HomeDecisionHero");
const outfit = render("HomeOutfitPreviewCard");
const nodes = value => value && typeof value === "object"
  ? [value, ...(value.children ?? []).flat(Infinity).flatMap(nodes)] : [];
const copy = value => (value && typeof value === "object" ? value.children.flat(Infinity).map(copy).join("") : value === false ? "" : value ?? "");
const has = (node, id) => nodes(node).find(n => n.props?.testID === id);
const flatStyle = style => Object.assign({}, ...(Array.isArray(style) ? style.flat(Infinity) : [style]).filter(Boolean));
const expr = home.match(/const androidMascotSize = ([\s\S]*?)\s*;/)[1];
const layouts = [288, 319, 320, 360, 390, 430, 600];
const scales = [1, 1.3, 1.31, 2];
let count = 0;
for (const width of layouts) for (const fontScale of scales) for (const mode of ["light", "dark"]) {
  const layout = { width, isShort: width < 390, screenHorizontalPadding: 20, homePanelPadding: 12 };
  const size = vm.runInNewContext(expr, { androidHome: true, fontScale, layout });
  const density = densityHelpers.resolveHomeCardDensity(layout.isShort ? 580 : 810, width, fontScale);
  const common = {
    React: { use: () => ({ language: "ko" }), Fragment: "Fragment",
      createElement: (type, props, ...children) => ({ type, props, children }) },
    Platform: { OS: "android" }, LocalizationContext: {}, useContext: () => ({ language: "ko" }), useState: value => [value, () => {}], useRef: () => ({ current: null }),
    useResponsiveLayout: () => layout, useWindowDimensions: () => ({ fontScale }),
    translateText: x => x, useAmbientEntrance: () => null, isHomeTightLayout: x => x.isShort,
    ambientWeatherIcon: () => ({ source: "condition-icon" }), formatTemperature: v => `${v}°`,
    getConditionLabel: x => x, getHeroTemperatureRange: () => "최고 9° · 최저 −2°",
    styles: { iosWeatherMain: { flexDirection: "row" }, iosWeatherCopy: { flex: 1 } },
    View: "View", Text: "Text", RawText: "RawText", Image: "Image", ambientUiIcons: { expand: "expand" }, HomeValueTransition: "Transition",
    FeedbackPressable: "Button", OutfitMotionImage: "OutfitImage", OutfitPrecipitationRow: "Forecast",
    buildOutfitPreview: preview.exports.buildOutfitPreview, getDisplayLocationName: x => x,
    getOutfitImageSource: x => x,
  };
  const theme = { name: mode };
  const mascot = size ? { type: "Mascot", props: { size }, children: [] } : null;
  const h = vm.runInNewContext(hero, { ...common, input: {
    density, mascotSize: size, theme, current: { tempC: 5, feelsLikeC: 2, condition: "비", rainProbabilityPct: 80 },
    onOpenForecast() {}, mascot, isNight: false, todayMinMax: {}, currentLocationName: "서울",
  } });
  const reading = has(h, "home-weather-main");
  const summary = has(h, "home-weather-summary");
  const slot = has(h, "home-android-weather-character-slot");
  assert.equal(Boolean(slot), width >= 320 && fontScale <= 1.3);
  const temp=has(h, "home-current-temperature");
  assert.equal(temp.props.maxFontSizeMultiplier,1.3);
  const {fontSize,lineHeight}=flatStyle(temp.props.style);
  assert.ok(fontSize > 0 && lineHeight > fontSize && fontSize <= density.heroTemperature);
  assert.equal(copy(has(h,"home-feels-like")),"체감 2° · 강수 80%");
  assert.match(reading.props.accessibilityLabel, /강수 80%/);
  const absent = vm.runInNewContext(hero, { ...common, input: {
    density, mascotSize: size, theme, mascot, currentLocationName: "서울", weatherStatus: "최근 정보",
    current: { tempC: 0, tempAvailable: false, feelsLikeC: NaN, condition: "clear",
      atmosphere: { conditionAvailable: false }, rainProbabilityPct: 0, rainProbabilityAvailable: false },
    feelsLikeAvailable: false,
  } });
  assert.equal(copy(has(absent, "home-current-temperature")), "—");
  assert.equal(copy(has(absent, "home-feels-like")), "체감 정보 없음 · 최근 정보");
  const unavailable = has(absent, "home-weather-main").props.accessibilityLabel;
  assert.match(unavailable, /온도 정보 없음.*unknown.*체감 정보 없음.*최근 정보.*강수 확률 확인 중/);
  assert.doesNotMatch(unavailable, /0°|0%|NaN|undefined/);
  assert.match(copy(summary), /비.*최고 9°/);
  assert.equal(nodes(h).filter(n => n.props?.source === "condition-icon").length, 1);
  if (slot) {
    assert.ok(reading.children.indexOf(summary) < reading.children.indexOf(slot));
    assert.equal(slot.props.pointerEvents, "none");
    assert.equal(slot.props.importantForAccessibility, "no-hide-descendants");
    // The sky scene grows on ordinary phones. Reserve enough space for
    // the scaled number and let the multi-line text below it wrap.
    const copyWidth = width - 40 - 8 - size;
    assert.ok(copyWidth >= 145 && copyWidth >= fontSize * 2);
    assert.ok(size <= 176 && size >= 80);
    if (width >= 390 && fontScale === 1) assert.ok(size >= 150);
  }
  for (const precipitation of ["오늘 12:00 무렵 비 예보", "오늘 12:00 무렵 얼음·혼합 강수 예보", undefined]) {
    const summary = ["겉옷을 챙겨요", "얼음·혼합 강수에 조심해요", precipitation].filter(Boolean).join(" · ");
    let navigated = false;
    const card = vm.runInNewContext(outfit, { ...common, input: {
      density, viewportSpacing: {}, theme, summary, forecastStatus: "오늘 예보 일부 미확인",
      outfit: { decisionText: summary, items: { top: { id: "shirt", imageUrl: "shirt" }, outer: { id: "outer", imageUrl: "outer" }, shoes: { id: "shoes", imageUrl: "shoes" } } },
      locationName: "서울", weatherBasis: "현재 위치", onPress: () => { navigated = true; },
    } });
    const advice = has(card, "home-android-outfit-advice");
    assert.equal(copy(advice), "얼음·혼합 강수에 조심해요\n겉옷을 챙겨요");
    assert.equal(advice.props.numberOfLines, undefined);
    assert.equal(has(card, "home-android-outfit-precipitation").props.forecast, precipitation);
    assert.ok(!precipitation || card.props.accessibilityLabel.includes(precipitation));
    assert.ok(!precipitation || !copy(advice).includes(precipitation));
    assert.deepEqual(nodes(card).filter(n => n.type === "OutfitImage").map(n => n.props.source), ["outer", "shoes"]);
    assert.equal(flatStyle(has(card,"home-outfit-layout").props.style).flexDirection, density.stackOutfit ? "column" : "row");
    assert.equal(typeof advice.props.onTextLayout, "undefined", "Measurement waits until the first real copy width");
    assert.ok(nodes(card).filter(n => n.type === "OutfitImage").every(n => flatStyle(n.props.style).height <= 82));
    card.props.onPress();
    assert.ok(navigated);
    count++;
  }
}
assert.match(home, /androidHome \? currentWeather : state\.outfitContext\?\.weather/);
assert.match(home, /<HomeAmbientPortal enabled=\{nativeHome\}[^>]*scrolling: ambientScrolling/);
assert.match(home, /reducedMotion=\{reducedMotion\}/);
assert.match(home, /scrolling=\{ambientScrolling\}/);
assert.ok(home.indexOf("<HomeOutfitPreviewCard") < home.indexOf('testID="home-plan-card"'));
console.log(`Android Home JSX: ${count} compact/accessibility, both themes, forecast/mascot/action cases passed. Native layout not measured.`);
