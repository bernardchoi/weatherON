import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const responsiveSource = readFileSync("apps/mobile/src/theme/responsiveLayout.ts", "utf8");
const responsiveModule = { exports: {} };
const responsiveCode = ts.transpileModule(responsiveSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function("module", "exports", "require", responsiveCode)(responsiveModule, responsiveModule.exports, (name) => {
  if (name === "react") return { createContext: () => ({}), useContext: () => null, useMemo: (factory) => factory() };
  if (name.endsWith("localization/react-native")) return { useWindowDimensions: () => ({ width: 0, height: 0 }) };
  throw new Error(name);
});

const { resolveNavigationContainerLayout, resolveResponsiveLayout, sideNavigationRailWidth } = responsiveModule.exports;
for (const [width, height] of [[320, 568], [375, 667], [390, 844], [430, 932], [600, 850], [760, 520]]) {
  const layout = resolveResponsiveLayout(width, height);
  assert.equal(layout.width, width);
  assert.equal(layout.height, height);
  assert.ok(layout.contentMaxWidth > 0);
  assert.ok(layout.screenHorizontalPadding > 0);
}
assert.equal(resolveResponsiveLayout(375, 667).useSideNavigation, false);
assert.equal(resolveResponsiveLayout(600, 850).useSideNavigation, true);
assert.equal(resolveResponsiveLayout(760, 520).useSideNavigation, true);
assert.equal(resolveResponsiveLayout(430, 932).useSideNavigation, false);
assert.equal(resolveResponsiveLayout(-10, -20).width, 0);
assert.equal(resolveResponsiveLayout(-10, -20).height, 0);

const narrowContainer = resolveNavigationContainerLayout(600, 850, 0, 0);
assert.equal(narrowContainer.useSideNavigation, false);
assert.equal(narrowContainer.contentWidth, 600);
const wideContainer = resolveNavigationContainerLayout(600 + sideNavigationRailWidth, 850, 0, 0);
assert.equal(wideContainer.useSideNavigation, true);
assert.equal(wideContainer.contentWidth, 600);
assert.equal(resolveNavigationContainerLayout(600 + sideNavigationRailWidth, 479, 0, 0).useSideNavigation, false);
assert.equal(resolveNavigationContainerLayout(600 + sideNavigationRailWidth - 1, 850, 0, 0).useSideNavigation, false);
assert.equal(resolveNavigationContainerLayout(760, 520, 20, 0).contentWidth, 648);

const adaptiveModule = { exports: {} };
new Function("module", "exports", ts.transpileModule(
  readFileSync("apps/mobile/src/theme/adaptiveColumns.ts", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText)(adaptiveModule, adaptiveModule.exports);
const { fitAdaptiveColumns } = adaptiveModule.exports;
const gap = 6;
const weatherMinimum = { base: 18, text: 76 };
const careMinimum = { base: 20, text: 82 };

for (const [width, height] of [
  [320, 568], [360, 740], [375, 667], [375, 812], [379, 812],
  [380, 812], [390, 844], [429, 932], [430, 932], [440, 956],
  [600, 850], [744, 950],
]) {
  const layout = resolveResponsiveLayout(width, height);
  const contentWidth = Math.min(layout.width, layout.contentMaxWidth) - 2 * layout.screenHorizontalPadding;
  assert.equal(fitAdaptiveColumns(contentWidth, 1, weatherMinimum, gap), width === 320 ? 2 : 3);
  assert.equal(fitAdaptiveColumns(contentWidth, 1, careMinimum, gap), width === 320 ? 2 : 3);
  for (const [innerWidth, minimum] of [[contentWidth, weatherMinimum], [contentWidth, careMinimum]]) {
    let previous = 3;
    for (const fontScale of [1, 1.15, 1.35, 1.6, 2, 3.12]) {
      const columns = fitAdaptiveColumns(innerWidth, fontScale, minimum, gap);
      assert.ok(columns <= previous);
      const slotWidth = Math.floor((innerWidth - (columns - 1) * gap) / columns);
      assert.ok(slotWidth * columns + (columns - 1) * gap <= innerWidth);
      if (columns > 1) assert.ok(slotWidth >= Math.floor(minimum.base + minimum.text * fontScale));
      previous = columns;
    }
  }
}
assert.equal(fitAdaptiveColumns(343, 1, weatherMinimum, gap), 3); // Mini, standard text.
assert.equal(fitAdaptiveColumns(343, 1.6, weatherMinimum, gap), 2);
assert.equal(fitAdaptiveColumns(343, 3.12, weatherMinimum, gap), 1);
assert.equal(fitAdaptiveColumns(300, 1, { base: 30, text: 106 }, 12, 2), 2);
assert.equal(fitAdaptiveColumns(300, 2, { base: 30, text: 106 }, 12, 2), 1);
assert.equal(fitAdaptiveColumns(293.99, 1, weatherMinimum, gap), 2);
assert.equal(fitAdaptiveColumns(294, 1, weatherMinimum, gap), 3);
const grid = readFileSync("apps/mobile/src/components/AdaptiveFactGrid.tsx", "utf8");
assert.match(grid, /onLayout=/);
assert.match(grid, /measurement\?\.estimate === estimatedWidth/);
assert.match(grid, /children\(columns === 1\)/);

const appNavigator = readFileSync("apps/mobile/src/navigation/AppNavigator.tsx", "utf8");
assert.match(appNavigator, /useSideNavigation = native && navigationContainer\.useSideNavigation && showPrimaryNavigation/);
assert.match(appNavigator, /const renderPrimaryNavigation = \(navigationRoute: AppRouteId, placement: "bottom" \| "side" = "bottom"\)/);
assert.match(appNavigator, /key=\{Platform\.OS === "android" \? "primary-navigation" : `primary-navigation-\$\{navigationRoute\}`\}/);
assert.match(appNavigator, /renderPrimaryNavigation\(route, useSideNavigation \? "side" : "bottom"\)/);
assert.match(appNavigator, /styles\.rootWithRail/);
assert.match(appNavigator, /key="route-stack"/);
assert.match(appNavigator, /width - insets\.left - insets\.right/);
assert.match(appNavigator, /resolveReservedContentRegion/);
const bottomNav = readFileSync("apps/mobile/src/components/BottomNav.tsx", "utf8");
assert.match(bottomNav, /placement\?: "bottom" \| "side"/);
assert.match(bottomNav, /sideRail && styles\.rail/);
assert.match(bottomNav, /sideRail \? styles\.railIosDockFrame/);
const selectionSheet = readFileSync("apps/mobile/src/components/IosSelectionSheet.tsx", "utf8");
assert.match(selectionSheet, /resolveReservedContentRegion/);
assert.match(selectionSheet, /width: panelWidth/);
assert.match(selectionSheet, /translateX: panelCenterX - width \/ 2/);
assert.match(selectionSheet, /maxWidth: 560/);
assert.match(selectionSheet, /automaticallyAdjustKeyboardInsets/);
const destinationHub = readFileSync("apps/mobile/src/screens/DestinationHubScreen.tsx", "utf8");
assert.match(destinationHub, /useResponsiveLayout/);
assert.match(destinationHub, /<ScrollView horizontal/);
const destinationCare = readFileSync("apps/mobile/src/screens/DestinationCareScreen.tsx", "utf8");
assert.match(destinationCare, /fontScale > 1\.15/);
assert.match(destinationCare, /testID="destination-summary-controls"/);
assert.match(destinationCare, /singleRow=\{!compactControls && fontScale <= 1\.3\}/);
const weatherDetail = readFileSync("apps/mobile/src/screens/WeatherDetailScreen.tsx", "utf8");
assert.match(weatherDetail, /testID="weather-facts"/);
assert.match(weatherDetail, /fitAdaptiveColumns|AdaptiveFactGrid/);
assert.match(weatherDetail, /styles\.factGridCompact/);
const rainTimeline = readFileSync("apps/mobile/src/screens/RainTimelineScreen.tsx", "utf8");
assert.match(appNavigator, /Platform.OS === "ios" \|\| Platform.OS === "android" \? <IosRainForecastScreen/);
const iosRainChart = readFileSync("apps/mobile/src/screens/IosRainForecastChart.tsx", "utf8");
assert.match(iosRainChart, /minimumWidth = Math.max\(Platform.OS === "android" \? 48 : 44, Math.ceil\(44 \* fontScale\)\)/);
assert.match(iosRainChart, /onLayout=.*setPlotWidth/);
assert.match(rainTimeline, /styles\.rainDecisionStripCompact/);
assert.match(rainTimeline, /styles\.togglePanelCompact/);
const appScreen = readFileSync("apps/mobile/src/components/AppScreen.tsx", "utf8");
assert.match(appScreen, /automaticallyAdjustKeyboardInsets/);

console.log("PASS: executed responsive layout thresholds and container-width math; static source assertions cover rail, sheet, keyboard, and large-text wiring. Native rendering remains device QA.");

// Mock-render the two iOS internal-test screens to verify the rendered hierarchy
// and responsive styles without relying on a device-specific screenshot.
const fakeReact = {
  createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
  Fragment: "Fragment", useEffect: () => {}, useState: value => [value, () => {}],
  Children: { map: (children, mapper) => children.flat(Infinity).map(mapper) },
};
let mockPlatform = "ios";
let mockLayout;
let mockScale = 1;
let mockRain = { rows: [], peak: -1, probability: 0, wind: 2 };
const theme = { text: "#123", muted: "#234", subtle: "#345", border: "#456", sky: "#567", gold: "#678", clear: "#789", card: "#fff", cardStrong: "#eee" };
const spacing = { xs: 6, sm: 10, md: 14, lg: 18, xl: 24 };
const fakeNative = {
  Platform: { get OS() { return mockPlatform; } },
  StyleSheet: { create: value => value },
  useWindowDimensions: () => ({ ...mockLayout, fontScale: mockScale }),
  ...Object.fromEntries(["View", "Text", "ScrollView", "Pressable", "Image", "LocalizedView"].map(type => [type, type])),
};
function loadScreen(path) {
  const result = { exports: {} };
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText;
  new Function("module", "exports", "require", compiled)(result, result.exports, name => {
    if (name === "react") return fakeReact;
    if (name.endsWith("localization/react-native")) return fakeNative;
    if (name.endsWith("theme/AppThemeContext")) return { useAppTheme: () => theme };
    if (name.endsWith("theme/responsiveLayout")) return { useResponsiveLayout: () => mockLayout };
    if (name.endsWith("theme/adaptiveColumns")) return adaptiveModule.exports;
    if (name.endsWith("theme/tokens")) return { spacing, radius: {}, cardShadow: () => ({}), semanticColor: () => "#fff" };
    if (name.endsWith("ambientAssets")) return {
      ambientScreenIconOverrides: { umbrella: "umbrella-icon", check: "check-icon" },
      ambientUiIcons: { wardrobeShoes: "shoes-icon", wardrobeOuter: "raincoat-icon" },
    };
    if (name.endsWith("/assets")) return { uiIconAssets: {} };
    if (name.endsWith("utils/umbrellaRainSignals")) return {
      buildUmbrellaRainSignals: () => mockRain.rows, formatUmbrellaRainAmount: () => "",
      getUmbrellaPeakIndex: () => mockRain.peak, getUmbrellaPeakRainProbability: () => mockRain.probability, getUmbrellaPeakWindSpeed: () => mockRain.wind,
    };
    if (name.includes("/components/")) {
      const key = name.split("/").at(-1);
      return key === "ProviderAttribution" ? { AppleWeatherFooter: "AppleWeatherFooter" } : { [key]: key };
    }
    throw new Error(name);
  });
  return result.exports;
}
function expand(node) {
  if (Array.isArray(node)) return node.flatMap(expand);
  if (node == null || node === false || node === true) return [];
  if (typeof node !== "object") return [node];
  if (typeof node.type === "function") return expand(node.type(node.props));
  return [{ ...node, props: { ...node.props, children: expand(node.props.children) } }];
}
function descendants(nodes) {
  return nodes.flatMap(node => typeof node === "object" ? [node, ...descendants(node.props.children)] : [node]);
}
const getText = node => descendants(node.props.children).filter(value => typeof value === "string").join("");
const optionTitle = row => getText(descendants(row.props.children).find(n => n?.type === "Text"));
const optionIcons = row => descendants(row.props.children).filter(n => n?.type === "Image").map(n => n.props.source);
const flatStyle = style => Object.assign({}, ...[style].flat(Infinity).filter(v => v && typeof v === "object"));
const styleScreen = loadScreen("apps/mobile/src/screens/StyleProfileScreen.tsx").StyleProfileScreen;
const umbrellaScreen = loadScreen("apps/mobile/src/screens/UmbrellaScreen.tsx").UmbrellaScreen;
const dummy = () => {};
for (const [width, height, scale] of [[320, 568, 1], [375, 812, 1], [430, 932, 1], [430, 932, 2], [744, 950, 1]]) {
  mockLayout = resolveResponsiveLayout(width, height);
  mockScale = scale;
  const editor = expand(fakeReact.createElement(styleScreen, { onboardingCompleted: true, selectedStyles: ["스트릿"], styleGender: "men", ageBand: "30-40", fitPreference: "relaxed", onGoBack: dummy }))[0];
  assert.equal(editor.type, "AppScreen");
  assert.equal(editor.props.contentPaddingTop, mockLayout.weatherTopPadding);
  assert.equal(editor.props.headerGap, spacing.md);
  assert.equal(editor.props.stackedHeader, scale > 1.3);
  assert.ok(editor.props.footer, "fixed save/cancel still present");
  const firstRun = expand(fakeReact.createElement(styleScreen, { onboardingCompleted: false, selectedStyles: [] }))[0];
  assert.equal(firstRun.props.contentPaddingTop, undefined, "onboarding unaffected");
  for (const [level, title, selected, shelter] of [
    ["none", "우산 불필요", "우산 없이 이동", false],
    ["notice", "소형 우산 선택", "소형 우산", false],
    ["recommended", "3단 우산 추천", "3단 우산", false],
    ["required", "큰 3단 우산 추천", "큰 3단 우산", false],
    ["required", "장우산 또는 우비 필요", "장우산", false],
    ["required", "우비 또는 방수 아우터 우선", "우비/방수 아우터", false],
    ["required", "실내 대기 우선", null, true],
    ["notice", "강수 정보 확인 중", null, false],
  ]) {
    const state = { umbrella: { level, title, reason: "안전 확인", prioritizeShelter: shelter }, weather: { source: "weatherkit" } };
    const nodes = descendants(expand(fakeReact.createElement(umbrellaScreen, { state, umbrellaReviewed: true, onReviewUmbrella: dummy, onGoBack: dummy, onOpenAlertSettings: dummy })));
    const texts = nodes.filter(node => node?.type === "Text").map(getText);
    assert.equal(texts.filter(text => text === title).length, 1, title);
    assert.ok(!texts.includes("불필요"), "no duplicate dry kicker");
    assert.ok(!texts.some(text => text.includes(" · 우산 없이 이동")), "no repeated recommendation/time");
    const alert = nodes.find(node => node?.type === "Pressable" && getText(node) === "알림 기준");
    assert.ok(alert);
    assert.equal(flatStyle(alert.props.style({ pressed: false })).minHeight, 44);
    assert.ok(nodes.some(node => node?.type === "AppleWeatherFooter"));
    const selectedCards = nodes.filter(node => node?.props?.accessibilityState?.selected);
    assert.deepEqual(selectedCards.map(optionTitle), selected ? [selected] : []);
    if (!shelter) {
      const rows = nodes.filter(node => typeof node?.props?.accessibilityState?.selected === "boolean");
      assert.equal(rows.length, 6);
      assert.deepEqual(rows.map(row => optionIcons(row)[0]), [
        "shoes-icon", "umbrella-icon", "umbrella-icon", "umbrella-icon", "umbrella-icon", "raincoat-icon",
      ]);
      for (const row of rows) {
        assert.equal(row.props.accessibilityRole, "text");
        assert.equal(row.props.onPress, undefined);
        assert.equal(optionIcons(row).includes("check-icon"), row.props.accessibilityState.selected);
        assert.equal(getText(row).includes("추천 · "), row.props.accessibilityState.selected);
        const copy = row.props.children.find(child => child?.type === "View");
        assert.equal(flatStyle(copy.props.style).flexDirection, width < 360 || scale > 1.3 ? "column" : "row");
      }
    }
  }
}
mockPlatform = "android";
mockLayout = resolveResponsiveLayout(430, 932);
mockScale = 1;
const androidEditor = expand(fakeReact.createElement(styleScreen, { onboardingCompleted: true, selectedStyles: [] }))[0];
assert.equal(androidEditor.props.headerGap, undefined);
const androidState = { umbrella: { level: "none", title: "우산 불필요" }, weather: { source: "weatherkit" } };
const androidTexts = descendants(expand(fakeReact.createElement(umbrellaScreen, { state: androidState, umbrellaReviewed: true }))).filter(node => node?.type === "Text").map(getText);
assert.ok(androidTexts.includes("불필요"), "Android presentation unchanged");
console.log("PASS: iOS editor and umbrella hierarchy, 5 sizes/font scales, 8 recommendation cases, fixed action/footer, and Android isolation.");

for (const platform of ["ios", "android"]) {
  mockPlatform = platform;
  const render = title => descendants(expand(fakeReact.createElement(umbrellaScreen, {
    umbrellaReviewed: true, state: { weather: { source: "kma" }, umbrella: { level: title === "우산 불필요" ? "none" : "notice", title } }, onGoBack: dummy, onOpenAlertSettings: dummy,
  })));
  mockRain = { rows: [{ time: "2026-12-23T10:00:00", available: { rainProbability: false, precipitation: false }, rainProbabilityPct: NaN, precipitationMm: NaN, signalPercent: NaN }], peak: -1, probability: NaN, wind: NaN };
  const unknown = render("강수 정보 확인 중");
  const text = nodes => nodes.filter(node => node?.type === "Text").map(getText);
  const unknownText = text(unknown);
  assert.ok(unknownText.filter(v => v === "—").length >= 4, "unknown peak, probability, wind, and hourly data render unavailable");
  assert.ok(!unknownText.some(v => /NaN|undefined|0%/.test(v)), "no fabricated zero or invalid label");
  assert.ok(!unknown.some(node => node?.props?.accessibilityState?.selected === true), "unknown should not recommend an umbrella type");
  mockRain = { rows: [{ time: "2026-12-23T10:00:00", available: { rainProbability: true, precipitation: true }, rainProbabilityPct: 0, precipitationMm: 0, signalPercent: 0 }], peak: -1, probability: 0, wind: 0 };
  const zero = render("우산 불필요");
  assert.ok(text(zero).includes("0%") && text(zero).includes("초속 0m"));
  assert.deepEqual(zero.filter(node => node?.props?.accessibilityState?.selected === true).map(optionTitle), ["우산 없이 이동"]);
}
console.log("PASS both native screen presentations distinguish missing metrics, true zero, and unknown comparison selection.");
