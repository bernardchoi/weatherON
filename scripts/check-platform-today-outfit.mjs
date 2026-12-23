import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSync } from "esbuild";

function bundle(entryPoint) {
  const module = { exports: {} };
  new Function("module", "exports", buildSync({
    entryPoints: [entryPoint], bundle: true, platform: "node", format: "cjs",
    write: false, tsconfig: "apps/mobile/tsconfig.json",
  }).outputFiles[0].text)(module, module.exports);
  return module.exports;
}

const { buildTodayOutfit } = bundle("apps/mobile/src/utils/todayOutfit.ts");
const { normalizeOpenMeteoWeather, normalizeKmaWeather, defaultPreferenceProfile, presetWardrobe } = bundle("packages/shared/src/index.ts");
const at = Date.parse("2026-12-08T23:31:00+09:00");
const run = (snapshot, now = at) => buildTodayOutfit(snapshot, defaultPreferenceProfile, presetWardrobe, now);
const options = { locationId: "test", locationName: "Test", countryCode: "KR", timezone: "Asia/Seoul" };

const openPayload = {
  current: { time: "2026-12-08T23:30", temperature_2m: 0, wind_speed_10m: 0, weather_code: 0 },
  hourly: {
    time: ["2026-12-08T22:00", "2026-12-08T23:00", "2026-12-09T00:00"],
    temperature_2m: [-20, 0, -20],
    wind_speed_10m: [45, 0, 45],
    weather_code: [63, 0, 63],
    precipitation_probability: [100, 0, 100],
    precipitation: [10, 0, 10],
  },
};
const open = normalizeOpenMeteoWeather(openPayload, options);
const openResult = run(open);
assert.deepEqual(openResult.outfitContext.temperature, { value: 0, basis: "air" });
assert.equal(openResult.outfitContext.observedLabel, "12/8 23:30");
assert.equal(openResult.outfitContext.complete, true);
assert.equal(openResult.outfitContext.reliable, true);
assert.equal(openResult.outfitContext.weather.hourly.length, 1);
assert.equal(openResult.outfitContext.weather.current.rainProbabilityPct, 0);
assert.equal(openResult.outfitContext.weather.current.rainProbabilityAvailable, true);
assert.doesNotMatch(openResult.outfit.decisionText, /비에 대비|우산|비 예보|강수 가능/);
const openMissing = normalizeOpenMeteoWeather({
  current: { ...openPayload.current, temperature_2m: undefined },
  hourly: { ...openPayload.hourly, precipitation_probability: [100, null, 100] },
}, options);
assert.equal(openMissing.hourly[1].rainProbabilityPct, 0, "legacy numeric fallback stays compatible");
assert.equal(openMissing.hourly[1].available.rainProbability, false);
const openMissingResult = run(openMissing);
assert.equal(openMissingResult.outfitContext.currentAvailable, false);
assert.equal(openMissingResult.outfitContext.complete, false);
assert.equal(openMissingResult.outfitContext.weather.current.rainProbabilityAvailable, false);
assert.equal(run({ ...open, stale: true }).outfitContext.reliable, false);
assert.equal(run(open, Date.parse("2026-12-08T23:45:00+09:00")).outfitContext.reliable, false);

const kmaItems = (date, time, fields) => Object.entries(fields).map(([category, fcstValue]) => ({
  baseDate: "20261208", baseTime: "1700", fcstDate: date, fcstTime: time, category, fcstValue,
}));
const kmaDry = { TMP: "0", POP: "0", PCP: "강수없음", WSD: "0", PTY: "0", SKY: "1", REH: "70" };
const kmaWet = { TMP: "-20", POP: "100", PCP: "10mm", WSD: "12", PTY: "1", SKY: "4", REH: "90" };
const kmaRows = [...kmaItems("20261208", "2200", kmaWet), ...kmaItems("20261208", "2300", kmaDry), ...kmaItems("20261209", "0000", kmaWet)];
const kma = normalizeKmaWeather(kmaRows, { ...options, timezone: "+09:00" });
assert.equal(kma.timezone, "Asia/Seoul");
const kmaResult = run(kma);
assert.equal(kmaResult.outfitContext.currentBasis, "forecast");
assert.equal(kmaResult.outfitContext.observedLabel, undefined, "forecast interval is not an observation");
assert.equal(kmaResult.outfitContext.complete, true);
assert.equal(kmaResult.outfitContext.reliable, true);
assert.deepEqual(kmaResult.outfitContext.temperature, { value: 0, basis: "air" });
assert.equal(kmaResult.outfitContext.weather.hourly.length, 1);
assert.equal(kmaResult.outfitContext.weather.current.windMs, 0);
assert.equal(kmaResult.outfitContext.weather.current.condition, "clear");
assert.doesNotMatch(kmaResult.outfit.decisionText, /비에 대비|우산|비 예보|강수 가능/);
assert.equal(run({ ...kma, timezone: "+09:00" }).outfitContext.complete, true, "legacy Korea offset retained semantically");
assert.equal(run({ ...kma, stale: true }).outfitContext.reliable, false);
assert.equal(run(normalizeKmaWeather(kmaItems("20261209", "0000", kmaWet), options)).outfitContext.currentAvailable, false);
const kmaPartial = normalizeKmaWeather(kmaItems("20261208", "2300", { TMP: 0, PCP: "-", PTY: 0 }), options);
assert.equal(run(kmaPartial).outfitContext.complete, false);
assert.equal(run(kmaPartial).outfitContext.currentAvailable, true);
assert.equal(run(kmaPartial).outfitContext.weather.current.rainProbabilityAvailable, false);
assert.equal(kmaPartial.hourly[0].available.precipitation, true);
assert.equal(normalizeKmaWeather(kmaItems("20261208", "2300", { TMP: 0 }), options).hourly[0].available.precipitation, false);

const state = readFileSync("apps/mobile/src/state/useWeatherOnAppState.ts", "utf8");
assert.match(state, /Platform\.OS === "ios" \|\| Platform\.OS === "android"\s*\? \{ \.\.\.base, \.\.\.buildTodayOutfit/, "native outfit uses remaining local day");
assert.match(state, /\{ \.\.\.base, outfit: state\.outfit, outfitContext: state\.outfitContext \}/, "Home and detail use the same outfit and weather context");
console.log("PASS: Android and iOS outfit scope; KMA forecast interval, Open-Meteo location-wall timestamps, next-day cutoff, real zero, incomplete data and stale provenance.");
