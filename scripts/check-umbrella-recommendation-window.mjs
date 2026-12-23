import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { buildSync } from "esbuild";

const source = stripTypeScriptTypes(readFileSync("packages/shared/src/rules/umbrella.ts", "utf8"))
  .replace(/^import[^;]+;\n/gmu, "")
  .replace(/^export /gmu, "");
const { recommendUmbrella, UMBRELLA_FORECAST_WINDOW_HOURS } = new Function(`${source}\nreturn { recommendUmbrella, UMBRELLA_FORECAST_WINDOW_HOURS };`)();
const signalSource = readFileSync("apps/mobile/src/utils/umbrellaRainSignals.ts", "utf8");
const demoStateSource = readFileSync("apps/mobile/src/data/demoState.ts", "utf8");
const hour = (index, patch = {}) => ({
  time: `2026-10-17T${String(index).padStart(2, "0")}:00+09:00`, tempC: 16,
  rainProbabilityPct: 0, precipitationMm: 0, windMs: 5, condition: "cloud", ...patch,
});
const weather = (patch = {}) => ({
  locationId: "place", locationName: "place", countryCode: "KR", observedAt: "2026-10-17T22:58:00+09:00", source: "weatherkit", stale: false,
  current: { tempC: 16, feelsLikeC: 16, condition: "cloud", rainProbabilityPct: 0, precipitationMm: 0, windMs: 5, humidityPct: 55 },
  hourly: Array.from({ length: UMBRELLA_FORECAST_WINDOW_HOURS }, (_, index) => hour(index)), ...patch,
});

// Screenshot regression: all displayed hours are dry. A later forecast cell
// must not select a long umbrella against the six-hour chart.
const displayedWindow = { forecastWindowHours: UMBRELLA_FORECAST_WINDOW_HOURS };
assert.equal(recommendUmbrella(weather({ hourly: [...Array.from({ length: 6 }, (_, index) => hour(index)), hour(6, { rainProbabilityPct: 90, precipitationMm: 12, windMs: 9, condition: "rain" })] }), displayedWindow).level, "none");
assert.equal(recommendUmbrella(weather({ hourly: Array.from({ length: 6 }, (_, index) => hour(index, { rainProbabilityPct: 0, precipitationMm: index === 2 ? 1.2 : 0 })) }), displayedWindow).level, "recommended", "measured rain wins even at 0% probability");
assert.equal(recommendUmbrella(weather({ current: { tempC: 16, feelsLikeC: 16, condition: "rain", rainProbabilityPct: 0, precipitationMm: 0, windMs: 2, humidityPct: 55 } }), displayedWindow).level, "recommended", "current rain is not erased by a zero future probability");
assert.equal(recommendUmbrella(weather({ hourly: Array.from({ length: 6 }, (_, index) => hour(index, { available: { temp: true, rainProbability: false, precipitation: false, wind: true, condition: false }, rainProbabilityPct: Number.NaN, precipitationMm: Number.NaN })) , current: { tempC: 16, feelsLikeC: 16, condition: "unknown", rainProbabilityPct: Number.NaN, precipitationMm: Number.NaN, windMs: 2, humidityPct: 55 } }), displayedWindow).title, "강수 정보 확인 중");
assert.equal(recommendUmbrella(weather({ hourly: [hour(0, { condition: "hail" }), ...Array.from({ length: 5 }, (_, index) => hour(index + 1))] }), displayedWindow).prioritizeShelter, true, "near-term hail keeps shelter priority");
assert.equal(recommendUmbrella(weather({ hourly: [hour(0, { rainProbabilityPct: 80, precipitationMm: 2, windMs: 8, condition: "rain" }), ...Array.from({ length: 5 }, (_, index) => hour(index + 1))] }), displayedWindow).title, "우비 또는 방수 아우터 우선");
assert.equal(recommendUmbrella(weather({ hourly: [...Array.from({ length: 6 }, (_, index) => hour(index)), hour(6, { rainProbabilityPct: 90, precipitationMm: 12, windMs: 9, condition: "rain" })] })).title, "우비 또는 방수 아우터 우선", "Unscoped default retains the full forecast");
assert.match(signalSource, /forecastHours\(weather\)[\s\S]*?hour\.at \+ hourMs > observedAt[\s\S]*?\.slice\(0, limit\)/, "Native window is timestamp-resolved, not raw-array slice");
assert.match(demoStateSource, /Platform.OS === "ios" \|\| Platform.OS === "android"\s+\? \{[^}]*forecastHours: getUmbrellaForecastHours\(activeWeather\)/, "Native recommendations receive the exact chart horizon");
console.log("PASS umbrella window: displayed 0%/0mm stays dry; measured/current rain, unavailable data, wind rainwear, and near-term hail remain distinct.");

