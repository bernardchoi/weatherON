import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function load(path, modules = {}) {
  const source = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, require: (key) => modules[key] ?? {}, Date, Number, setInterval, clearInterval });
  return exports;
}

const jsx = (type, props, ...children) => typeof type === "function"
  ? type({ ...props, children: children.length === 1 ? children[0] : children })
  : { type, props, children };
const react = {
  useState: (value) => [typeof value === "function" ? value() : value, () => {}],
  useEffect: () => {},
  Children: { map: (children, fn) => children.map(fn) },
  createElement: jsx,
};
const layout = { width: 400, contentMaxWidth: 420, screenHorizontalPadding: 16, weatherPanelPadding: 12 };
let fontScale = 1;
const native = {
  Platform: { OS: "android" },
  Image: "Image", RawText: "RawText", ScrollView: "ScrollView", Text: "Text", View: "View",
  StyleSheet: { create: (v) => v },
  useWindowDimensions: () => ({ width: layout.width, fontScale }),
};
const gap = 6;
const daily = load("apps/mobile/src/utils/iosDailyForecast.ts");
const columns = load("apps/mobile/src/theme/adaptiveColumns.ts");
const grid = load("apps/mobile/src/components/AdaptiveFactGrid.tsx", {
  react, "../localization/react-native": native, "../theme/adaptiveColumns": columns, "../theme/tokens": { spacing: { xs: gap } },
});
const { WeatherDetailScreen } = load("apps/mobile/src/screens/WeatherDetailScreen.tsx", {
  react, "../localization/react-native": native, "../components/AdaptiveFactGrid": grid,
  "../utils/homeOuting": { forecastTime: () => "", snapshotReliable: () => false },
  "../ambientAssets": { ambientScreenIconOverrides: {}, ambientUiIcons: {}, ambientWeatherIcon: () => undefined },
  "../assets": { uiIconAssets: {} }, "../utils/iosDailyForecast": daily,
  "../components/IosDailyForecastRow": { IosDailyForecastRow: "IosDailyForecastRow" },
  "../components/BackButton": { BackButton: "BackButton" },
  "../components/ProviderAttribution": { WeatherAttributionFooter: "WeatherAttributionFooter" },
  "../theme/AppThemeContext": { useAppTheme: () => ({}) },
  "../theme/responsiveLayout": { useResponsiveLayout: () => layout },
  "../theme/tokens": { cardShadow: () => ({}), spacing: {}, radius: {} },
  "../utils/locationDisplay": { getDisplayLocationName: (v) => v },
  "../utils/units": { formatTemperature: (value) => value + "°" },
  "../utils/weatherDaylight": { isNightAtForecastTime: () => false, isNightAtWeatherTime: () => false, resolveWeatherTimeZone: () => "" },
  "../utils/weatherPresentation": { getConditionColor: () => "", getConditionIcon: () => 1, getConditionLabel: (v) => v },
});

const base = {
  source: "kma", countryCode: "KR", locationName: "Seoul", observedAt: "2026-12-07T00:00:00Z",
  current: { tempC: 0, feelsLikeC: 0, rainProbabilityPct: 0, windMs: 0, humidityPct: 0, condition: "clear" },
  hourly: [], daily: [],
};
const walk = (node) => Array.isArray(node) ? node.flatMap(walk) : node && typeof node === "object" ? [node, ...walk(node.children)] : [];
const copy = (node) => Array.isArray(node) ? node.flatMap(copy) : node && typeof node === "object" ? copy(node.children) : typeof node === "string" ? [node] : [];
const render = (originWeather) => WeatherDetailScreen({ state: { destinationCare: { originWeather } }, temperatureUnit: "C" });
const facts = (tree) => walk(tree).find((node) => node.props?.testID === "weather-facts");
const factCopy = (weather) => copy(facts(render(weather))).filter((line) => /%|m\/s|^—$/u.test(line));
assert.deepEqual(factCopy(base), ["0%", "0.0m/s", "0%"]);
assert.deepEqual(factCopy({ ...base, current: { ...base.current, rainProbabilityAvailable: false, windAvailable: false, humidityAvailable: false } }), ["—", "—", "—"]);
assert.deepEqual(factCopy({ ...base, current: { ...base.current, rainProbabilityPct: 101, windMs: NaN } }), ["—", "—", "0%"]);
assert.deepEqual(factCopy({ ...base, source: "fallback" }), ["—", "—", "—"]);
assert.deepEqual(factCopy({ ...base, locationUnverified: true }), ["—", "—", "—"]);

const unavailable = { temp: false, rainProbability: false, precipitation: false, wind: false };
const hour = { time: base.observedAt, tempC: 0, rainProbabilityPct: 0, precipitationMm: 0, windMs: 0, condition: "clear", available: unavailable };
const forecastCopy = copy(render({ ...base, hourly: [hour] }));
assert.equal(forecastCopy.filter((line) => line === "0%").length, 2, "only current rain and humidity are confirmed zero");
assert.ok(forecastCopy.some((line) => line.includes("일부 예보 미확인")));
assert.ok(forecastCopy.includes("강수 확률 확인 중"));
const observed = copy(render({ ...base, hourly: [{ ...hour, available: { ...unavailable, rainProbability: true, precipitation: true } }] }));
assert.equal(observed.filter((line) => line === "0%").length, 4, "hourly and derived daily real zero remain visible");
const otherwiseWet = copy(render({ ...base, hourly: [{ ...hour, precipitationMm: 1, available: { ...unavailable, precipitation: true } }] }));
assert.ok(otherwiseWet.some((line) => line.includes("강수 예상")));
assert.ok(!otherwiseWet.some((line) => line.includes("강수 0%")));
assert.ok(copy(render(base)).includes("시간별 예보 없음"), "no synthetic current snapshot shown as a forecast");

const longWeek = Array.from({ length: 8 }, (_, index) => ({
  date: `2026-12-${String(index + 7).padStart(2, "0")}`,
  minTempC: 0, maxTempC: 5, rainProbabilityPct: index === 7 ? 99 : 0,
  precipitationMm: 0, windMs: 0, condition: "clear",
}));
assert.ok(!copy(render({ ...base, daily: longWeek })).some((line) => line.includes("99%")), "do not advertise an eighth-day forecast outside the seven displayed days");


function slots(width, scale) {
  layout.width = width;
  fontScale = scale;
  const gridNode = facts(render(base));
  return walk(gridNode).filter((node) => node.props?.style?.[1]?.width !== undefined)
    .map((node) => node.props.style[1].width);
}
const at1 = slots(400, 1), at16 = slots(400, 1.6), at2 = slots(360, 2);
assert.equal(at1.length, 3);
assert.equal(at16.length, 3);
const inner400 = 400 - 2 * layout.screenHorizontalPadding - 2 * layout.weatherPanelPadding;
assert.ok(at1.every((width) => width * 3 + gap * 2 <= inner400 && width * 4 > inner400));
assert.ok(at16.every((width) => width * 2 + gap <= inner400 && width * 3 > inner400));
assert.deepEqual(at2, ["100%", "100%", "100%"]);
console.log("Android weather details: actual zero, unavailable and out-of-range data, forecast labels, and 3/2/1 mock layouts passed.");
