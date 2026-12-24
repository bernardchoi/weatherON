import {
  applyLifestyleIndex,
  isValidIanaTimeZone,
  getWeatherObservationTime,
  normalizeKmaWeather,
  normalizeOpenMeteoWeather,
  normalizeWeatherKitWeather,
  openMeteoFixture,
  type WeatherSnapshot,
} from "@weatheron/shared";
import { japanWeatherAlertStatus, normalizeJapanWeatherAlerts, type JapanWeatherAlertResult } from "./japanWeatherAlerts";
import { matchKmaBulletinArea, normalizeKmaBulletin } from "./kmaAlertBulletin";
import { Platform } from "../localization/react-native";
import { getWeatherRuntimeConfig } from "../config/weatherEnv";
import { fixtureWeatherClient, runtimeWeatherClient, type WeatherClient } from "./weatherClient";
import {
  defaultGangneungWeatherLocation,
  defaultSeoulWeatherLocation,
  gangneungWeatherLocation,
  type KmaWeatherLocationPreset,
  type WeatherLocationPreset,
  seongsuWeatherLocation,
} from "./weatherLocations";

export type WeatherLocationKey = "current" | "destination";
export type WeatherProviderStatus = "ready" | "stale" | "fallback" | "error";
export type WeatherProviderMode = WeatherProviderStatus;

export type OfficialSpecialAlert = {
  source: "kma";
  active: boolean;
  type?: "heatwave" | "heavy-rain";
  level?: "advisory" | "warning" | "critical";
  title?: string;
  reason?: string;
  issuedAt?: string;
  effectiveAt?: string;
  regionName?: string;
  rawStatus?: string;
};

type OfficialSpecialAlertResult = {
  officialSpecialAlert: OfficialSpecialAlert;
  officialSpecialAlerts: OfficialSpecialAlert[];
};

export type KmaAlertStatus = "checking" | "active" | "none" | "unavailable";
type KmaAlertFeed = { locationId: string; status: KmaAlertStatus };
type KmaAlertPresentation = OfficialSpecialAlertResult & { kmaAlertFeed?: KmaAlertFeed };

export type WeatherProviderResult = KmaAlertPresentation & {
  /** Transient per-location work; never interpreted as data freshness. */
  pendingLocationIds?: string[];
  current: WeatherSnapshot;
  destination: WeatherSnapshot;
  destinationSnapshots: WeatherSnapshot[];
  japanWeatherAlerts?: JapanWeatherAlertResult;
  status: WeatherProviderStatus;
  message: string;
  retryable: boolean;
  fallbackUsed: boolean;
};

export type WeatherProviderOptions = {
  currentLocation?: WeatherLocationPreset;
  currentSnapshot?: WeatherSnapshot;
  destinationLocation?: WeatherLocationPreset;
  destinationLocations?: WeatherLocationPreset[];
  language?: "ko" | "en" | "ja";
  cachedSnapshots?: WeatherSnapshot[];
  /** A user or foreground refresh must not silently reuse a fresh current snapshot. */
  forceRefresh?: boolean;
  onUpdate?: (result: WeatherProviderResult) => void;
};

export type WeatherProvider = {
  getSnapshots: (mode?: WeatherProviderMode, options?: WeatherProviderOptions) => Promise<WeatherProviderResult>;
};

export type WeatherProviderCreateOptions = {
  preferKma?: boolean;
  platform?: typeof Platform.OS;
};

