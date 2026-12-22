import type {
  DestinationTransportMode,
  OutfitRecommendation,
  RecommendationState,
  WeatherSnapshot,
} from "@weatheron/shared";
import { resolveWeatherTimeZone } from "../utils/weatherDaylight";
import { getConditionLabel } from "../utils/weatherPresentation";
import { getLocalePolicy, translateText } from "../localization/localization";

export const weatheronWidgetAppGroup = "group.com.weatheron.mobile";
export const weatheronWidgetDeepLink = "weatheron://home";

export type WeatheronWidgetHourlySnapshot = {
  time: string;
  temperatureC: number;
  condition: string;
  rainProbabilityPct: number;
};

export type WeatheronWidgetOutfitItem = {
  category: "outer" | "top" | "bottom" | "shoes";
  name: string;
};

export type WeatheronWidgetLocationSnapshot = {
  id: string;
  kind: "current" | "destination";
  locationName: string;
  latitude?: number;
  longitude?: number;
  timeZone?: string;
  temperatureC: number;
  feelsLikeC: number;
  condition: WeatherSnapshot["current"]["condition"];
  conditionLabel: string;
  rainProbabilityPct: number;
  // Optional metadata for older widget readers; numeric fields keep their existing schema.
  temperatureAvailable?: boolean;
  feelsLikeAvailable?: boolean;
  rainProbabilityAvailable?: boolean;
  conditionAvailable?: boolean;
  humidityPct?: number;
  windMs: number;
  umbrellaNeeded: boolean;
  outerNeeded: boolean;
  maskNeeded: boolean;
  outfitSummary: string;
  outfitItems: WeatheronWidgetOutfitItem[];
  outfitVariant: OutfitRecommendation["variant"];
  observedAt: string;
  weatherValidInstant?: string;
  weatherValidTimeZone?: string;
  weatherStale?: boolean;
  weatherSource?: WeatherSnapshot["source"];
  hourly: WeatheronWidgetHourlySnapshot[];
  nowArrivalAt?: string;
  nowArrivalDescription?: string;
  nowArrivalReferenceDescription?: string;
  nowRouteUpdatedAt?: string;
  nowRouteExpiresAt?: string;
  departureAt?: string;
  arrivalAt?: string;
  durationSeconds?: number;
  bufferSeconds?: number;
  routeMessage?: string;
  routeUpdatedAt?: string;
  departureTime?: string;
  arrivalTime?: string;
  travelMinutes?: number;
  transportMode?: DestinationTransportMode;
  deepLink: string;
};

export type WeatheronWidgetStoreSnapshot = {
  schemaVersion: 2;
  updatedAt: string;
  selectedDestinationId?: string;
  selectedDestinationName?: string;
  current: WeatheronWidgetLocationSnapshot;
  destinations: WeatheronWidgetLocationSnapshot[];
  localization?: {
    languageTag: string;
    temperatureUnit: "celsius" | "fahrenheit";
    distanceUnit: "meter" | "mile";
    uses24HourClock: boolean;
  };
};

// v1 이름은 플랫폼 래퍼 호환을 위해 유지한다.
export type WeatheronWidgetSnapshot = WeatheronWidgetStoreSnapshot;

type WidgetLocationOptions = {
  id?: string;
  kind?: WeatheronWidgetLocationSnapshot["kind"];
  coordinate?: {
    latitude: number;
    longitude: number;
  };
  timeZone?: string;
  nowArrivalAt?: string;
  nowArrivalDescription?: string;
  nowArrivalReferenceDescription?: string;
  nowRouteUpdatedAt?: string;
  nowRouteExpiresAt?: string;
  departureAt?: string;
  arrivalAt?: string;
  durationSeconds?: number;
  bufferSeconds?: number;
  routeMessage?: string;
  routeUpdatedAt?: string;
  departureTime?: string;
  arrivalTime?: string;
  travelMinutes?: number;
  transportMode?: DestinationTransportMode;
  deepLink?: string;
};

