import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const moduleConfig = JSON.parse(read("apps/mobile/modules/weatheron-widget-data/expo-module.config.json"));
const appState = read("apps/mobile/src/state/useWeatherOnAppState.ts");
const provider = read("apps/mobile/modules/weatheron-widget-data/android/src/main/java/com/weatheron/widgetdata/WeatherONWidgetProvider.kt");
const manifest = read("apps/mobile/modules/weatheron-widget-data/android/src/main/AndroidManifest.xml");
const widgetInfo = read("apps/mobile/modules/weatheron-widget-data/android/src/main/res/xml/weatheron_widget_info.xml");

assert.ok(moduleConfig.platforms.includes("android"));
assert.deepEqual(moduleConfig.android.modules, ["com.weatheron.widgetdata.WeatheronWidgetDataModule"]);
assert.match(appState, /Platform\.OS !== "ios" && Platform\.OS !== "android"/u);
assert.match(provider, /selectedDestinationId/u);
assert.match(provider, /WeatherONWidgetProvider::class\.java/u);
assert.match(manifest, /android\.appwidget\.action\.APPWIDGET_UPDATE/u);
assert.match(widgetInfo, /android:updatePeriodMillis="1800000"/u);

// Execute the actual delivery effect. A slow alert or unrelated destination
// should not hold up the location the user sees on their home screen.
const marker = appState.indexOf("if (widgetSnapshotContentKeyRef.current ===");
const start = appState.lastIndexOf("  useEffect(() => {", marker);
const end = appState.indexOf("\n  }, [", marker);
assert.ok(start >= 0 && end > start);
const body = appState.slice(start + "  useEffect(() => {".length, end);
const deliveries = [];
const context = {
  appStateHydrated: true, Platform: { OS: "android" }, isWeatherLoading: false,
  weatherProviderResult: { current: { locationId: "origin", source: "kma" }, pendingLocationIds: [] },
  activeWeatherLocation: { locationId: "origin" },
  widgetSnapshotContentKeyRef: { current: "" }, androidWidgetSelectionKeyRef: { current: "" },
  widgetSnapshotContentKey: "first",
  widgetStoreSnapshot: { selectedDestinationId: "old-destination", selectedDestinationName: "A",
    current: { id: "origin", temperatureC: 5, temperatureAvailable: true },
    destinations: [{ id: "old-destination", temperatureC: 8 }, { id: "destination", temperatureC: 9 }] },
  saveWeatheronWidgetSnapshot: snapshot => { deliveries.push(snapshot); return true; },
};
const deliver = () => new Function(...Object.keys(context), body)(...Object.values(context));
deliver();
assert.equal(deliveries.length, 1);
context.isWeatherLoading = true;
context.weatherProviderResult.pendingLocationIds = ["old-destination"];
deliver();
assert.equal(deliveries.length, 1, "same selection keeps its previous verified reading during refresh");
context.widgetStoreSnapshot = { ...context.widgetStoreSnapshot, selectedDestinationId: "destination", selectedDestinationName: "B" };
context.widgetSnapshotContentKey = "second";
context.weatherProviderResult.pendingLocationIds = ["destination"];
deliver();
deliver();
assert.equal(deliveries.length, 2, "new pending selection delivers its placeholder exactly once");
assert.equal(deliveries[1].selectedDestinationId, "destination");
assert.equal(deliveries[1].selectedDestinationName, "B");
assert.equal(deliveries[1].destinations.some(item => item.id === "destination"), false, "pending B must not expose old weather");
assert.equal(context.widgetStoreSnapshot.destinations.length, 2, "do not mutate the source snapshot");
context.weatherProviderResult.pendingLocationIds = ["other"];
deliver();
deliver();
assert.equal(deliveries.length, 3, "deliver ready B once while another request is pending");
assert.equal(deliveries[2].destinations.find(item => item.id === "destination").temperatureC, 9);
context.widgetStoreSnapshot = { ...context.widgetStoreSnapshot, selectedDestinationId: undefined, selectedDestinationName: undefined };
context.widgetSnapshotContentKey = "origin";
context.weatherProviderResult.pendingLocationIds = ["origin"];
deliver();
assert.equal(deliveries.length, 4, "clearing selection replaces B immediately, even while origin is loading");
assert.equal(deliveries[3].current.temperatureAvailable, false);
assert.equal(deliveries[3].current.conditionAvailable, false);
context.weatherProviderResult.pendingLocationIds = ["other"];
deliver();
assert.equal(deliveries.length, 5, "origin becomes ready");
assert.equal(deliveries[4].current.temperatureAvailable, true);
context.weatherProviderResult.current.locationId = "old";
context.widgetSnapshotContentKey = "switch-location";
context.isWeatherLoading = false;
deliver();
assert.equal(deliveries.length, 5, "do not attach old observations to the new location");
context.weatherProviderResult.current.locationId = "origin";
context.Platform.OS = "ios";
context.weatherProviderResult.current.source = "fallback";
deliver();
assert.equal(deliveries.length, 5, "iOS must still reject launch fallback");
assert.match(appState, /snapshot\.selectedDestinationId = selectedSavedDestination\.place\.id/u);
assert.match(provider, /selectedId\.isNotBlank\(\) && selected == null[\s\S]*WidgetViewData\.placeholder[\s\S]*Uri\.encode\(selectedId\)/u);
assert.match(provider, /isCachedObservation\([\s\S]*weatherSource/u);
assert.doesNotMatch(provider, /import java\.time\./u);
console.log("Android widget wiring, selection and delivery checks passed.");

const res = "apps/mobile/modules/weatheron-widget-data/android/src/main/res";
const compact = read(res + "/layout/weatheron_widget_compact.xml");
const wide = read(res + "/layout/weatheron_widget.xml");
for (const view of [compact, wide]) {
  for (const id of ["root", "location", "temperature", "condition", "departure"]) {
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
assert.match(provider, /weatheron_widget_compact_summary, departure \?: displayedTemperature, condition/u);
// The saved state is not part of the condition row, which disappears with large text.
assert.match(compact, /@\+id\/weatheron_widget_saved"[\s\S]*android:text="@string\/weatheron_widget_saved"/u);
assert.match(provider, /setViewVisibility\(R\.id\.weatheron_widget_saved, if \(snapshot\.cached\) View\.VISIBLE else View\.GONE\)/u);
assert.match(provider, /snapshot\.updatedLabel\.ifBlank[\s\S]*?snapshot\.cached[\s\S]*?weatheron_widget_saved/u);
assert.match(provider, /selected == null\) null else widgetDepartureTime\([\s\S]*?"routeExpiresAt"[\s\S]*?"routeStale"/u);
assert.match(provider, /setViewVisibility\(R\.id\.weatheron_widget_departure, if \(departure != null\) View\.VISIBLE else View\.GONE\)/u);
assert.match(provider, /wide \|\| !snapshot\.routeRequiresConfirmation/u);
assert.match(provider, /if \(confirmRoute\) context\.getString\(R\.string\.weatheron_widget_check_service\)/u);
assert.match(provider, /hasWeather && !location\.optBoolean\("preparationUnavailable"\)/u);
// Check the smallest supported host size at and around the two-row transition.
// This is a line-height budget; actual font and launcher metrics vary.
const compactHeight = Number(widgetInfo.match(/android:minResizeHeight="(\d+)dp"/u)[1]);
const compactPadding = [...compact.matchAll(/android:padding(?:Top|Bottom)="(\d+)dp"/gu)]
  .reduce((sum, match) => sum + Number(match[1]), 0);
const compactRules = Object.fromEntries([...provider.matchAll(
  /boundedSize\(R\.id\.weatheron_widget_(\w+), (\d+)f, (?:if \(compactLargeText\) (\d+)f else )?(\d+)f\)/gu,
)].map(([, id, sp, large, normal]) => [id, { sp: Number(sp), large: Number(large ?? normal), normal: Number(normal) }]));
const compactSize = (id, scale) => {
  const label = compact.match(new RegExp('<TextView[^>]+id="@\\+id/weatheron_widget_' + id + '"[^>]+>'))[0];
  assert.match(label, /android:includeFontPadding="false"/u);
  const sp = Number(label.match(/android:textSize="(\d+)sp"/u)[1]);
  const rule = compactRules[id];
  assert.equal(sp, rule.sp, "XML and applied size must agree for " + id);
  return Math.min(sp * scale, scale >= 1.5 ? rule.large : rule.normal);
};
for (const scale of [1, 1.3, 1.49, 1.5, 2]) {
  const header = Math.max(compactSize("location", scale), compactSize("saved", scale));
  const primary = Math.max(compactSize("temperature", scale), compactSize("departure", scale));
  const condition = scale >= 1.5 ? 0 : compactSize("condition", scale);
  const height = compactPadding + [header, primary, condition].reduce((sum, sp) => sum + Math.ceil(sp * 1.3), 0);
  assert.ok(height <= compactHeight, "Compact Android widget over budget at " + scale);
}
for (const folder of ["values", "values-ko", "values-ja"]) {
  const localized = read(res + "/" + folder + "/strings.xml");
  assert.match(localized, /name="weatheron_widget_saved">[^<%]+</u);
  assert.match(localized, /name="weatheron_widget_departure">[^<]*%1\$s[^<]*</u);
}
assert.match(provider, /location\.optString\("weatherValidInstant"\)/u);
assert.match(provider, /location\.optString\("weatherValidTimeZone"\)/u);
assert.match(provider, /location\.optBoolean\("weatherStale"\)/u);
assert.match(provider, /stale \|\| priorDay/u);
assert.doesNotMatch(provider, /store\.optString\("updatedAt"\)/u);
assert.match(provider, /temperatureC = null[\s\S]+rainProbabilityPct = null/u);
assert.match(provider, /weatheron_widget_root, pendingIntent/u);

const { stripTypeScriptTypes } = await import("node:module");
const { brandPalettes } = await import("data:text/javascript;base64," + Buffer.from(
  stripTypeScriptTypes(read("apps/mobile/src/theme/brandPalette.ts"))
).toString("base64"));
function luminance(hex) {
  const channels = hex.match(/.{2}/g).map(x => parseInt(x, 16) / 255)
    .map(x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
for (const folder of ["values", "values-night"]) {
  const colors = Object.fromEntries([...read(res + "/" + folder + "/colors.xml")
    .matchAll(/name="weatheron_widget_(\w+)">#([0-9A-F]{6})</gu)].map(([, name, hex]) => [name, hex]));
  const palette = folder === "values" ? brandPalettes.light : brandPalettes.dark;
  for (const [key, token] of Object.entries({
    background: "surface", elevated: "elevated", text: "text", subtle: "muted", accent: "actionLabel",
    action: "action", sky: "sky", warning: "warm", border: "border",
  })) {
    assert.equal("#" + colors[key], palette[token], folder + " " + key);
  }
  for (const key of ["text", "subtle", "accent", "action", "sky", "warning"]) {
    for (const endpoint of ["background", "elevated"]) {
      const light = [luminance(colors[endpoint]), luminance(colors[key])].sort((a, b) => b - a);
      assert.ok((light[0] + 0.05) / (light[1] + 0.05) >= 4.5, folder + " " + key + " on " + endpoint);
    }
  }
}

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
assert.equal(actual.weatherSource, "kma");
const onlyFutureKma = make({ ...weather, stale: true, observedAt: "2026-12-15T13:15:00Z", current: { ...weather.current, tempAvailable: false, feelsLikeAvailable: false, rainProbabilityAvailable: false, windAvailable: false, humidityAvailable: false, atmosphere: { conditionAvailable: false } } });
assert.equal(onlyFutureKma.weatherValidInstant, undefined, "a future forecast is not a current widget observation");
assert.equal(make({ ...weather, source: "cache" }).weatherStale, true);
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