export function createWeatherProvider(client: WeatherClient = runtimeWeatherClient, createOptions: WeatherProviderCreateOptions = {}): WeatherProvider {
  const cache = new Map<string, WeatherSnapshot>();

  function remember(snapshot: WeatherSnapshot): WeatherSnapshot {
    if (snapshot.source === "fallback") return snapshot;
    const previous = cache.get(snapshot.locationId);
    // An older/slower response must not regress a newer observation.
    if (previous) {
      const previousAt = getWeatherObservationTime(previous);
      const incomingAt = getWeatherObservationTime(snapshot);
      if (Number.isFinite(previousAt) && (!Number.isFinite(incomingAt) || previousAt > incomingAt
        || (previousAt === incomingAt && !previous.stale && snapshot.stale))) return previous;
    }
    cache.delete(snapshot.locationId);
    cache.set(snapshot.locationId, snapshot);
    if (cache.size > 32) cache.delete(cache.keys().next().value!);
    return snapshot;
  }

  return {
    async getSnapshots(mode = "ready", options = {}) {
      const platform = createOptions.platform ?? Platform.OS;
      const native = platform === "ios" || platform === "android";
      for (const snapshot of options.cachedSnapshots ?? []) remember(snapshot);
      const stale = mode === "stale";
      const fallback = mode === "fallback";
      const currentLocation = fallback ? defaultSeoulWeatherLocation : options.currentLocation ?? seongsuWeatherLocation;
      const destinationLocation = fallback ? defaultGangneungWeatherLocation : options.destinationLocation ?? gangneungWeatherLocation;
      const destinationLocations = fallback
        ? [defaultGangneungWeatherLocation]
        : getUniqueDestinationLocations(destinationLocation, options.destinationLocations);
      const locations = getUniqueDestinationLocations(currentLocation, destinationLocations);
      const snapshots = new Map(locations.map((location) => [
        location.locationId, getPendingSnapshot(cache.get(location.locationId), location, native && mode === "ready"),
      ]));
      const pending = new Set(locations.map((location) => location.locationId));
      const failed = new Set<string>();
      let kmaAlerts = selectOfficialSpecialAlerts([]);
      const checkKma = !fallback && currentLocation.countryCode === "KR" && typeof client.fetchKmaSpecialAlert === "function";
      const canFetch = mode !== "error" && !(stale && locations.every((location) => cache.has(location.locationId)));
      let kmaAlertFeed: KmaAlertFeed | undefined = !fallback && currentLocation.countryCode === "KR"
        ? { locationId: currentLocation.locationId, status: checkKma && canFetch ? "checking" : "unavailable" }
        : undefined;
      // WeatherKit REST alerts are independent of the platform’s forecast provider.
      const japanAlertEnabled = !fallback && native && currentLocation.countryCode === "JP";
      const japanLocationId = currentLocation.locationId;
      let japanWeatherAlerts = japanAlertEnabled
        ? japanWeatherAlertStatus(japanLocationId, mode === "ready" ? "checking" : "unavailable") : undefined;
      function result(): WeatherProviderResult {
        const current = snapshots.get(currentLocation.locationId)!;
        const destinationSnapshots = destinationLocations.map((location) => snapshots.get(location.locationId)!);
        const fallbackUsed = fallback || [current, ...destinationSnapshots].some((snapshot) => snapshot.source === "fallback");
        const status = failed.size ? "error" : pending.size ? "stale" : mode;
        return {
          current, destination: destinationSnapshots[0], destinationSnapshots, ...kmaAlerts,
          ...(japanWeatherAlerts ? { japanWeatherAlerts } : {}),
          ...(kmaAlertFeed ? { kmaAlertFeed } : {}),
          pendingLocationIds: [...pending],
          status, message: getProviderMessage(status, fallbackUsed), retryable: status !== "ready", fallbackUsed,
        };
      }
      if (!canFetch) {
        pending.clear();
        return result();
      }
      const publish = () => {
        // A current-location result is usable without waiting for destinations
        // or the separate official-alert endpoint. The caller guards its lifecycle.
        if (!pending.has(currentLocation.locationId)) options.onUpdate?.(result());
      };
      const supplied = options.currentSnapshot;
      await Promise.all([
        ...locations.map(async (location) => {
          const cachedAtStart = cache.get(location.locationId);
          try {
            const snapshot = location.locationId === currentLocation.locationId
              ? await resolveCurrentWeatherSnapshot(client, location, supplied, stale, createOptions, options.language, options.forceRefresh)
              : await fetchWeatherSnapshot(client, location, stale, createOptions, options.language);
            snapshots.set(location.locationId, remember(snapshot));
          } catch {
            failed.add(location.locationId);
            const cachedNow = cache.get(location.locationId);
            const failedSnapshot = markSnapshotStale(cachedNow, location);
            snapshots.set(location.locationId, failedSnapshot);
            // A later retry must not briefly revive a snapshot whose refresh
            // failed. Do not invalidate a newer concurrent successful result.
            if (native && cachedNow && cachedNow === cachedAtStart) cache.set(location.locationId, failedSnapshot);
          }
          pending.delete(location.locationId);
          publish();
        }),
        ...(japanAlertEnabled && mode === "ready" ? [
          fetchJapanWeatherAlerts(client, currentLocation, options.language).then((alerts) => {
            japanWeatherAlerts = alerts;
            publish();
          }),
        ] : []),
        ...(checkKma ? [fetchOfficialSpecialAlert(client, currentLocation).then((alerts) => {
          kmaAlerts = alerts;
          kmaAlertFeed = {
            locationId: currentLocation.locationId,
            status: alerts.officialSpecialAlerts.length ? "active" : alerts.officialSpecialAlert.rawStatus ? "unavailable" : "none",
          };
          publish();
        })] : []),
      ]);
      return result();
    },
  };
}

