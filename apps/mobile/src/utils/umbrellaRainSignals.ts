import { UMBRELLA_FORECAST_WINDOW_HOURS, getUmbrellaCurrentHour, normalizeUmbrellaHour, umbrellaMaximum, type HourlyWeather, type WeatherSnapshot } from "@weatheron/shared";
import { forecastHours } from "./homeOuting";

const hourMs = 60 * 60 * 1000;

export type UmbrellaRainSignal = HourlyWeather & {
  signalPercent: number;
};

// The chart and the recommendation share the same timestamp-resolved window.
// An elapsed provider hour therefore cannot influence an unseen future chart.
export function getUmbrellaForecastHours(weather: WeatherSnapshot, limit = UMBRELLA_FORECAST_WINDOW_HOURS): HourlyWeather[] {
  const observedAt = Date.parse(weather.observedAt);
  if (!Number.isFinite(observedAt)) return [];
  return forecastHours(weather)
    .filter((hour) => hour.at + hourMs > observedAt)
    .slice(0, limit)
    .map(({ at: _at, ...hour }) => hour);
}

export function buildUmbrellaRainSignals(weather: WeatherSnapshot, limit = UMBRELLA_FORECAST_WINDOW_HOURS): UmbrellaRainSignal[] {
  const hourly = getUmbrellaForecastHours(weather, limit).map(hour => normalizeUmbrellaHour(hour, !weather.stale));
  const currentAsHour = getUmbrellaCurrentHour(weather);

  if (hourly.length === 0) return [withRainSignal(currentAsHour)];

  // 추천은 current와 hourly를 모두 보므로 첫 시간대에도 현재 관측 신호를 합쳐
  // 추천 카드와 그래프가 서로 다른 결론을 보여주지 않게 한다.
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