export function createWeatheronWidgetLocationSnapshot(
  weather: WeatherSnapshot,
  outfit: OutfitRecommendation,
  umbrella: RecommendationState,
  options: WidgetLocationOptions = {},
): WeatheronWidgetLocationSnapshot {
  const kind = options.kind ?? "current";
  const weatherAvailable = weather.source !== "fallback" && !weather.locationUnverified;
  const currentUnavailable = weather.source === "kma" && weather.current.tempAvailable === false
    && weather.current.atmosphere?.conditionAvailable === false && weather.current.rainProbabilityAvailable === false
    && weather.current.windAvailable === false && weather.current.humidityAvailable === false;
  return {
    id: options.id ?? weather.locationId,
    kind,
    locationName: weather.locationName,
    latitude: options.coordinate?.latitude,
    longitude: options.coordinate?.longitude,
    timeZone: resolveWeatherTimeZone(weather.countryCode, options.timeZone),
    temperatureC: Math.round(weather.current.tempC),
    feelsLikeC: Math.round(weather.current.feelsLikeC),
    condition: weather.current.condition,
    conditionLabel: translateText(getConditionLabel(weather.current.condition)),
    rainProbabilityPct: Math.round(weather.current.rainProbabilityPct),
    temperatureAvailable: weatherAvailable && weather.current.tempAvailable !== false && Number.isFinite(weather.current.tempC),
    feelsLikeAvailable: weatherAvailable && weather.current.feelsLikeAvailable !== false && Number.isFinite(weather.current.feelsLikeC),
    rainProbabilityAvailable: weatherAvailable && weather.current.rainProbabilityAvailable !== false && Number.isFinite(weather.current.rainProbabilityPct),
    conditionAvailable: weatherAvailable && weather.current.atmosphere?.conditionAvailable !== false,
    humidityPct: weather.current.humidityAvailable === false || typeof weather.current.humidityPct !== "number"
      ? undefined
      : Math.round(weather.current.humidityPct),
    windMs: Math.round(weather.current.windMs * 10) / 10,
    umbrellaNeeded: umbrella.level !== "none",
    outerNeeded: Boolean(outfit.items.outer),
    maskNeeded: (weather.current.pm10 ?? 0) > 80 || (weather.current.pm25 ?? 0) > 35,
    outfitSummary: getOutfitSummary(outfit),
    outfitItems: getOutfitItems(outfit),
    outfitVariant: outfit.variant,
    observedAt: weather.observedAt,
    weatherValidInstant: weatherAvailable && !currentUnavailable
      ? widgetWeatherValidInstant(weather.observedAt, weather.observedAtUtcOffsetSeconds)
      : undefined,
    weatherValidTimeZone: weather.timezone ?? options.timeZone,
    weatherStale: weather.source === "cache" || weather.stale,
    weatherSource: weather.source,
    hourly: weather.hourly.slice(0, 6).map((hour) => ({
      time: hour.time,
      temperatureC: Math.round(hour.tempC),
      condition: hour.condition,
      rainProbabilityPct: Math.round(hour.rainProbabilityPct),
    })),
    nowArrivalAt: options.nowArrivalAt,
    nowArrivalDescription: options.nowArrivalDescription,
    nowArrivalReferenceDescription: options.nowArrivalReferenceDescription,
    nowRouteUpdatedAt: options.nowRouteUpdatedAt,
    nowRouteExpiresAt: options.nowRouteExpiresAt,
    departureAt: options.departureAt,
    arrivalAt: options.arrivalAt,
    durationSeconds: options.durationSeconds,
    bufferSeconds: options.bufferSeconds,
    routeMessage: options.routeMessage,
    routeUpdatedAt: options.routeUpdatedAt,
    departureTime: options.departureTime,
    arrivalTime: options.arrivalTime,
    // Swift decodes this field as Int; live route providers may return fractions.
    travelMinutes: typeof options.travelMinutes === "number" && Number.isFinite(options.travelMinutes)
      ? Math.ceil(options.travelMinutes)
      : undefined,
    transportMode: options.transportMode,
    deepLink: options.deepLink ?? weatheronWidgetDeepLink,
  };
}

