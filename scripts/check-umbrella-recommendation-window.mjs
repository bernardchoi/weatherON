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
assert.match(signalSource, /forecastHours\(weather\)[\s\S]*?hour\.at \+ hourMs > observedAt[\s\S]*?hour\.at < endAt/, "Native window is timestamp-resolved and capped by elapsed time");
assert.match(demoStateSource, /Platform.OS === "ios" \|\| Platform.OS === "android"\s+\? \{[^}]*forecastHours: getUmbrellaForecastHours\(activeWeather\)/, "Native recommendations receive the exact chart horizon");
console.log("PASS umbrella window: displayed 0%/0mm stays dry; measured/current rain, unavailable data, wind rainwear, and near-term hail remain distinct.");

// Exercise real provider normalization and the shared chart/recommendation
// path; missing numeric zeros are not measurements, unlike a verified zero.
function bundle(file) {
  const module = { exports: {} };
  new Function("module", "exports", buildSync({ entryPoints: [file], bundle: true, platform: "node", format: "cjs", write: false }).outputFiles[0].text)(module, module.exports);
  return module.exports;
}
const { normalizeKmaWeather, normalizeOpenMeteoWeather, normalizeWeatherKitWeather, getWeatherObservationTime } = bundle("packages/shared/src/index.ts");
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

// Entire absent hourly rows cannot certify dryness or extend the six-hour
// window. Real, short contiguous forecasts remain valid; don't pad their tail.
const omitted = kma(kmaHour("1000", dry), kmaHour("1200", dry));
const partial = headline(omitted);
assert.equal(partial.advice.title, "강수 정보 확인 중");
assert.equal(partial.rows.length, 3);
assert.equal(partial.rows[1].time, "11:00");
assert.equal(partial.rows[1].available.rainProbability, false);
assert.equal(partial.rows[1].available.precipitation, false);
assert.ok(Number.isNaN(partial.rows[1].signalPercent));
assert.equal(partial.rows[0].rainProbabilityPct, 0);
assert.equal(partial.rows[2].rainProbabilityPct, 0);
assert.equal(partial.peak, -1);
assert.equal(headline(kmaZero).advice.title, "우산 불필요");
assert.equal(headline(kmaZero).rows.length, 2, "do not fabricate unrequested trailing rows");
assert.equal(headline(kma(kmaHour("1000", dry), kmaHour("1200", wet))).advice.title, "3단 우산 추천");
const currentDryOnly = { ...kmaZero, hourly: [] };
const currentOnly = headline(currentDryOnly);
assert.equal(currentOnly.advice.title, "강수 정보 확인 중");
assert.equal(currentOnly.rows.length, 1);
assert.equal(currentOnly.rows[0].time, "", "chart labels observation as current");
assert.equal(currentOnly.rain, 0, "known current zero remains a measured zero");
assert.equal(headline({ ...currentDryOnly, current: { ...currentDryOnly.current, condition: "rain", precipitationMm: 2, precipitationAvailable: true, atmosphere: { conditionAvailable: true, precipitationMm: 2 } } }).advice.title, "3단 우산 추천");
const midGapHail = { ...omitted, hourly: omitted.hourly.map((h,i)=>i===1 ? {...h, condition:"hail", available:{...h.available,condition:true}} : h) };
assert.equal(headline(midGapHail).advice.prioritizeShelter, true);
const tail = kma(kmaHour("1000", dry), kmaHour("1200", dry), kmaHour("1300", dry), kmaHour("1400", dry), kmaHour("1500", dry), kmaHour("1600", wet));
const bounded = headline(tail);
assert.equal(bounded.rows.length, 6);
assert.equal(bounded.advice.title, "강수 정보 확인 중");
assert.equal(bounded.rain, 0, "far-out rain after six slots must not leak into the chart");
const nextTime = v => ({ ...kmaZero.hourly[0], time:v });
const future = { ...kmaZero, observedAt: now, hourly: [nextTime("2026-12-23T12:00:00+09:00"), nextTime("2026-12-23T13:00:00+09:00")] };
const leading = headline(future);
assert.equal(leading.advice.title, "강수 정보 확인 중");
assert.equal(leading.rows[0].time, "");
assert.equal(leading.rows[1].time, "11:00");
assert.ok(Number.isNaN(leading.rows[1].rainProbabilityPct), "current observation never fills a future gap");
const immediatelyNext = headline({ ...future, hourly: [nextTime("2026-12-23T11:00:00+09:00"), nextTime("2026-12-23T12:00:00+09:00")] });
assert.equal(immediatelyNext.advice.title, "우산 불필요");
assert.equal(immediatelyNext.rows.length, 3, "a current observation and next two consecutive forecasts");
const far = headline({ ...future, hourly: [nextTime("2026-12-23T20:00:00+09:00")] });
assert.equal(far.advice.title, "강수 정보 확인 중");
assert.equal(far.rows.length, 1);
assert.equal(recommendUmbrella(omitted, {forecastHours: [nextTime("10:00"), nextTime("12:00")]}).title, "강수 정보 확인 중", "explicit sparse caller guarded even without placeholders");
const timeline = (observedAt, timezone, times) => ({ ...kmaZero, observedAt, timezone, hourly: times.map(nextTime) });
const midnight = timeline("2026-12-23T23:20:00+09:00","Asia/Seoul",["2026-12-23T23:00:00+09:00","2026-12-24T01:00:00+09:00"]);
assert.equal(headline(midnight).rows[1].time, "00:00");
assert.equal(headline(midnight).advice.title, "강수 정보 확인 중");
const dstForward = timeline("2026-03-08T01:15:00-05:00", "America/New_York", ["2026-03-08T01:00:00-05:00","2026-03-08T03:00:00-04:00","2026-03-08T04:00:00-04:00"]);
assert.equal(headline(dstForward).rows.length, 3);
assert.equal(headline(dstForward).advice.title, "우산 불필요", "spring-forward skipped clock hour is not missing data");
const dstBack = timeline("2026-11-01T00:15:00-04:00", "America/New_York", ["2026-11-01T00:00:00-04:00","2026-11-01T01:00:00-04:00","2026-11-01T01:00:00-05:00","2026-11-01T02:00:00-05:00"]);
assert.equal(headline(dstBack).rows.length, 4);
assert.equal(headline(dstBack).advice.title, "우산 불필요", "repeated DST hour remains separate");
const dstMissing = {...dstBack, hourly: dstBack.hourly.filter((_,i)=>i!==2)};
assert.equal(headline(dstMissing).advice.title, "강수 정보 확인 중");
assert.equal(headline(dstMissing).rows.length, 4);
assert.equal(headline(dstMissing).rows[2].available.rainProbability, false);
console.log("PASS hourly coverage: omitted/leading/far/empty/contiguous rows, current-only observations, retained wet/hail, fixed elapsed horizon, midnight, daylight-saving transitions.");

