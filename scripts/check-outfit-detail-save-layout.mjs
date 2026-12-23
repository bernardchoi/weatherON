import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

// Render the production screen + AppButton declarations with inert native
// boundaries. Device font metrics/Glass remain separate physical QA.
const read = file => readFileSync("apps/mobile/src/" + file, "utf8");
const catalogs = { en: JSON.parse(read("localization/locales/en.json")), ja: JSON.parse(read("localization/locales/ja.json")) };
const localize = (label, language) => catalogs[language]?.[label] ?? label;
let platform = "ios", language = "ko", fontScale = 1, dimensions, showReasons = false, purposePanelKey = null;
const node = (type, props, ...children) => ({ type, props: { ...props, children } });
const react = {
  createElement: node, Fragment: "Fragment",
  use: () => ({ language }), useContext: () => ({}), createContext: () => ({}), useMemo: fn => fn(),
  useState: initial => [initial === null ? purposePanelKey : initial === false && showReasons && stateIndex++ === 0 ? true : initial, () => {}],
  useRef: value => ({ current: value }), useEffect: () => {},
};
let stateIndex = 0;
const theme = { name: "light", clear: "#195", text: "#123", muted: "#345", gold: "#d22", card: "#fff", border: "#eee", sky: "#456" };
const spacing = { xs: 6, sm: 10, md: 14, lg: 18, xl: 24 };
const icons = new Proxy({}, { get: (_, key) => String(key) });
const fakeNative = {
  Platform: { get OS() { return platform; } }, StyleSheet: { create: x => x, hairlineWidth: 1 },
  useWindowDimensions: () => ({ ...dimensions, fontScale }),
  Animated: { Value: class {}, View: "Animated.View" }, Easing: {},
  ...Object.fromEntries(["View", "Text", "Image", "Pressable", "RawText"].map(type => [type, type])),
};
function load(file, requireModule) {
  const m = { exports: {} };
  new Function("module", "exports", "require", ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText)(m, m.exports, requireModule);
  return m.exports;
}
const adaptive = load("theme/adaptiveColumns.ts", () => { throw Error("unexpected import"); });
const layouts = load("theme/responsiveLayout.ts", name => name === "react" ? react : fakeNative);
const summary = load("utils/homeOutfitSummary.ts", () => { throw Error("unexpected import"); });
const tripOutfit = load("utils/tripOutfit.ts", name => name === "@weatheron/shared" ? {} : { });
function mocks(name) {
  if (name === "react") return react;
  if (name.endsWith("localization/react-native")) return fakeNative;
  if (name.endsWith("theme/adaptiveColumns")) return adaptive;
  if (name.endsWith("theme/responsiveLayout")) return { useResponsiveLayout: () => layouts.resolveResponsiveLayout(dimensions.width, dimensions.height) };
  if (name.endsWith("theme/AppThemeContext")) return { useAppTheme: () => theme };
  if (name.endsWith("theme/pageStyles")) return { pageStyles: { title: { lineHeight: 29 } } };
  if (name.endsWith("theme/tokens")) return { radius: {}, spacing, semanticColor: () => "#fff" };
  if (name.endsWith("theme/androidMaterial")) return { androidMaterialColor: () => "#eee", androidMaterialSurface: () => ({}), androidMaterialRipple: () => ({}) };
  if (name.endsWith("ambientAssets")) return { ambientUiIcons: icons };
  if (name.endsWith("/assets")) return { uiIconAssets: icons, getOutfitImageSource: () => null };
  if (name.endsWith("hooks/useForecastNow")) return { useForecastNow: () => Date.parse("2026-12-23T13:00:00+09:00") };
  if (name.endsWith("hooks/useReducedMotion")) return { useReducedMotion: () => true };
  if (name.endsWith("utils/homeOutfitSummary")) return summary;
  if (name.endsWith("utils/weatherPresentation")) return { getConditionLabel: () => "흐림" };
  if (name.endsWith("utils/tripOutfit")) return tripOutfit;
  if (name.endsWith("utils/outfitLabels")) return { getOutfitSlotLabel: x => x, getOutfitVariantLabel: x => x };
  if (name.endsWith("utils/outfitSaveCompletion")) return { outfitSaveCompletionDurationMs: 3000, shouldShowOutfitSaveCompletion: () => false };
  if (name.includes("InteractionFeedback") || name.endsWith("utils/interactionFeedback")) return { triggerConfirmedSelectionHaptic: () => {}, triggerImportantActionHaptic: () => {} };
  if (name.endsWith("localization/LocalizationProvider")) return { LocalizationContext: {} };
  if (name.endsWith("localization/localization")) return { translateText: localize, formatDisplayClockTime: x => x };
  if (name.includes("/components/")) {
    const key = name.split("/").at(-1);
    return key === "ProviderAttribution" ? { AppleWeatherFooter: "AppleWeatherFooter" } : { [key]: key };
  }
  throw Error("unhandled: " + name);
}
const { OutfitDetailScreen } = load("screens/OutfitDetailScreen.tsx", mocks);
const { AppButton } = load("components/AppButton.tsx", mocks);
const flat = style => Object.assign({}, ...[style].flat(Infinity).filter(x => x && typeof x === "object"));
function descendants(value) {
  if (Array.isArray(value)) return value.flatMap(descendants);
  if (value == null || typeof value === "boolean") return [];
  if (typeof value !== "object") return [value];
  return [value, ...descendants(value.props.children)];
}
const entries = [];
const base = {
  state: {
    weather: { source: "weatherkit", timezone: "Asia/Seoul", current: { tempC: 7, feelsLikeC: 5, rainProbabilityPct: 0, windMs: 2 }, hourly: [] },
    outfit: { items: {}, decisionText: "겹쳐 입어요", variant: "default", timeAdvice: [], preparation: { totalItemCount: 4, ownedItemCount: 2, missingItemNames: [], rainProtectionGaps: [] } },
  },
  wardrobeItems: [{ owned: true }, { owned: false }],
  accountLinked: true, termsRequiredAccepted: true, accountAuthStatus: "linked", outfitSaved: false, outfitSavePending: false,
  onNavigate: route => entries.push(route), onOpenWardrobeAdd: () => entries.push("C3"), onRequireAccount: (...a) => entries.push(a),
  onDismissAccountGateResult: () => {}, onGoBack: () => {},
};
function render(props = {}) {
  stateIndex = 0;
  return descendants(OutfitDetailScreen({ ...base, ...props }));
}
function byId(nodes, id) { return nodes.find(n => n?.props?.testID === id); }
for (const [os, width, height, scale, locale, expectedDirection] of [
  ["ios", 440, 956, 1, "ko", "row"],
  ["ios", 390, 844, 1, "en", "row"],
  ["ios", 320, 568, 1, "ko", "column"],
  ["ios", 320, 568, 1.6, "en", "column"],
  ["ios", 430, 932, 2, "ja", "column"],
  ["ios", 744, 950, 1, "ja", "row"],
  ["android", 430, 932, 1, "ko", "row"],
  ["android", 320, 568, 1.6, "ja", "column"],
]) {
  platform = os; dimensions = { width, height }; fontScale = scale; language = locale;
  const nodes = render();
  assert.equal(byId(nodes, "outfit-detail-time-advice"), undefined, "no empty time-advice heading or spacer");
  assert.equal(nodes.includes("이 시간엔 이렇게 입어요"), false);
  const group = byId(nodes, "outfit-detail-save-actions");
  assert.equal(flat(group.props.style).flexDirection, expectedDirection, [os, width, scale, locale].join(" "));
  const buttons = descendants(group).filter(n => n?.type === "AppButton");
  assert.deepEqual(buttons.map(n => n.props.label), ["코디 저장", "내 옷장 보기"]);
  assert.deepEqual(buttons.map(n => n.props.size), ["sm","sm"]);
  const targetMode = expectedDirection === "row" ? "row" : "stack";
  const actual = buttons.map(n => AppButton(n.props));
  const rootStyles = actual.map(n => flat(n.props.style));
  const innerStyles = actual.map(n => flat(descendants(n).find(v => v?.type === "Animated.View").props.style));
  for (const root of rootStyles) {
    assert.equal(root.alignSelf, "stretch");
    assert.equal(root.minWidth, 0);
    if (targetMode === "row") { assert.equal(root.flex, 1); assert.equal(root.flexBasis, 0); }
  }
  assert.equal(innerStyles[0].minHeight, innerStyles[1].minHeight);
  assert.ok(innerStyles[0].minHeight >= 44);
  assert.equal(innerStyles[0].flexGrow, 1);
  assert.equal(innerStyles[1].flexGrow, 1);
  assert.equal(nodes.find(n => n?.type === "Section" && n.props.title === "저장 및 내 옷장").props.caption, "보유 1개 · 추천 반영");
  assert.ok(nodes.includes("최근 코디 1개만 이 기기에 저장해요."));
  assert.ok(nodes.find(n => n?.type === "AppScreen").props.scrollFooter.props.modified);
  assert.ok(nodes.find(n => n?.type === "AppButton" && n.props.label === "아이템 추가"));
}
platform = "ios"; language = "ko"; dimensions = { width: 440, height: 956 }; fontScale = 1;
const action = render();
assert.equal(action.find(n => n?.type === "AppScreen").props.contentPaddingBottom, 8);
assert.ok(action.find(n => n?.type === "AppScreen").props.contentGap <= 12);
assert.equal(byId(action, "outfit-weather-reasons-toggle").props.accessibilityState.expanded, false);
assert.equal(byId(action, "outfit-weather-reasons-toggle").props.style.minHeight, 44);
showReasons = true;
assert.equal(byId(render(), "outfit-weather-reasons-toggle").props.accessibilityState.expanded, true);
showReasons = false;
entries.length = 0;
const actions = descendants(byId(action, "outfit-detail-save-actions")).filter(n => n?.type === "AppButton");
actions[0].props.onPress(); actions[1].props.onPress();
action.find(n => n?.type === "AppButton" && n.props.label === "아이템 추가").props.onPress();
assert.deepEqual(entries, [["save-outfit","C4"],"C2","C3"]);
assert.equal(actions[0].props.hapticFeedback, "none");
for (const [patch, label, disabled] of [
  [{ accountLinked: false }, "계정 연결 후 저장", false],
  [{ termsRequiredAccepted: false }, "약관 동의 후 저장", false],
  [{ outfitSaved: true }, "저장 완료", true],
  [{ outfitSavePending: true }, "저장 중", true],
  [{ accountAuthStatus: "restoring" }, "계정 확인 중", true],
]) {
  const button = render(patch).find(n => n?.type === "AppButton" && n.props.label === label);
  assert.equal(button.props.disabled, disabled);
}
const realAdvice = { time: "14:00", text: "겉옷을 챙겨요" };
const withAdvice = render({ state: { ...base.state, outfit: { ...base.state.outfit, timeAdvice: [{ time: "13:00", text: " " }, realAdvice] } } });
assert.ok(byId(withAdvice, "outfit-detail-time-advice"));
assert.ok(descendants(byId(withAdvice, "outfit-detail-time-advice")).includes("겉옷을 챙겨요"));
assert.equal(localize("코디 저장", "en"), "Save outfit");
console.log("PASS outfit detail: empty time-advice removed, compact footer, equal action widths/heights, narrow/large text, KO/EN/JA, save/wardrobe/add and weather disclosure.");

