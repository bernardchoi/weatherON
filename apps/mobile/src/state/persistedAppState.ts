import { isGoogleProvider } from "../utils/googleMapsContent";
// 앱 상태·알림 상태·날씨 결과의 영속화(읽기/쓰기)와 저장값 정규화.
// 저장소가 손상되거나 구버전 형식이어도 앱이 깨지지 않도록 모든 필드를 타입 가드로 걸러 읽는다.
import { presetWardrobe, type PlaceSearchResult, type WardrobeItem } from "@weatheron/shared";
import { Platform } from "../localization/react-native";
import { readAppValue, writeAppValue } from "../providers/appStorage";
import { normalizeSavedOutfitSnapshot, type SavedOutfitSnapshot } from "../utils/savedOutfit";
import { toStoredWardrobePhotoUri } from "../utils/wardrobePhotoUri";
import type { OfficialSpecialAlert, WeatherProviderResult } from "../providers/weatherProvider";
import { defaultSeoulWeatherLocation, type WeatherLocationPreset } from "../providers/weatherLocations";
import { normalizePlaceSearchResultCategory } from "../utils/destination-visual-resolver";
import {
  createDefaultTravelEstimate,
  compareRepeatDays,
  getDefaultDestinationPlace,
  getDefaultDestinationSchedulePreference,
  getDefaultTravelMinutes,
  isDestinationRepeatDay,
  isValidTimeText,
} from "./appStateHelpers";
import {
  appStateStorageKey,
  defaultAlertPreferences,
  defaultDestinationAlertCondition,
  notificationStateStorageKey,
  weatherProviderResultStorageKey,
  type AdConsentMode,
  type AgeBand,
  type AlertPreferences,
  type DestinationAlertCondition,
  isDestinationLabel,
  type DestinationSchedulePreference,
  type DestinationTransportMode,
  type DestinationTravelEstimate,
  type DistanceUnit,
  type FitPreference,
  type NotificationHistoryItem,
  type SavedDestination,
  type SmartCareScenario,
  type StyleGender,
  type TemperatureUnit,
  type UnitPreferenceSource,
  type ThemeMode,
  type WeatherLocationMode,
} from "./appStateTypes";

export type OnboardingProgress = {
  route: "O1" | "O2" | "O7" | "O4" | "O5" | "O6";
  locationHandled: boolean;
  notificationHandled: boolean;
  destinationSelected: boolean;
};

export type PersistedAppState = {
  onboardingCompleted: boolean;
  onboardingProgress: OnboardingProgress;
  smartCareEnabled: boolean;
  accountLinked: boolean;
  termsRequiredAccepted: boolean;
  locationReady: boolean;
  permissionReady: boolean;
  savedOutfitSnapshot: SavedOutfitSnapshot | null;
  styleProfileSaved: boolean;
  styleGender: StyleGender;
  ageBand: AgeBand;
  fitPreference: FitPreference;
  selectedStyles: string[];
  smartCareScenario: SmartCareScenario;
  wardrobeOwnedItemIds: string[];
  photoWardrobeItems: WardrobeItem[];
  selectedWardrobeItemId: string;
  savedDestinations: SavedDestination[];
  /** Saved care trip that owns the automatic departure Live Activity. */
  departureActivityIntentDestinationId: string | null;
  selectedDestinationPlace: PlaceSearchResult;
  previewDestinationCareEnabled: boolean;
  previewDestinationAlertCondition: DestinationAlertCondition;
  previewDestinationSchedulePreference: DestinationSchedulePreference;
  previewDestinationTravelEstimate: DestinationTravelEstimate;
  weatherLocationMode: WeatherLocationMode;
  manualWeatherLocation: WeatherLocationPreset;
  temperatureUnit: TemperatureUnit;
  distanceUnit: DistanceUnit;
  temperatureUnitSource: UnitPreferenceSource;
  distanceUnitSource: UnitPreferenceSource;
  themeMode: ThemeMode;
  reducedTransparency: boolean;
  dynamicColorEnabled: boolean;
  adConsentMode: AdConsentMode;
  readNotificationIds: string[];
  notificationHistory: NotificationHistoryItem[];
  alertPreferences: AlertPreferences;
};

export type PersistedNotificationState = {
  readNotificationIds: string[];
  notificationHistory: NotificationHistoryItem[];
};

export async function readPersistedAppState(): Promise<PersistedAppState | null> {
  const value = await readAppValue<unknown>(appStateStorageKey, true);
  return value ? normalizePersistedAppState(value) : null;
}