// Cross-zone observation/time-axis contract: exercise the actual provider,
// cached snapshots and native recommendation under multiple host timezones.
const { snapshotReliable, forecastHours: resolveHours } = bundle("apps/mobile/src/utils/homeOuting.ts");
const providerDry = time => ({
  current: { time, temperature_2m: 10, precipitation: 0, wind_speed_10m: 0, weather_code: 0 },
  hourly: { time: [time.slice(0, 13) + ":00"], precipitation_probability: [0], precipitation: [0], wind_speed_10m: [0] },
});
for (const [zone, countryCode, clock, utc, offset] of [
  ["Asia/Seoul", "KR", "2026-12-23T10:15", "2026-12-23T01:15:00Z", 32400],
  ["Asia/Tokyo", "JP", "2026-12-23T00:15", "2026-12-22T15:15:00Z", 32400],
  ["America/Los_Angeles", "GLOBAL", "2026-12-23T23:15", "2026-12-24T07:15:00Z", -28800],
  ["Asia/Kathmandu", "GLOBAL", "2026-12-23T10:15", "2026-12-23T04:30:00Z", 20700],
  ["Australia/Sydney", "GLOBAL", "2026-12-23T10:15", "2026-12-22T23:15:00Z", 39600],
]) {
  const opt = { ...config, timezone: zone, countryCode };
  for (const payload of [providerDry(clock), {...providerDry(clock), utc_offset_seconds: offset}]) {
    const normalized = normalizeOpenMeteoWeather(payload, opt);
    assert.equal(Date.parse(normalized.observedAt), Date.parse(utc), zone);
    const cachedWall = { ...normalized, observedAt: clock };
    for (const snapshot of [normalized, cachedWall]) {
      assert.equal(getWeatherObservationTime(snapshot), Date.parse(utc), zone);
      assert.equal(snapshotReliable(snapshot, Date.parse(utc) + 1000), true, zone);
      assert.equal(resolveHours(snapshot).length, 1, zone);
      assert.equal(headline(snapshot).advice.title, "우산 불필요", zone);
      assert.equal(headline(snapshot).rain, 0, zone);
    }
  }
}
const repeated = { observedAt: "2026-11-01T01:15:30.250", timezone: "America/New_York", countryCode: "GLOBAL" };
assert.ok(Number.isNaN(getWeatherObservationTime(repeated)), "ambiguous fall-back wall time without offset");
assert.equal(getWeatherObservationTime({...repeated, observedAtUtcOffsetSeconds: -14400}), Date.parse("2026-11-01T05:15:30.250Z"));
assert.equal(getWeatherObservationTime({...repeated, observedAtUtcOffsetSeconds: -18000}), Date.parse("2026-11-01T06:15:30.250Z"));
assert.ok(Number.isNaN(getWeatherObservationTime({...repeated, observedAt: "2026-03-08T02:15"})), "nonexistent spring-forward wall time");
assert.ok(Number.isNaN(getWeatherObservationTime({...repeated, observedAt: "2026-02-30T10:00"})), "invalid calendar date");
assert.ok(Number.isNaN(getWeatherObservationTime({...repeated, timezone: "unknown"})), "unknown location zone");
assert.equal(getWeatherObservationTime({...repeated, observedAt: "2026-11-01T01:15:30.250-05:00", observedAtUtcOffsetSeconds: -14400}), Date.parse("2026-11-01T06:15:30.250Z"), "explicit timestamp wins");
const ambiguous = normalizeOpenMeteoWeather(providerDry("2026-11-01T01:15"), {...config, countryCode:"GLOBAL", timezone:"America/New_York"});
assert.equal(ambiguous.stale, true);
assert.equal(ambiguous.observedAt, "");
assert.equal(headline(ambiguous).advice.title, "강수 정보 확인 중");
console.log("PASS provider/legacy observation timezone, positive and negative/fractional offsets, date rollover, DST ambiguity, invalid inputs.");

