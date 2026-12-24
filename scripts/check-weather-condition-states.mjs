import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function load(file, bindings = {}) {
  const module = { exports: {} };
  const output = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("module", "exports", "require", output)(module, module.exports, (id) => {
    if (id in bindings) return bindings[id];
    throw new Error(`Unexpected dependency ${id} from ${file}`);
  });
  return module.exports;
}

const conditions = load("packages/shared/src/weather/condition.ts");
const { conditionFromKma, conditionFromOpenMeteo, conditionFromWeatherKit } = conditions;

for (const [pty, sky, expected] of [
  ["0", "1", "clear"], ["0", "3", "cloud"], ["1", "4", "rain"], ["2", "4", "mixed"],
  ["3", "4", "snow"], ["5", "3", "rain"], ["6", "3", "mixed"], ["7", "4", "snow"],
  [undefined, undefined, "unknown"], ["0", undefined, "unknown"], ["8", "1", "unknown"],
]) assert.equal(conditionFromKma(pty, sky, "ambient-v3"), expected, `iOS KMA ${pty}/${sky}`);

for (const [code, expected] of [[0, "clear"], [3, "cloud"], [61, "rain"], [77, "snow"], [95, "storm"], [96, "storm-hail"], [99, "storm-hail"], [undefined, "unknown"], [98, "unknown"]]) {
  assert.equal(conditionFromOpenMeteo(code, "ambient-v3"), expected, `iOS Open-Meteo ${code}`);
}

for (const [code, expected] of [["Hail", "hail"], ["Sleet", "sleet"], ["WintryMix", "mixed"], ["HeavyRain", "rain"], ["Thunderstorms", "storm"], ["BlowingDust", "dust"], ["Cloudy", "cloud"], ["", "unknown"], ["UnlistedFutureCode", "unknown"]]) {
  assert.equal(conditionFromWeatherKit(code, "ambient-v3"), expected, `iOS WeatherKit ${code}`);
}

for (const [pty, sky, expected] of [["2", "4", "rain"], ["6", "3", "rain"], [undefined, undefined, "clear"]]) assert.equal(conditionFromKma(pty, sky), expected, `Legacy KMA ${pty}/${sky}`);
for (const [code, expected] of [[96, "storm"], [99, "storm"], [undefined, "clear"], [98, "storm"]]) assert.equal(conditionFromOpenMeteo(code), expected, `Legacy Open-Meteo ${code}`);
for (const [code, expected] of [["Sleet", "snow"], ["Hail", "clear"], ["WintryMix", "clear"], ["", "clear"]]) assert.equal(conditionFromWeatherKit(code), expected, `Legacy WeatherKit ${code}`);

const weatherKit = load("packages/shared/src/weather/weatherKitAdapter.ts", { "./condition": conditions, "./timezone": { isValidIanaTimeZone: () => true } });
const normalized = weatherKit.normalizeWeatherKitWeather({
  currentWeather: { asOf: "2026-10-17T01:00:00Z", temperature: 7, conditionCode: "Hail" },
  forecastHourly: { hours: [{ forecastStart: "2026-10-17T02:00:00Z", temperature: 6, conditionCode: "Sleet", precipitationChance: .5, precipitationAmount: 1, windSpeed: 8 }] },
  forecastDaily: { days: [{ forecastStart: "2026-10-18T00:00:00Z", temperatureMin: 2, temperatureMax: 9, conditionCode: "WintryMix", precipitationChance: .6, precipitationAmount: 2, windSpeedAvg: 7 }] },
}, { locationId: "test", locationName: "test", countryCode: "KR", timezone: "Asia/Seoul", observedAt: "2026-10-17T01:00:00Z", conditionProfile: "ambient-v3" });
assert.equal(normalized.current.condition, "hail"); assert.equal(normalized.hourly[0].condition, "sleet"); assert.equal(normalized.daily[0].condition, "mixed");