export function savePersistedAppState(state: PersistedAppState) {
  return writeAppValue(appStateStorageKey, normalizePersistedAppState(state), true);
}

// Destinations and preset ownership also work for guests. Only an explicit
// logout/delete clears destinations; an expired/missing session must retain them.
export function createClearedAccountState(state: PersistedAppState, clearDestinations = true): PersistedAppState {
  const presetIds = new Set(presetWardrobe.map(item => item.id));
  return {
    ...state,
    accountLinked: false,
    termsRequiredAccepted: false,
    savedOutfitSnapshot: null,
    photoWardrobeItems: [],
    wardrobeOwnedItemIds: state.wardrobeOwnedItemIds.filter(id => presetIds.has(id)),
    selectedWardrobeItemId: presetIds.has(state.selectedWardrobeItemId) ? state.selectedWardrobeItemId : presetWardrobe[0]?.id ?? "",
    ...(clearDestinations ? {
      savedDestinations: [],
      ...(state.manualWeatherLocation?.locationId.startsWith("google-") ? {
        manualWeatherLocation: defaultSeoulWeatherLocation,
      } : {}),
      departureActivityIntentDestinationId: null,
      onboardingProgress: { ...state.onboardingProgress, destinationSelected: false },
      selectedDestinationPlace: getDefaultDestinationPlace(),
    } : {}),
  };
}

export async function readPersistedWeatherProviderResult(
  requiredSource?: WeatherProviderResult["current"]["source"],
): Promise<WeatherProviderResult | null> {
  const value = await readAppValue<unknown>(weatherProviderResultStorageKey);
  const result = value ? normalizePersistedWeatherProviderResult(value) : null;
  // A missing destination must not invalidate a persisted successful current
  // location. iOS may use either the configured WeatherKit proxy or the
  // built-in Open-Meteo client, so callers only filter when they explicitly
  // require a particular source.
  return result && (!requiredSource || [result.current, result.destination, ...result.destinationSnapshots]
    .every((snapshot) => snapshot.source === requiredSource || snapshot.source === "fallback")) ? result : null;
}

export function savePersistedWeatherProviderResult(result: WeatherProviderResult) {
  if (![result.current, ...result.destinationSnapshots].some((snapshot) => snapshot.source !== "fallback")) return;
  const {
    pendingLocationIds: _pending,
    japanWeatherAlerts: _transientJapanAlerts,
    kmaAlertFeed: _transientKmaAlertFeed,
    officialSpecialAlert: _primaryKmaAlert,
    officialSpecialAlerts: _transientKmaAlerts,
    ...snapshotResult
  } = result;
  void writeAppValue(weatherProviderResultStorageKey, snapshotResult);
}

export async function readPersistedNotificationState(): Promise<PersistedNotificationState> {
  const value = await readAppValue<unknown>(notificationStateStorageKey, true);
  return normalizeNotificationState(value);
}

export function saveNotificationState(state: PersistedNotificationState) {
  void writeAppValue(notificationStateStorageKey, normalizeNotificationState(state));
}

export function shouldKeepPersistedWeatherResult(result: WeatherProviderResult, persistedResult: WeatherProviderResult | null): persistedResult is WeatherProviderResult {
  if (!persistedResult) return false;
  if ([result.current, ...result.destinationSnapshots].some((snapshot) => snapshot.source !== "fallback" && !snapshot.stale)) return false;
  if (!isSameWeatherSnapshotLocation(result.current, persistedResult.current)) return false;
  if (!isSameWeatherSnapshotLocation(result.destination, persistedResult.destination)) return false;
  if (!hasSameWeatherSnapshotLocations(result.destinationSnapshots, persistedResult.destinationSnapshots)) return false;
  return result.status === "error" || result.status === "fallback" || result.fallbackUsed;
}

export function hasOnlyWeatherSource(
  result: WeatherProviderResult,
  source: WeatherProviderResult["current"]["source"],
): boolean {
  return (
    result.current.source === source &&
    result.destination.source === source &&
    result.destinationSnapshots.every((snapshot) => snapshot.source === source)
  );
}

function isSameWeatherSnapshotLocation(left: WeatherProviderResult["current"], right: WeatherProviderResult["current"]) {
  return left.locationId === right.locationId && left.locationName === right.locationName;
}

function hasSameWeatherSnapshotLocations(left: WeatherProviderResult["destinationSnapshots"], right: WeatherProviderResult["destinationSnapshots"]) {
  if (left.length !== right.length) return false;
  const rightLocationKeys = new Set(right.map((snapshot) => `${snapshot.locationId}:${snapshot.locationName}`));
  return left.every((snapshot) => rightLocationKeys.has(`${snapshot.locationId}:${snapshot.locationName}`));
}