export const runtimeWeatherProvider = createWeatherProvider();
export const fixtureWeatherProvider = createWeatherProvider(fixtureWeatherClient, { preferKma: true });

function weatherConditionProfile(platform: typeof Platform.OS) {
  return platform === "ios" || platform === "android" ? "ambient-v3" : "legacy";
}

export function getFallbackSnapshots(status: WeatherProviderStatus = "fallback"): WeatherProviderResult {
  const conditionProfile = weatherConditionProfile(Platform.OS);
  const current = markSnapshotFallback(normalizeOpenMeteoWeather(openMeteoFixture, {
    locationId: defaultSeoulWeatherLocation.locationId,
    locationName: defaultSeoulWeatherLocation.locationName,
    countryCode: "KR",
    stale: true,
    conditionProfile,
  }));
  const destination = markSnapshotFallback(normalizeOpenMeteoWeather(openMeteoFixture, {
    locationId: "kr-gangneung-beach",
    locationName: "강릉 안목해변",
    countryCode: "KR",
    stale: true,
    conditionProfile,
  }));

  return {
    current,
    destination,
    destinationSnapshots: [destination],
    ...selectOfficialSpecialAlerts([]),
    status,
    message: getProviderMessage(status, true),
    retryable: true,
    fallbackUsed: true,
  };
}

async function fetchWeatherSnapshot(
  client: WeatherClient,
  location: WeatherLocationPreset,
  stale: boolean,
  options: WeatherProviderCreateOptions,
  language: WeatherProviderOptions["language"] = "en",
): Promise<WeatherSnapshot> {
  if (!isValidIanaTimeZone(location.timezone) || (location.countryCode === "GLOBAL" && location.timezone === "UTC")) {
    throw new Error("Weather location requires a resolved IANA timezone");
  }
  const ios = (options.platform ?? Platform.OS) === "ios";
  const conditionProfile = weatherConditionProfile(options.platform ?? Platform.OS);
  if (ios && typeof client.fetchWeatherKitForecast === "function") {
    const payload = await client.fetchWeatherKitForecast({
      latitude: location.coordinate.latitude,
      longitude: location.coordinate.longitude,
      timezone: location.timezone,
      countryCode: location.countryIsoCode ?? (location.countryCode === "GLOBAL" ? undefined : location.countryCode),
      language,
    });
    return normalizeWeatherKitWeather(payload, {
      locationId: location.locationId,
      locationName: location.locationName,
      countryCode: location.countryCode,
      timezone: location.timezone,
      stale,
      conditionProfile,
    });
  }
  if (shouldUseKmaForecast(location, options.preferKma)) {
    try {
      const payload = await client.fetchKmaForecast({
        nx: location.grid.nx,
        ny: location.grid.ny,
      });
      return enhanceAirQuality(client, location, normalizeKmaWeather(payload, {
        locationId: location.locationId,
        locationName: location.locationName,
        countryCode: location.countryCode,
        timezone: "+09:00",
        nowMs: Date.now(),
        stale,
        conditionProfile,
      }));
    } catch {
      return fetchOpenMeteoSnapshot(client, location, stale, conditionProfile);
    }
  }
  return fetchOpenMeteoSnapshot(client, location, stale, conditionProfile);
}

