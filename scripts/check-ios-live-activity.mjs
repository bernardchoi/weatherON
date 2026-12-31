import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const appConfig = JSON.parse(read("apps/mobile/app.json"));
const appPlist = read("apps/mobile/ios/WeatherON/Info.plist");
const attributes = read("apps/mobile/modules/weatheron-widget-data/ios/WeatherONDepartureActivityAttributes.swift");
const nativeModule = read("apps/mobile/modules/weatheron-widget-data/ios/WeatheronWidgetDataModule.swift");
const liveActivity = read("apps/mobile/ios/WeatherONWidget/WeatherONDepartureLiveActivity.swift");
const widgetBundle = read("apps/mobile/ios/WeatherONWidget/WeatherONWidget.swift");
const destinationScreen = read("apps/mobile/src/screens/DestinationCareScreen.tsx");
const appState = read("apps/mobile/src/state/useWeatherOnAppState.ts");
const appStateHelpers = read("apps/mobile/src/state/appStateHelpers.ts");
const liveActivityProvider = read("apps/mobile/src/providers/departureLiveActivity.ios.ts");
const liveActivityShared = read("apps/mobile/src/providers/departureLiveActivity.shared.ts");
const iosWidgetSnapshot = read("apps/mobile/src/providers/widgetSnapshot.ios.ts");
const sharedWidgetSnapshot = read("apps/mobile/src/providers/widgetSnapshot.shared.ts");
const project = read("apps/mobile/ios/WeatherON.xcodeproj/project.pbxproj");
const configureTarget = read("apps/mobile/ios/scripts/configure-widget-target.rb");

assert.equal(appConfig.expo.ios.infoPlist.NSSupportsLiveActivities, true);
assert.match(appPlist, /<key>NSSupportsLiveActivities<\/key>\s*<true\/>/u);

for (const field of ["destinationName", "departureAt", "departureTimeLabel", "guidance"]) {
  assert.match(attributes, new RegExp(`let ${field}:`, "u"), `ActivityKit field missing: ${field}`);
}