export function normalizePersistedWeatherProviderResult(value: unknown): WeatherProviderResult | null {
  if (!isWeatherProviderResult(value)) return null;
  return {
    current: normalizePersistedSnapshotForPlatform(markPersistedWeatherSnapshotStale(value.current)),
    destination: normalizePersistedSnapshotForPlatform(markPersistedWeatherSnapshotStale(value.destination)),
    destinationSnapshots: value.destinationSnapshots.filter(isWeatherSnapshot).map(markPersistedWeatherSnapshotStale).map(normalizePersistedSnapshotForPlatform),
    officialSpecialAlert: createInactiveOfficialSpecialAlert(),
    officialSpecialAlerts: [],
    status: "stale",
    message: "최근 저장 예보 기준 추천",
    retryable: true,
    fallbackUsed: value.fallbackUsed === true,
  };
}

function createInactiveOfficialSpecialAlert(): OfficialSpecialAlert {
  return { source: "kma", active: false };
}

function isWeatherProviderResult(value: unknown): value is WeatherProviderResult {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<WeatherProviderResult>;
  return (
    isWeatherSnapshot(record.current) &&
    isWeatherSnapshot(record.destination) &&
    Array.isArray(record.destinationSnapshots) &&
    (record.status === "ready" || record.status === "stale" || record.status === "fallback" || record.status === "error") &&
    typeof record.message === "string" &&
    typeof record.retryable === "boolean" &&
    typeof record.fallbackUsed === "boolean"
  );
}

function markPersistedWeatherSnapshotStale(snapshot: WeatherProviderResult["current"]): WeatherProviderResult["current"] {
  return {
    ...snapshot,
    stale: true,
    current: { ...snapshot.current },
    hourly: snapshot.hourly.map((item) => ({ ...item })),
    daily: snapshot.daily?.map((item) => ({ ...item })),
  };
}

function normalizePersistedSnapshotForPlatform(snapshot: WeatherProviderResult["current"]): WeatherProviderResult["current"] {
  if (Platform.OS !== "android") return snapshot;
  return {
    ...snapshot,
    current: { ...snapshot.current, condition: legacyAndroidCondition(snapshot.current.condition) },
    hourly: snapshot.hourly.map((item) => ({ ...item, condition: legacyAndroidCondition(item.condition) })),
    daily: snapshot.daily?.map((item) => ({ ...item, condition: legacyAndroidCondition(item.condition) })),
  };
}

function legacyAndroidCondition(condition: string): WeatherProviderResult["current"]["current"]["condition"] {
  if (condition === "sleet") return "snow";
  if (condition === "hail" || condition === "unknown") return "clear";
  if (condition === "storm-hail") return "storm";
  if (condition === "mixed") return "rain";
  return condition as WeatherProviderResult["current"]["current"]["condition"];
}

function isWeatherSnapshot(value: unknown): value is WeatherProviderResult["current"] {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<WeatherProviderResult["current"]>;
  return (
    typeof record.locationId === "string" &&
    typeof record.locationName === "string" &&
    (record.countryCode === "KR" || record.countryCode === "JP" || record.countryCode === "GLOBAL") &&
    typeof record.observedAt === "string" &&
    isWeatherCurrent(record.current) &&
    Array.isArray(record.hourly) &&
    record.hourly.every(isHourlyWeather) &&
    (record.daily === undefined || (Array.isArray(record.daily) && record.daily.every(isDailyWeather))) &&
    (record.source === "kma" || record.source === "openmeteo" || record.source === "weatherkit" || record.source === "cache" || record.source === "fallback") &&
    typeof record.stale === "boolean"
  );
}

function isWeatherCurrent(value: unknown): value is WeatherProviderResult["current"]["current"] {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<WeatherProviderResult["current"]["current"]>;
  return (
    typeof record.tempC === "number" &&
    typeof record.feelsLikeC === "number" &&
    (record.condition === "clear" || record.condition === "cloud" || record.condition === "rain" || record.condition === "snow" || record.condition === "sleet" || record.condition === "hail" || record.condition === "storm-hail" || record.condition === "mixed" || record.condition === "storm" || record.condition === "dust" || record.condition === "unknown") &&
    typeof record.precipitationMm === "number" &&
    typeof record.rainProbabilityPct === "number" &&
    typeof record.windMs === "number" &&
    typeof record.humidityPct === "number"
  );
}