// Exercise real provider normalization and the shared chart/recommendation
// path; missing numeric zeros are not measurements, unlike a verified zero.
function bundle(file) {
  const module = { exports: {} };
  new Function("module", "exports", buildSync({ entryPoints: [file], bundle: true, platform: "node", format: "cjs", write: false }).outputFiles[0].text)(module, module.exports);
  return module.exports;
}
const { normalizeKmaWeather, normalizeOpenMeteoWeather, normalizeWeatherKitWeather } = bundle("packages/shared/src/index.ts");
const signals = bundle("apps/mobile/src/utils/umbrellaRainSignals.ts");
const { buildUmbrellaRainSignals, getUmbrellaForecastHours, getUmbrellaPeakRainProbability, getUmbrellaPeakWindSpeed, getUmbrellaPeakIndex } = signals;
const now = "2026-12-23T10:15:00+09:00";
const config = { locationId: "test", locationName: "Test", countryCode: "KR", timezone: "Asia/Seoul", conditionProfile: "ambient-v3" };
const kmaHour = (time, fields) => Object.entries(fields).map(([category, fcstValue]) => ({ fcstDate: "20261223", fcstTime: time, category, fcstValue: String(fcstValue) }));
const dry = { TMP: 0, POP: 0, PCP: "강수없음", WSD: 0, PTY: 0, SKY: 1 };
const wet = { TMP: 10, POP: 60, PCP: "2mm", WSD: 4, PTY: 1, SKY: 4 };
const kma = (...hours) => normalizeKmaWeather(hours.flat(), { ...config, nowMs: Date.parse(now) });
const nativeRule = snapshot => recommendUmbrella(snapshot, { forecastHours: getUmbrellaForecastHours(snapshot) });
function headline(snapshot) {
  const rows = buildUmbrellaRainSignals(snapshot);
  return { rows, rain: getUmbrellaPeakRainProbability(rows), wind: getUmbrellaPeakWindSpeed(rows), peak: getUmbrellaPeakIndex(rows), advice: nativeRule(snapshot) };
}
const kmaMissing = kma(kmaHour("1000", { TMP: 10 }), kmaHour("1100", { TMP: 11 }));
const kmaZero = kma(kmaHour("1000", dry), kmaHour("1100", dry));
assert.equal(kmaMissing.current.rainProbabilityPct, 0);
assert.equal(kmaMissing.current.precipitationMm, 0);
assert.equal(kmaMissing.current.precipitationAvailable, false);
assert.equal(kmaZero.current.precipitationAvailable, true);
for (const missing of [kmaMissing, normalizeOpenMeteoWeather({ current: { time: "2026-12-23T10:15", temperature_2m: 10 }, hourly: { time: ["2026-12-23T10:00"] } }, config), normalizeWeatherKitWeather({ currentWeather: { asOf: now, temperature: 10 }, forecastHourly: { hours: [{ forecastStart: "2026-12-23T01:00:00Z" }] } }, config)]) {
  const outcome = headline(missing);
  assert.equal(missing.current.precipitationAvailable, false);
  assert.equal(outcome.advice.title, "강수 정보 확인 중");
  assert.ok(Number.isNaN(outcome.rain) && Number.isNaN(outcome.wind));
  assert.equal(outcome.peak, -1);
  assert.ok(outcome.rows.every(row => !row.available.rainProbability && !row.available.precipitation && !row.available.wind));
}
for (const zero of [kmaZero, normalizeOpenMeteoWeather({ current: { time: "2026-12-23T10:15", temperature_2m: 10, precipitation: 0, wind_speed_10m: 0, weather_code: 0 }, hourly: { time: ["2026-12-23T10:00"], precipitation_probability: [0], precipitation: [0], wind_speed_10m: [0] } }, config), normalizeWeatherKitWeather({ currentWeather: { asOf: now, temperature: 10, windSpeed: 0, conditionCode: "Clear" }, forecastHourly: { hours: [{ forecastStart: "2026-12-23T01:00:00Z", precipitationChance: 0, precipitationAmount: 0, windSpeed: 0 }] } }, config)]) {
  const outcome = headline(zero);
  assert.equal(zero.current.precipitationAvailable, true);
  assert.equal(outcome.advice.title, "우산 불필요");
  assert.equal(outcome.rain, 0); assert.equal(outcome.wind, 0); assert.equal(outcome.peak, -1);
}
const firstMissing = headline(kma(kmaHour("1000", { TMP: 10 }), kmaHour("1100", wet)));
const laterMissing = headline(kma(kmaHour("1000", wet), kmaHour("1100", { TMP: 10 })));
for (const outcome of [firstMissing, laterMissing]) {
  assert.equal(outcome.rain, 60); assert.equal(outcome.wind, 4);
  assert.equal(outcome.advice.title, "3단 우산 추천");
  assert.equal(outcome.rows.filter(row => row.available.rainProbability).length, 1);
}
assert.equal(firstMissing.peak, 1); assert.equal(laterMissing.peak, 0);
assert.equal(headline(kma(kmaHour("1000", dry), kmaHour("1100", { TMP: 10 }))).advice.title, "강수 정보 확인 중", "a partial dry reading is not a complete dry forecast");