assert.match(nativeModule, /ActivityAuthorizationInfo\(\)\.areActivitiesEnabled/u);
assert.match(nativeModule, /AsyncFunction\("startDepartureActivity"\)/u);
assert.match(nativeModule, /pushType: \.token/u);
assert.match(nativeModule, /staleDate: departureAt/u);
assert.match(nativeModule, /dismissalPolicy: \.immediate/u);
assert.match(nativeModule, /recoverLongExpiredDepartureActivities/u);
assert.match(nativeModule, /activityState == \.stale/u);
assert.match(nativeModule, /activityState == \.pending/u);
assert.match(nativeModule, /if #available\(iOS 26\.0, \*\), startAt > Date\(\)/u);
assert.match(nativeModule, /alertConfiguration: alert/u);
assert.match(nativeModule, /await activity\.update\(content\)/u);
assert.match(nativeModule, /endOtherDepartureActivities\(keeping: activity\.id\)/u);

assert.match(liveActivity, /ActivityConfiguration\(for: WeatherONDepartureActivityAttributes\.self\)/u);
assert.match(liveActivity, /timerInterval: Date\(\)\.\.\.max\(Date\(\), departureAt\)/u);
assert.match(liveActivity, /case compact/u);
assert.match(liveActivity, /case expanded/u);
assert.match(liveActivity, /case lockScreen/u);
assert.match(liveActivity, /style == \.expanded && phase != \.upcoming/u);
assert.match(liveActivity, /ViewThatFits\(in: \.horizontal\)\s*\{\s*Text\(LocalizedStringKey\(regular\)\)\.fixedSize\(horizontal: true, vertical: false\)\s*Text\(LocalizedStringKey\(compact\)\)/u);
assert.match(liveActivity, /ViewThatFits\(in: \.horizontal\)\s*\{\s*destinationRow\(presentation\.time\)\.fixedSize\(horizontal: true, vertical: false\)\s*destinationRow\(presentation\.timeLabel\)/u);
assert.match(liveActivity, /case \.expanded:\s*return showsExpandedStatus \? 120 : 68/u);
assert.match(liveActivity, /WeatherONDepartureGuidanceIcon/u);
assert.doesNotMatch(liveActivity, /location\.north\.fill/u);
assert.doesNotMatch(liveActivity, /Image\(systemName: "timer"\)/u);
assert.match(liveActivity, /if isStale \|\| phase == "expired" \{\s*self = \.expired\s*\} else if isCompleted/u, "Recovery can combine expired phase and isCompleted");
assert.match(liveActivity, /phase == \.upcoming \? weatherONDepartureLocalized\("출발까지"\) : "WeatherON"/u);
assert.match(liveActivity, /phase == \.expired \? "exclamationmark\.circle\.fill" : "clock\.fill"/u);
assert.match(liveActivity, /phase == \.expired \? palette\.warning : palette\.accent/u);
assert.match(liveActivity, /WeatherONDepartureHeader\(phase: presentation\.phase, palette: departurePalette\)\s*\.padding\(\.leading, 18\)/u);
assert.match(liveActivity, /style: \.expanded\s*\)\s*\.padding\(\.trailing, 18\)/u);
assert.match(liveActivity, /WeatherONDepartureSummary\(presentation: presentation, palette: departurePalette\)\s*\.padding\(\.horizontal, 18\)/u);
assert.match(liveActivity, /timeLabel = context\.state\.departureTimeLabel \?\? context\.attributes\.departureTimeLabel/u);
assert.match(liveActivity, /case \.expired:\s*guidance = weatherONDepartureLocalized\("activity\.guidance\.expired"\)/u);
assert.match(liveActivity, /\[destination, time, guidance\]\.joined/u);
assert.match(liveActivity, /\.accessibilityLabel\(Text\(presentation\.accessibilitySummary\)\)/u);
assert.match(liveActivity, /\.accessibilityValue\(timer\)/u);
assert.match(liveActivity, /Text\(presentation\.guidance\)[\s\S]*?\.lineLimit\(2\)\s*\.minimumScaleFactor\(0\.85\)/u);
for (const locale of ["ko", "en", "ja"]) {
  const strings = read(`apps/mobile/ios/WeatherONWidget/${locale}.lproj/Localizable.strings`);
  for (const key of ["출발 시각 지남", "activity.compact.now", "guidance.unknown", "activity.guidance.wind", "activity.guidance.rain-wind", "activity.guidance.expired"]) {
    assert.ok(strings.includes(`"${key}"`), `${locale} needs the Live Activity string ${key}`);
  }
  assert.match(strings, /"activity\.depart-at"\s*=\s*"[^"]*%@[^"]*"/u);
}
assert.match(liveActivity, /context\.attributes\.destinationName/u);
assert.match(liveActivity, /context\.attributes\.departureTimeLabel/u);
assert.match(liveActivity, /context\.state\.guidance/u);
assert.match(liveActivity, /context\.isStale/u);
assert.match(liveActivity, /context\.state\.guidanceSymbol/u);
assert.doesNotMatch(liveActivity, /systemName: "cloud\.rain\.fill"/u);
assert.match(widgetBundle, /WeatherONDepartureLiveActivity\(\)/u);
assert.doesNotMatch(widgetBundle, /return entry\.hasSharedSnapshot \? entry : \.placeholder/u);
assert.match(widgetBundle, /if !entry\.hasSharedSnapshot/u);
assert.doesNotMatch(widgetBundle, /context\.isPreview \? \.placeholder/u);
assert.match(widgetBundle, /Library\/Application Support\/WeatherONWidget\/weatheron-widget-store-v2\.json/u);
assert.match(widgetBundle, /fileStore\.updatedAt > defaultsStore\.updatedAt \? fileStore : defaultsStore/u);
assert.match(widgetBundle, /let kind = "WeatherONLocationWidgetV4"/u);
assert.match(widgetBundle, /AppIntentConfiguration\(/u);
assert.match(widgetBundle, /intent: WeatherONWidgetConfigurationIntent\.self/u);
assert.match(widgetBundle, /WeatherONConfigurableWidget\(\)/u);
assert.doesNotMatch(widgetBundle, /WeatherONWeatherWidgetV2/u);
assert.doesNotMatch(widgetBundle, /WeatherONLocationWidgetV3/u);
assert.doesNotMatch(widgetBundle, /StaticConfiguration\(/u);
assert.doesNotMatch(widgetBundle, /WeatherONWidget\(\)/u);
assert.match(widgetBundle, /struct WeatherONWidgetConfigurationIntent: WidgetConfigurationIntent/u);
assert.match(widgetBundle, /var location: WeatherONLocationEntity\?/u);
assert.match(widgetBundle, /location = WeatherONLocationEntity\(/u);
assert.match(widgetBundle, /init\(location: WeatherONLocationEntity\)/u);
assert.match(widgetBundle, /suggestedEntities\(\)/u);
assert.match(widgetBundle, /store\.destinations\.map/u);
assert.match(widgetBundle, /\.contentMarginsDisabled\(\)/u);
assert.match(widgetBundle, /private enum WeatherONSolarClock/u);
assert.match(widgetBundle, /nextSolarTransition\(after: solarCursor\)/u);
assert.match(widgetBundle, /isNight \? "night" : "sun"/u);
assert.match(widgetBundle, /location\.isNight\(for: hour\.time, relativeTo: referenceDate\)/u);
assert.match(widgetBundle, /WeatherONWidgetPalette\(colorScheme: colorScheme, isNight: isNight\)/u);
assert.match(widgetBundle, /\.weatherONWidgetBackground\(\s*condition: entry\.location\.condition,\s*isNight: isNight/u);
assert.match(nativeModule, /widgetKind = "WeatherONLocationWidgetV4"/u);
assert.match(nativeModule, /WidgetCenter\.shared\.reloadTimelines\(ofKind: widgetKind\)/u);
assert.doesNotMatch(nativeModule, /WeatherONWeatherWidgetV2/u);
assert.doesNotMatch(nativeModule, /WeatherONLocationWidgetV3/u);
assert.doesNotMatch(nativeModule, /widgetReloadWorkItem/u);
assert.match(nativeModule, /private func saveWidgetJSON/u);
assert.doesNotMatch(nativeModule, /WidgetCenter\.shared\.reloadAllTimelines\(\)/u);
assert.match(nativeModule, /Library\/Application Support\/WeatherONWidget\/weatheron-widget-store-v2\.json/u);
assert.match(nativeModule, /createDirectory\(/u);
assert.match(nativeModule, /Data\(json\.utf8\)/u);
assert.match(nativeModule, /requestDepartureActivity\(attributes: attributes, content: content, pushType: \.token\)/u);
assert.match(nativeModule, /requestDepartureActivity\(attributes: attributes, content: content, pushType: nil\)/u);
assert.match(nativeModule, /pushType: PushType\?/u);

const nativeBuildVersions = [...project.matchAll(/CURRENT_PROJECT_VERSION = (\d+);/gu)].map((match) => match[1]);
assert.ok(nativeBuildVersions.length > 0, "native build version missing");
assert.ok(
  nativeBuildVersions.every((version) => version === appConfig.expo.ios.buildNumber),
  "Expo and native iOS build versions must match",
);

assert.match(destinationScreen, /자동 카운트다운/u);
assert.match(destinationScreen, /repeatDayChip:\s*\{[\s\S]*?flex: 1,[\s\S]*?maxWidth: 48/u);
assert.match(destinationScreen, /알림 일정/u);
assert.doesNotMatch(destinationScreen, /CompareMetric/u);
assert.match(appState, /getDepartureWeatherGuidance/u);
assert.match(destinationScreen, /endDepartureLiveActivity\(\)/u);
assert.doesNotMatch(destinationScreen, /카운트다운 시작/u);
assert.match(appState, /syncAutomaticDepartureLiveActivity\(automaticDepartureActivityInput\)/u);
assert.match(appState, /automaticDepartureActivityInput === undefined/u);
assert.match(appState, /resolveDepartureActivityReconcileValue/u);
assert.match(appState, /resolveDepartureActivityHomeDestination/u);
assert.match(appState, /const homeState = useMemo/u);
assert.match(appState, /departureActivityIntentDestinationId/u);
assert.doesNotMatch(appState, /nativeDepartureActivityStatus/u);
assert.match(appState, /const \[departureActivityReplacementDestinationId, setDepartureActivityReplacementDestinationId\]/u);
assert.match(appState, /const homeDepartureDestination = useMemo\(\(\) => \{\s*return resolveDepartureActivityHomeDestination\([\s\S]*?\);\s*\}, \[committedDepartureDestinationId, savedDestinations, smartCareEnabled\]\);/u);
assert.doesNotMatch(appState, /getDepartureLiveActivityStatus\(\)/u);
assert.match(appState, /departureActivitySyncRevisionRef\.current === syncRevision/u);
assert.match(appState, /replaceExistingActivity: departureActivityReplacementDestinationId === destination\.place\.id/u);
assert.match(appState, /status\.automaticStartSupported/u);
assert.match(appState, /getDepartureLiveActivityActivationDelay\(automaticDepartureActivityInput\.departureAt\)/u);
assert.match(appState, /widgetSnapshotContentKeyRef\.current === widgetSnapshotContentKey/u);
assert.match(appState, /appLifecycleStateRef\.current = nextState/u);
assert.match(appState, /previousState === "background" \|\| previousState === "inactive"/u);
assert.match(appState, /nextState === "active"[\s\S]*?setWeatherRefreshTick\(\(value\) => value \+ 1\)/u);
assert.doesNotMatch(appState, /new Date\(selectedDestinationDepartureAt\)\.getTime\(\) <= nowMinuteTick/u);
assert.match(appStateHelpers, /repeatDays\.includes\(getWeekdayForZonedDate\(arrivalDate\)\)/u);
assert.match(liveActivityProvider, /isDepartureLiveActivityAutoWindow\(input\.departureAt\)/u);
assert.match(liveActivityProvider, /automaticSyncQueue/u);
assert.match(liveActivityProvider, /scheduleRegistrationRetry/u);
assert.match(liveActivityShared, /departureLiveActivityAutoLeadMinutes = 60/u);
assert.match(liveActivityShared, /getDepartureLiveActivityActivationDelay/u);
assert.match(liveActivityShared, /우산 챙겨요/u);
assert.match(liveActivityShared, /가볍게 출발해요/u);
assert.match(iosWidgetSnapshot, /export \* from "\.\/widgetSnapshot\.shared";/u);
for (const field of ["latitude", "longitude", "timeZone"]) {
  assert.match(sharedWidgetSnapshot, new RegExp(`${field}\\?:`, "u"), `Widget solar field missing: ${field}`);
}
assert.match(appState, /coordinate: activeWeatherLocation\.coordinate/u);
assert.match(appState, /timeZone: activeWeatherLocation\.timezone/u);
assert.match(appState, /coordinate: destination\.place\.coordinate/u);
assert.match(appState, /timeZone: destination\.place\.timezone/u);

for (const source of ["WeatherONDepartureLiveActivity.swift", "WeatherONDepartureActivityAttributes.swift"]) {
  assert.match(project, new RegExp(source.replaceAll(".", "\\."), "u"), `Xcode source missing: ${source}`);
  assert.match(configureTarget, new RegExp(source.replaceAll(".", "\\."), "u"), `target setup missing: ${source}`);
}

console.log("iOS Live Activity check passed");
