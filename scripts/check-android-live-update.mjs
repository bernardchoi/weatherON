import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const [native, manifest, strings, platform, appState, screen] = await Promise.all([
  read("apps/mobile/modules/weatheron-widget-data/android/src/main/java/com/weatheron/widgetdata/WeatherONDepartureNotification.kt"),
  read("apps/mobile/modules/weatheron-widget-data/android/src/main/AndroidManifest.xml"),
  read("apps/mobile/modules/weatheron-widget-data/android/src/main/res/values-ko/strings.xml"),
  read("apps/mobile/src/providers/departureLiveActivity.android.ts"),
  read("apps/mobile/src/state/useWeatherOnAppState.ts"),
  read("apps/mobile/src/screens/DestinationCareScreen.tsx"),
]);

assert.match(native, /Notification\.ProgressStyle/);
assert.match(native, /android\.requestPromotedOngoing/);
assert.match(native, /Notification\.BigTextStyle/);
assert.match(native, /\.setUsesChronometer\(true\)[\s\S]*?\.setChronometerCountDown\(true\)/u);
assert.match(native, /weatheron_departure_title, payload\.departureTimeLabel, payload\.destinationName/u);
assert.match(native, /"unknown" -> R\.string\.weatheron_guidance_unknown/u);
assert.match(native, /"wind", "rain-wind", "unknown" -> R\.color\.weatheron_widget_warning/u);
for (const folder of ["values", "values-ko", "values-ja"]) {
  const localized = await read("apps/mobile/modules/weatheron-widget-data/android/src/main/res/" + folder + "/strings.xml");
  assert.match(localized, /name="weatheron_departure_title">[^<]*%1\$s[^<]*%2\$s</u);
  assert.match(localized, /name="weatheron_guidance_unknown">[^<]+</u);
  assert.match(localized, /name="weatheron_guidance_rain_wind">[^<]{1,24}</u);
}
assert.match(native, /setAndAllowWhileIdle/);
assert.match(native, /R\.string\.weatheron_departure_stop/);
assert.match(strings, />종료</);
assert.doesNotMatch(native, /RemoteViews/);
assert.match(manifest, /POST_PROMOTED_NOTIFICATIONS/);
assert.match(manifest, /WeatherONDepartureReceiver/);
assert.match(platform, /startDepartureActivity/);
assert.match(appState, /Platform\.OS !== "ios" && Platform\.OS !== "android"/);
assert.match(screen, /Platform\.OS === "ios" \|\| Platform\.OS === "android"/);

console.log("Android 출발 실시간 업데이트 정적 검증 통과");

assert.doesNotMatch(native, /import java\.time\./u);
assert.match(native, /SDK_INT >= Build\.VERSION_CODES\.O[\s\S]+Notification\.Builder\(context, CHANNEL_ID\)[\s\S]+Notification\.Builder\(context\)/u);
assert.match(native, /setTimeoutAfter\(/u);
assert.match(native, /getNotificationChannel\(CHANNEL_ID\)\?\.importance != NotificationManager\.IMPORTANCE_NONE/u);
assert.match(native, /setDeleteIntent\(stop\)/u);
assert.match(native, /payload\.planKey == planKey/u);

// Exercise the Android reconciliation queue against the same status shape as
// the Expo module. The Android OS alarm clock itself still requires device QA.
const { default: ts } = await import("typescript");
const compile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const shared = {};
new Function("exports", compile(await read("apps/mobile/src/providers/departureLiveActivity.shared.ts")))(shared);
let now = Date.parse("2026-11-01T21:00:00Z");
const trip = {
  destinationId: "work", destinationName: "Office", departureAt: "2026-11-01T22:50:00.000Z",
  departureTimeLabel: "07:50", guidance: "Umbrella", guidanceSymbol: "umbrella.fill",
  deepLink: "weatheron://destination?id=work",
};
const idle = { supported: true, enabled: true, active: false, scheduled: false, automaticStartSupported: true };
let status = idle;
const starts = [];
const bridge = {
  getDepartureActivityStatus: async () => JSON.stringify(status),
  startDepartureActivity: async json => {
    const input = JSON.parse(json);
    starts.push(input.destinationId);
    const active = shared.isDepartureLiveActivityAutoWindow(input.departureAt, now);
    status = { ...idle, ...input, active, scheduled: !active };
    return JSON.stringify(status);
  },
  endDepartureActivity: async () => { status = idle; return true; },
};
const provider = {};
new Function("exports", "require", "Date", compile(platform))(provider, name => {
  if (name === "./departureLiveActivity.shared") return shared;
  if (name.includes("WeatheronWidgetDataModule")) return { __esModule: true, default: bridge };
  throw new Error("Unexpected dependency " + name);
}, class extends Date { static now() { return now; } });
const sync = provider.syncAutomaticDepartureLiveActivity;
assert.equal((await sync(trip)).scheduled, true);
const other = { ...trip, destinationId: "station" };
assert.equal((await sync(other)).destinationId, "work", "a preview leaves the previous plan alone");
assert.deepEqual(starts, ["work"]);
assert.equal((await sync({ ...other, replaceExistingActivity: true })).destinationId, "station");
now += 55 * 60_000;
assert.equal((await sync(other)).active, true, "resume catches a delayed scheduled start");
await sync({ ...other, departureAt: "2026-11-02T07:50:00+09:00" });
assert.deepEqual(starts, ["work", "station", "station"], "equivalent instants do not restart an active countdown");
await sync(null);
await Promise.all([sync(trip), sync(null)]);
assert.deepEqual(starts, ["work", "station", "station"], "a superseded queued trip never reaches native");
assert.equal(status.active || status.scheduled, false);
console.log("Android departure preview, replacement, delayed activation and cancellation checks passed.");

const settingsAction = screen.match(/const liveActivityNeedsPermission = [\s\S]*?const CountdownRow = [^;]+;/u)?.[0];
assert.ok(settingsAction);
const opened = [];
const actionFor = (android, destinationCareEnabled, departureActivityStatus, fail = false) => {
  const bindings = {
    android, destinationCareEnabled, departureActivityStatus,
    FeedbackPressable: "button", LocalizedView: "status",
    Linking: { openSettings: async () => { opened.push("device"); if (fail) throw new Error("unsupported"); } },
    onOpenAlertSettings: (returnTo, focus) => opened.push([returnTo, focus]),
  };
  return new Function(...Object.keys(bindings), settingsAction + "\nreturn { openCountdownSettings, CountdownRow };")(...Object.values(bindings));
};
const denied = { supported: true, enabled: false };
for (const row of [
  actionFor(false, true, denied),
  actionFor(true, false, denied),
  actionFor(true, true, { supported: false, enabled: false }),
  actionFor(true, true, { supported: true, enabled: true }),
]) {
  assert.equal(row.CountdownRow, "status");
  assert.equal(row.openCountdownSettings, undefined);
}
const blocked = actionFor(true, true, denied);
assert.equal(blocked.CountdownRow, "button");
assert.deepEqual(opened, [], "settings opens only on a user press");
await blocked.openCountdownSettings();
await actionFor(true, true, denied, true).openCountdownSettings();
assert.deepEqual(opened, ["device", "device", ["G2", "destination"]]);
assert.match(screen, /<CountdownRow[\s\S]*accessibilityRole=\{openCountdownSettings \? "button" : undefined\}[\s\S]*onPress=\{openCountdownSettings\}/u);
console.log("Android countdown permission recovery and settings fallback passed.");