const openMeteo = load("packages/shared/src/weather/openMeteoAdapter.ts", { "./condition": conditions, "./timezone": load("packages/shared/src/weather/timezone.ts") });
const openMeteoHail = openMeteo.normalizeOpenMeteoWeather({
  current: { weather_code: 96, temperature_2m: 7 },
  hourly: { time: ["2026-10-17T02:00"], temperature_2m: [6], weather_code: [99] },
  daily: { time: ["2026-10-18"], temperature_2m_min: [2], temperature_2m_max: [9], weather_code: [96] },
}, { locationId: "test", locationName: "test", countryCode: "GLOBAL", timezone: "UTC", conditionProfile: "ambient-v3" });
assert.equal(openMeteoHail.current.condition, "storm-hail"); assert.equal(openMeteoHail.current.atmosphere?.kind, "thunder");
assert.equal(openMeteoHail.hourly[0].condition, "storm-hail"); assert.equal(openMeteoHail.daily[0].condition, "storm-hail");
assert.equal(openMeteo.normalizeOpenMeteoWeather({ current: { temperature_2m: 7 } }, { locationId: "test", locationName: "test", countryCode: "GLOBAL", timezone: "UTC", conditionProfile: "ambient-v3" }).current.condition, "unknown");
assert.equal(openMeteo.normalizeOpenMeteoWeather({ current: { weather_code: 96, temperature_2m: 7 } }, { locationId: "test", locationName: "test", countryCode: "GLOBAL", timezone: "UTC" }).current.condition, "storm", "Default mapping stays compatible for legacy clients");

const androidLocation = { locationId: "android", locationName: "Android", countryCode: "GLOBAL", timezone: "America/Los_Angeles", coordinate: { latitude: 37, longitude: -122 } };
const japanAlerts = load("apps/mobile/src/providers/japanWeatherAlerts.ts");
const zones = load("apps/mobile/src/providers/kmaAlertZones.ts", {
  "./kmaAlertZoneDirectory": load("apps/mobile/src/providers/kmaAlertZoneDirectory.ts"),
});
const bulletin = load("apps/mobile/src/providers/kmaAlertBulletin.ts", { "./kmaAlertZones": zones });
const weatherProvider = load("apps/mobile/src/providers/weatherProvider.ts", {
  "./japanWeatherAlerts": japanAlerts, "./kmaAlertBulletin": bulletin,
  "@weatheron/shared": { normalizeKmaWeather: () => { throw new Error("KMA should not run"); }, normalizeOpenMeteoWeather: openMeteo.normalizeOpenMeteoWeather, normalizeWeatherKitWeather: weatherKit.normalizeWeatherKitWeather, openMeteoFixture: { current: { weather_code: 0, temperature_2m: 0 } }, applyLifestyleIndex: (snapshot) => snapshot, isValidIanaTimeZone: () => true, getWeatherObservationTime: load("packages/shared/src/weather/timezone.ts").getWeatherObservationTime },
  "../localization/react-native": { Platform: { OS: "android" } },
  "../config/weatherEnv": { getWeatherRuntimeConfig: () => ({ clientMode: "fixture" }) },
  "./weatherClient": { runtimeWeatherClient: {}, fixtureWeatherClient: {} },
  "./weatherLocations": { defaultGangneungWeatherLocation: androidLocation, defaultSeoulWeatherLocation: androidLocation, gangneungWeatherLocation: androidLocation, seongsuWeatherLocation: androidLocation },
});
const androidResult = await weatherProvider.createWeatherProvider({
  fetchOpenMeteoForecast: async () => ({
    current: { weather_code: 96, temperature_2m: 7 },
    hourly: { time: ["2026-10-17T02:00"], temperature_2m: [6], weather_code: [99] },
    daily: { time: ["2026-10-18"], temperature_2m_min: [2], temperature_2m_max: [9], weather_code: [96] },
  }),
}, { platform: "android", preferKma: false }).getSnapshots("ready", { currentLocation: androidLocation, destinationLocation: androidLocation, destinationLocations: [] });
assert.equal(androidResult.current.current.condition, "storm-hail");
assert.equal(androidResult.current.hourly[0].condition, "storm-hail");
assert.equal(androidResult.current.daily[0].condition, "storm-hail");

