import type { DailyWeather, WeatherSnapshot } from "@weatheron/shared";
import { formatDisplayDate, translateText } from "../localization/localization";

export function buildTomorrowWeather(weather: WeatherSnapshot, now = new Date()): { weather: WeatherSnapshot; summary: DailyWeather; dateLabel: string } | null {
  const today = getDateKey(now.toISOString(), weather.timezone);
  if (!today) return null;
  const next = new Date(`${today}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const tomorrowDate = next.toISOString().slice(0, 10);
  const summary = weather.daily?.find((item) => item.date === tomorrowDate);
  if (!summary) return null;

  const matchingHours = weather.hourly.filter((item) => getDateKey(item.time, weather.timezone) === summary.date);
  const midpointTemperature = (summary.minTempC + summary.maxTempC) / 2;
  return {
    weather: {
      ...weather,
      observedAt: `${summary.date}T09:00:00`,
      current: {
        // This is a forecast-only recommendation input. Do not start from
        // today's current observation: UV, humidity, and air quality are all
        // time-sensitive and would otherwise produce tomorrow guidance from
        // stale values. WeatherKit's daily contract provides maxUvIndex; its
        // daily forecast does not provide humidity or particulate forecasts.
        tempC: midpointTemperature,
        feelsLikeC: NaN,
        feelsLikeAvailable: false,
        tempAvailable: summary.available?.minTemp !== false && summary.available?.maxTemp !== false && Number.isFinite(midpointTemperature),
        humidityAvailable: false,
        pm10: undefined,
        pm25: undefined,
        rainProbabilityAvailable: summary.available?.rainProbability ?? (summary.available === undefined && !weather.stale),
        precipitationAvailable: summary.available?.precipitation ?? (summary.available === undefined && !weather.stale || summary.precipitationMm > 0),
        windAvailable: summary.available?.wind ?? (summary.available === undefined && !weather.stale || summary.windMs > 0),
        condition: toCondition(summary.condition),
        precipitationMm: summary.precipitationMm,
        rainProbabilityPct: summary.rainProbabilityPct,
        windMs: summary.windMs,
        uvIndex: finiteNumberOrUndefined(summary.maxUvIndex),
      },
      hourly: matchingHours,
      daily: [summary],
    },
    summary,
    dateLabel: formatTomorrowDate(summary.date),
  };
}

function getDateKey(value: string, timezone?: string) {
  // Offset-free provider hours already represent the location's wall clock.
  if (!/[zZ]$|[+-]\d{2}:?\d{2}$/.test(value)) return value.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? "";
  if (!timezone) return "";
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
    const part = (type: string) => parts.find((item) => item.type === type)?.value;
    return `${part("year")}-${part("month")}-${part("day")}`;
  } catch { return ""; }
}

function formatTomorrowDate(value: string) {
  const parsed = new Date(`${value}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return translateText("내일");
  return formatDisplayDate(parsed, { month: "long", day: "numeric", weekday: "short" });
}

function toCondition(value: string): WeatherSnapshot["current"]["condition"] {
  if (value === "clear" || value === "cloud" || value === "rain" || value === "snow" || value === "sleet" || value === "hail" || value === "storm-hail" || value === "mixed" || value === "storm" || value === "dust" || value === "unknown") return value;
  return "unknown";
}

function finiteNumberOrUndefined(value: number | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