async function resolveCurrentWeatherSnapshot(
  client: WeatherClient,
  location: WeatherLocationPreset,
  currentSnapshot: WeatherSnapshot | undefined,
  stale: boolean,
  options: WeatherProviderCreateOptions,
  language?: WeatherProviderOptions["language"],
  forceRefresh = false,
): Promise<WeatherSnapshot> {
  if (forceRefresh) return fetchWeatherSnapshot(client, location, stale, options, language);
  if (!currentSnapshot) return fetchWeatherSnapshot(client, location, stale, options, language);
  if (currentSnapshot.locationId !== location.locationId) return fetchWeatherSnapshot(client, location, stale, options, language);
  const age = Date.now() - getWeatherObservationTime(currentSnapshot);
  if (currentSnapshot.stale || currentSnapshot.source === "fallback" || !Number.isFinite(age) || age < 0 || age >= 15 * 60_000) {
    return fetchWeatherSnapshot(client, location, stale, options, language);
  }
  if (shouldRefreshLifestyleIndex(currentSnapshot, location, options)) {
    return enhanceAirQuality(client, location, currentSnapshot);
  }
  return currentSnapshot;
}

function shouldRefreshLifestyleIndex(
  snapshot: WeatherSnapshot,
  location: WeatherLocationPreset,
  options: WeatherProviderCreateOptions,
): boolean {
  if ((options.platform ?? Platform.OS) === "ios") return false;
  if (location.countryCode !== "KR") return false;
  const current = snapshot.current;
  return typeof current.uvIndex !== "number" || typeof current.pm10 !== "number" || typeof current.pm25 !== "number";
}

async function fetchJapanWeatherAlerts(client: WeatherClient, location: WeatherLocationPreset, language?: string) {
  if (typeof client.fetchWeatherKitJapanAlerts !== "function") return japanWeatherAlertStatus(location.locationId, "unavailable");
  try {
    const payload = await client.fetchWeatherKitJapanAlerts({
      latitude: location.coordinate.latitude,
      longitude: location.coordinate.longitude,
      timezone: location.timezone,
      language,
    });
    return normalizeJapanWeatherAlerts(payload, location.locationId);
  } catch {
    return japanWeatherAlertStatus(location.locationId, "unavailable");
  }
}

async function fetchOfficialSpecialAlert(client: WeatherClient, location: WeatherLocationPreset): Promise<OfficialSpecialAlertResult> {
  if (location.countryCode !== "KR" || typeof client.fetchKmaSpecialAlert !== "function") {
    return selectOfficialSpecialAlerts([]);
  }
  try {
    const payload = await client.fetchKmaSpecialAlert();
    const alerts = normalizeKmaOfficialSpecialAlerts(payload, location);
    if (alerts.officialSpecialAlerts.length || alerts.officialSpecialAlert.rawStatus) return alerts;
    return isRecognizedKmaResponse(payload) ? alerts : selectOfficialSpecialAlerts([], "unrecognized_feed");
  } catch {
    return selectOfficialSpecialAlerts([], "fetch_failed");
  }
}

