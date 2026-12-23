import type { DailyWeather, HourlyWeather, WeatherSnapshot } from "../types/weather";
import { conditionFromWeatherKit } from "./condition";
import { isValidIanaTimeZone } from "./timezone";
import type { WeatherKitResponse, WeatherNormalizeOptions } from "./types";

export function normalizeWeatherKitWeather(
  payload: WeatherKitResponse,
  options: WeatherNormalizeOptions & { timezone: string },
): WeatherSnapshot {
  const current = payload.currentWeather;
  if (!current) {
    throw new Error("WeatherKit payload has no current weather");
  }
  if (!isValidIanaTimeZone(options.timezone) || (options.countryCode === "GLOBAL" && options.timezone === "UTC")) {
    throw new Error("WeatherKit location has an invalid IANA timezone");
  }

  const observedAt = options.observedAt ?? current.asOf ?? current.metadata?.reportedTime ?? current.metadata?.readTime ?? new Date(0).toISOString();
  const hourly = buildHourly(payload, options.timezone, observedAt, options.conditionProfile);
  const daily = buildDaily(payload, options.timezone, options.conditionProfile);
  const hourlyPrecipitation = hourly[0]?.available?.precipitation === true && Number.isFinite(hourly[0].precipitationMm) && hourly[0].precipitationMm >= 0 ? hourly[0].precipitationMm : undefined;
  const currentIntensity = typeof current.precipitationIntensity === "number" && Number.isFinite(current.precipitationIntensity) && current.precipitationIntensity >= 0 ? current.precipitationIntensity : undefined;
  const currentPrecipitationMm = hourlyPrecipitation ?? currentIntensity ?? 0;

  return {
    id: `weather-${options.locationId}-${observedAt}`,
    locationId: options.locationId,
    locationName: options.locationName,
    countryCode: options.countryCode,
    timezone: options.timezone,
    observedAt,
    current: {
      atmosphere: {
        kind: current.conditionCode?.toLowerCase().includes("thunder") ? "thunder" : current.conditionCode?.toLowerCase().includes("fog") ? "fog" : undefined,
        conditionAvailable: Boolean(current.conditionCode?.trim()),
        precipitationMm: Number.isFinite(current.precipitationIntensity) ? current.precipitationIntensity : undefined,
      },
      tempAvailable: Number.isFinite(current.temperature),
      humidityAvailable: Number.isFinite(current.humidity ?? getCurrentHourlyHumidity(payload)),
      rainProbabilityAvailable: hourly[0]?.available?.rainProbability === true,
      precipitationAvailable: hourlyPrecipitation !== undefined || currentIntensity !== undefined,
      windAvailable: Number.isFinite(current.windSpeed),
      tempC: current.temperature ?? hourly[0]?.tempC ?? 0,
      feelsLikeAvailable: Number.isFinite(current.temperatureApparent),
      feelsLikeC: current.temperatureApparent ?? current.temperature ?? hourly[0]?.tempC ?? 0,
      condition: conditionFromWeatherKit(current.conditionCode, options.conditionProfile),
      precipitationMm: currentPrecipitationMm,
      rainProbabilityPct: hourly[0]?.rainProbabilityPct ?? (currentPrecipitationMm > 0 ? 80 : 0),
      windMs: current.windSpeed === undefined ? hourly[0]?.windMs ?? 0 : kmhToMs(current.windSpeed),
      humidityPct: ratioToPct(current.humidity ?? getCurrentHourlyHumidity(payload)),
      uvIndex: current.uvIndex,
    },
    hourly,
    daily,
    source: "weatherkit",
    stale: options.stale ?? false,
  };
}

// WeatherKit의 forecastStart는 항상 UTC ISO 문자열이다. KMA/Open-Meteo 어댑터는 모두
// 지역 로컬시각 문자열(YYYY-MM-DDTHH:mm)을 hourly[].time/daily[].date에 넣고, 화면 쪽
// formatHour/getDateKey 등은 이를 그대로 로컬시각으로 가정해 정규식으로 파싱한다.
// 여기서 로컬 문자열로 변환해두지 않으면 UTC 시각이 로컬시각처럼 표시된다(KST 기준 9시간 오차).
function buildHourly(payload: WeatherKitResponse, timeZone: string, observedAt?: string, conditionProfile?: WeatherNormalizeOptions["conditionProfile"]): HourlyWeather[] {
  const observedHourMs = getHourStartMs(observedAt);
  return (payload.forecastHourly?.hours ?? [])
    .filter((hour) => isCurrentOrFutureHour(hour.forecastStart, observedHourMs))
    .map((hour) => ({
      available: { temp: Number.isFinite(hour.temperature), rainProbability: Number.isFinite(hour.precipitationChance), precipitation: Number.isFinite(hour.precipitationAmount), wind: Number.isFinite(hour.windSpeed), condition: typeof hour.conditionCode === "string" && hour.conditionCode.length > 0 },
      time: hour.forecastStart ? toLocalTimeString(hour.forecastStart, timeZone) : "",
      tempC: hour.temperature ?? payload.currentWeather?.temperature ?? 0,
      rainProbabilityPct: ratioToPct(hour.precipitationChance),
      precipitationMm: hour.precipitationAmount ?? 0,
      windMs: kmhToMs(hour.windSpeed ?? payload.currentWeather?.windSpeed ?? 0),
      condition: conditionFromWeatherKit(hour.conditionCode ?? payload.currentWeather?.conditionCode, conditionProfile),
    }));
}