const selectedJourney = { key: "sport-today", destinationId: "sport", stage: "prepare", label: "외출 준비", canChoosePurpose: true };
const journeyProps = { state: { ...base.state, outfitContext: { journey: selectedJourney, weather: base.state.weather, status: "오늘 남은 시간 기준", reliable: true, currentAvailable: true, complete: true } }, onSetOutfitVisitPurpose: purpose => entries.push(purpose) };
let journeyNodes = render(journeyProps);
assert.ok(byId(journeyNodes, "outfit-visit-purpose-toggle"));
assert.equal(byId(journeyNodes, "outfit-visit-purpose-options"), undefined, "purpose picker is collapsed by default");
purposePanelKey = selectedJourney.key;
journeyNodes = render(journeyProps);
const chooser = byId(journeyNodes, "outfit-visit-purpose-options");
assert.ok(chooser);
const option = descendants(chooser).find(n => n?.type === "Pressable" && descendants(n).includes("운동·야외활동"));
assert.ok(option);
entries.length=0; option.props.onPress(); assert.deepEqual(entries, ["outdoor"]);
const cleared = descendants(chooser).find(n=>n?.type==="Pressable" && descendants(n).includes("자동"));
cleared.props.onPress();assert.deepEqual(entries, ["outdoor",null]);
const returned = render({ ...journeyProps, state: { ...journeyProps.state, outfitContext: { ...journeyProps.state.outfitContext, journey: { ...selectedJourney, stage:"return-home", label:"귀가 준비", canChoosePurpose:false, referenceApplied:true } } } });
assert.equal(byId(returned,"outfit-visit-purpose-toggle"),undefined);
assert.ok(descendants(byId(returned,"outfit-journey-context")).includes("귀가 준비"));
assert.ok(descendants(byId(returned,"outfit-journey-context")).includes(" · 최근 코디 참고"));
console.log("PASS collapsed optional visit-purpose controls and return reference disclosure; no new control for going home.");