function isHourlyWeather(value: unknown): value is WeatherProviderResult["current"]["hourly"][number] {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<WeatherProviderResult["current"]["hourly"][number]>;
  return (
    typeof record.time === "string" &&
    typeof record.tempC === "number" &&
    typeof record.rainProbabilityPct === "number" &&
    typeof record.precipitationMm === "number" &&
    typeof record.windMs === "number" &&
    typeof record.condition === "string"
  );
}

function isDailyWeather(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<NonNullable<WeatherProviderResult["current"]["daily"]>[number]>;
  return (
    typeof record.date === "string" &&
    typeof record.minTempC === "number" &&
    typeof record.maxTempC === "number" &&
    typeof record.rainProbabilityPct === "number" &&
    typeof record.precipitationMm === "number" &&
    typeof record.windMs === "number" &&
    typeof record.condition === "string"
  );
}

export function normalizePersistedAppState(value: unknown): PersistedAppState {
  const record = value && typeof value === "object" ? (value as Partial<PersistedAppState>) : {};
  const savedDestinations = Array.isArray(record.savedDestinations)
    ? record.savedDestinations.map(normalizeSavedDestination).filter((item): item is SavedDestination => Boolean(item)).slice(0, 12)
    : [];
  const defaultSelectedDestinationPlace = savedDestinations[0]?.place ?? getDefaultDestinationPlace();
  const selectedDestinationPlace = record.onboardingCompleted !== true && record.onboardingProgress?.destinationSelected === true && isPlaceSearchResult(record.selectedDestinationPlace)
    ? normalizeStoredPlace(record.selectedDestinationPlace)
    : normalizeSelectedDestinationPlace(record.selectedDestinationPlace, savedDestinations, defaultSelectedDestinationPlace);
  const departureActivityIntentDestinationId = typeof record.departureActivityIntentDestinationId === "string"
    && savedDestinations.some((destination) => destination.place.id === record.departureActivityIntentDestinationId && destination.careEnabled)
    ? record.departureActivityIntentDestinationId
    : savedDestinations.find((destination) => destination.place.id === selectedDestinationPlace.id && destination.careEnabled)?.place.id
      ?? savedDestinations.find((destination) => destination.careEnabled)?.place.id
      ?? null;
  const notificationState = normalizeNotificationState({
    readNotificationIds: record.readNotificationIds,
    notificationHistory: record.notificationHistory,
  });

  return {
    onboardingCompleted: record.onboardingCompleted === true,
    onboardingProgress: {
      route: ["O1", "O2", "O7", "O4", "O5", "O6"].includes(record.onboardingProgress?.route ?? "") ? record.onboardingProgress!.route : "O1",
      locationHandled: record.onboardingProgress?.locationHandled === true,
      notificationHandled: record.onboardingProgress?.notificationHandled === true,
      destinationSelected: record.onboardingCompleted !== true && record.onboardingProgress?.destinationSelected === true && isPlaceSearchResult(record.selectedDestinationPlace),
    },
    // 이전 설치본에는 값이 없으므로 기존 자동 케어 기본값을 유지한다.
    smartCareEnabled: record.smartCareEnabled !== false,
    accountLinked: record.accountLinked === true,
    termsRequiredAccepted: record.termsRequiredAccepted === true,
    locationReady: record.locationReady === true,
    permissionReady: record.permissionReady === true,
    // Legacy outfitSaved booleans have no recoverable outfit and cannot claim a save.
    savedOutfitSnapshot: normalizeSavedOutfitSnapshot(record.savedOutfitSnapshot),
    styleProfileSaved: record.styleProfileSaved === true,
    styleGender: isStyleGender(record.styleGender) ? record.styleGender : "all",
    ageBand: isAgeBand(record.ageBand) ? record.ageBand : "20-30",
    fitPreference: isFitPreference(record.fitPreference) ? record.fitPreference : "standard",
    selectedStyles: Array.isArray(record.selectedStyles)
      ? record.selectedStyles.filter((item): item is string => typeof item === "string").slice(0, 4)
      : ["미니멀", "캐주얼"],
    smartCareScenario: isSmartCareScenario(record.smartCareScenario) ? record.smartCareScenario : "outing",
    wardrobeOwnedItemIds: Array.isArray(record.wardrobeOwnedItemIds)
      ? record.wardrobeOwnedItemIds.filter((item): item is string => typeof item === "string").slice(0, 120)
      : [],
    photoWardrobeItems: normalizePhotoWardrobeItems(record.photoWardrobeItems),
    selectedWardrobeItemId: typeof record.selectedWardrobeItemId === "string" ? record.selectedWardrobeItemId : presetWardrobe[0]?.id ?? "",
    savedDestinations,
    departureActivityIntentDestinationId,
    selectedDestinationPlace,
    previewDestinationCareEnabled: record.previewDestinationCareEnabled !== false,
    previewDestinationAlertCondition: normalizeDestinationAlertCondition(record.previewDestinationAlertCondition),
    previewDestinationSchedulePreference: normalizeDestinationSchedulePreference(record.previewDestinationSchedulePreference, selectedDestinationPlace),
    previewDestinationTravelEstimate: normalizeDestinationTravelEstimate(record.previewDestinationTravelEstimate, defaultSeoulWeatherLocation, selectedDestinationPlace),
    weatherLocationMode: record.weatherLocationMode === "manual" ? "manual" : "auto",
    manualWeatherLocation: isWeatherLocationPreset(record.manualWeatherLocation) ? record.manualWeatherLocation : defaultSeoulWeatherLocation,
    temperatureUnit: record.temperatureUnit === "fahrenheit" ? "fahrenheit" : "celsius",
    distanceUnit: record.distanceUnit === "mile" ? "mile" : "meter",
    // 이전 버전에서 저장된 단위는 사용자가 선택했을 수 있으므로 강제로 기기 기본값으로 바꾸지 않는다.
    temperatureUnitSource: record.temperatureUnitSource === "device" ? "device" : "explicit",
    distanceUnitSource: record.distanceUnitSource === "device" ? "device" : "explicit",
    themeMode: isThemeMode(record.themeMode) ? record.themeMode : "system",
    reducedTransparency: record.reducedTransparency === true,
    dynamicColorEnabled: record.dynamicColorEnabled === true,
    adConsentMode: isAdConsentMode(record.adConsentMode) ? record.adConsentMode : "pending",
    readNotificationIds: notificationState.readNotificationIds,
    notificationHistory: notificationState.notificationHistory,
    alertPreferences: normalizeAlertPreferences(record.alertPreferences),
  };
}

