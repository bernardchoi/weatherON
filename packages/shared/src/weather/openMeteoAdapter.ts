import type { DailyWeather, HourlyWeather, WeatherSnapshot } from "../types/weather";
import { conditionFromOpenMeteo } from "./condition";
import type { LifestyleIndexResponse, OpenMeteoResponse, WeatherNormalizeOptions } from "./types";

export function normalizeOpenMeteoWeather(payload: OpenMeteoResponse, options: WeatherNormalizeOptions): WeatherSnapshot {
  const current = payload.current;
  if (!current) {
    throw new Error("Open-Meteo payload has no current weather");
  }

  // Open-Meteo's hourly arrays start at local midnight. Do not use a
  // midnight probability, UV or humidity reading as the current value.
  const allHours = buildHourly(payload, options.conditionProfile);
  const currentHour = current.time?.slice(0, 13) ?? "";
  const index = currentHour ? allHours.findIndex(hour => hour.time.startsWith(currentHour)) : 0;
  const hourly = index < 0 ? allHours.filter(hour => hour.time.slice(0, 13) > currentHour) : allHours.slice(index);
  const currentForecast = allHours[index];
  const humidity = current.relative_humidity_2m ?? payload.hourly?.relative_humidity_2m?.[index];
  const daily = buildDaily(payload, options.conditionProfile);
  const precipitation = [current.precipitation, current.rain, current.showers, current.snowfall].find(value => typeof value === "number" && Number.isFinite(value) && value >= 0);
  const precipitationMm = precipitation ?? 0;

  return {
    id: `weather-${options.locationId}-${options.observedAt ?? current.time ?? "current"}`,
    locationId: options.locationId,
    locationName: options.locationName,
    countryCode: options.countryCode,
    timezone: options.timezone,
    observedAt: options.observedAt ?? observedTime(current.time, payload.utc_offset_seconds),
    observedAtUtcOffsetSeconds: options.observedAt === undefined ? payload.utc_offset_seconds : undefined,
    current: {
      atmosphere: {
        kind: [95, 96, 99].includes(current.weather_code ?? -1) ? "thunder" : [45, 48].includes(current.weather_code ?? -1) ? "fog" : undefined,
        conditionAvailable: Number.isFinite(current.weather_code),
        precipitationMm: [current.precipitation, current.rain, current.showers, current.snowfall].some(Number.isFinite) ? precipitationMm : undefined,
      },
      tempAvailable: Number.isFinite(current.temperature_2m),
      feelsLikeAvailable: Number.isFinite(current.apparent_temperature),
      humidityAvailable: Number.isFinite(humidity),
      rainProbabilityAvailable: currentForecast?.available?.rainProbability === true,
      precipitationAvailable: precipitation !== undefined,
      windAvailable: Number.isFinite(current.wind_speed_10m),
      tempC: current.temperature_2m ?? currentForecast?.tempC ?? 0,
      feelsLikeC: current.apparent_temperature ?? current.temperature_2m ?? currentForecast?.tempC ?? 0,
      condition: conditionFromOpenMeteo(current.weather_code, options.conditionProfile),
      precipitationMm,
      rainProbabilityPct: currentForecast?.rainProbabilityPct ?? (precipitationMm > 0 ? 80 : 0),
      windMs: kmhToMs(current.wind_speed_10m ?? 0),
      humidityPct: humidity ?? 0,
      uvIndex: current.uv_index ?? payload.hourly?.uv_index?.[index],
    },
    hourly,
    daily,
    source: "openmeteo",
    stale: options.stale ?? false,
  };
}

export function applyLifestyleIndex(snapshot: WeatherSnapshot, payload: LifestyleIndexResponse): WeatherSnapshot {
  const current = payload.current;
  if (!current) return snapshot;
  return {
    ...snapshot,
    current: {
      ...snapshot.current,
      uvIndex: current.uv_index ?? snapshot.current.uvIndex,
      pm10: current.pm10 ?? snapshot.current.pm10,
      pm25: current.pm2_5 ?? snapshot.current.pm25,
    },
  };
}

