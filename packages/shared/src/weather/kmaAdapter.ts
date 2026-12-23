import type { DailyWeather, HourlyWeather, WeatherSnapshot } from "../types/weather";
import { conditionFromKma } from "./condition";
import type { KmaForecastItem, KmaForecastResponse, WeatherNormalizeOptions } from "./types";

type KmaBucket = Record<string, string | number | undefined>;

export function normalizeKmaWeather(payload: KmaForecastResponse | KmaForecastItem[], options: WeatherNormalizeOptions & { nowMs?: number }): WeatherSnapshot {
  const items = Array.isArray(payload) ? payload : payload.response?.body?.items?.item ?? [];
  if (items.length === 0) {
    throw new Error("KMA forecast payload has no items");
  }

  const grouped = groupByForecastTime(items);
  const entries = Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b));
  const hourly = entries.map(([key, bucket]) => buildHourly(key, bucket, options.conditionProfile));
  // A bulletin spans several hours. Keep the original forecast time, even
  // when a delayed or cached response no longer covers the current hour.
  const currentHour = options.nowMs === undefined ? undefined
    : new Date(options.nowMs + 9 * 3_600_000).toISOString().slice(0, 13);
  const exactIndex = currentHour ? hourly.findIndex(hour => hour.time.startsWith(currentHour)) : 0;
  // If the current hour is missing, choose the newest prior forecast, not the
  // first row of the bulletin. A future-only bulletin has no current reading.
  const priorIndex = currentHour && exactIndex < 0
    ? hourly.reduce((latest, hour, i) => hour.time.slice(0, 13) < currentHour ? i : latest, -1)
    : -1;
  const firstIndex = exactIndex >= 0 ? exactIndex : priorIndex;
  const first = hourly[firstIndex];
  const firstBucket = entries[firstIndex]?.[1];
  const firstAvailable = first?.available;
  const firstHumidityPct = toNumber(firstBucket?.REH, 0);
  const forecastTime = first?.time ?? hourly[0].time;
  const observedAt = options.observedAt ?? toIsoLike(forecastTime, options.timezone);

  return {
    id: `weather-${options.locationId}-${options.observedAt ?? forecastTime}`,
    locationId: options.locationId,
    locationName: options.locationName,
    countryCode: options.countryCode,
    // KMA publishes Korean wall-clock forecast timestamps. Use a named zone
    // rather than the serialization offset for runtimes without Intl offset-zone support.
    timezone: options.countryCode === "KR" ? "Asia/Seoul" : options.timezone,
    observedAt,
    current: {
      atmosphere: { conditionAvailable: firstAvailable?.condition === true },
      tempAvailable: firstAvailable?.temp === true,
      feelsLikeAvailable: firstAvailable?.temp === true && hasNumber(firstBucket?.REH) && firstAvailable.wind,
      humidityAvailable: hasNumber(firstBucket?.REH),
      rainProbabilityAvailable: firstAvailable?.rainProbability === true,
      precipitationAvailable: firstAvailable?.precipitation === true,
      windAvailable: firstAvailable?.wind === true,
      tempC: first?.tempC ?? 0,
      feelsLikeC: first ? calculateFeelsLikeC(first.tempC, firstHumidityPct, first.windMs) : 0,
      condition: first ? conditionFromKma(firstBucket?.PTY, firstBucket?.SKY, options.conditionProfile) : "unknown",
      precipitationMm: first?.precipitationMm ?? 0,
      rainProbabilityPct: first?.rainProbabilityPct ?? 0,
      windMs: first?.windMs ?? 0,
      humidityPct: firstHumidityPct,
      uvIndex: undefined,
    },
    hourly: hourly.slice(Math.max(0, firstIndex)),
    daily: buildDaily(hourly, grouped),
    source: "kma",
    stale: Boolean(options.stale || exactIndex < 0),
  };
}

function groupByForecastTime(items: KmaForecastItem[]): Record<string, KmaBucket> {
  return items.reduce<Record<string, KmaBucket>>((groups, item) => {
    const key = `${item.fcstDate}${item.fcstTime}`;
    groups[key] = groups[key] ?? {};
    groups[key][item.category] = item.fcstValue;
    return groups;
  }, {});
}

function buildHourly(timeKey: string, bucket: KmaBucket, conditionProfile: WeatherNormalizeOptions["conditionProfile"]): HourlyWeather {
  return {
    time: formatKmaTime(timeKey),
    available: {
      temp: hasNumber(bucket.TMP ?? bucket.TMN ?? bucket.TMX),
      rainProbability: hasNumber(bucket.POP),
      precipitation: hasKmaPrecipitation(bucket.PCP),
      wind: hasNumber(bucket.WSD),
      condition: hasNumber(bucket.PTY) || hasNumber(bucket.SKY),
    },
    tempC: toNumber(bucket.TMP ?? bucket.TMN ?? bucket.TMX, 0),
    rainProbabilityPct: toNumber(bucket.POP, 0),
    precipitationMm: parseKmaPrecipitation(bucket.PCP),
    windMs: toNumber(bucket.WSD, 0),
    condition: conditionFromKma(bucket.PTY, bucket.SKY, conditionProfile),
  };
}