function normalizePhotoWardrobeItems(value: unknown): WardrobeItem[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => normalizePhotoWardrobeItem(item)).filter((item): item is WardrobeItem => Boolean(item)).slice(0, 120);
}

function normalizePhotoWardrobeItem(value: unknown): WardrobeItem | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<WardrobeItem>;
  const categories = ["outer", "top", "bottom", "shoes", "accessory"] as const;
  const seasons = ["spring", "summer", "fall", "winter"] as const;
  const purposes = ["commute", "school", "travel", "outdoor", "formal", "daily"] as const;
  const weatherTags = ["rain", "wind", "cold", "heat", "dry"] as const;
  if (
    item.source !== "photo" ||
    typeof item.id !== "string" ||
    !item.id.startsWith("photo-") ||
    typeof item.name !== "string" ||
    typeof item.imageUrl !== "string" ||
    !(categories as readonly unknown[]).includes(item.category)
  ) return null;
  const normalizedSeasons = filterWardrobeValues(item.seasons, seasons);
  const normalizedPurposes = filterWardrobeValues(item.purposes, purposes);
  const normalizedWeatherTags = filterWardrobeValues(item.weatherTags, weatherTags);
  if (normalizedSeasons.length === 0 || normalizedPurposes.length === 0 || normalizedWeatherTags.length === 0) return null;
  return {
    id: item.id.slice(0, 100),
    ownerId: typeof item.ownerId === "string" ? item.ownerId.slice(0, 100) : undefined,
    source: "photo",
    category: item.category!,
    name: item.name.trim().slice(0, 30) || "내 옷",
    seasons: normalizedSeasons,
    purposes: normalizedPurposes,
    weatherTags: normalizedWeatherTags,
    ...(item.category === "outer" && (item.outerwearRainProtection === "water-repellent" || item.outerwearRainProtection === "waterproof")
      ? { outerwearRainProtection: item.outerwearRainProtection } : {}),
    imageUrl: toStoredWardrobePhotoUri(item.imageUrl).slice(0, 2_000),
    owned: true,
    photoPolicyVersion: typeof item.photoPolicyVersion === "string" ? item.photoPolicyVersion.slice(0, 80) : undefined,
    photoDigest: typeof item.photoDigest === "string" && /^[a-f0-9]{64}$/u.test(item.photoDigest) ? item.photoDigest : undefined,
    photoApprovedAt: typeof item.photoApprovedAt === "string" ? item.photoApprovedAt.slice(0, 40) : undefined,
  };
}

function filterWardrobeValues<T extends string>(value: unknown, allowed: readonly T[]): T[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is T => typeof item === "string" && allowed.includes(item as T)))];
}