function buildDaily(payload: WeatherKitResponse, timeZone: string, conditionProfile?: WeatherNormalizeOptions["conditionProfile"]): DailyWeather[] | undefined {
  const days = payload.forecastDaily?.days ?? [];
  if (days.length === 0) return undefined;
  return days.map((day) => ({
    available: { minTemp: Number.isFinite(day.temperatureMin), maxTemp: Number.isFinite(day.temperatureMax), rainProbability: Number.isFinite(day.precipitationChance), precipitation: Number.isFinite(day.precipitationAmount), wind: Number.isFinite(day.windSpeedAvg ?? day.windSpeed) },
    date: day.forecastStart ? toLocalDateString(day.forecastStart, timeZone) : "",
    minTempC: day.temperatureMin ?? payload.currentWeather?.temperature ?? 0,
    maxTempC: day.temperatureMax ?? payload.currentWeather?.temperature ?? 0,
    rainProbabilityPct: ratioToPct(day.precipitationChance),
    precipitationMm: day.precipitationAmount ?? 0,
    windMs: kmhToMs(day.windSpeedAvg ?? day.windSpeed ?? payload.currentWeather?.windSpeed ?? 0),
    maxUvIndex: finiteNumberOrUndefined(day.maxUvIndex),
    condition: conditionFromWeatherKit(day.conditionCode ?? payload.currentWeather?.conditionCode, conditionProfile),
  }));
}

function finiteNumberOrUndefined(value: number | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function toLocalTimeString(isoUtc: string, timeZone: string): string {
  const parts = getZonedParts(isoUtc, timeZone);
  if (!parts) return isoUtc;
  const local = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  // Keep the offset so the two repeated hours at DST end remain distinct.
  const offsetMinutes = Math.round((Date.parse(`${local}:00Z`) - Math.floor(Date.parse(isoUtc) / 60000) * 60000) / 60000);
  const absoluteOffset = Math.abs(offsetMinutes);
  const offset = `${offsetMinutes < 0 ? "-" : "+"}${String(Math.floor(absoluteOffset / 60)).padStart(2, "0")}:${String(absoluteOffset % 60).padStart(2, "0")}`;
  return `${local}:00${offset}`;
}

function toLocalDateString(isoUtc: string, timeZone: string): string {
  const parts = getZonedParts(isoUtc, timeZone);
  if (!parts) return isoUtc.slice(0, 10);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function getZonedParts(isoUtc: string, timeZone: string) {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return null;
  const fixedOffsetMinutes = getFixedOffsetMinutes(timeZone);
  if (fixedOffsetMinutes !== null) return getFixedOffsetParts(date, fixedOffsetMinutes);
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
    return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: parts.minute };
  } catch {
    return null;
  }
}

function getHourStartMs(value?: string): number | null {
  if (!value) return null;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return null;
  return Math.floor(timestamp / 3_600_000) * 3_600_000;
}

function isCurrentOrFutureHour(value: string | undefined, observedHourMs: number | null): boolean {
  if (!value || observedHourMs === null) return true;
  const timestamp = Date.parse(value);
  return !Number.isFinite(timestamp) || timestamp >= observedHourMs;
}

function getFixedOffsetMinutes(timeZone: string): number | null {
  if (timeZone === "Asia/Seoul" || timeZone === "Asia/Tokyo") return 9 * 60;
  return null;
}

function getFixedOffsetParts(date: Date, offsetMinutes: number) {
  const shifted = new Date(date.getTime() + offsetMinutes * 60_000);
  return {
    year: `${shifted.getUTCFullYear()}`,
    month: pad2(shifted.getUTCMonth() + 1),
    day: pad2(shifted.getUTCDate()),
    hour: pad2(shifted.getUTCHours()),
    minute: pad2(shifted.getUTCMinutes()),
  };
}

function pad2(value: number): string {
  return `${value}`.padStart(2, "0");
}

function getCurrentHourlyHumidity(payload: WeatherKitResponse): number | undefined {
  const currentTime = payload.currentWeather?.asOf;
  const hours = payload.forecastHourly?.hours ?? [];
  if (!hours.length) return undefined;
  if (!currentTime) return hours[0]?.humidity;
  const currentHour = currentTime.slice(0, 13);
  return hours.find((hour) => hour.forecastStart?.slice(0, 13) === currentHour)?.humidity ?? hours[0]?.humidity;
}

function ratioToPct(value?: number): number {
  if (value === undefined || !Number.isFinite(value)) return 0;
  return Math.round(value <= 1 ? value * 100 : value);
}

function kmhToMs(value: number): number {
  return Number((value / 3.6).toFixed(2));
}
