import assert from "node:assert/strict";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const outDir = join(process.cwd(), ".tmp-check");
const entry = join(outDir, "shared-check-entry.ts");
const bundled = join(outDir, "shared-check-bundle.mjs");
const mobileBundle = join(outDir, "mobile-app-bundle.mjs");
const providerEntry = join(outDir, "mobile-provider-check-entry.ts");
const providerBundle = join(outDir, "mobile-provider-check-bundle.mjs");
const companionEntry = join(outDir, "mobile-companion-check-entry.ts");
const companionBundle = join(outDir, "mobile-companion-check-bundle.mjs");
const reactNativePlatformStub = {
  name: "react-native-platform-stub",
  setup(buildContext) {
    buildContext.onResolve({ filter: /^(react-native|expo-file-system|expo-clipboard|expo-localization)$/ }, (args) => ({
      path: args.path,
      namespace: "weatheron-check",
    }));
    buildContext.onLoad({ filter: /.*/, namespace: "weatheron-check" }, (args) => ({
      contents: args.path === "expo-localization"
        ? 'export const getLocales = () => [{ languageTag: "en-US", languageCode: "en", regionCode: "US" }]; export const getCalendars = () => [{ uses24hourClock: false, timeZone: "UTC" }];'
        : args.path === "expo-file-system"
        ? 'export const Paths = { document: { uri: "file:///check/Documents/" } };'
        : args.path === "expo-clipboard"
          ? 'export async function setStringAsync() {}'
          : 'export const Platform = { OS: "android" }; export const Linking = { openURL: async () => {} }; export const AppState = { addEventListener: () => ({ remove() {} }) }; export const Pressable = () => null; export const Text = () => null; export const TextInput = () => null; export const View = () => null;',
      loader: "js",
    }));
  },
};

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

await writeFile(
  entry,
  `
    import {
      buildDestinationCare,
      calculateFeelsLikeC,
      convertWgs84ToKmaGrid,
      defaultPreferenceProfile,
      evaluateNotificationRules,
      gangneungClearSnapshot,
      kmaForecastFixture,
      normalizeKmaWeather,
      normalizeOpenMeteoWeather,
      normalizeWeatherKitWeather,
      openMeteoFixture,
      presetWardrobe,
      recommendOutfit,
      recommendShoes,
      recommendUmbrella,
      searchFixturePlaces,
      seongsuRainSnapshot,
      weatherKitFixture,
    } from "../packages/shared/src/index.ts";

    const recommendationWeather = { ...seongsuRainSnapshot, source: "kma" as const };
    const dryCommuteSnapshot = {
      ...recommendationWeather,
      id: "weather-seongsu-dry-commute",
      observedAt: "2026-06-26T08:00:00+09:00",
      current: {
        ...seongsuRainSnapshot.current,
        tempC: 24,
        feelsLikeC: 24,
        condition: "clear",
        precipitationMm: 0,
        rainProbabilityPct: 0,
        windMs: 2.2,
      },
      hourly: seongsuRainSnapshot.hourly.map((hour, index) => ({
        ...hour,
        tempC: [24, 25, 26, 24][index] ?? 24,
        rainProbabilityPct: 0,
        precipitationMm: 0,
        windMs: 2.2,
        condition: "clear",
      })),
    };
    const wardrobeWithOwnedDenim = presetWardrobe.map((item) => ({
      ...item,
      owned: item.id === "bottom-wide-denim",
    }));
    const wardrobeWithOwnedWarmLayers = presetWardrobe.map((item) => ({
      ...item,
      owned: item.id === "outer-cardigan" || item.id === "top-striped-long-sleeve",
    }));
    const wardrobeWithOwnedPhotoTop = [
      {
        id: "photo-test-dry-top",
        source: "photo",
        category: "top",
        name: "내 반팔 티셔츠",
        seasons: ["summer"],
        purposes: ["commute", "daily"],
        weatherTags: ["dry", "heat"],
        imageUrl: "file:///wardrobe-photos/photo-test-dry-top.jpg",
        owned: true,
      },
      ...presetWardrobe,
    ];
    const hotHumidLargeSwingSnapshot = {
      ...dryCommuteSnapshot,
      id: "weather-seongsu-hot-humid-large-swing",
      current: {
        ...dryCommuteSnapshot.current,
        tempC: 30,
        feelsLikeC: 35,
        humidityPct: 78,
      },
      hourly: dryCommuteSnapshot.hourly.map((hour, index) => ({
        ...hour,
        tempC: [24, 29, 33, 35][index] ?? 30,
      })),
    };
    const coolLargeSwingSnapshot = {
      ...dryCommuteSnapshot,
      id: "weather-seongsu-cool-large-swing",
      current: {
        ...dryCommuteSnapshot.current,
        tempC: 16,
        feelsLikeC: 15,
        humidityPct: 60,
      },
      hourly: dryCommuteSnapshot.hourly.map((hour, index) => ({
        ...hour,
        tempC: [12, 16, 20, 24][index] ?? 16,
      })),
    };
    const highUvSnapshot = {
      ...dryCommuteSnapshot,
      id: "weather-seongsu-high-uv",
      current: {
        ...dryCommuteSnapshot.current,
        tempC: 25,
        feelsLikeC: 26,
        uvIndex: 8,
      },
    };
    const dustySnapshot = {
      ...dryCommuteSnapshot,
      id: "weather-seongsu-dusty",
      current: {
        ...dryCommuteSnapshot.current,
        condition: "dust",
        pm10: 86,
        pm25: 39,
      },
    };

    const worldwideWeatherKitCases = [
      { timeZone: "America/New_York", forecastStart: "2026-01-15T12:00:00Z" },
      { timeZone: "America/New_York", forecastStart: "2026-07-15T12:00:00Z" },
      { timeZone: "Europe/London", forecastStart: "2026-07-15T12:00:00Z" },
      { timeZone: "Asia/Kathmandu", forecastStart: "2026-01-15T00:00:00Z" },
      { timeZone: "Australia/Adelaide", forecastStart: "2026-07-15T00:00:00Z" },
      { timeZone: "America/St_Johns", forecastStart: "2026-07-15T12:00:00Z" },
      { timeZone: "Pacific/Chatham", forecastStart: "2026-07-15T00:00:00Z" },
      { timeZone: "Pacific/Kiritimati", forecastStart: "2026-08-23T12:00:00Z" },
      { timeZone: "Pacific/Honolulu", forecastStart: "2026-08-23T05:00:00Z" },
    ] as const;

    function normalizeWeatherKitTime(timeZone: string, forecastStart: string) {
      return normalizeWeatherKitWeather({
        ...weatherKitFixture,
        currentWeather: {
          ...weatherKitFixture.currentWeather,
          asOf: forecastStart,
        },
        forecastHourly: {
          hours: [{ ...weatherKitFixture.forecastHourly.hours[0], forecastStart }],
        },
        forecastDaily: undefined,
      }, {
        locationId: "worldwide-" + timeZone,
        locationName: timeZone,
        countryCode: "GLOBAL",
        timezone: timeZone,
      }).hourly[0]?.time;
    }

    const worldwideWeatherKitTimes = worldwideWeatherKitCases.map(({ timeZone, forecastStart }) => ({
      timeZone,
      time: normalizeWeatherKitTime(timeZone, forecastStart),
    }));

    const supportedValuesOf = (Intl as typeof Intl & {
      supportedValuesOf?: (key: "timeZone") => string[];
    }).supportedValuesOf;
    const supportedIanaTimeZones = supportedValuesOf?.("timeZone") ?? worldwideWeatherKitCases.map((item) => item.timeZone);
    const unsupportedIanaTimeZones = supportedIanaTimeZones.filter((timeZone) => {
      const time = normalizeWeatherKitTime(timeZone, "2026-01-15T12:00:00Z");
      return Date.parse(time ?? "") !== Date.parse("2026-01-15T12:00:00Z");
    });
    let invalidWeatherKitTimezoneRejected = false;
    try {
      normalizeWeatherKitTime("Invalid/Zone", "2026-01-15T12:00:00Z");
    } catch {
      invalidWeatherKitTimezoneRejected = true;
    }

    export const results = {
      invalidWeatherKitTimezoneRejected,
      supportedIanaTimeZoneCount: supportedIanaTimeZones.length,
      unsupportedIanaTimeZones,
      worldwideWeatherKitTimes,
      presetWardrobeIds: presetWardrobe.map((item) => item.id),
      outfit: recommendOutfit(recommendationWeather, defaultPreferenceProfile, presetWardrobe),
      fallbackOutfit: recommendOutfit(seongsuRainSnapshot, defaultPreferenceProfile, presetWardrobe),
      ownedDryOutfit: recommendOutfit(dryCommuteSnapshot, defaultPreferenceProfile, wardrobeWithOwnedDenim),
      ownedPhotoOutfit: recommendOutfit(dryCommuteSnapshot, defaultPreferenceProfile, wardrobeWithOwnedPhotoTop),
      hotHumidLargeSwingOutfit: recommendOutfit(
        hotHumidLargeSwingSnapshot,
        defaultPreferenceProfile,
        wardrobeWithOwnedWarmLayers,
      ),
      coolLargeSwingOutfit: recommendOutfit(
        coolLargeSwingSnapshot,
        defaultPreferenceProfile,
        wardrobeWithOwnedWarmLayers,
      ),
      highUvOutfit: recommendOutfit(highUvSnapshot, defaultPreferenceProfile, presetWardrobe),
      dustyOutfit: recommendOutfit(dustySnapshot, defaultPreferenceProfile, presetWardrobe),
      umbrella: recommendUmbrella(seongsuRainSnapshot),
      shoes: recommendShoes(seongsuRainSnapshot, "work"),
      destination: buildDestinationCare({
        destinationId: "gangneung-beach",
        name: "강릉 안목해변",
        category: "beach",
        originWeather: seongsuRainSnapshot,
        destinationWeather: gangneungClearSnapshot,
        careOn: true,
        travelMinutes: 180,
        targetArrivalTime: "13:00",
      }),
      notifications: evaluateNotificationRules(seongsuRainSnapshot),
      destinationNotificationsStrict: evaluateNotificationRules(seongsuRainSnapshot, {
        destinationWeather: gangneungClearSnapshot,
        destinationCategory: "beach",
        destinationCareOn: true,
        destinationAlertCondition: { rainThresholdPct: 70, leadTimeMinutes: 120, windThresholdMs: 8 },
      }),
      destinationNotificationsWind: evaluateNotificationRules(seongsuRainSnapshot, {
        destinationWeather: gangneungClearSnapshot,
        destinationCategory: "beach",
        destinationCareOn: true,
        destinationAlertCondition: { rainThresholdPct: 70, leadTimeMinutes: 30, windThresholdMs: 5 },
      }),
      kma: normalizeKmaWeather(kmaForecastFixture, {
        locationId: "kr-seoul-seongsu",
        locationName: "서울 성수동",
        countryCode: "KR",
      }),
      openmeteo: normalizeOpenMeteoWeather(openMeteoFixture, {
        locationId: "kr-gangneung-beach",
        locationName: "강릉 안목해변",
        countryCode: "KR",
      }),
      weatherkit: normalizeWeatherKitWeather(weatherKitFixture, {
        locationId: "kr-seoul-seongsu",
        locationName: "서울 성수동",
        countryCode: "KR",
        timezone: "Asia/Seoul",
      }),
      weatherkitNonFiniteDailyUv: normalizeWeatherKitWeather({
        ...weatherKitFixture,
        forecastDaily: {
          days: [{ ...weatherKitFixture.forecastDaily.days[0], maxUvIndex: Infinity }],
        },
      }, {
        locationId: "kr-seoul-seongsu",
        locationName: "서울 성수동",
        countryCode: "KR",
        timezone: "Asia/Seoul",
      }),
      weatherkitCurrentHour: normalizeWeatherKitWeather({
        ...weatherKitFixture,
        currentWeather: {
          ...weatherKitFixture.currentWeather,
          asOf: "2026-08-22T23:58:00Z",
        },
        forecastHourly: {
          hours: [
            { ...weatherKitFixture.forecastHourly.hours[0], forecastStart: "2026-08-22T22:00:00Z" },
            { ...weatherKitFixture.forecastHourly.hours[0], forecastStart: "2026-08-22T23:00:00Z" },
            { ...weatherKitFixture.forecastHourly.hours[1], forecastStart: "2026-08-23T00:00:00Z" },
          ],
        },
      }, {
        locationId: "kr-goyang-samsong",
        locationName: "고양시 삼송동",
        countryCode: "KR",
        timezone: "Asia/Seoul",
      }),
      openmeteoHourlyHumidity: normalizeOpenMeteoWeather({
        ...openMeteoFixture,
        current: {
          ...openMeteoFixture.current,
          time: openMeteoFixture.hourly?.time?.[1],
          relative_humidity_2m: undefined,
        },
      }, {
        locationId: "kr-gangneung-beach",
        locationName: "강릉 안목해변",
        countryCode: "KR",
      }),
      placeSearchDefault: searchFixturePlaces(""),
      placeSearchSports: searchFixturePlaces("잠실"),
      seoulGrid: convertWgs84ToKmaGrid({ latitude: 37.5665, longitude: 126.978 }),
      seongsuGrid: convertWgs84ToKmaGrid({ latitude: 37.5446, longitude: 127.0559 }),
      feelsLikeHotHumid: calculateFeelsLikeC(34, 70, 2.9),
      feelsLikeDryWarm: calculateFeelsLikeC(28, 20, 1.2),
      heatwaveAlerts: evaluateNotificationRules(normalizeOpenMeteoWeather({
        ...openMeteoFixture,
        current: { ...openMeteoFixture.current, temperature_2m: 35, apparent_temperature: 36 },
        daily: {
          ...openMeteoFixture.daily,
          time: ["2026-06-26", "2026-06-27"],
          temperature_2m_max: [35, 36],
          temperature_2m_min: [25, 26],
          precipitation_probability_max: [0, 0],
          precipitation_sum: [0, 0],
          weather_code: [0, 0],
          wind_speed_10m_max: [8, 8],
        },
      }, {
        locationId: "kr-seoul-seongsu",
        locationName: "서울 성수동",
        countryCode: "KR",
      })),
      heavyRainAlerts: evaluateNotificationRules(normalizeOpenMeteoWeather({
        ...openMeteoFixture,
        hourly: {
          ...openMeteoFixture.hourly,
          time: ["2026-06-26T10:00", "2026-06-26T11:00", "2026-06-26T12:00", "2026-06-26T13:00"],
          temperature_2m: [24, 24, 23, 23],
          apparent_temperature: [24, 24, 23, 23],
          precipitation_probability: [100, 100, 100, 100],
          precipitation: [35, 35, 35, 20],
          weather_code: [63, 63, 63, 63],
          wind_speed_10m: [10, 10, 10, 10],
          relative_humidity_2m: [95, 95, 95, 95],
          uv_index: [0, 0, 0, 0],
        },
      }, {
        locationId: "kr-seoul-seongsu",
        locationName: "서울 성수동",
        countryCode: "KR",
      })),
    };
  `,
);