function normalizeSelectedDestinationPlace(
  value: unknown,
  savedDestinations: SavedDestination[],
  fallbackPlace: PlaceSearchResult,
): PlaceSearchResult {
  if (!isPlaceSearchResult(value)) return fallbackPlace;
  if (savedDestinations.length === 0) return normalizeStoredPlace(value);
  return savedDestinations.find((destination) => destination.place.id === value.id)?.place ?? fallbackPlace;
}

export function normalizeAlertPreferences(value: unknown): AlertPreferences {
  if (!value || typeof value !== "object") return defaultAlertPreferences;
  const record = value as Partial<AlertPreferences>;
  return {
    rainDetail: record.rainDetail !== false,
    weatherAlerts: record.weatherAlerts !== false,
    routine: record.routine !== false,
    bedtime: record.bedtime !== false,
    destination: record.destination !== false,
    quietHours: record.quietHours !== false,
  };
}

export function normalizeDestinationAlertCondition(value: unknown): DestinationAlertCondition {
  if (!value || typeof value !== "object") return defaultDestinationAlertCondition;
  const record = value as Partial<DestinationAlertCondition>;
  return {
    rainThresholdPct: typeof record.rainThresholdPct === "number" ? record.rainThresholdPct : defaultDestinationAlertCondition.rainThresholdPct,
    leadTimeMinutes: typeof record.leadTimeMinutes === "number" ? record.leadTimeMinutes : defaultDestinationAlertCondition.leadTimeMinutes,
    windThresholdMs: typeof record.windThresholdMs === "number" ? record.windThresholdMs : defaultDestinationAlertCondition.windThresholdMs,
  };
}

// A saved Google destination retains its place ID and address fields for this
// user's weather location. The geocoder supplies an address component or the user-entered query as the label.
function normalizeStoredPlace(place: PlaceSearchResult): PlaceSearchResult {
  if (place.provider !== "google") return normalizePlaceSearchResultCategory(place);
  return {
    id: place.id, provider: place.provider, name: place.name,
    address: place.address, coordinate: { latitude: place.coordinate.latitude, longitude: place.coordinate.longitude },
    countryCode: place.countryCode, countryIsoCode: place.countryIsoCode, timezone: place.timezone,
    category: place.category,
  };
}

function normalizeSavedDestination(value: unknown): SavedDestination | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<SavedDestination>;
  if (!isPlaceSearchResult(record.place) || typeof record.careEnabled !== "boolean" || !isDestinationAlertCondition(record.alertCondition)) return null;
  const place = normalizeStoredPlace(record.place);
  return {
    place,
    label: isDestinationLabel(record.label) ? record.label : null,
    careEnabled: record.careEnabled,
    alertCondition: normalizeDestinationAlertCondition(record.alertCondition),
    schedulePreference: normalizeDestinationSchedulePreference(record.schedulePreference, place),
    travelEstimate: normalizeDestinationTravelEstimate(record.travelEstimate, defaultSeoulWeatherLocation, place),
    savedAtLabel: typeof record.savedAtLabel === "string" ? record.savedAtLabel : "저장됨",
    changeStatus: isDestinationChangeStatus(record.changeStatus)
      ? record.changeStatus
      : record.savedAtLabel === "복구됨" ? "restored" : record.savedAtLabel === "방금 저장" ? "saved" : "updated",
  };
}

function isDestinationChangeStatus(value: unknown): value is SavedDestination["changeStatus"] {
  return value === "saved" || value === "updated" || value === "removed" || value === "restored";
}

export function normalizeDestinationSchedulePreference(value: unknown, place: PlaceSearchResult): DestinationSchedulePreference {
  if (!value || typeof value !== "object") return getDefaultDestinationSchedulePreference(place);
  const record = value as Partial<DestinationSchedulePreference>;
  const repeatDays = Array.isArray(record.repeatDays)
    ? record.repeatDays.filter(isDestinationRepeatDay).sort(compareRepeatDays)
    : [];
  return {
    timeBasis: record.timeBasis === "departure" ? "departure" : "arrival",
    targetArrivalTime: typeof record.targetArrivalTime === "string" && isValidTimeText(record.targetArrivalTime)
      ? record.targetArrivalTime
      : getDefaultDestinationSchedulePreference(place).targetArrivalTime,
    transportMode: isDestinationTransportMode(record.transportMode) ? record.transportMode : "auto",
    repeatEnabled: record.repeatEnabled === true && repeatDays.length > 0,
    repeatDays,
  };
}