export function createWeatheronWidgetStoreSnapshot(
  current: WeatheronWidgetLocationSnapshot,
  destinations: WeatheronWidgetLocationSnapshot[],
  selectedDestinationId?: string,
  localization = getLocalePolicy(),
): WeatheronWidgetStoreSnapshot {
  return {
    schemaVersion: 2,
    updatedAt: new Date().toISOString(),
    selectedDestinationId,
    current,
    destinations,
    localization: {
      languageTag: localization.languageTag,
      temperatureUnit: localization.temperatureUnit,
      distanceUnit: localization.distanceUnit,
      uses24HourClock: localization.uses24HourClock,
    },
  };
}

// 기존 호출부나 외부 테스트가 단일 현재 위치 스냅샷을 만들 때 사용하는 호환 함수.
export function createWeatheronWidgetSnapshot(
  weather: WeatherSnapshot,
  outfit: OutfitRecommendation,
  umbrella: RecommendationState,
): WeatheronWidgetStoreSnapshot {
  const current = createWeatheronWidgetLocationSnapshot(weather, outfit, umbrella);
  return createWeatheronWidgetStoreSnapshot(current, []);
}

export function getWeatheronDestinationDeepLink(destinationId: string): string {
  return `weatheron://destination?id=${encodeURIComponent(destinationId)}`;
}

export function subtractWidgetTime(time: string, minutes: number): string | undefined {
  if (!/^\d{2}:\d{2}$/u.test(time) || !Number.isFinite(minutes)) return undefined;
  const [hourText, minuteText] = time.split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return undefined;
  const dayMinutes = 24 * 60;
  const total = ((hour * 60 + minute - Math.round(minutes)) % dayMinutes + dayMinutes) % dayMinutes;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function getOutfitSummary(outfit: OutfitRecommendation): string {
  return getOutfitItems(outfit).slice(0, 3).map((item) => item.name).join(" · ");
}

function getOutfitItems(outfit: OutfitRecommendation): WeatheronWidgetOutfitItem[] {
  return [
    outfit.items.outer ? { category: "outer", name: localizeWardrobeName(outfit.items.outer) } : undefined,
    outfit.items.top ? { category: "top", name: localizeWardrobeName(outfit.items.top) } : undefined,
    outfit.items.bottom ? { category: "bottom", name: localizeWardrobeName(outfit.items.bottom) } : undefined,
    outfit.items.shoes ? { category: "shoes", name: localizeWardrobeName(outfit.items.shoes) } : undefined,
  ].filter((item): item is WeatheronWidgetOutfitItem => Boolean(item));
}

function localizeWardrobeName(item: NonNullable<OutfitRecommendation["items"]["top"]>): string {
  return item.source === "preset" ? translateText(item.name) : item.name;
}

// Keep legacy observedAt intact for iOS and other readers. An offsetless
// provider clock is never interpreted in the phone's timezone.
export function widgetWeatherValidInstant(value: string, utcOffsetSeconds?: number): string | undefined {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})?$/u.exec(value);
  if (!match) return undefined;
  const [, minute, second = "00", fraction = "", explicitOffset] = match;
  const localIso = `${minute}:${second}Z`;
  const wallTime = Date.parse(localIso);
  if (!Number.isFinite(wallTime) || !new Date(wallTime).toISOString().startsWith(localIso.slice(0, -1))) {
    return undefined;
  }
  if (!explicitOffset && (typeof utcOffsetSeconds !== "number" || !Number.isInteger(utcOffsetSeconds) || Math.abs(utcOffsetSeconds) > 18 * 3600)) {
    return undefined;
  }
  const normalized = explicitOffset
    ? Date.parse(`${minute}:${second}${fraction}${explicitOffset}`)
    : wallTime + Number(fraction || "0") * 1000 - (utcOffsetSeconds ?? 0) * 1000;
  return Number.isFinite(normalized) && normalized > 0 ? new Date(normalized).toISOString() : undefined;
}