// An HTTP 200 error page or a changed payload shape does not confirm a clear.
function isRecognizedKmaResponse(payload: unknown): boolean {
  if (Array.isArray(payload) && payload.length === 0) return true;
  if (!payload || typeof payload !== "object") return false;
  const record = payload as Record<string, unknown>;
  const code = readStringField(record, ["response.header.resultCode", "header.resultCode"]);
  if (code === "03" || code === "3") return true;
  const count = readFieldValue(record, ["response.body.totalCount", "body.totalCount"]);
  if ((code === "00" || code === "0") && (count === 0 || count === "0")) return true;
  const items = readFieldValue(record, ["response.body.items.item", "response.body.items", "body.items.item", "body.items", "items.item", "items", "item"]);
  if (Array.isArray(items) && items.length === 0) return true;
  return extractKmaAlertRecords(payload).some((row) =>
    typeof row.t6 === "string"
    || Boolean(readStringField(row, ["wrn", "warnVar", "warnCode", "warningCode", "warn"])
      && readStringField(row, ["regKo", "regName", "areaName", "regionName", "stnName", "region"])),
  );
}

/** Live alert state belongs to a location, not to the forecast cache. */
export function getKmaAlertPresentation(
  result: KmaAlertPresentation,
  location: Pick<WeatherLocationPreset, "locationId" | "countryCode"> | null,
  fallbackStatus: "checking" | "unavailable",
): KmaAlertPresentation {
  if (location?.countryCode !== "KR") return { ...selectOfficialSpecialAlerts([]), kmaAlertFeed: undefined };
  const { locationId } = location;
  if (result.kmaAlertFeed?.locationId !== locationId) {
    return { ...selectOfficialSpecialAlerts([]), kmaAlertFeed: { locationId, status: fallbackStatus } };
  }
  return {
    ...(result.kmaAlertFeed.status === "active"
      ? { officialSpecialAlert: result.officialSpecialAlert, officialSpecialAlerts: result.officialSpecialAlerts }
      : selectOfficialSpecialAlerts([])),
    kmaAlertFeed: result.kmaAlertFeed,
  };
}

async function fetchOpenMeteoSnapshot(
  client: WeatherClient,
  location: WeatherLocationPreset,
  stale: boolean,
  conditionProfile: "legacy" | "ambient-v3" = "legacy",
): Promise<WeatherSnapshot> {
  const payload = await client.fetchOpenMeteoForecast({
    latitude: location.coordinate.latitude,
    longitude: location.coordinate.longitude,
    timezone: location.timezone,
  });
  return enhanceAirQuality(client, location, normalizeOpenMeteoWeather(payload, {
    timezone: location.timezone,
    locationId: location.locationId,
    locationName: location.locationName,
    countryCode: location.countryCode,
    stale,
    conditionProfile,
  }));
}

async function enhanceAirQuality(
  client: WeatherClient,
  location: WeatherLocationPreset,
  snapshot: WeatherSnapshot,
): Promise<WeatherSnapshot> {
  if (typeof client.fetchLifestyleIndex !== "function" || location.countryCode !== "KR") return snapshot;
  // The proxy defaults unresolved areas to Seoul. Keep the forecast provider's
  // own readings instead of displaying another city's UV or particulate levels.
  const areaNo = inferKmaLifestyleAreaNo(location);
  if (!areaNo) return snapshot;
  try {
    const payload = await client.fetchLifestyleIndex({
      latitude: location.coordinate.latitude,
      longitude: location.coordinate.longitude,
      timezone: location.timezone,
      countryCode: location.countryCode,
      locationName: location.locationName,
      areaNo,
    });
    return applyLifestyleIndex(snapshot, payload);
  } catch {
    return snapshot;
  }
}

function inferKmaLifestyleAreaNo(location: WeatherLocationPreset): string | undefined {
  if (location.locationName.includes("송파") || location.locationName.includes("잠실")) return "1171000000";
  if (location.locationName.includes("강릉")) return "4215000000";
  if (
    location.locationName.includes("서울") ||
    (location.coordinate.latitude >= 37.4 &&
      location.coordinate.latitude <= 37.72 &&
      location.coordinate.longitude >= 126.75 &&
      location.coordinate.longitude <= 127.2)
  ) {
    return "1100000000";
  }
  return undefined;
}

function shouldUseKmaForecast(location: WeatherLocationPreset, preferKma?: boolean): location is KmaWeatherLocationPreset {
  const enabled = preferKma ?? getWeatherRuntimeConfig().clientMode === "proxy";
  return enabled && location.countryCode === "KR" && "grid" in location;
}