function isDestinationTransportMode(value: unknown): value is DestinationTransportMode {
  return value === "auto" || value === "walk" || value === "drive" || value === "transit";
}

export function normalizeDestinationTravelEstimate(value: unknown, origin: WeatherLocationPreset, place: PlaceSearchResult): DestinationTravelEstimate {
  if (!value || typeof value !== "object") return createDefaultTravelEstimate(origin, place);
  const record = value as Partial<DestinationTravelEstimate>;
  if (isGoogleProvider(record.provider)) {
    return { ...createDefaultTravelEstimate(origin, place, "idle"), travelMinutes: 0, updatedAt: "" };
  }
  // Migrate old automatic margins without changing route identity, freshness or
  // selected settings. Current-departure lookups retain their actual timestamps.
  const arrivalTarget = validStoredRouteTime(record.requestArrivalTime);
  const duration = typeof record.durationSeconds === "number" && Number.isFinite(record.durationSeconds) && record.durationSeconds >= 0 && record.durationSeconds <= 7 * 86400
    ? record.durationSeconds : typeof record.travelMinutes === "number" && Number.isFinite(record.travelMinutes) && record.travelMinutes >= 0 && record.travelMinutes <= 7 * 1440 ? record.travelMinutes * 60 : undefined;
  const alignedDeparture = arrivalTarget && duration !== undefined ? new Date(Date.parse(arrivalTarget) - duration * 1000).toISOString() : undefined;
  return {
    originPlaceId: typeof record.originPlaceId === "string" ? record.originPlaceId : origin.locationId,
    destinationPlaceId: typeof record.destinationPlaceId === "string" ? record.destinationPlaceId : place.id,
    provider: isTravelEstimateProvider(record.provider) ? record.provider : "fallback",
    status: isTravelEstimateStatus(record.status) ? record.status : "fallback",
    travelMinutes: typeof record.travelMinutes === "number" ? record.travelMinutes : getDefaultTravelMinutes(place),
    distanceMeters: typeof record.distanceMeters === "number" ? record.distanceMeters : 0,
    message: typeof record.message === "string" ? record.message : "기본 이동시간",
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : "",
    durationSeconds: typeof record.durationSeconds === "number" && Number.isFinite(record.durationSeconds) && record.durationSeconds >= 0 && record.durationSeconds <= 7 * 86400 ? record.durationSeconds : undefined,
    transportMode: isDestinationTransportMode(record.transportMode) ? record.transportMode : undefined,
    timingBasis: ["predicted", "current", "route", "distance", "unavailable"].includes(record.timingBasis ?? "") ? record.timingBasis : undefined,
    cacheStatus: record.cacheStatus === "fresh" || record.cacheStatus === "cached" || record.cacheStatus === "stale" ? record.cacheStatus : undefined,
    bufferSeconds: 0,
    departureAt: arrivalTarget ? alignedDeparture : validStoredRouteTime(record.departureAt),
    arrivalAt: arrivalTarget ? (duration !== undefined ? arrivalTarget : undefined) : validStoredRouteTime(record.arrivalAt),
    requestArrivalTime: validStoredRouteTime(record.requestArrivalTime),
    requestDepartureTime: validStoredRouteTime(record.requestDepartureTime),
    targetArrivalAt: validStoredRouteTime(record.targetArrivalAt),
    expiresAt: validStoredRouteTime(record.expiresAt),
    arrivalFeasible: arrivalTarget ? undefined : typeof record.arrivalFeasible === "boolean" ? record.arrivalFeasible : undefined,
    searchStatus: typeof record.searchStatus === "string" ? record.searchStatus : undefined,
    failureReason: typeof record.failureReason === "string" ? record.failureReason : undefined,
    routeOptions: Array.isArray(record.routeOptions) ? record.routeOptions.filter(isTravelRouteOption) : undefined,
  };
}

function isTravelRouteOption(value: unknown): value is NonNullable<DestinationTravelEstimate["routeOptions"]>[number] {
  if (!value || typeof value !== "object") return false;
  const record = value as NonNullable<DestinationTravelEstimate["routeOptions"]>[number];
  return typeof record.totalTime === "number"
    && typeof record.totalDistance === "number"
    && typeof record.transfers === "number"
    && Array.isArray(record.steps);
}

function isTravelEstimateStatus(value: unknown): value is DestinationTravelEstimate["status"] {
  return value === "idle" || value === "loading" || value === "ready" || value === "fallback" || value === "error";
}

function isTravelEstimateProvider(value: unknown): value is DestinationTravelEstimate["provider"] {
  return value === "kakao" || value === "kakao-transit" || value === "google" || value === "google-transit" || value === "fallback";
}