const complete = { ...kmaZero, current: { ...kmaZero.current, rainProbabilityPct: 60, precipitationMm: 2, windMs: 4, rainProbabilityAvailable: true, precipitationAvailable: true, windAvailable: true } };
const missingRow = { ...complete.hourly[0], rainProbabilityPct: NaN, precipitationMm: NaN, windMs: NaN, available: { temp: true, rainProbability: false, precipitation: false, wind: false, condition: false } };
const mergedCurrent = headline({ ...complete, hourly: [missingRow, ...complete.hourly.slice(1)] });
assert.equal(mergedCurrent.rain, 60); assert.equal(mergedCurrent.wind, 4);
assert.equal(mergedCurrent.rows[0].available.rainProbability, true); assert.equal(mergedCurrent.rows[0].available.precipitation, true);
const missingCurrent = { ...complete.current, rainProbabilityPct: NaN, precipitationMm: NaN, windMs: NaN, rainProbabilityAvailable: false, precipitationAvailable: false, windAvailable: false, atmosphere: { conditionAvailable: false } };
const mergedForecast = headline({ ...complete, current: missingCurrent, hourly: [{ ...complete.hourly[0], rainProbabilityPct: 60, precipitationMm: 2, windMs: 4 }, missingRow].map((row,i)=>({...row,time:`2026-12-23T${10+i}:00:00`})) });
assert.equal(mergedForecast.rain, 60); assert.equal(mergedForecast.wind, 4);
assert.equal(mergedForecast.rows[0].available.wind, true);
const flaggedHigh = headline({ ...kmaZero, hourly: [{ ...kmaZero.hourly[0] }, { ...kmaZero.hourly[1], rainProbabilityPct: 99, windMs: 99, precipitationMm: 99, available: { temp: true, rainProbability: false, precipitation: false, wind: false } }] });
assert.equal(flaggedHigh.rain, 0); assert.equal(flaggedHigh.wind, 0); assert.notEqual(flaggedHigh.advice.level, "required");
assert.ok(Number.isNaN(getUmbrellaPeakRainProbability([])));
assert.ok(Number.isNaN(getUmbrellaPeakWindSpeed([])));
const hail = headline({ ...kmaMissing, current: { ...kmaMissing.current, condition: "hail", atmosphere: { conditionAvailable: true } } });
assert.equal(hail.advice.prioritizeShelter, true);
assert.equal(headline({ ...kmaMissing, hourly: [{ ...kmaMissing.hourly[0], condition: "rain", available: { ...kmaMissing.hourly[0].available, condition: true } }] }).advice.title, "3단 우산 추천");
assert.equal(headline({ ...kmaMissing, stale: true, current: { ...kmaMissing.current, rainProbabilityAvailable: undefined, precipitationAvailable: undefined }, hourly: kmaMissing.hourly.map(row => ({ ...row, available: undefined })) }).advice.title, "강수 정보 확인 중");
assert.equal(headline({ ...kmaMissing, hourly: [], current: { ...kmaMissing.current, condition: "clear", rainProbabilityAvailable: true, precipitationAvailable: undefined } }).advice.title, "강수 정보 확인 중");
const windyRain = headline({ ...kmaMissing, current: { ...kmaMissing.current, condition: "rain", atmosphere: { conditionAvailable: true }, windAvailable: true, windMs: 8 } });
assert.equal(windyRain.advice.title, "우비 또는 방수 아우터 우선", "known wet condition and strong wind survive missing amount");
const outOfRange = headline({ ...kmaMissing, current: { ...kmaMissing.current, rainProbabilityAvailable: true, rainProbabilityPct: 101, windAvailable: true, windMs: -1, precipitationAvailable: true, precipitationMm: -1 } });
assert.ok(Number.isNaN(outOfRange.rain) && Number.isNaN(outOfRange.wind));