await writeFile(
  providerEntry,
  `
    process.env.EXPO_PUBLIC_WEATHER_CLIENT = "fixture";

    const { buildDemoState, buildDemoStateFromWeatherResult } = await import("../apps/mobile/src/data/demoState.ts");
    const { applyLocalNotificationPolicy } = await import("../apps/mobile/src/providers/notificationPolicy.ts");
    const { createOpenMeteoPlaceSearchClient, createProxyPlaceSearchClient } = await import("../apps/mobile/src/providers/placeSearchClient.ts");
    const { createHttpWeatherClient, createProxyWeatherClient, fixtureWeatherClient, getKmaForecastBaseDateTime } = await import("../apps/mobile/src/providers/weatherClient.ts");
    const { createKmaWeatherLocationFromCoordinate } = await import("../apps/mobile/src/providers/weatherLocations.ts");
    const { fallbackTravelEstimateClient } = await import("../apps/mobile/src/providers/travelEstimateClient.ts");
    const { createWeatherProvider, fixtureWeatherProvider } = await import("../apps/mobile/src/providers/weatherProvider.ts");
    const { getFeelsLikeMessage } = await import("../apps/mobile/src/utils/feelsLikeMessage.ts");
    const { outfitSaveCompletionDurationMs, shouldShowOutfitSaveCompletion } = await import("../apps/mobile/src/utils/outfitSaveCompletion.ts");
    const { buildTomorrowWeather } = await import("../apps/mobile/src/utils/tomorrowWeather.ts");
    const { getConditionIcon } = await import("../apps/mobile/src/utils/weatherPresentation.ts");
    const { uiIconAssets } = await import("../apps/mobile/src/assets.ts");
    const { isNightAtForecastTime, isNightAtWeatherTime, resolveWeatherTimeZone } = await import("../apps/mobile/src/utils/weatherDaylight.ts");
    const {
      buildUmbrellaRainSignals,
      getUmbrellaPeakIndex,
      getUmbrellaPeakRainProbability,
      getUmbrellaPeakWindSpeed,
    } = await import("../apps/mobile/src/utils/umbrellaRainSignals.ts");
    const { getTravelMinutesForTransport } = await import("../apps/mobile/src/utils/travelEstimate.ts");
    const { getDestinationDirectionsUrl } = await import("../apps/mobile/src/utils/destinationDirections.ts");
    const { getPlaceSearchOrigin, getRouteArrivalTimeIso } = await import("../apps/mobile/src/state/appStateHelpers.ts");
    const { createDateAtTimeInZone, getMinutesUntilTimeInZone } = await import("../apps/mobile/src/utils/zonedDateTime.ts");
    const { defaultPreferenceProfile, kmaForecastFixture, normalizeKmaWeather, openMeteoFixture, presetWardrobe, recommendOutfit, recommendUmbrella, searchFixturePlaces, seongsuRainSnapshot, weatherKitFixture } = await import("../packages/shared/src/index.ts");

    const requestedUrls = [];
    const fakeFetch = async (url) => {
      requestedUrls.push(url);
      const urlText = String(url);
      const payload = urlText.includes("/weather/air-quality")
        ? { current: { uv_index: 6, pm10: 42, pm2_5: 18 } }
        : urlText.includes("getPwnStatus") || urlText.includes("/weather/kma-special-alert")
        ? {
            response: {
              body: {
                items: {
                  item: [
                    { WRN: "R", LVL: "3", CMD: "1", REG_KO: "서울특별시", TM_FC: "202607301000", REM: "호우경보 발표" },
                    { WRN: "H", LVL: "2", CMD: "3", REG_KO: "서울특별시", TM_FC: "202607301000", REM: "폭염주의보 해제" },
                  ],
                },
              },
            },
          }
        : urlText.includes("getUVIdxV5")
        ? { response: { body: { items: { item: [{ h0: "6", h3: "7", h6: "5" }] } } } }
        : urlText.includes("open-meteo") || urlText.includes("forecast?") || urlText.includes("/weather/openmeteo")
        ? openMeteoFixture
        : { response: { body: { items: { item: kmaForecastFixture } } } };
      return {
        ok: true,
        status: 200,
        json: async () => payload,
        text: async () => JSON.stringify(payload),
      };
    };
    const httpClient = createHttpWeatherClient({
      kmaServiceKey: "decoded-key",
      timeoutMs: 1000,
      fetchImpl: fakeFetch,
    });
    const httpProvider = createWeatherProvider(httpClient, { preferKma: true });
    const proxyClient = createProxyWeatherClient({
      weatherApiBaseUrl: "https://weatheron.test",
      apiToken: "test-token",
      timeoutMs: 1000,
      fetchImpl: fakeFetch,
    });
    const proxyProvider = createWeatherProvider(proxyClient, { preferKma: true });
    const iosWeatherKitCalls = { weatherkit: 0, kma: 0, openmeteo: 0 };
    const iosWeatherKitClient = {
      async fetchWeatherKitForecast() {
        iosWeatherKitCalls.weatherkit += 1;
        return weatherKitFixture;
      },
      async fetchKmaForecast() {
        iosWeatherKitCalls.kma += 1;
        return kmaForecastFixture;
      },
      async fetchOpenMeteoForecast() {
        iosWeatherKitCalls.openmeteo += 1;
        return openMeteoFixture;
      },
    };
    const iosWeatherKitProvider = createWeatherProvider(iosWeatherKitClient, { platform: "ios" });
    const iosWeatherKitFailureCalls = { weatherkit: 0, kma: 0, openmeteo: 0 };
    const iosWeatherKitFailureClient = {
      async fetchWeatherKitForecast() {
        iosWeatherKitFailureCalls.weatherkit += 1;
        throw new Error("WeatherKit unavailable");
      },
      async fetchKmaForecast() {
        iosWeatherKitFailureCalls.kma += 1;
        return kmaForecastFixture;
      },
      async fetchOpenMeteoForecast() {
        iosWeatherKitFailureCalls.openmeteo += 1;
        return openMeteoFixture;
      },
    };
    const iosWeatherKitFailureProvider = createWeatherProvider(iosWeatherKitFailureClient, { platform: "ios" });
    const rainDemo = buildDemoStateFromWeatherResult({
      status: "ready",
      message: "rain notification fixture",
      retryable: false,
      fallbackUsed: false,
      officialSpecialAlert: { source: "kma", active: false },
      current: seongsuRainSnapshot,
      destination: seongsuRainSnapshot,
      destinationSnapshots: [],
    }, false, {
      notificationNow: new Date(seongsuRainSnapshot.observedAt).getTime(),
    });
    const mismatchedUmbrellaSnapshot = {
      ...seongsuRainSnapshot,
      observedAt: "2026-08-25T20:32:00+09:00",
      current: {
        ...seongsuRainSnapshot.current,
        precipitationMm: 6,
        rainProbabilityPct: 37,
        windMs: 1,
      },
      hourly: Array.from({ length: 6 }, (_, index) => ({
        ...seongsuRainSnapshot.hourly[0],
        time: "2026-08-" + (index === 5 ? "26" : "25") + "T" + String((20 + index) % 24).padStart(2, "0") + ":00",
        rainProbabilityPct: 0,
        precipitationMm: 0,
        windMs: 1,
        condition: "cloud",
      })),
    };
    const mismatchedUmbrellaSignals = buildUmbrellaRainSignals(mismatchedUmbrellaSnapshot);
    const belowThresholdRainSnapshot = {
      ...seongsuRainSnapshot,
      id: "weather-below-rain-notification-threshold",
      current: {
        ...seongsuRainSnapshot.current,
        rainProbabilityPct: 49,
        precipitationMm: 2,
        condition: "rain",
      },
      hourly: seongsuRainSnapshot.hourly.map((hour) => ({
        ...hour,
        rainProbabilityPct: 49,
        precipitationMm: 1.2,
        condition: "rain",
      })),
    };
    const belowThresholdRainDemo = buildDemoStateFromWeatherResult({
      status: "ready",
      message: "below-threshold rain notification fixture",
      retryable: false,
      fallbackUsed: false,
      officialSpecialAlert: { source: "kma", active: false },
      current: belowThresholdRainSnapshot,
      destination: belowThresholdRainSnapshot,
      destinationSnapshots: [],
    }, false, {
      notificationNow: new Date(belowThresholdRainSnapshot.observedAt).getTime(),
    });
    const thresholdRainSnapshot = {
      ...belowThresholdRainSnapshot,
      id: "weather-at-rain-notification-threshold",
      current: {
        ...belowThresholdRainSnapshot.current,
        rainProbabilityPct: 20,
        precipitationMm: 0,
        condition: "cloud",
      },
      hourly: belowThresholdRainSnapshot.hourly.map((hour, index) => ({
        ...hour,
        rainProbabilityPct: index === 1 ? 50 : 20,
        precipitationMm: 0,
        condition: "cloud",
      })),
    };
    const thresholdRainDemo = buildDemoStateFromWeatherResult({
      status: "ready",
      message: "at-threshold rain notification fixture",
      retryable: false,
      fallbackUsed: false,
      officialSpecialAlert: { source: "kma", active: false },
      current: thresholdRainSnapshot,
      destination: thresholdRainSnapshot,
      destinationSnapshots: [],
    }, false, {
      notificationNow: new Date(thresholdRainSnapshot.observedAt).getTime(),
    });
    const policyDate = new Date();
    policyDate.setDate(policyDate.getDate() + 2);
    policyDate.setHours(8, 0, 0, 0);
    const policyItem = (id, type, hourOffset = 0) => ({
      id,
      type,
      active: true,
      requiresPushPermission: true,
      scheduledAt: new Date(policyDate.getTime() + hourOffset * 60 * 60_000).toISOString(),
    });
    const cappedNotifications = applyLocalNotificationPolicy([
      policyItem("routine", "routine"),
      policyItem("rain", "rain", 1),
      policyItem("destination", "destination", 2),
      policyItem("heavy-rain", "heavy-rain", 3),
    ], { reducedInterruptions: true });
    const quietDate = new Date(policyDate);
    quietDate.setHours(23, 0, 0, 0);
    const quietHoursNotifications = applyLocalNotificationPolicy([
      policyItem("daytime", "routine"),
      { ...policyItem("quiet", "rain"), scheduledAt: quietDate.toISOString() },
    ], { reducedInterruptions: true });
    const gangneungPlace = searchFixturePlaces("강릉")[0];
    const jamsilPlace = searchFixturePlaces("잠실")[0];
    // Evaluate forecast freshness, route validity and reminders at the same fixture hour (08:00 KST).
    const notificationNow = Date.parse(seongsuRainSnapshot.observedAt);
    const destinationForecast = (place) => normalizeKmaWeather(kmaForecastFixture, {
      locationId: place.id,
      locationName: place.name,
      countryCode: place.countryCode,
      timezone: place.timezone,
      nowMs: notificationNow,
    });
    const verifiedJamsil = destinationForecast(jamsilPlace);
    const gangneungWeather = destinationForecast(gangneungPlace);
    const destinationTestResult = {
      status: "ready",
      message: "destination notification fixture",
      retryable: false,
      fallbackUsed: false,
      officialSpecialAlert: { source: "kma", active: false },
      current: seongsuRainSnapshot,
      destination: gangneungWeather,
      destinationSnapshots: [gangneungWeather, verifiedJamsil],
    };
    const notificationRoute = (travelMinutes) => ({
      travelMinutes,
      travelProvider: "kakao",
      travelStatus: "ready",
      updatedAt: new Date(notificationNow - 60_000).toISOString(),
      expiresAt: new Date(notificationNow + 10 * 60_000).toISOString(),
    });
    const jamsilDeparture = {
      place: jamsilPlace,
      careEnabled: true,
      alertCondition: { rainThresholdPct: 10, leadTimeMinutes: 30, windThresholdMs: 5 },
      schedulePreference: { timeBasis: "departure", targetArrivalTime: "09:00", transportMode: "auto", repeatEnabled: false, repeatDays: [] },
      travelEstimate: notificationRoute(45),
    };
    const departureCase = (weather) => buildDemoStateFromWeatherResult({
      ...destinationTestResult,
      destinationSnapshots: [gangneungWeather, weather],
    }, false, { notificationNow, savedDestinations: [jamsilDeparture] });
    for (const [reason, unavailable] of Object.entries({
      unverified: { locationUnverified: true },
      stale: { stale: true },
      fallback: { source: "fallback" },
      outsideForecastWindow: { hourly: [{ ...verifiedJamsil.hourly[0], time: "2026-06-26T12:00:00" }] },
    })) {
      const result = departureCase({ ...verifiedJamsil, ...unavailable });
      const alert = result.notifications.find(item => item.type === "destination");
      if (!alert || alert.active || alert.scheduledAt) throw new Error("Expected inactive destination alert for " + reason);
    }
    const globalPlace = searchFixturePlaces("Central Park")[0];
    const toWeatherLocation = (place) => place.countryCode === "KR"
      ? createKmaWeatherLocationFromCoordinate(place.coordinate, place.name, place.id)
      : {
          locationId: place.id,
          locationName: place.name,
          countryCode: place.countryCode,
          coordinate: place.coordinate,
          timezone: place.timezone,
        };
    const httpProviderReady = await httpProvider.getSnapshots("ready");
    const proxyProviderReady = await proxyProvider.getSnapshots("ready");
    const proxyProviderCurrentWithoutLifestyle = {
      ...proxyProviderReady.current,
      current: {
        ...proxyProviderReady.current.current,
        uvIndex: undefined,
        pm10: undefined,
        pm25: undefined,
      },
    };
    const proxyProviderCachedCurrent = await proxyProvider.getSnapshots("ready", {
      currentSnapshot: proxyProviderCurrentWithoutLifestyle,
    });
    const hiroshimaLocalFallback = await fallbackTravelEstimateClient.estimateRoute({
      origin: { latitude: 34.3974, longitude: 132.4755 },
      destination: { latitude: 34.3964, longitude: 132.4596 },
      originCountryCode: "JP",
      destinationCountryCode: "JP",
    });
    const hiroshimaToSeoulFallback = await fallbackTravelEstimateClient.estimateRoute({
      origin: { latitude: 34.3974, longitude: 132.4755 },
      destination: { latitude: 37.5665, longitude: 126.9780 },
      originCountryCode: "JP",
      destinationCountryCode: "KR",
    });
    const hiroshimaEstimate = { ...hiroshimaLocalFallback, originPlaceId: "jp-device-hiroshima" };
    const timezoneLookupUrls = [];
    const missingTimezoneClient = createOpenMeteoPlaceSearchClient({
      geocodingUrl: "https://geocoding.test/search",
      timezoneLookupUrl: "https://forecast.test/forecast",
      timeoutMs: 1000,
      fetchImpl: async (url) => {
        const requestUrl = new URL(String(url));
        if (requestUrl.hostname === "geocoding.test") {
          const payload = {
            results: [
              { id: 1, name: "New York", latitude: 40.7128, longitude: -74.006, country_code: "US", timezone: "" },
              { id: 2, name: "Kathmandu", latitude: 27.7172, longitude: 85.324, country_code: "NP", timezone: "Invalid/Zone" },
            ],
          };
          return {
            ok: true,
            status: 200,
            json: async () => payload,
            text: async () => JSON.stringify(payload),
          };
        }
        timezoneLookupUrls.push(requestUrl.toString());
        const payload = [{ timezone: "America/New_York" }, { timezone: "Asia/Kathmandu" }];
        return {
          ok: true,
          status: 200,
          json: async () => payload,
          text: async () => JSON.stringify(payload),
        };
      },
    });
    const missingTimezonePlaces = await missingTimezoneClient.searchPlaces({ query: "world", countryCode: "GLOBAL", locale: "en-US" });
    const cachedTimezonePlaces = await missingTimezoneClient.searchPlaces({ query: "world again", countryCode: "GLOBAL", locale: "en-US" });
    const unresolvableTimezonePlaces = await createOpenMeteoPlaceSearchClient({
      geocodingUrl: "https://invalid-geocoding.test/search",
      timezoneLookupUrl: "https://invalid-forecast.test/forecast",
      timeoutMs: 1000,
      fetchImpl: async (url) => {
        const requestUrl = new URL(String(url));
        const payload = requestUrl.hostname === "invalid-geocoding.test"
          ? { results: [{ id: 3, name: "Unknown Place", latitude: 1.2345, longitude: 6.789, country_code: "ZZ" }] }
          : { timezone: "Invalid/Zone" };
        return {
          ok: true,
          status: 200,
          json: async () => payload,
          text: async () => JSON.stringify(payload),
        };
      },
    }).searchPlaces({ query: "unknown", countryCode: "GLOBAL", locale: "en-US" });
    const proxyTimezoneLookupUrls = [];
    const proxyTokyo = await createProxyPlaceSearchClient({
      apiBaseUrl: "https://weatheron.test",
      fetchImpl: async () => new Response(JSON.stringify([{
        id: "google-tokyo", name: "Tokyo Station", address: "Tokyo", category: "custom",
        countryCode: "JP", coordinate: { latitude: 35.6812996, longitude: 139.7670658 },
        timezone: "Asia/Tokyo", provider: "google",
      }])),
    }).searchPlaces({ query: "Tokyo Station", locale: "en-US" });
    if (proxyTokyo.length !== 1 || proxyTokyo[0].provider !== "google") throw new Error("proxy client must not re-add curated duplicates");
    const legacyProxyTimezonePlaces = await createProxyPlaceSearchClient({
      apiBaseUrl: "https://weatheron.test",
      timezoneLookupUrl: "https://forecast.test/forecast",
      timeoutMs: 1000,
      fetchImpl: async (url) => {
        const requestUrl = new URL(String(url));
        if (requestUrl.hostname === "weatheron.test") {
          const payload = [{
            id: "legacy-global-utc",
            name: "Los Angeles",
            address: "California · United States",
            category: "custom",
            countryCode: "GLOBAL",
            coordinate: { latitude: 34.0522, longitude: -118.2437 },
            timezone: "UTC",
            provider: "google",
          }];
          return {
            ok: true,
            status: 200,
            json: async () => payload,
            text: async () => JSON.stringify(payload),
          };
        }
        proxyTimezoneLookupUrls.push(requestUrl.toString());
        const payload = { timezone: "America/Los_Angeles" };
        return {
          ok: true,
          status: 200,
          json: async () => payload,
          text: async () => JSON.stringify(payload),
        };
      },
    }).searchPlaces({ query: "Los Angeles", countryCode: "GLOBAL", locale: "en-US" });

    const tomorrowNow = new Date("2026-10-20T12:00:00Z");
    const tomorrowDaily = {
      date: "2026-10-21", minTempC: 18, maxTempC: 24, rainProbabilityPct: 0,
      precipitationMm: 0, windMs: 2, condition: "clear",
    };
    const tomorrowInput = {
      ...seongsuRainSnapshot,
      timezone: "Asia/Seoul",
      observedAt: "2026-10-20T12:00:00Z",
      source: "weatherkit",
      current: {
        ...seongsuRainSnapshot.current,
        tempC: 22, feelsLikeC: 22, condition: "clear", precipitationMm: 0,
        rainProbabilityPct: 0, windMs: 2, humidityPct: 92, uvIndex: 8, pm10: 100, pm25: 60,
      },
      hourly: [],
      daily: [tomorrowDaily],
    };
    const tomorrowChangedCurrent = {
      ...tomorrowInput,
      current: { ...tomorrowInput.current, humidityPct: 10, uvIndex: 0, pm10: 1, pm25: 1 },
    };
    const tomorrowWithoutObservations = buildTomorrowWeather(tomorrowInput, tomorrowNow);
    const tomorrowWithChangedToday = buildTomorrowWeather(tomorrowChangedCurrent, tomorrowNow);
    const tomorrowWithDailyUv = buildTomorrowWeather({
      ...tomorrowInput,
      daily: [{ ...tomorrowDaily, maxUvIndex: 7 }],
    }, tomorrowNow);
    const tomorrowWithZeroDailyUv = buildTomorrowWeather({
      ...tomorrowInput,
      daily: [{ ...tomorrowDaily, maxUvIndex: 0 }],
    }, tomorrowNow);
    const tomorrowWithNonFiniteDailyUv = buildTomorrowWeather({
      ...tomorrowInput,
      daily: [{ ...tomorrowDaily, maxUvIndex: Infinity }],
    }, tomorrowNow);
    const tomorrowRain = buildTomorrowWeather({
      ...tomorrowInput,
      daily: [{ ...tomorrowDaily, condition: "rain", rainProbabilityPct: 70, precipitationMm: 1.2 }],
    }, tomorrowNow);
    if (!tomorrowWithoutObservations || !tomorrowWithChangedToday || !tomorrowWithDailyUv || !tomorrowWithZeroDailyUv || !tomorrowWithNonFiniteDailyUv || !tomorrowRain) {
      throw new Error("tomorrow forecast fixtures must resolve");
    }
    const tomorrowOutfit = recommendOutfit(tomorrowWithoutObservations.weather, defaultPreferenceProfile, presetWardrobe);
    const tomorrowChangedOutfit = recommendOutfit(tomorrowWithChangedToday.weather, defaultPreferenceProfile, presetWardrobe);
    const tomorrowUvOutfit = recommendOutfit(tomorrowWithDailyUv.weather, defaultPreferenceProfile, presetWardrobe);

    export const demoResults = {
      missingTimezonePlaces,
      cachedTimezonePlaces,
      unresolvableTimezonePlaces,
      timezoneLookupUrls,
      legacyProxyTimezonePlaces,
      proxyTimezoneLookupUrls,
      hiroshimaLocalFallback,
      hiroshimaLocalMinutes: getTravelMinutesForTransport(hiroshimaEstimate, "auto", "JP", "JP", "jp-device-hiroshima"),
      hiroshimaToSeoulMinutes: getTravelMinutesForTransport(hiroshimaToSeoulFallback, "auto", "JP", "KR"),
      staleHiroshimaMinutes: getTravelMinutesForTransport(hiroshimaEstimate, "auto", "JP", "JP", "jp-device-tokyo"),
      unavailableFallbackMinutes: getTravelMinutesForTransport({ travelMinutes: 35, distanceMeters: 0, provider: "fallback", status: "fallback" }, "auto", "KR", "KR"),
      loadingTravelMinutes: getTravelMinutesForTransport({ travelMinutes: 35, distanceMeters: 12000, provider: "fallback", status: "loading" }, "auto", "KR", "KR"),
      pastOneTimeArrival: getRouteArrivalTimeIso("09:00", "Asia/Seoul", Date.parse("2026-09-08T01:00:00Z"), false, []),
      futureOneTimeArrival: getRouteArrivalTimeIso("11:00", "Asia/Seoul", Date.parse("2026-09-08T01:00:00Z"), false, []),
      transitDirectionsUrl: getDestinationDirectionsUrl({
        origin: { latitude: 37.5446, longitude: 127.0559 },
        originName: "성수",
        destination: { latitude: 37.5665, longitude: 126.978 },
        destinationAddress: "서울특별시 중구",
        destinationName: "서울시청",
        destinationCountryCode: "KR",
        transportMode: "transit",
      }),
      automaticDirectionsUrl: getDestinationDirectionsUrl({
        destination: { latitude: 37.5665, longitude: 126.978 },
        destinationAddress: "서울특별시 중구",
        destinationName: "서울시청",
        destinationCountryCode: "KR",
        transportMode: "auto",
      }),
      overseasDirectionsUrl: getDestinationDirectionsUrl({
        destination: { latitude: 35.6812, longitude: 139.7671 },
        destinationAddress: "Tokyo Station",
        destinationName: "Tokyo Station",
        destinationCountryCode: "JP",
        transportMode: "transit",
      }),
      rainNotifications: rainDemo.notifications,
      outfitSaveCompletionDurationMs,
      outfitSaveCompletionOnTransition: shouldShowOutfitSaveCompletion(false, true, null),
      outfitSaveCompletionAfterAccountFlow: shouldShowOutfitSaveCompletion(true, true, {
        returnTo: "C4",
        pendingAction: "save-outfit",
        message: "코디 저장 완료",
      }),
      outfitSaveCompletionForPersistedSave: shouldShowOutfitSaveCompletion(true, true, null),
      cloudyDayIcon: getConditionIcon("cloud") === uiIconAssets.cloud,
      cloudyNightIcon: getConditionIcon("cloud", true) === uiIconAssets.cloud,
      clearNightIcon: getConditionIcon("clear", true) === uiIconAssets.clearNight,
      clearDayIcon: getConditionIcon("clear") === uiIconAssets.uv,
      seoulSummerNight: isNightAtWeatherTime("2026-08-23T22:00", {
        coordinate: { latitude: 37.5446, longitude: 127.0559 },
        timeZone: "Asia/Seoul",
      }),
      seoulSummerDay: isNightAtWeatherTime("2026-08-23T18:00", {
        coordinate: { latitude: 37.5446, longitude: 127.0559 },
        timeZone: "Asia/Seoul",
      }),
      seoulWinterAfterSunset: isNightAtWeatherTime("2026-12-21T18:00", {
        coordinate: { latitude: 37.5446, longitude: 127.0559 },
        timeZone: "Asia/Seoul",
      }),
      seoulMidnightRollover: isNightAtWeatherTime("00:00", {
        coordinate: { latitude: 37.5446, longitude: 127.0559 },
        timeZone: "Asia/Seoul",
      }, "2026-08-23T22:00"),
      seoulZuluLabeledNight: isNightAtForecastTime("2026-08-30T22:00:00Z", {
        coordinate: { latitude: 37.6508, longitude: 126.8889 },
        timeZone: "Asia/Seoul",
      }, "2026-08-30T22:29:00+09:00"),
      seoulCountryTimeZone: resolveWeatherTimeZone("KR", "UTC"),
      mismatchedUmbrellaRecommendation: recommendUmbrella(mismatchedUmbrellaSnapshot),
      mismatchedUmbrellaSignals,
      mismatchedUmbrellaPeakIndex: getUmbrellaPeakIndex(mismatchedUmbrellaSignals),
      mismatchedUmbrellaPeakProbability: getUmbrellaPeakRainProbability(mismatchedUmbrellaSignals),
      mismatchedUmbrellaPeakWind: getUmbrellaPeakWindSpeed(mismatchedUmbrellaSignals),
      belowThresholdRainNotifications: belowThresholdRainDemo.notifications,
      thresholdRainNotifications: thresholdRainDemo.notifications,
      cappedNotifications,
      quietHoursNotifications,
      tomorrowWithoutObservations,
      tomorrowWithChangedToday,
      tomorrowWithDailyUv,
      tomorrowWithZeroDailyUv,
      tomorrowWithNonFiniteDailyUv,
      tomorrowOutfit,
      tomorrowChangedOutfit,
      tomorrowUvOutfit,
      tomorrowZeroUvOutfit: recommendOutfit(tomorrowWithZeroDailyUv.weather, defaultPreferenceProfile, presetWardrobe),
      tomorrowRainOutfit: recommendOutfit(tomorrowRain.weather, defaultPreferenceProfile, presetWardrobe),
      tomorrowRainUmbrella: recommendUmbrella(tomorrowRain.weather),
      current: await buildDemoState(false),
      destination: await buildDemoState(true),
      departureBasis: departureCase(verifiedJamsil),
      multiDestination: buildDemoStateFromWeatherResult(destinationTestResult, false, {
        notificationNow,
        savedDestinations: [
          {
            place: gangneungPlace,
            careEnabled: true,
            alertCondition: { rainThresholdPct: 70, leadTimeMinutes: 120, windThresholdMs: 8 },
            schedulePreference: { targetArrivalTime: "13:00", transportMode: "auto", repeatEnabled: false, repeatDays: [] },
            travelEstimate: notificationRoute(180),
          },
          {
            ...jamsilDeparture,
            schedulePreference: { targetArrivalTime: "10:00", transportMode: "auto", repeatEnabled: true, repeatDays: ["fri"] },
          },
        ],
      }),
      stale: await buildDemoState(false, "stale"),
      fallback: await buildDemoState(false, "fallback"),
      error: await buildDemoState(false, "error"),
      kmaPayload: await fixtureWeatherClient.fetchKmaForecast({ nx: 61, ny: 125 }),
      openMeteoPayload: await fixtureWeatherClient.fetchOpenMeteoForecast({ latitude: 37.77, longitude: 128.94 }),
      readyProvider: await fixtureWeatherProvider.getSnapshots("ready"),
      httpProvider: httpProviderReady,
      proxyProvider: proxyProviderReady,
      proxyProviderCachedCurrent,
      httpProviderGenericCurrentLocation: await httpProvider.getSnapshots("ready", {
        currentLocation: createKmaWeatherLocationFromCoordinate(
          { latitude: 37.5446, longitude: 127.0559 },
          "내 위치 주변",
        ),
      }),
      iosWeatherKitProvider: await iosWeatherKitProvider.getSnapshots("ready", {
        currentSnapshot: seongsuRainSnapshot,
      }),
      iosWeatherKitCalls,
      iosWeatherKitFailureProvider: await iosWeatherKitFailureProvider.getSnapshots("ready"),
      iosWeatherKitFailureCalls,
      parallelProvider: await httpProvider.getSnapshots("ready", {
        destinationLocation: toWeatherLocation(gangneungPlace),
        destinationLocations: [toWeatherLocation(gangneungPlace), toWeatherLocation(jamsilPlace)],
      }),
      openMeteoProvider: await httpProvider.getSnapshots("ready", {
        destinationLocation: toWeatherLocation(globalPlace),
      }),
      summerFeelsHotterMessage: getFeelsLikeMessage({
        tempC: 24,
        feelsLikeC: 26,
        humidityPct: 68,
        temperatureUnit: "celsius",
      }),
      mildFeelsWarmerMessage: getFeelsLikeMessage({
        tempC: 18,
        feelsLikeC: 20,
        humidityPct: 45,
        temperatureUnit: "celsius",
      }),
      summerFeelsCoolerMessage: getFeelsLikeMessage({
        tempC: 27,
        feelsLikeC: 25,
        humidityPct: 60,
        temperatureUnit: "celsius",
      }),
      httpUrls: requestedUrls,
      kmaBaseEarly: getKmaForecastBaseDateTime(new Date("2026-06-26T01:59:00+09:00")),
      kmaBaseMorning: getKmaForecastBaseDateTime(new Date("2026-06-26T05:10:00+09:00")),
      seoulWallTime: createDateAtTimeInZone({ year: 2026, month: 6, day: 26 }, "10:00", "Asia/Seoul").toISOString(),
      newYorkWallTime: createDateAtTimeInZone({ year: 2026, month: 6, day: 26 }, "10:00", "America/New_York").toISOString(),
      newYorkMinutesUntil: getMinutesUntilTimeInZone("10:00", new Date("2026-06-26T12:00:00Z").getTime(), "America/New_York"),
      manualDepartureOrigin: getPlaceSearchOrigin(
        "manual",
        createKmaWeatherLocationFromCoordinate({ latitude: 37.529, longitude: 126.963 }, "지피클럽", "manual-gp-club"),
        createKmaWeatherLocationFromCoordinate({ latitude: 37.653, longitude: 126.897 }, "고양시 삼송동", "device-samsong"),
        null,
      ),
    };
  `,
);