// C1: hourly advice must never add height to the overview. Its full content
// remains on C4, accessible through the unchanged detail action.
const { OutfitScreen } = load("screens/OutfitScreen.tsx", mocks);
const scenarios = [[], [{ time: "19:00", text: "포근한 상의에 따뜻한 겉옷이 좋아요 · 강수에 대비해 방수 겉옷을 챙겨요" }],
  [{ time: "19:00", text: "저녁에는 기온이 내려가므로 겉옷을 챙겨요" }, { time: "22:00", text: "방수 신발을 준비해요" }]];
for (const os of ["ios", "android"]) {
  for (const [width, height, scale] of [[440, 956, 1], [375, 720, 1], [320, 568, 1], [320, 568, 1.6]]) {
    for (const locale of ["ko", "en", "ja"]) {
      platform = os; dimensions = { width, height }; fontScale = scale; language = locale;
      const main = timeAdvice => descendants(OutfitScreen({
        ...base, selectedStyles: ["스트릿"], styleProfileSaved: true,
        state: { ...base.state, outfit: { ...base.state.outfit, decisionText: "포근한 상의에 따뜻한 겉옷이 좋아요 · 강수에 대비해 방수 겉옷을 챙겨요 · 오늘 19:00 무렵 강수 가능", timeAdvice } },
      }));
      const baseline = main(scenarios[0]);
      for (const timeAdvice of scenarios) {
        const nodes = main(timeAdvice);
        assert.deepEqual(nodes.map(n => typeof n === "object" ? n.type : n), baseline.map(n => typeof n === "object" ? n.type : n), "hourly advice cannot change C1 visible tree");
        assert.ok(nodes.find(n => n?.type === "OutfitGrid" && n.props.maxItems === 4));
        assert.equal(nodes.find(n => n?.type === "OutfitGrid").props.compact, height <= 760 && scale <= 1.3);
        assert.equal(nodes.find(n => n?.type === "OutfitPrecipitationRow").props.forecast, "오늘 19:00 무렵 강수 가능");
        assert.ok(nodes.find(n => n?.type === "AppScreen").props.scrollFooter.props.modified);
        const detail = nodes.find(n => n?.props?.accessibilityLabel === "코디 자세히 보기");
        assert.equal(detail.props.accessibilityHint, timeAdvice.length ? "시간별 코디 조언 상세 보기" : undefined);
        assert.ok(nodes.find(n => n?.props?.accessibilityLabel === "우산 추천"));
        assert.ok(nodes.find(n => n?.props?.accessibilityLabel === "내 옷장 1개 보기"));
        assert.ok(nodes.find(n => n?.props?.accessibilityLabel === "코디 스타일 기준 수정"));
        entries.length = 0;
        detail.props.onPress();
        assert.deepEqual(entries, ["C4"]);
        if (timeAdvice.length) {
          const detailed = render({ state: { ...base.state, outfit: { ...base.state.outfit, timeAdvice } } });
          assert.ok(byId(detailed, "outfit-detail-time-advice"), "hourly guidance remains on C4");
        }
      }
    }
  }
}
console.log("PASS outfit overview: 72 iOS/Android, KO/EN/JA, viewport/text-scale and hourly-advice combinations; stable C1 tree, accessible detail, precipitation and attribution retained.");