// Preserve the provider's wall time and disambiguate it for Date.parse on
// devices in another zone. Already offset-aware values pass through intact.
function observedTime(time?: string, utcOffsetSeconds?: number): string {
  if (!time) return new Date(0).toISOString();
  if (/(?:Z|[+-]\d{2}:?\d{2})$/u.test(time) || utcOffsetSeconds === undefined ||
      !Number.isInteger(utcOffsetSeconds) || utcOffsetSeconds % 60 !== 0 || Math.abs(utcOffsetSeconds) > 18 * 3600) return time;
  const minutes = Math.abs(utcOffsetSeconds) / 60;
  const hours = String(Math.floor(minutes / 60)).padStart(2, "0");
  return `${time}${utcOffsetSeconds < 0 ? "-" : "+"}${hours}:${String(minutes % 60).padStart(2, "0")}`;
}

function buildHourly(payload: OpenMeteoResponse, conditionProfile: WeatherNormalizeOptions["conditionProfile"]): HourlyWeather[] {
  const hourly = payload.hourly;
  const times = hourly?.time ?? [];
  return times.map((time, index) => ({
    time,
    available: {
      temp: Number.isFinite(hourly?.temperature_2m?.[index]),
      rainProbability: Number.isFinite(hourly?.precipitation_probability?.[index]),
      precipitation: Number.isFinite(hourly?.precipitation?.[index]),
      wind: Number.isFinite(hourly?.wind_speed_10m?.[index]),
      condition: Number.isFinite(hourly?.weather_code?.[index]),
    },
    tempC: hourly?.temperature_2m?.[index] ?? payload.current?.temperature_2m ?? 0,
    rainProbabilityPct: hourly?.precipitation_probability?.[index] ?? 0,
    precipitationMm: hourly?.precipitation?.[index] ?? 0,
    windMs: kmhToMs(hourly?.wind_speed_10m?.[index] ?? payload.current?.wind_speed_10m ?? 0),
    condition: conditionFromOpenMeteo(hourly?.weather_code?.[index] ?? (conditionProfile === "ambient-v3" ? undefined : payload.current?.weather_code), conditionProfile),
  }));
}

function buildDaily(payload: OpenMeteoResponse, conditionProfile: WeatherNormalizeOptions["conditionProfile"]): DailyWeather[] | undefined {
  const daily = payload.daily;
  const times = daily?.time ?? [];
  if (times.length === 0) return undefined;
  return times.map((date, index) => ({
    available: { minTemp: Number.isFinite(daily?.temperature_2m_min?.[index]), maxTemp: Number.isFinite(daily?.temperature_2m_max?.[index]), rainProbability: Number.isFinite(daily?.precipitation_probability_max?.[index]), precipitation: Number.isFinite(daily?.precipitation_sum?.[index]), wind: Number.isFinite(daily?.wind_speed_10m_max?.[index]) },
    date,
    minTempC: daily?.temperature_2m_min?.[index] ?? payload.current?.temperature_2m ?? 0,
    maxTempC: daily?.temperature_2m_max?.[index] ?? payload.current?.temperature_2m ?? 0,
    rainProbabilityPct: daily?.precipitation_probability_max?.[index] ?? 0,
    precipitationMm: daily?.precipitation_sum?.[index] ?? 0,
    windMs: kmhToMs(daily?.wind_speed_10m_max?.[index] ?? payload.current?.wind_speed_10m ?? 0),
    condition: conditionFromOpenMeteo(daily?.weather_code?.[index] ?? (conditionProfile === "ambient-v3" ? undefined : payload.current?.weather_code), conditionProfile),
  }));
}

function kmhToMs(value: number): number {
  return Number((value / 3.6).toFixed(2));
}