function isPlaceSearchResult(value: unknown): value is PlaceSearchResult {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<PlaceSearchResult>;
  return (
    typeof record.id === "string" &&
    typeof record.name === "string" &&
    typeof record.address === "string" &&
    isDestinationCategory(record.category) &&
    (record.countryCode === "KR" || record.countryCode === "JP" || record.countryCode === "GLOBAL") &&
    (record.countryIsoCode === undefined || (typeof record.countryIsoCode === "string" && /^[A-Z]{2}$/.test(record.countryIsoCode))) &&
    isGeoCoordinate(record.coordinate) &&
    typeof record.timezone === "string" &&
    (record.provider === "fixture" || record.provider === "kakao" || record.provider === "google" || record.provider === "openmeteo")
  );
}

function isDestinationAlertCondition(value: unknown): value is DestinationAlertCondition {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<DestinationAlertCondition>;
  return (
    typeof record.rainThresholdPct === "number" &&
    typeof record.leadTimeMinutes === "number" &&
    typeof record.windThresholdMs === "number"
  );
}

function isGeoCoordinate(value: unknown): value is PlaceSearchResult["coordinate"] {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<PlaceSearchResult["coordinate"]>;
  return typeof record.latitude === "number" && typeof record.longitude === "number";
}

function isWeatherLocationPreset(value: unknown): value is WeatherLocationPreset {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<WeatherLocationPreset>;
  return (
    typeof record.locationId === "string" &&
    typeof record.locationName === "string" &&
    (record.countryCode === "KR" || record.countryCode === "JP" || record.countryCode === "GLOBAL") &&
    (record.countryIsoCode === undefined || (typeof record.countryIsoCode === "string" && /^[A-Z]{2}$/.test(record.countryIsoCode))) &&
    isGeoCoordinate(record.coordinate) &&
    typeof record.timezone === "string"
  );
}

function isDestinationCategory(value: unknown): value is PlaceSearchResult["category"] {
  return (
    value === "work" ||
    value === "school" ||
    value === "airport" ||
    value === "hotel" ||
    value === "sports" ||
    value === "mountain" ||
    value === "beach" ||
    value === "residential" ||
    value === "transit" ||
    value === "medical" ||
    value === "culture" ||
    value === "religious" ||
    value === "shopping" ||
    value === "leisure" ||
    value === "dining" ||
    value === "custom"
  );
}

function isStyleGender(value: unknown): value is StyleGender {
  return value === "all" || value === "women" || value === "men";
}

function isAgeBand(value: unknown): value is AgeBand {
  return value === "10-20" || value === "20-30" || value === "30-40" || value === "40-50" || value === "50+";
}

function isFitPreference(value: unknown): value is FitPreference {
  return value === "standard" || value === "relaxed" || value === "formal" || value === "outdoor";
}

function isSmartCareScenario(value: unknown): value is SmartCareScenario {
  return value === "commute" || value === "outing" || value === "travel";
}

function isThemeMode(value: unknown): value is ThemeMode {
  return value === "system" || value === "light" || value === "dark";
}

function isAdConsentMode(value: unknown): value is AdConsentMode {
  return value === "pending" || value === "personalized" || value === "non-personalized";
}

export function normalizeNotificationState(value: unknown): PersistedNotificationState {
  if (!value || typeof value !== "object") return emptyPersistedNotificationState();
  const record = value as Partial<PersistedNotificationState>;
  return {
    readNotificationIds: Array.isArray(record.readNotificationIds)
      ? record.readNotificationIds.filter((id): id is string => typeof id === "string").slice(0, 40)
      : [],
    notificationHistory: Array.isArray(record.notificationHistory)
      ? record.notificationHistory.filter(isNotificationHistoryItem).slice(0, 24)
      : [],
  };
}

function isNotificationHistoryItem(item: unknown): item is NotificationHistoryItem {
  if (!item || typeof item !== "object") return false;
  const record = item as Partial<NotificationHistoryItem>;
  return (
    typeof record.id === "string" &&
    typeof record.notificationId === "string" &&
    typeof record.title === "string" &&
    (record.action === "read" || record.action === "open" || record.action === "sent" || record.action === "received") &&
    typeof record.statusLabel === "string" &&
    (record.route === undefined || typeof record.route === "string")
  );
}

function emptyPersistedNotificationState(): PersistedNotificationState {
  return {
    readNotificationIds: [],
    notificationHistory: [],
  };
}

function validStoredRouteTime(value: unknown): string | undefined {
  return typeof value === "string" && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : undefined;
}
