import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const moduleConfig = JSON.parse(read("apps/mobile/modules/weatheron-widget-data/expo-module.config.json"));
const detail = read("apps/mobile/src/screens/WeatherDetailScreen.tsx");
const appState = read("apps/mobile/src/state/useWeatherOnAppState.ts");
const provider = read("apps/mobile/modules/weatheron-widget-data/android/src/main/java/com/weatheron/widgetdata/WeatherONWidgetProvider.kt");
const manifest = read("apps/mobile/modules/weatheron-widget-data/android/src/main/AndroidManifest.xml");
const widgetInfo = read("apps/mobile/modules/weatheron-widget-data/android/src/main/res/xml/weatheron_widget_info.xml");

assert.ok(moduleConfig.platforms.includes("android"));
assert.deepEqual(moduleConfig.android.modules, ["com.weatheron.widgetdata.WeatheronWidgetDataModule"]);
assert.match(detail, /Platform\.OS === "android" \? null : getUvIndexSummary/u);
assert.match(appState, /Platform\.OS !== "ios" && Platform\.OS !== "android"/u);
assert.match(provider, /selectedDestinationId/u);
assert.match(provider, /WeatherONWidgetProvider::class\.java/u);
assert.match(manifest, /android\.appwidget\.action\.APPWIDGET_UPDATE/u);
assert.match(widgetInfo, /android:updatePeriodMillis="1800000"/u);

console.log("Android widget wiring and Android-only UV cleanup checks passed.");

const res = "apps/mobile/modules/weatheron-widget-data/android/src/main/res";
const compact = read(res + "/layout/weatheron_widget_compact.xml");
const wide = read(res + "/layout/weatheron_widget.xml");
for (const view of [compact, wide]) {
  for (const id of ["root", "location", "temperature", "condition"]) {
    assert.match(view, new RegExp("@\\+id/weatheron_widget_" + id + '"'));
  }
  assert.doesNotMatch(view, /mascot|onby|<ImageView/iu);
  assert.match(view, /@string\/weatheron_widget_missing/u);
}
assert.doesNotMatch(compact, /weatheron_widget_(detail|preparation|updated)/u);
assert.match(wide, /weatheron_widget_detail/u);
assert.match(wide, /weatheron_widget_preparation/u);
assert.match(provider, /RemoteViews\(mapOf\([\s\S]+layout\(false\)[\s\S]+layout\(true\)/u);
assert.match(provider, /onAppWidgetOptionsChanged/u);
assert.match(provider, /val compactLargeText = !wide && fontScale >= 1\.5f/u);
assert.match(provider, /setViewVisibility\(R\.id\.weatheron_widget_condition, if \(compactLargeText\) View\.GONE/u);
assert.doesNotMatch(provider, /setViewVisibility\(R\.id\.weatheron_widget_location/u);
assert.match(provider, /weatheron_widget_compact_summary, displayedTemperature, condition/u);
assert.match(provider, /location\.optString\("weatherValidInstant"\)/u);
assert.match(provider, /location\.optString\("weatherValidTimeZone"\)/u);
assert.match(provider, /location\.optBoolean\("weatherStale"\)/u);
assert.match(provider, /stale \|\| priorDay/u);
assert.doesNotMatch(provider, /store\.optString\("updatedAt"\)/u);
assert.match(provider, /temperatureC = null[\s\S]+rainProbabilityPct = null/u);
assert.match(provider, /weatheron_widget_root, pendingIntent/u);

const palette = read("apps/mobile/src/theme/ambientSurface.ts");
function luminance(hex) {
  const channels = hex.match(/.{2}/g).map(x => parseInt(x, 16) / 255)
    .map(x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
for (const folder of ["values", "values-night"]) {
  const colors = Object.fromEntries([...read(res + "/" + folder + "/colors.xml")
    .matchAll(/name="weatheron_widget_(\w+)">#([0-9A-F]{6})</gu)].map(([, name, hex]) => [name, hex]));
  for (const hex of Object.values(colors)) assert.ok(palette.includes("#" + hex));
  for (const key of ["text", "subtle", "accent"]) {
    const light = [luminance(colors.background), luminance(colors[key])].sort((a, b) => b - a);
    assert.ok((light[0] + 0.05) / (light[1] + 0.05) >= 4.5, folder + " " + key);
  }
}

const { stripTypeScriptTypes } = await import("node:module");
const snapshotSource = read("apps/mobile/src/providers/widgetSnapshot.shared.ts").replace(/^import[\s\S]*?;\n/gmu, "");
const helpers = "const resolveWeatherTimeZone=()=> 'Asia/Seoul', getConditionLabel=x=>x, translateText=x=>x;";
const { createWeatheronWidgetLocationSnapshot, widgetWeatherValidInstant } = await import(
  "data:text/javascript;base64," + Buffer.from(helpers + stripTypeScriptTypes(snapshotSource)).toString("base64")
);
assert.equal(widgetWeatherValidInstant("2026-12-15T22:15", 9 * 3600), "2026-12-15T13:15:00.000Z");
assert.equal(widgetWeatherValidInstant("2026-12-15T22:15", -5 * 3600), "2026-12-16T03:15:00.000Z");
assert.equal(widgetWeatherValidInstant("2026-12-15T22:15+09:00"), "2026-12-15T13:15:00.000Z");
assert.equal(widgetWeatherValidInstant("2026-12-15T13:15:00Z"), "2026-12-15T13:15:00.000Z");
for (const invalid of ["", "1970-01-01T00:00:00Z", "2026-02-31T22:15Z", "2026-12-15T22:15"]) {
  assert.equal(widgetWeatherValidInstant(invalid), undefined);
}
const weather = {
  source: "kma", locationId: "test", locationName: "서울", countryCode: "KR", hourly: [],
  current: { tempC: 0, feelsLikeC: 0, rainProbabilityPct: 0, windMs: 0, condition: "clear" },
};
const make = (w) => createWeatheronWidgetLocationSnapshot(w, { items: {}, variant: "basic" }, { level: "none" });
const actual = make(weather);
const tokyo = make({
  ...weather, source: "openmeteo", observedAt: "2026-12-15T22:15",
  observedAtUtcOffsetSeconds: 32400, timezone: "Asia/Tokyo", stale: true,
});
assert.equal(tokyo.observedAt, "2026-12-15T22:15");
assert.equal(tokyo.weatherValidInstant, "2026-12-15T13:15:00.000Z");
assert.equal(tokyo.weatherValidTimeZone, "Asia/Tokyo");
assert.equal(tokyo.weatherStale, true);
assert.equal(make({ ...weather, source: "fallback", observedAt: "2026-12-15T13:15:00Z" }).weatherValidInstant, undefined);
assert.equal(actual.temperatureC, 0);
assert.equal(actual.rainProbabilityPct, 0);
assert.equal(actual.temperatureAvailable, true);
assert.equal(actual.rainProbabilityAvailable, true);
const missing = make({ ...weather, current: { ...weather.current, rainProbabilityAvailable: false, tempAvailable: false } });
assert.equal(missing.temperatureAvailable, false);
assert.equal(missing.rainProbabilityAvailable, false);
assert.equal(missing.conditionAvailable, true);
for (const failed of [{ ...weather, source: "fallback" }, { ...weather, locationUnverified: true }]) {
  const snapshot = make(failed);
  assert.equal(snapshot.temperatureAvailable, false);
  assert.equal(snapshot.feelsLikeAvailable, false);
  assert.equal(snapshot.rainProbabilityAvailable, false);
  assert.equal(snapshot.conditionAvailable, false);
}
console.log("Android widget layout, palette contrast and unavailable-weather checks passed.");