function getProviderMessage(status: WeatherProviderStatus, fallbackUsed = false): string {
  if (status === "ready") return "최신 예보 기준으로 추천 준비 완료";
  if (status === "stale") return "최근 예보 기준 추천";
  if (status === "fallback") return "기본 위치 기준 추천";
  return fallbackUsed ? "날씨 갱신 실패. 기본 예보 기준 추천" : "날씨 갱신 실패. 최근 예보 기준 추천";
}

function getUniqueDestinationLocations(
  primaryLocation: WeatherLocationPreset,
  extraLocations: WeatherLocationPreset[] = [],
): WeatherLocationPreset[] {
  const locations = [primaryLocation, ...extraLocations];
  const seen = new Set<string>();
  return locations.filter((location) => {
    if (seen.has(location.locationId)) return false;
    seen.add(location.locationId);
    return true;
  });
}

// A pending request is not evidence that a recently observed snapshot is stale.
// Keep only the same verified location while refreshing; failures still use
// markSnapshotStale below, and consumers validate their selected forecast time.
function getPendingSnapshot(snapshot: WeatherSnapshot | undefined, location: WeatherLocationPreset, preserveFresh: boolean): WeatherSnapshot {
  if (preserveFresh && snapshot && (snapshot.locationId !== location.locationId
    || snapshot.countryCode !== location.countryCode || snapshot.timezone !== location.timezone)) {
    return buildFallbackSnapshotForLocation(location);
  }
  const age = snapshot ? Date.now() - getWeatherObservationTime(snapshot) : NaN;
  if (preserveFresh && snapshot && snapshot.source !== "fallback" && snapshot.source !== "cache" && !snapshot.stale && !snapshot.locationUnverified
    && snapshot.locationId === location.locationId && snapshot.countryCode === location.countryCode
    && snapshot.timezone === location.timezone && Number.isFinite(age) && age >= 0
    && age < (snapshot.source === "kma" ? 3_600_000 : 15 * 60_000)) return snapshot;
  return markSnapshotStale(snapshot, location);
}

function markSnapshotStale(snapshot: WeatherSnapshot | undefined, location?: WeatherLocationPreset): WeatherSnapshot {
  // 캐시가 없거나(snapshot undefined) 캐시된 지역과 요청 지역이 다르면, 다른 지역의
  // 실측 데이터를 새 지역 이름표로 relabel하지 말고 픽스처 기반 폴백을 만들어야 한다.
  if (!snapshot) return buildFallbackSnapshotForLocation(location ?? defaultSeoulWeatherLocation);
  if (location && location.locationId !== snapshot.locationId) return buildFallbackSnapshotForLocation(location);
  return {
    ...snapshot,
    stale: true,
    current: { ...snapshot.current },
    hourly: snapshot.hourly.map((item) => ({ ...item })),
  };
}

function buildFallbackSnapshotForLocation(location: WeatherLocationPreset): WeatherSnapshot {
  return markSnapshotFallback(normalizeOpenMeteoWeather(openMeteoFixture, {
    locationId: location.locationId,
    locationName: location.locationName,
    countryCode: location.countryCode,
    stale: true,
    conditionProfile: weatherConditionProfile(Platform.OS),
  }));
}

function markSnapshotFallback(snapshot: WeatherSnapshot): WeatherSnapshot {
  return {
    ...snapshot,
    source: "fallback",
  };
}

function createInactiveOfficialSpecialAlert(rawStatus?: string): OfficialSpecialAlert {
  return { source: "kma", active: false, ...(rawStatus ? { rawStatus } : {}) };
}

export function normalizeKmaOfficialSpecialAlert(payload: unknown, location: WeatherLocationPreset, now = Date.now()): OfficialSpecialAlert {
  return normalizeKmaOfficialSpecialAlerts(payload, location, now).officialSpecialAlert;
}

