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
let windowWidth;
const native = {
  Platform: { OS: "android" },
  Image: "Image", LocalizedView: "LocalizedView", RawText: "RawText", ScrollView: "ScrollView", Text: "Text", View: "View",
  StyleSheet: { create: (v) => v },
  useWindowDimensions: () => ({ width: windowWidth ?? layout.width, fontScale }),
};
const gap = 6;
const daily = load("apps/mobile/src/utils/iosDailyForecast.ts");
const columns = load("apps/mobile/src/theme/adaptiveColumns.ts");
const grid = load("apps/mobile/src/components/AdaptiveFactGrid.tsx", {
  react, "../localization/react-native": native, "../theme/adaptiveColumns": columns, "../theme/tokens": { spacing: { xs: gap } },
});
const theme = { success: "teal", sky: "blue", warm: "orange", alert: "red", muted: "gray" };
const weatherDisplay = {
  react, "../localization/react-native": native,
  "../ambientAssets": {
    ambientScreenIconOverrides: {}, ambientUiIcons: {},
    ambientWeatherIcon: (condition) => ({ source: `filled-${condition}` }),
  },
  "../utils/iosDailyForecast": daily,
  "../utils/units": { formatTemperature: (value) => value + "°" },
  "../utils/weatherPresentation": { getConditionColor: () => "", getConditionIcon: () => 1, getConditionLabel: (v) => v },
};
const loadDetail = () => load("apps/mobile/src/screens/WeatherDetailScreen.tsx", {
  "@weatheron/shared": load("packages/shared/src/weather/timezone.ts"),
  ...weatherDisplay, "../components/AdaptiveFactGrid": grid,
  "../utils/zonedDateTime": load("apps/mobile/src/utils/zonedDateTime.ts"),
  "../utils/homeOuting": { forecastTime: () => "", snapshotReliable: () => false },
  "../assets": { uiIconAssets: {} },
  "../components/IosDailyForecastRow": load("apps/mobile/src/components/IosDailyForecastRow.tsx", weatherDisplay),
  "../components/BackButton": { BackButton: "BackButton" },
  "../components/ProviderAttribution": { WeatherAttributionFooter: "WeatherAttributionFooter" },
  "../theme/AppThemeContext": { useAppTheme: () => theme },
  "../theme/responsiveLayout": { useResponsiveLayout: () => layout },
  "../theme/tokens": { cardShadow: () => ({}), spacing: { xs: gap, md: 14 }, radius: {} },
  "../utils/locationDisplay": { getDisplayLocationName: (v) => v },
  "../utils/weatherDaylight": { isNightAtForecastTime: () => false, isNightAtWeatherTime: () => false, resolveWeatherTimeZone: () => "" },
});

const { WeatherDetailScreen } = loadDetail();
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

const uvBadge = (weather) => walk(render(weather)).find(node => node.props?.testID === "weather-uv-index");
const observedIndex = (patch) => ({ ...base, current: { ...base.current, ...patch } });
assert.match(uvBadge(observedIndex({ uvIndex: 0 })).props.accessibilityLabel, /0, 낮음/);
assert.match(uvBadge(observedIndex({ uvIndex: 8 })).props.accessibilityLabel, /8, 매우 높음/);
for (const uvIndex of [undefined, -1, NaN, Infinity]) assert.equal(uvBadge(observedIndex({ uvIndex })), undefined);
assert.equal(uvBadge({ ...observedIndex({ uvIndex: 8 }), source: "fallback" }), undefined);
assert.ok(copy(render(observedIndex({ pm25: 0, pm10: 154 }))).includes("미세먼지 매우 나쁨"));
assert.ok(copy(render(observedIndex({ pm25: 0 }))).includes("관측값 확인 중"));
assert.ok(!copy(render(observedIndex({ pm25: Infinity, pm10: -1 }))).includes("외출 부담 낮음"));
assert.ok(copy(render(base)).includes("최근 자료 · 최신 확인 필요"));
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


const weekly = walk(render({ ...base, daily: longWeek }));
assert.equal(weekly.filter(node => node.props?.testID === "daily-temperature-range").length, 7);
assert.equal(weekly.filter(node => node.props?.accessibilityLabel?.includes("최저 0°, 최고 5°, 강수 확률 0%")).length, 7);
assert.equal(walk(render({ ...base, daily: longWeek, locationUnverified: true })).some(node => node.props?.testID === "daily-temperature-track"), false);

const style = node => Object.assign({}, ...[node.props.style].flat(Infinity));
for (const os of ["ios", "android"]) {
  native.Platform.OS = os;
  const { WeatherDetailScreen: Detail } = loadDetail();
  const details = (weather) => walk(Detail({ state: { destinationCare: { originWeather: weather } }, temperatureUnit: "C" }));
  for (const [uvIndex, label, expected] of [[2, "낮음", theme.success], [4, "보통", theme.sky], [7, "높음", theme.warm], [9, "매우 높음", theme.alert]]) {
    const grade = details(observedIndex({ uvIndex })).find(node => node.type === "Text" && copy(node).join("") === label);
    assert.equal(style(grade).color, expected, `${os} UV ${label}`);
  }
  const forecast = details({
    ...observedIndex({ rainProbabilityPct: 18 }),
    hourly: [
      { ...hour, available: undefined, condition: "rain", rainProbabilityPct: 66 },
      { ...hour, time: "2026-12-07T01:00:00Z", available: undefined, condition: "cloud", rainProbabilityPct: 42 },
    ],
    daily: [{ ...longWeek[0], rainProbabilityPct: 13 }],
  });
  const icons = forecast.filter(node => node.type === "Image" && node.props.source?.startsWith("filled-"));
  assert.deepEqual(icons.map(node => node.props.source), ["filled-clear", "filled-rain", "filled-cloud", "filled-clear"]);
  assert.ok(icons.every(node => style(node).tintColor == null), `${os} keep original artwork in current, hourly and weekly forecasts`);
  for (const amount of ["18%", "66%", "42%", "13%"]) {
    const probability = forecast.find(node => node.type === "Text" && copy(node).join("") === amount);
    assert.equal(style(probability).color, theme.sky, `${os} consistent precipitation color for ${amount}`);
  }
  if (os === "ios") {
    // A reserved region and a hinge can leave only 181pt in a 466pt window.
    const weather = { ...observedIndex({ uvIndex: 7 }), daily: [longWeek[0]], locationName: "서울특별시 성수동 서울숲길 12-3" };
    windowWidth = 466;
    layout.width = 181;
    for (fontScale of [1, 1.3, 1.6]) {
      const pane = details(weather);
      const location = pane.find(node => node.type === "RawText" && copy(node).join("") === weather.locationName);
      const conditions = pane.find(node => node.type === "View" && node.children.some(child => child?.props?.testID === "weather-observation-time"));
      assert.equal(location.props.numberOfLines, undefined);
      assert.equal(style(conditions).width, "100%");
      assert.equal(style(pane.find(node => node.props?.testID === "weather-uv-index")).width, "100%");
      assert.equal(style(pane.find(node => node.props?.testID === "ios-daily-forecast-row")).flexWrap, "wrap");
    }
    windowWidth = undefined;
    layout.width = 400;
    fontScale = 1;
    const regular = details(weather);
    assert.equal(style(regular.find(node => node.props?.testID === "weather-uv-index")).width, 76);
    assert.equal(style(regular.find(node => node.props?.testID === "ios-daily-forecast-row")).flexWrap, undefined);
  }
}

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
console.log("Native forecast artwork, UV and precipitation colors passed. Android availability, forecast labels and 3/2/1 layouts passed.");