await build({
  entryPoints: [entry],
  outfile: bundled,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  logLevel: "silent",
});

await build({
  entryPoints: ["apps/mobile/App.tsx"],
  outfile: mobileBundle,
  bundle: true,
  platform: "neutral",
  format: "esm",
  jsx: "automatic",
  target: "es2022",
  loader: { ".png": "dataurl", ".jpg": "file", ".otf": "file", ".ttf": "file" },
  external: [
    "react",
    "react/jsx-runtime",
    "react-native",
    "react-native-screens",
    "react-native-safe-area-context",
    "expo",
    "expo-apple-authentication",
    "expo-asset",
    "expo-blur",
    "expo-clipboard",
    "expo-crypto",
    "expo-haptics",
    "expo-image-manipulator",
    "expo-image-picker",
    "expo-location",
    "expo-localization",
    "expo-modules-core",
    "expo-navigation-bar",
    "expo-secure-store",
    "expo-sqlite",
    "expo-status-bar",
    "expo-web-browser",
    "react-native-svg",
  ],
  logLevel: "silent",
});

await build({
  entryPoints: [providerEntry],
  outfile: providerBundle,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  external: ["react", "react/jsx-runtime", "expo", "expo-sqlite"],
  plugins: [reactNativePlatformStub],
  loader: { ".png": "dataurl", ".jpg": "dataurl" },
  logLevel: "silent",
});