let indexRequests = 0;
const busan = { ...androidLocation, locationName: "부산", countryCode: "KR", timezone: "Asia/Seoul", coordinate: { latitude: 35.18, longitude: 129.08 } };
const busanResult = await weatherProvider.createWeatherProvider({
  fetchOpenMeteoForecast: async () => ({ current: { weather_code: 0, uv_index: 5 } }),
  fetchLifestyleIndex: async () => { indexRequests++; return { current: { uv_index: 9 } }; },
}, { platform: "android" }).getSnapshots("ready", { currentLocation: busan, destinationLocation: busan });
assert.equal(indexRequests, 0, "do not request a default Seoul UV reading in an unresolved area");
assert.equal(busanResult.current.current.uvIndex, 5);

const androidPersistence = load("apps/mobile/src/state/persistedAppState.ts", {
  "@weatheron/shared": { presetWardrobe: [] },
  "../localization/react-native": { Platform: { OS: "android" } },
  "../providers/appStorage": {}, "../utils/wardrobePhotoUri": {}, "../utils/savedOutfit": {}, "../providers/weatherProvider": {},
  "../providers/weatherLocations": {}, "../utils/destination-visual-resolver": {}, "../utils/googleMapsContent": {}, "./appStateHelpers": {}, "./appStateTypes": {},
});
const stagedSnapshot = {
  locationId: "staged", locationName: "Staged", countryCode: "GLOBAL", observedAt: "2026-10-17T01:00:00Z", source: "openmeteo", stale: false,
  current: { tempC: 7, feelsLikeC: 7, condition: "storm-hail", precipitationMm: 0, rainProbabilityPct: 0, windMs: 0, humidityPct: 0 },
  hourly: [{ time: "2026-10-17T02:00", tempC: 6, rainProbabilityPct: 0, precipitationMm: 0, windMs: 0, condition: "sleet" }],
  daily: [{ date: "2026-10-18", minTempC: 2, maxTempC: 9, rainProbabilityPct: 0, precipitationMm: 0, windMs: 0, condition: "mixed" }],
};
const restored = androidPersistence.normalizePersistedWeatherProviderResult({ current: stagedSnapshot, destination: stagedSnapshot, destinationSnapshots: [stagedSnapshot], status: "ready", message: "", retryable: false, fallbackUsed: false });
assert.equal(restored.current.current.condition, "storm-hail");
assert.equal(restored.current.hourly[0].condition, "sleet");
assert.equal(restored.current.daily[0].condition, "mixed");

const persistence = readFileSync("apps/mobile/src/state/persistedAppState.ts", "utf8");
for (const state of ["sleet", "hail", "storm-hail", "mixed", "unknown"]) assert.match(persistence, new RegExp(`record\\.condition === "${state}"`));
assert.equal(restored.destinationSnapshots[0].current.condition, "storm-hail");
assert.equal(restored.current.stale, true);
const meteo = openMeteo.normalizeOpenMeteoWeather({
  utc_offset_seconds: -7 * 3600,
  current: { time: "2026-10-17T13:15", temperature_2m: 19 },
  hourly: { time: ["2026-10-17T00:00", "2026-10-17T13:00", "2026-10-17T14:00"],
    precipitation_probability: [99, 0, 25], uv_index: [0, 7, 6], relative_humidity_2m: [80, 41, 40] },
}, { ...androidLocation, conditionProfile: "ambient-v3" });
assert.equal(Date.parse(meteo.observedAt), Date.parse("2026-10-17T20:15Z"));
assert.equal(meteo.current.rainProbabilityPct, 0);
assert.equal(meteo.current.rainProbabilityAvailable, true);
assert.equal(meteo.current.uvIndex, 7);
assert.equal(meteo.current.humidityPct, 41);
assert.equal(meteo.hourly[0].time, "2026-10-17T13:00:00-07:00");
assert.equal(meteo.hourly[0].condition, "unknown");
const kma = load("packages/shared/src/weather/kmaAdapter.ts", { "./condition": conditions });
const korean = kma.normalizeKmaWeather(["0900", "1000", "1100"].flatMap((fcstTime, i) =>
  Object.entries({ TMP: i + 10, POP: i * 10, PTY: i === 1 ? 2 : 0, SKY: 1, REH: i + 30 }).map(
    ([category, fcstValue]) => ({ fcstTime, fcstDate: "20261017", category, fcstValue }))),
  { countryCode: "KR", conditionProfile: "ambient-v3", nowMs: Date.parse("2026-10-17T01:45Z") });