export function normalizeKmaOfficialSpecialAlerts(payload: unknown, location: WeatherLocationPreset, now = Date.now()): OfficialSpecialAlertResult {
  if (payload && typeof payload === "object") {
    const resultCode = readStringField(payload as Record<string, unknown>, ["response.header.resultCode", "header.resultCode"]);
    if (resultCode && !["00", "0", "03", "3"].includes(resultCode)) return selectOfficialSpecialAlerts([], "feed_unavailable");
    if (resultCode === "03" || resultCode === "3") return selectOfficialSpecialAlerts([]);
  }
  const records = extractKmaAlertRecords(payload);
  const detailRows = payload && typeof payload === "object" && "kmaAlertDetails" in payload
    && Array.isArray(payload.kmaAlertDetails)
    ? payload.kmaAlertDetails.filter((row): row is Record<string, unknown> => !!row && typeof row === "object" && !Array.isArray(row))
    : [];
  const bulletin = normalizeKmaBulletin(records, location, readStringField, now, detailRows);
  if (bulletin) {
    return selectOfficialSpecialAlerts(bulletin.alerts, bulletin.unavailable ? "feed_unavailable" : undefined);
  }
  let unresolved = false;
  const candidates = records
    .map(parseKmaOfficialSpecialAlertRecord)
    .filter((alert): alert is OfficialSpecialAlert => Boolean(alert))
    .filter(alert => {
      const scope = alert.regionName ? matchKmaBulletinArea(alert.regionName, location) : "unknown";
      if (scope === "unknown") unresolved = true;
      return scope === "in";
    });
  return selectOfficialSpecialAlerts(candidates, unresolved ? "feed_unavailable" : undefined);
}

function selectOfficialSpecialAlerts(candidates: OfficialSpecialAlert[], rawStatus?: string): OfficialSpecialAlertResult {
  const seen = new Set<OfficialSpecialAlert["type"]>();
  // The bulletin is already reduced to the latest effective snapshot.
  // Keep the highest-priority record per hazard, not only the overall winner.
  const officialSpecialAlerts = candidates
    .filter(alert => alert.active && alert.type && alert.level)
    .sort(compareOfficialSpecialAlerts)
    .filter(alert => {
      if (seen.has(alert.type)) return false;
      seen.add(alert.type);
      return true;
    });
  return { officialSpecialAlerts, officialSpecialAlert: officialSpecialAlerts[0] ?? createInactiveOfficialSpecialAlert(rawStatus) };
}

function extractKmaAlertRecords(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) return value.flatMap(extractKmaAlertRecords);
  if (!value || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  const nestedCandidates = [
    readFieldValue(record, ["response.body.items.item"]),
    readFieldValue(record, ["response.body.items"]),
    readFieldValue(record, ["body.items.item"]),
    readFieldValue(record, ["items.item"]),
    readFieldValue(record, ["items"]),
    readFieldValue(record, ["item"]),
  ];
  const nestedRecords = nestedCandidates.flatMap(extractKmaAlertRecords);
  if (nestedRecords.length) return nestedRecords;
  return [record];
}