await writeFile(
  companionEntry,
  `
    import { getHomeDepartureSummary } from "../apps/mobile/src/utils/homeCompanion.ts";

    const care = {
      departureAdvice: {
        targetArrivalTime: "09:45",
        recommendedDepartureTime: "09:00",
        travelStatus: "ready",
      },
    };

    export const departureSummary = getHomeDepartureSummary(
      care,
      true,
      "2026-06-26T00:00:00.000Z",
      new Date("2026-06-25T23:00:00.000Z").getTime(),
      "departure",
    );
    export const departureWaitingSummary = getHomeDepartureSummary(
      { departureAdvice: { targetArrivalTime: "09:00", travelStatus: "loading" } },
      true,
      "2026-06-26T00:00:00.000Z",
      new Date("2026-06-25T23:00:00.000Z").getTime(),
      "departure",
    );
  `,
);

await build({
  entryPoints: [companionEntry],
  outfile: companionBundle,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  logLevel: "silent",
});

const { results } = await import(pathToFileURL(bundled).href);
const { demoResults } = await import(pathToFileURL(providerBundle).href);
const { departureSummary, departureWaitingSummary } = await import(pathToFileURL(companionBundle).href);
const assetRegistrySource = await readFile("apps/mobile/src/assets.ts", "utf8");