const currentOnlyWeatherKit = normalizeWeatherKitWeather({
  currentWeather: { asOf: now, temperature: 10, precipitationIntensity: 2, conditionCode: "Rain" },
  forecastHourly: { hours: [{ forecastStart: "2026-12-23T01:00:00Z", precipitationChance: 0 }] },
}, config);
assert.equal(currentOnlyWeatherKit.current.precipitationAvailable, true);
assert.equal(currentOnlyWeatherKit.current.precipitationMm, 2, "a missing hourly amount cannot hide available current intensity");
assert.equal(headline(currentOnlyWeatherKit).advice.title, "3단 우산 추천");

const tomorrowSource = stripTypeScriptTypes(readFileSync("apps/mobile/src/utils/tomorrowWeather.ts", "utf8"))
  .replace(/^import[^;]+;\n/gmu, "").replace(/^export /gmu, "");
const tomorrow = new Function("formatDisplayDate", "translateText", `${tomorrowSource}\nreturn buildTomorrowWeather;`)(() => "tomorrow", v => v);
const day = { date: "2026-12-24", minTempC: 0, maxTempC: 0, condition: "clear", rainProbabilityPct: 0, precipitationMm: 0, windMs: 0 };
for (const known of [false, true]) {
  const next = tomorrow({ ...kmaZero, hourly: [], daily: [{ ...day, available: { minTemp: true, maxTemp: true, rainProbability: known, precipitation: known, wind: known } }] }, new Date(now));
  assert.ok(next);
  assert.equal(next.weather.current.precipitationAvailable, known);
  assert.equal(recommendUmbrella(next.weather).title, known ? "우산 불필요" : "강수 정보 확인 중");
}
console.log("PASS normalized KMA/Open-Meteo/WeatherKit unknown vs true zero; partial data and flags, current/first-hour merge, dry/unknown peak, verified rain and hail.");
