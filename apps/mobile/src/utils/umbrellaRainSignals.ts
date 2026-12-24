import { getWeatherObservationTime, UMBRELLA_FORECAST_WINDOW_HOURS, getUmbrellaCurrentHour, normalizeUmbrellaHour, umbrellaMaximum, type HourlyWeather, type WeatherSnapshot } from "@weatheron/shared";
import { forecastHours, forecastTime, type ForecastHour } from "./homeOuting";

const hourMs = 60 * 60 * 1000;

export type UmbrellaRainSignal = HourlyWeather & {
  signalPercent: number;
};

// The chart and recommendation share an elapsed-time window, not a row-count
// window. Missing intervals stay visible as unknown; do not extend the window
// to compensate for a missing row or extrapolate beyond the last supplied hour.
export function getUmbrellaForecastHours(weather: WeatherSnapshot, limit = UMBRELLA_FORECAST_WINDOW_HOURS): ForecastHour[] {
  const observedAt = getWeatherObservationTime(weather);
  if (!Number.isFinite(observedAt) || !Number.isFinite(limit) || limit < 1) return [];
  const eligible = forecastHours(weather).filter(hour => hour.at + hourMs > observedAt);
  if (!eligible.length) return [];
  const firstAt = eligible[0].at;
  // If the feed starts at the next hour, the current observation covers now.
  // If starts later, recover the leading missing hourly slots without inventing
  // a local UTC offset. Actual epoch intervals also handle midnight/DST.
  const startAt = firstAt - Math.max(0, Math.ceil((firstAt - observedAt) / hourMs) - 1) * hourMs;
  const endAt = startAt + Math.floor(limit) * hourMs;
  const bounded = eligible.filter(hour => hour.at < endAt);
  if (!bounded.length) return [];
  const result: ForecastHour[] = [];
  let expectedAt = startAt;
  for (const hour of bounded) {
    while (expectedAt < hour.at && expectedAt < endAt) {
      result.push({
        at: expectedAt,
        time: forecastTime(expectedAt, weather).split(" ").at(-1) ?? "",
        tempC: NaN, rainProbabilityPct: NaN, precipitationMm: NaN, windMs: NaN,
        condition: "unknown", available: { temp: false, rainProbability: false, precipitation: false, wind: false, condition: false },
      });
      expectedAt += hourMs;
    }
    result.push({ ...hour, time: forecastTime(hour.at, weather).split(" ").at(-1) ?? "" });
    expectedAt = Math.max(expectedAt, hour.at + hourMs);
  }
  return result;
}

export function buildUmbrellaRainSignals(weather: WeatherSnapshot, limit = UMBRELLA_FORECAST_WINDOW_HOURS): UmbrellaRainSignal[] {
  const resolved = getUmbrellaForecastHours(weather, limit);
  const hourly = resolved.map(hour => normalizeUmbrellaHour(hour, !weather.stale));
  const currentAsHour = getUmbrellaCurrentHour(weather);

  if (hourly.length === 0) return [withRainSignal({ ...currentAsHour, time: "" })];

  // A future gap must not be filled with the current observation. Keep the
  // observed signal separate when the first forecast interval is in the future.
  const observedAt = getWeatherObservationTime(weather);
  if (resolved[0].at > observedAt) return [withRainSignal({ ...currentAsHour, time: "" }), ...hourly.map(withRainSignal)];

  // Merge current observation with its own overlapping forecast interval only.
  const first = hourly[0];
  const rainProbabilityPct = umbrellaMaximum([first.rainProbabilityPct, currentAsHour.rainProbabilityPct]);
  const precipitationMm = umbrellaMaximum([first.precipitationMm, currentAsHour.precipitationMm]);
  const windMs = umbrellaMaximum([first.windMs, currentAsHour.windMs]);
  const condition = getStrongerCondition(first, currentAsHour);
  hourly[0] = {
    ...first,
    rainProbabilityPct, precipitationMm, windMs, condition,
    available: {
      temp: first.available?.temp === true,
      rainProbability: Number.isFinite(rainProbabilityPct),
      precipitation: Number.isFinite(precipitationMm),
      wind: Number.isFinite(windMs),
      condition: condition !== "unknown",
    },
  };

  return hourly.map(withRainSignal);
}

export function getUmbrellaPeakRainProbability(items: UmbrellaRainSignal[]): number {
  return Math.round(umbrellaMaximum(items.map(item => normalizeUmbrellaHour(item).rainProbabilityPct)));
}

export function getUmbrellaPeakWindSpeed(items: UmbrellaRainSignal[]): number {
  return umbrellaMaximum(items.map(item => normalizeUmbrellaHour(item).windMs));
}

export function getUmbrellaPeakIndex(items: UmbrellaRainSignal[]): number {
  // An unknown/dry window has no rain peak, rather than its first hour.
  return items.reduce((bestIndex, item, index) => (Number.isFinite(item.signalPercent) && item.signalPercent > 0 && (bestIndex < 0 || item.signalPercent > items[bestIndex].signalPercent) ? index : bestIndex), -1);
}

export function formatUmbrellaRainAmount(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "";
  return `${Number.isInteger(amount) ? amount : amount.toFixed(1)}mm`;
}

function withRainSignal(hour: HourlyWeather): UmbrellaRainSignal {
  return {
    ...hour,
    signalPercent: umbrellaMaximum([clampPercent(hour.rainProbabilityPct), precipitationSignalPercent(hour.precipitationMm)]),
  };
}

function precipitationSignalPercent(amount: number): number {
  if (!Number.isFinite(amount)) return NaN;
  if (amount >= 10) return 100;
  if (amount >= 5) return 80;
  if (amount >= 1) return 60;
  if (amount > 0) return 30;
  return 0;
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(Math.round(value), 100));
}

function getStrongerCondition(first: HourlyWeather, current: HourlyWeather): HourlyWeather["condition"] {
  const currentHasStrongerRain =
    (Number.isFinite(current.precipitationMm) && current.precipitationMm > (Number.isFinite(first.precipitationMm) ? first.precipitationMm : -1)) ||
    (Number.isFinite(current.rainProbabilityPct) && current.rainProbabilityPct > (Number.isFinite(first.rainProbabilityPct) ? first.rainProbabilityPct : -1));
  if (current.condition === "unknown") return first.condition;
  if (first.condition === "unknown") return current.condition;
  return currentHasStrongerRain ? current.condition : first.condition;
}