assert.equal(results.presetWardrobeIds.length, 74);
assert.ok(results.presetWardrobeIds.includes("outer-packable-windbreaker"));
assert.ok(results.presetWardrobeIds.includes("outer-light-trench-coat"));
assert.ok(results.presetWardrobeIds.includes("outer-zip-hoodie"));
assert.ok(results.presetWardrobeIds.includes("bottom-pleated-skirt"));
assert.ok(results.presetWardrobeIds.includes("shoes-low-sneakers"));
assert.ok(results.presetWardrobeIds.includes("accessory-navy-cap"));
assert.ok(results.presetWardrobeIds.includes("accessory-sand-bucket-hat"));
assert.ok(results.presetWardrobeIds.includes("outer-olive-puffer-vest"));
for (const key of ["GLOBAL:park", "GLOBAL:hotel", "GLOBAL:airport", "GLOBAL:dining", "GLOBAL:shopping", "GLOBAL:rail", "GLOBAL:mountain", "GLOBAL:beach"]) {
  assert.ok(assetRegistrySource.includes(`"${key}"`));
}
assert.equal(results.outfit.variant, "rain");
assert.equal(results.outfit.items.shoes.name, "방수 스니커즈");
assert.ok(results.outfit.reasons.some((reason) => reason.includes("강수")));
assert.match(results.fallbackOutfit.decisionText, /최신 날씨/);
assert.deepEqual(results.fallbackOutfit.reasons, []);
assert.deepEqual(results.fallbackOutfit.timeAdvice, []);
assert.equal(results.ownedDryOutfit.items.bottom.name, "와이드 데님");
assert.equal(results.ownedDryOutfit.items.bottom.owned, true);
assert.equal(results.ownedPhotoOutfit.items.top.id, "photo-test-dry-top");
assert.equal(results.ownedPhotoOutfit.items.top.source, "photo");
assert.equal(results.hotHumidLargeSwingOutfit.variant, "heat");
assert.equal(results.hotHumidLargeSwingOutfit.items.outer, undefined);
assert.ok(results.hotHumidLargeSwingOutfit.items.top.seasons.includes("summer"));
assert.ok(results.hotHumidLargeSwingOutfit.items.top.weatherTags.includes("heat"));
assert.ok(results.hotHumidLargeSwingOutfit.reasons.some((reason) => reason.includes("확인된 기온 차")));
assert.equal(results.coolLargeSwingOutfit.items.outer.name, "얇은 가디건");
assert.equal(results.coolLargeSwingOutfit.items.outer.owned, true);
assert.ok(results.coolLargeSwingOutfit.reasons.some((reason) => reason.includes("얇게 걸칠 옷")));
assert.equal(results.umbrella.level, "required");
assert.equal(results.shoes.level, "recommended");
assert.equal(results.destination.careOn, true);
assert.equal(results.destination.umbrellaAdvice.level, "none");
assert.ok(results.notifications.some((item) => item.id === "rain-1h" && item.active));
assert.ok(results.notifications.some((item) => item.id === "rain-1h" && item.pushTitle === "우산 챙길 시간이에요"));
assert.ok(results.notifications.some((item) => item.id === "rain-1h" && item.pushBody === "곧 비가 올 수 있어요. 나가기 전 우산만 챙겨요"));
assert.ok(results.notifications.some((item) => item.id === "routine-morning" && item.pushTitle === "오늘 아침, 가볍게 준비해요"));
assert.equal(results.outfit.ruleVersion, "weatheron-outfit-0.6.1");
assert.ok(results.highUvOutfit.reasons.some((reason) => reason.includes("자외선 지수 8")));
assert.equal(results.highUvOutfit.items.accessory.name, "네이비 볼캡");
assert.ok(results.dustyOutfit.reasons.some((reason) => reason.includes("초미세 39")));