for (const test of [
  { date:"2027-03-14", hours:["01","02","03"], offset:-18000, expected:["06","07","08"], labels:["01:00","03:00","04:00"] },
  { date:"2027-11-07", hours:["00","01","02"], offset:-14400, expected:["04","05","06"], labels:["00:00","01:00","01:00"] },
]) {
  const clocks = test.hours.map(hour => `${test.date}T${hour}:00`);
  const opt={...config, countryCode:"GLOBAL", timezone:"America/New_York"};
  const payload={ ...providerDry(`${test.date}T${test.hours[0]}:15`), utc_offset_seconds:test.offset,
    hourly:{time:clocks, precipitation_probability:[0,0,0], precipitation:[0,0,0], wind_speed_10m:[0,0,0]} };
  const expected=test.expected.map(hour=>Date.parse(`${test.date}T${hour}:00:00Z`));
  const snapshot=normalizeOpenMeteoWeather(payload,opt);
  const legacy={...snapshot,hourly:snapshot.hourly.map((h,i)=>({...h,time:clocks[i]}))};
  const overridden=normalizeOpenMeteoWeather(payload,{...opt,observedAt:snapshot.observedAt});
  for (const weather of [snapshot,legacy,overridden]) {
    assert.deepEqual(resolveHours(weather).map(h=>h.at),expected,"Open-Meteo fixed offset means consecutive real hours across DST");
    assert.deepEqual(headline(weather).rows.map(h=>h.time),test.labels,"display destination IANA clock, including both repeated hours");
    assert.equal(headline(weather).advice.title,"우산 불필요");
    const missing={...weather,hourly:weather.hourly.filter((_,i)=>i!==1)};
    const partial=headline(missing);
    assert.equal(partial.rows.length,3);
    assert.equal(partial.rows[1].available.rainProbability,false);
    assert.equal(partial.advice.title,"강수 정보 확인 중");
  }
}
console.log("PASS real provider fixed-offset hour timestamps across spring/fall DST, duplicate labels, actual zero and omitted rows.");