function buildDaily(hourly: HourlyWeather[], sourceBuckets: Record<string, KmaBucket>): DailyWeather[] | undefined {
  const grouped = hourly.reduce<Record<string, HourlyWeather[]>>((acc, item) => {
    const date = item.time.slice(0, 10);
    acc[date] = acc[date] ?? [];
    acc[date].push(item);
    return acc;
  }, {});
  const dates = Object.keys(grouped).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date));
  if (dates.length === 0) return undefined;
  return dates.sort().map((date) => {
    const items = grouped[date];
    const buckets = Object.entries(sourceBuckets).filter(([time]) => time.startsWith(date.replace(/-/g, ""))).map(([,bucket]) => bucket);
    return {
      available: { minTemp: buckets.every(bucket => hasNumber(bucket.TMP ?? bucket.TMN ?? bucket.TMX)), maxTemp: buckets.every(bucket => hasNumber(bucket.TMP ?? bucket.TMN ?? bucket.TMX)), rainProbability: buckets.every(bucket => hasNumber(bucket.POP)), precipitation: buckets.every(bucket => hasKmaPrecipitation(bucket.PCP)) || items.some(item => item.available?.precipitation && item.precipitationMm > 0), wind: buckets.some(bucket => hasNumber(bucket.WSD)) },
      date,
      minTempC: Math.min(...items.map((item) => item.tempC)),
      maxTempC: Math.max(...items.map((item) => item.tempC)),
      rainProbabilityPct: Math.max(...items.map((item) => item.rainProbabilityPct)),
      precipitationMm: Number(items.reduce((sum, item) => sum + item.precipitationMm, 0).toFixed(1)),
      windMs: Math.max(...items.map((item) => item.windMs)),
      condition: selectDailyCondition(items),
    };
  });
}

function selectDailyCondition(items: HourlyWeather[]): HourlyWeather["condition"] {
  const priority = ["storm-hail", "storm", "hail", "sleet", "mixed", "snow", "rain", "dust", "cloud", "clear", "unknown"];
  return priority.find((condition) => items.some((item) => item.condition === condition)) ?? items[0]?.condition ?? "cloud";
}

function formatKmaTime(timeKey: string): string {
  const date = timeKey.slice(0, 8);
  const time = timeKey.slice(8, 12);
  return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T${time.slice(0, 2)}:${time.slice(2, 4)}:00`;
}

function toIsoLike(time: string, timezone = "+09:00"): string {
  return /(?:Z|[+-]\d{2}:?\d{2})$/u.test(time) ? time : `${time}${timezone === "Asia/Seoul" ? "+09:00" : timezone}`;
}

function hasKmaPrecipitation(value: string | number | undefined): boolean {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0;
  return typeof value === "string" && /^(?:강수\s*없음|없음|-|\d+(?:\.\d+)?\s*(?:mm)?(?:\s*(?:미만|이상|~\s*\d+(?:\.\d+)?\s*(?:mm)?))?)$/u.test(value.trim());
}

function parseKmaPrecipitation(value: string | number | undefined): number {
  if (value === undefined) return 0;
  if (typeof value === "number") return value;
  const trimmed = value.trim();
  if (/^(?:강수\s*없음|없음|-)$/u.test(trimmed)) return 0;
  if (trimmed.includes("1mm 미만")) return 0.5;
  const match = trimmed.match(/[\d.]+/);
  return match ? Number(match[0]) : 0;
}

const MIN_HEAT_INDEX_TEMP_C = 27;
const MIN_HEAT_INDEX_HUMIDITY_PCT = 40;
const MAX_HEAT_INDEX_DELTA_C = 6;

export function calculateFeelsLikeC(tempC: number, humidityPct: number, windMs: number): number {
  if (tempC <= 10 && windMs >= 1.3) {
    const windKmh = windMs * 3.6;
    const windChillC = 13.12 + 0.6215 * tempC - 11.37 * windKmh ** 0.16 + 0.3965 * tempC * windKmh ** 0.16;
    return Math.round(windChillC * 10) / 10;
  }
  if (tempC >= MIN_HEAT_INDEX_TEMP_C && humidityPct >= MIN_HEAT_INDEX_HUMIDITY_PCT) {
    const tempF = (tempC * 9) / 5 + 32;
    const heatIndexF =
      -42.379 +
      2.04901523 * tempF +
      10.14333127 * humidityPct -
      0.22475541 * tempF * humidityPct -
      0.00683783 * tempF * tempF -
      0.05481717 * humidityPct * humidityPct +
      0.00122874 * tempF * tempF * humidityPct +
      0.00085282 * tempF * humidityPct * humidityPct -
      0.00000199 * tempF * tempF * humidityPct * humidityPct;
    const heatIndexC = ((heatIndexF - 32) * 5) / 9;
    // 열지수는 그늘·무풍 환경의 극한값이라 격자 예보에 그대로 적용하면 과대 표시될 수 있음.
    const boundedHeatIndexC = Math.min(Math.max(heatIndexC, tempC), tempC + MAX_HEAT_INDEX_DELTA_C);
    return Math.round(boundedHeatIndexC * 10) / 10;
  }
  return tempC;
}

function toNumber(value: string | number | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function hasNumber(value: string | number | undefined): boolean {
  return value !== undefined && String(value).trim() !== "" && Number.isFinite(Number(value));
}