assert.ok(results.dustyOutfit.timeAdvice.every((item) => !item.text.includes("먼지 많은 시간")));
assert.ok(results.dustyOutfit.timeAdvice.every((item) => !item.text.includes("마스크")), "current air quality is not an hourly air-quality forecast");
assert.ok(results.notifications.every((item) => item.ruleVersion !== results.outfit.ruleVersion));
assert.ok(results.destinationNotificationsStrict.some((item) => item.id === "destination-change" && !item.active && item.reason.includes("강수 70%")));
assert.ok(results.destinationNotificationsWind.some((item) => item.id === "destination-change" && item.active && item.reason.includes("출발 30분 전")));
assert.equal(results.kma.source, "kma");
assert.equal(results.kma.current.condition, "rain");
assert.equal(results.kma.current.precipitationMm, 2);
assert.equal(results.kma.hourly.length, 3);
assert.deepEqual(results.seoulGrid, { nx: 60, ny: 127 });
assert.equal(results.seongsuGrid.nx, 61);
assert.equal(results.seongsuGrid.ny, 126);
assert.equal(results.feelsLikeHotHumid, 40);
assert.equal(results.feelsLikeDryWarm, 28);
assert.ok(results.heatwaveAlerts.some((item) => item.id === "heatwave-warning" && item.active));
assert.ok(results.heatwaveAlerts.some((item) => item.id === "heatwave-warning" && item.pushTitle === "2026-06-26부터 고온 예보가 있어요"));
assert.ok(results.heatwaveAlerts.some((item) => item.id === "heatwave-advisory" && !item.active));
assert.ok(results.heavyRainAlerts.some((item) => item.id === "heavy-rain-warning" && item.active && item.reason.includes("3시간 105mm")));
assert.ok(results.heavyRainAlerts.some((item) => item.id === "heavy-rain-warning" && item.pushBody === "이동 전 우산과 안전한 경로를 확인해요"));
assert.ok(results.heavyRainAlerts.some((item) => item.id === "heavy-rain-advisory" && !item.active));
assert.equal(results.openmeteo.source, "openmeteo");
assert.equal(results.openmeteo.current.condition, "clear");
assert.equal(results.openmeteo.current.feelsLikeC, 31);
assert.equal(results.openmeteo.hourly[1].windMs, 4.81);
assert.equal(results.openmeteoHourlyHumidity.current.humidityPct, 66);
assert.equal(results.weatherkit.source, "weatherkit");
assert.equal(results.weatherkit.current.condition, "cloud");
assert.equal(results.weatherkit.current.humidityPct, 70);
assert.equal(results.weatherkit.hourly[1].condition, "rain");
assert.equal(results.weatherkit.hourly[0].time, "2026-06-26T18:00:00+09:00");
assert.equal(results.weatherkit.daily[0].rainProbabilityPct, 65);
assert.equal(results.weatherkit.daily[0].maxUvIndex, 7);
assert.equal(results.weatherkitNonFiniteDailyUv.daily[0].maxUvIndex, undefined);
assert.deepEqual(
  results.weatherkitCurrentHour.hourly.map((item) => item.time),
  ["2026-08-23T08:00:00+09:00", "2026-08-23T09:00:00+09:00"],
);
assert.deepEqual(results.worldwideWeatherKitTimes, [
  { timeZone: "America/New_York", time: "2026-01-15T07:00:00-05:00" },
  { timeZone: "America/New_York", time: "2026-07-15T08:00:00-04:00" },
  { timeZone: "Europe/London", time: "2026-07-15T13:00:00+01:00" },
  { timeZone: "Asia/Kathmandu", time: "2026-01-15T05:45:00+05:45" },
  { timeZone: "Australia/Adelaide", time: "2026-07-15T09:30:00+09:30" },
  { timeZone: "America/St_Johns", time: "2026-07-15T09:30:00-02:30" },
  { timeZone: "Pacific/Chatham", time: "2026-07-15T12:45:00+12:45" },
  { timeZone: "Pacific/Kiritimati", time: "2026-08-24T02:00:00+14:00" },
  { timeZone: "Pacific/Honolulu", time: "2026-08-22T19:00:00-10:00" },
]);
assert.ok(results.supportedIanaTimeZoneCount > 300);
assert.deepEqual(results.unsupportedIanaTimeZones, []);
assert.equal(results.invalidWeatherKitTimezoneRejected, true);
assert.equal(results.placeSearchDefault[0].name, "강릉 안목해변");
assert.equal(results.placeSearchSports[0].category, "sports");
assert.equal(demoResults.current.weather.source, "openmeteo");
assert.equal(demoResults.hiroshimaLocalFallback.status, "fallback");
assert.ok(demoResults.hiroshimaLocalFallback.distanceMeters > 0);
assert.ok(demoResults.hiroshimaLocalMinutes > 0 && demoResults.hiroshimaLocalMinutes < 60);
assert.equal(demoResults.hiroshimaToSeoulMinutes, undefined);
assert.equal(demoResults.staleHiroshimaMinutes, undefined);
assert.equal(demoResults.unavailableFallbackMinutes, undefined);
assert.equal(demoResults.loadingTravelMinutes, undefined);
assert.equal(demoResults.pastOneTimeArrival, "2026-09-08T00:00:00.000Z");
assert.equal(demoResults.futureOneTimeArrival, "2026-09-08T02:00:00.000Z");
assert.ok(demoResults.transitDirectionsUrl.includes("map.kakao.com/link/by/traffic"));
assert.ok(demoResults.transitDirectionsUrl.includes("%EC%84%B1%EC%88%98,37.5446,127.0559"));
assert.ok(demoResults.automaticDirectionsUrl.includes("map.kakao.com/link/to/"));
assert.ok(demoResults.overseasDirectionsUrl.includes("google.com/maps/dir"));
assert.ok(demoResults.overseasDirectionsUrl.includes("travelmode=transit"));
assert.ok(demoResults.rainNotifications.some((item) => item.type === "rain" && item.active && item.scheduledAt && item.deliveryKey));
assert.equal(demoResults.outfitSaveCompletionDurationMs, 3_000);
assert.equal(demoResults.outfitSaveCompletionOnTransition, true);
assert.equal(demoResults.outfitSaveCompletionAfterAccountFlow, true);
assert.equal(demoResults.outfitSaveCompletionForPersistedSave, false);
assert.equal(demoResults.tomorrowWithoutObservations.weather.current.uvIndex, undefined);
assert.equal(demoResults.tomorrowWithoutObservations.weather.current.pm10, undefined);
assert.equal(demoResults.tomorrowWithoutObservations.weather.current.pm25, undefined);
assert.equal(demoResults.tomorrowWithoutObservations.weather.current.humidityPct, undefined);
assert.equal(demoResults.tomorrowWithoutObservations.weather.current.humidityAvailable, false);
assert.deepEqual(demoResults.tomorrowOutfit, demoResults.tomorrowChangedOutfit);
assert.deepEqual(demoResults.tomorrowOutfit.reasons, demoResults.tomorrowChangedOutfit.reasons);
assert.ok(!demoResults.tomorrowOutfit.reasons.some((reason) => /자외선|마스크|습도/.test(reason)));
assert.equal(demoResults.tomorrowWithDailyUv.weather.current.uvIndex, 7);
assert.ok(demoResults.tomorrowUvOutfit.reasons.some((reason) => reason.includes("자외선 지수 7")));
assert.equal(demoResults.tomorrowWithZeroDailyUv.weather.current.uvIndex, 0);
assert.ok(!demoResults.tomorrowZeroUvOutfit.reasons.some((reason) => reason.includes("자외선")));
assert.equal(demoResults.tomorrowWithNonFiniteDailyUv.weather.current.uvIndex, undefined);
assert.ok(demoResults.tomorrowRainOutfit.reasons.some((reason) => reason.includes("강수 가능성에 대비해")));
assert.notEqual(demoResults.tomorrowRainUmbrella.level, "none");
for (const key of ["cloudyDayIcon", "cloudyNightIcon", "clearNightIcon", "clearDayIcon"]) assert.equal(demoResults[key], true, key);
assert.equal(demoResults.seoulSummerNight, true);
assert.equal(demoResults.seoulSummerDay, false);
assert.equal(demoResults.seoulWinterAfterSunset, true);
assert.equal(demoResults.seoulMidnightRollover, true);
assert.equal(demoResults.seoulZuluLabeledNight, true);
assert.equal(demoResults.seoulCountryTimeZone, "Asia/Seoul");
assert.ok(demoResults.rainNotifications.some((item) => item.type === "umbrella" && item.active && item.scheduledAt && item.deliveryKey));
assert.equal(demoResults.mismatchedUmbrellaRecommendation.title, "큰 3단 우산 추천");
assert.equal(demoResults.mismatchedUmbrellaSignals[0].rainProbabilityPct, 37);
assert.equal(demoResults.mismatchedUmbrellaSignals[0].precipitationMm, 6);
assert.equal(demoResults.mismatchedUmbrellaSignals[0].signalPercent, 80);
assert.equal(demoResults.mismatchedUmbrellaPeakIndex, 0);
assert.equal(demoResults.mismatchedUmbrellaPeakProbability, 37);
assert.equal(demoResults.mismatchedUmbrellaPeakWind, 1);
assert.ok(demoResults.rainNotifications.some((item) => item.type === "shoes" && item.active && item.scheduledAt && item.deliveryKey));
assert.ok(demoResults.rainNotifications.some((item) => item.type === "routine" && item.active && item.scheduledAt));
assert.ok(demoResults.belowThresholdRainNotifications
  .filter((item) => item.type === "rain" || item.type === "umbrella" || item.type === "shoes")
  .every((item) => !item.active && !item.scheduledAt && !item.deliveryKey));