assert.equal(korean.current.condition, "mixed");
assert.equal(korean.current.tempC, 11);
assert.equal(korean.current.humidityPct, 31);
assert.equal(korean.observedAt, "2026-10-17T10:00:00+09:00");
assert.equal(korean.hourly.length, 2);
assert.equal(korean.daily[0].minTempC, 10, "the full supplied day contributes to the daily range");
assert.equal(korean.stale, false);
const kmaHours = ["0900", "1000", "1200"].flatMap((fcstTime, i) =>
  Object.entries({ TMP: i + 10, POP: i * 10, PTY: 0, SKY: 1, REH: 50, WSD: 2 }).map(
    ([category, fcstValue]) => ({ fcstTime, fcstDate: "20261017", category, fcstValue })));
const gapOptions = { countryCode: "KR", conditionProfile: "ambient-v3", nowMs: Date.parse("2026-10-17T02:15Z") };
const gap = kma.normalizeKmaWeather(kmaHours, gapOptions);
assert.equal(gap.observedAt, "2026-10-17T10:00:00+09:00");
assert.equal(gap.current.tempC, 11, "an absent 11:00 hour uses the newest past 10:00, not 09:00 or future 12:00");
assert.equal(gap.stale, true);
assert.equal(gap.hourly[1].time, "2026-10-17T12:00:00");
const onlyFuture = kma.normalizeKmaWeather(kmaHours.filter(item => item.fcstTime === "1200"), gapOptions);
assert.equal(onlyFuture.stale, true);
assert.equal(onlyFuture.current.condition, "unknown");
for (const flag of ["tempAvailable", "feelsLikeAvailable", "humidityAvailable", "rainProbabilityAvailable", "windAvailable"]) {
  assert.equal(onlyFuture.current[flag], false, "future data must not fabricate current " + flag);
}
assert.equal(onlyFuture.current.atmosphere.conditionAvailable, false);
assert.equal(onlyFuture.hourly[0].time, "2026-10-17T12:00:00");
assert.equal(onlyFuture.hourly[0].tempC, 12);
const exactZero = kma.normalizeKmaWeather(kmaHours.map(item => item.fcstTime === "1000" && item.category === "TMP" ? { ...item, fcstValue: 0 } : item),
  { ...gapOptions, nowMs: Date.parse("2026-10-17T01:15Z") });
assert.equal(exactZero.current.tempC, 0);
assert.equal(exactZero.current.tempAvailable, true);
assert.equal(exactZero.stale, false);
const presentation = readFileSync("apps/mobile/src/utils/weatherPresentation.ts", "utf8");
assert.match(presentation, /return "날씨 확인 중"/); assert.match(presentation, /condition === "unknown" \? uiIconAssets\.cloud/);
console.log("PASS native hail/sleet/mixed precipitation, unknown weather, persisted forecasts, current KMA and Open-Meteo hours, and legacy defaults.");