function parseKmaOfficialSpecialAlertRecord(record: Record<string, unknown>): OfficialSpecialAlert | null {
  const title = readStringField(record, ["title", "TITLE", "titl", "wrnTitle"]);
  const contents = readStringField(record, ["contents", "content", "body", "reason", "rem", "text"]);
  const typeRaw = readStringField(record, ["wrn", "warnVar", "warnCode", "warningCode", "warn"]);
  const levelRaw = readStringField(record, ["lvl", "level", "warnStress", "warningLevel"]);
  const commandRaw = readStringField(record, ["cmd", "command", "status", "warningStatus"]);
  const regionName = readStringField(record, ["regKo", "regName", "areaName", "regionName", "stnName", "region"]);
  const issuedAt = readStringField(record, ["tmFc", "tmFcStr", "announceTime", "issuedAt", "issueTime"]);
  const haystack = cleanKmaText([typeRaw, levelRaw, commandRaw, title, contents].filter(Boolean).join(" "));
  if (isReleasedOrPreliminaryKmaAlert(commandRaw, haystack)) return null;

  const type = resolveKmaSpecialAlertType(typeRaw, haystack);
  // The public API docs do not specify a numeric code for this tier.
  // Only trust an explicit heat alert label, never a mention in the body.
  const criticalHeatLabel = /폭염\s*중대\s*경보/u;
  const level = type === "heatwave" && (criticalHeatLabel.test(title ?? "")
    || criticalHeatLabel.test(levelRaw ?? "") || /^중대\s*경보$/u.test(levelRaw ?? ""))
    ? "critical"
    : resolveKmaSpecialAlertLevel(levelRaw, haystack);
  if (!type || !level) return null;

  const officialTitle = `${type === "heavy-rain" ? "호우" : "폭염"}${level === "critical" ? "중대경보" : level === "warning" ? "경보" : "주의보"}`;
  const reason = cleanKmaText(contents ?? title ?? [regionName, issuedAt].filter(Boolean).join(" · "));
  return {
    source: "kma",
    active: true,
    type,
    level,
    title: officialTitle,
    reason: reason || officialTitle,
    ...(issuedAt ? { issuedAt } : {}),
    ...(regionName ? { regionName } : {}),
    rawStatus: cleanKmaText(commandRaw ?? title ?? officialTitle),
  };
}

function resolveKmaSpecialAlertType(raw: string | undefined, haystack: string): OfficialSpecialAlert["type"] | undefined {
  const code = raw?.trim().toUpperCase();
  if (code === "O") return undefined; // KMA Hub: storm surge, not heatwave.
  if (code === "R" || code === "2" || code === "02" || haystack.includes("호우")) return "heavy-rain";
  if (code === "H" || code === "12" || haystack.includes("폭염")) return "heatwave";
  return undefined;
}

function resolveKmaSpecialAlertLevel(raw: string | undefined, haystack: string): OfficialSpecialAlert["level"] | undefined {
  const code = raw?.trim().toUpperCase();
  if (code === "3" || code === "W" || code === "WARNING" || haystack.includes("경보")) return "warning";
  if (code === "2" || code === "A" || code === "ADVISORY" || haystack.includes("주의보")) return "advisory";
  return undefined;
}

function isReleasedOrPreliminaryKmaAlert(commandRaw: string | undefined, haystack: string): boolean {
  const command = commandRaw?.trim();
  return command === "3" || command === "4" || command === "7" || haystack.includes("해제") || haystack.includes("예비");
}

function compareOfficialSpecialAlerts(left: OfficialSpecialAlert, right: OfficialSpecialAlert): number {
  const severityRank = { advisory: 1, warning: 2, critical: 3 };
  const leftLevel = left.level ? severityRank[left.level] : 0;
  const rightLevel = right.level ? severityRank[right.level] : 0;
  if (leftLevel !== rightLevel) return rightLevel - leftLevel;
  const leftType = left.type === "heavy-rain" ? 2 : 1;
  const rightType = right.type === "heavy-rain" ? 2 : 1;
  return rightType - leftType;
}

function readStringField(record: Record<string, unknown>, keys: string[]): string | undefined {
  const value = readFieldValue(record, keys);
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "number") return String(value);
  return undefined;
}

function readFieldValue(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    const pathValue = readFieldPath(record, key);
    if (pathValue !== undefined && pathValue !== null) return pathValue;
    const normalizedKey = normalizeFieldName(key);
    const entry = Object.entries(record).find(([name]) => normalizeFieldName(name) === normalizedKey);
    if (entry?.[1] !== undefined && entry[1] !== null) return entry[1];
  }
  return undefined;
}

function readFieldPath(record: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((current, part) => {
    if (!current || typeof current !== "object") return undefined;
    return (current as Record<string, unknown>)[part];
  }, record);
}

function normalizeFieldName(value: string): string {
  return value.replace(/[^a-z0-9]/giu, "").toLowerCase();
}

function cleanKmaText(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}