assert.ok(demoResults.thresholdRainNotifications
  .some((item) => item.type === "rain" && item.active && item.scheduledAt && item.deliveryKey));
assert.equal(demoResults.cappedNotifications.length, 3);
assert.ok(demoResults.cappedNotifications.some((item) => item.id === "heavy-rain"));
assert.ok(!demoResults.cappedNotifications.some((item) => item.id === "routine"));
assert.deepEqual(demoResults.quietHoursNotifications.map((item) => item.id), ["daytime"]);
assert.equal(demoResults.destination.weather.source, "openmeteo");
assert.equal(demoResults.current.weatherProvider.currentSource, "openmeteo");
assert.equal(demoResults.current.weatherProvider.destinationSource, "openmeteo");
assert.equal(demoResults.current.destinationCare.originWeather.source, "openmeteo");
assert.equal(demoResults.current.destinationCare.destinationWeather.source, "openmeteo");
assert.equal(demoResults.httpProvider.current.source, "kma");
assert.equal(demoResults.httpProvider.destination.source, "kma");
assert.equal(demoResults.httpProvider.current.current.uvIndex, 6);
assert.equal(demoResults.proxyProvider.current.current.uvIndex, 6);
assert.equal(demoResults.proxyProvider.current.current.pm10, 42);
assert.equal(demoResults.proxyProvider.current.current.pm25, 18);
assert.equal(demoResults.proxyProviderCachedCurrent.current.current.uvIndex, 6);
assert.equal(demoResults.proxyProviderCachedCurrent.current.current.pm10, 42);
assert.equal(demoResults.proxyProviderCachedCurrent.current.current.pm25, 18);
assert.equal(demoResults.httpProvider.officialSpecialAlert.active, true);
assert.equal(demoResults.httpProvider.officialSpecialAlert.title, "호우경보");
// Coordinates and a generic display name cannot establish the official alert district.
assert.equal(demoResults.httpProviderGenericCurrentLocation.officialSpecialAlert.active, false);
assert.equal(demoResults.httpProviderGenericCurrentLocation.officialSpecialAlert.rawStatus, "feed_unavailable");
assert.equal(demoResults.multiDestination.notifications.filter((item) => item.type === "destination").length, 2);
const departureAlert = demoResults.departureBasis.notifications.find((item) => item.type === "destination");
assert.ok(departureAlert?.active, departureAlert?.reason);
// 09:00 departure in Seoul, with a 30-minute reminder.
assert.equal(departureAlert.scheduledAt, "2026-06-25T23:30:00.000Z");
assert.equal(departureSummary.value, "09:45");
assert.ok(departureSummary.body.includes("도착 예정"));
assert.equal(departureWaitingSummary.value, "경로 확인 중");
assert.ok(departureWaitingSummary.body.includes("도착 시간을 안내"));
assert.ok(demoResults.multiDestination.notifications.some((item) => item.id.includes("kr-gangneung") && item.title.includes("강릉")));
const arrivalAlert = demoResults.multiDestination.notifications.find((item) => item.type === "destination" && item.id.includes("kr-jamsil"));
assert.ok(arrivalAlert?.active, arrivalAlert?.reason);
assert.ok(arrivalAlert.reason.includes("출발 30분 전"));
assert.ok(arrivalAlert.pushTitle.includes("가는 길") && arrivalAlert.pushBody.includes("우산"));
// 10:00 arrival in Seoul after a 45-minute trip means leaving at 09:15.
assert.equal(arrivalAlert.scheduledAt, "2026-06-25T23:45:00.000Z");
assert.equal(demoResults.stale.weatherProvider.status, "stale");
assert.equal(demoResults.stale.weather.stale, true);
assert.equal(demoResults.fallback.weatherProvider.status, "fallback");
assert.equal(demoResults.fallback.weatherProvider.fallbackUsed, true);
assert.equal(demoResults.error.weatherProvider.status, "error");
assert.equal(demoResults.error.weatherProvider.retryable, true);
assert.equal(demoResults.error.weather.stale, true);
assert.equal(demoResults.kmaPayload[0].category, "TMP");
assert.equal(demoResults.openMeteoPayload.current.weather_code, 0);
assert.equal(demoResults.readyProvider.status, "ready");
assert.equal(demoResults.readyProvider.current.source, "kma");
assert.equal(demoResults.httpProvider.status, "ready");
assert.equal(demoResults.httpProvider.destination.source, "kma");
assert.equal(demoResults.iosWeatherKitProvider.status, "ready");
assert.equal(demoResults.iosWeatherKitProvider.current.source, "weatherkit");
assert.equal(demoResults.iosWeatherKitProvider.destination.source, "weatherkit");
assert.deepEqual(demoResults.iosWeatherKitCalls, { weatherkit: 2, kma: 0, openmeteo: 0 });
assert.equal(demoResults.iosWeatherKitFailureProvider.status, "error");
assert.equal(demoResults.iosWeatherKitFailureProvider.current.source, "fallback");
assert.equal(demoResults.iosWeatherKitFailureProvider.destination.source, "fallback");
assert.deepEqual(demoResults.iosWeatherKitFailureCalls, { weatherkit: 2, kma: 0, openmeteo: 0 });
assert.equal(demoResults.openMeteoProvider.destination.source, "openmeteo");
assert.deepEqual(
  demoResults.missingTimezonePlaces.map((place) => place.timezone),
  ["America/New_York", "Asia/Kathmandu"],
);
assert.deepEqual(
  demoResults.cachedTimezonePlaces.map((place) => place.timezone),
  ["America/New_York", "Asia/Kathmandu"],
);
assert.equal(demoResults.timezoneLookupUrls.length, 1);
assert.ok(demoResults.timezoneLookupUrls[0].includes("timezone=auto"));
assert.ok(demoResults.timezoneLookupUrls[0].includes("forecast_days=0"));
assert.deepEqual(demoResults.unresolvableTimezonePlaces, []);
assert.deepEqual(
  demoResults.legacyProxyTimezonePlaces.map((place) => place.timezone),
  ["America/Los_Angeles"],
);
assert.equal(demoResults.proxyTimezoneLookupUrls.length, 1);
assert.equal(demoResults.summerFeelsHotterMessage, "실제보다 조금 더 덥게 느껴져요. (+2°)");
assert.equal(demoResults.mildFeelsWarmerMessage, "실제보다 따뜻하게 느껴져요. (+2°)");
assert.equal(demoResults.summerFeelsCoolerMessage, "실제보다 조금 선선하게 느껴져요. (-2°)");
assert.equal(demoResults.parallelProvider.destinationSnapshots.length, 2);
assert.equal(demoResults.parallelProvider.destinationSnapshots[0].locationId, "kr-gangneung-anmok-beach");
assert.equal(demoResults.parallelProvider.destinationSnapshots[1].locationId, "kr-jamsil-baseball-stadium");
assert.ok(demoResults.httpUrls.some((url) => url.includes("getVilageFcst")));
assert.ok(demoResults.httpUrls.some((url) => url.includes("getPwnStatus")));
assert.ok(demoResults.httpUrls.some((url) => url.includes("getUVIdxV5")));
assert.ok(demoResults.httpUrls.some((url) => url.includes("/weather/air-quality")));
assert.ok(demoResults.httpUrls.some((url) => url.includes("temperature_2m")));
assert.deepEqual(demoResults.kmaBaseEarly, { baseDate: "20260625", baseTime: "2300" });
assert.deepEqual(demoResults.kmaBaseMorning, { baseDate: "20260626", baseTime: "0500" });
assert.equal(demoResults.seoulWallTime, "2026-06-26T01:00:00.000Z");
assert.equal(demoResults.newYorkWallTime, "2026-06-26T14:00:00.000Z");
assert.equal(demoResults.newYorkMinutesUntil, 120);
assert.equal(demoResults.manualDepartureOrigin?.locationId, "manual-gp-club");

await rm(outDir, { recursive: true, force: true });

console.log("shared rules check passed");
