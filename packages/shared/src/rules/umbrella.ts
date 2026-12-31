import type { RecommendationState } from "../types/recommendation";
import type { WeatherSnapshot } from "../types/weather";
import type { HourlyWeather } from "../types/weather";

// This is the same near-term window shown by the umbrella screen. A rain cell
// far beyond those six hours must not select a long umbrella against a 0%
// chart, while a current observation remains an immediate safety signal.
export const UMBRELLA_FORECAST_WINDOW_HOURS = 6;

export type UmbrellaRecommendationOptions = {
  /**
   * Limit the forecast considered by a surface that only displays a near-term
   * chart. Omitting this deliberately retains the all-hour behavior used by
   * existing non-iOS consumers.
   */
  forecastWindowHours?: number;
  /** A caller-supplied, timestamp-resolved near-term horizon. */
  forecastHours?: readonly (HourlyWeather & { at?: number })[];
};

export function recommendUmbrella(weather: WeatherSnapshot, options: UmbrellaRecommendationOptions = {}): RecommendationState {
  const forecast = options.forecastHours ? [...options.forecastHours] : getRecommendationHours(weather.hourly, options.forecastWindowHours);
  const hours = forecast.map(hour => normalizeUmbrellaHour(hour, !weather.stale));
  const current = getUmbrellaCurrentHour(weather);
  const timeRangeLabel = options.forecastHours || options.forecastWindowHours ? "표시한 가까운 시간대" : "예보 시간대";
  const currentIsRainy = isRainCondition(current.condition);
  const currentIsHail = isHailCondition(current.condition);
  const hourlyHail = hours.some(hour => isHailCondition(hour.condition));
  if (currentIsHail || hourlyHail) {
    return { level: "required", title: "실내 대기 우선", reason: "우박 신호가 있어 우산 종류보다 실외 이동을 잠시 보류하고 안전을 확인하는 것이 우선", prioritizeShelter: true };
  }

  const probabilities = [current.rainProbabilityPct, ...hours.map(hour => hour.rainProbabilityPct)];
  const precipitation = [current.precipitationMm, ...hours.map(hour => hour.precipitationMm)];
  const wind = [current.windMs, ...hours.map(hour => hour.windMs)];
  const maxRainProbability = umbrellaMaximum(probabilities);
  const maxPrecipitation = umbrellaMaximum(precipitation);
  const maxWind = umbrellaMaximum(wind);
  const rainyHours = hours.filter(hour => isRainCondition(hour.condition) || hour.rainProbabilityPct >= 60 || hour.precipitationMm >= 1).length;
  const hasWetCondition = currentIsRainy || hours.some(hour => isRainCondition(hour.condition));
  const hasPositiveSignal = maxRainProbability >= 40 || maxPrecipitation > 0;
  // A zero-filled missing provider value or a partially missing window cannot
  // certify dry conditions. Available future hours can still establish a
  // dry forecast when current observation fields are unavailable.
  const evidenceHours = hours.length ? hours : [current];
  // A current-only observation cannot certify a requested hourly forecast.
  // The native caller also represents missing intervals as unavailable rows;
  // defensively check explicit timestamp sequences to handle sparse callers.
  const requestedForecastComplete = options.forecastHours === undefined
    || (options.forecastHours.length > 0 && !hasForecastTimeGap(options.forecastHours));
  const rainCoverageComplete = requestedForecastComplete && evidenceHours.every(hour => Number.isFinite(hour.rainProbabilityPct) && Number.isFinite(hour.precipitationMm));

  if (!rainCoverageComplete && !hasWetCondition && !hasPositiveSignal) {
    return { level: "notice", dataUnavailable: true, title: "강수 정보 확인 중", reason: "가까운 시간대 강수 정보가 확인되면 우산 종류를 다시 안내" };
  }

  if (maxWind >= 7 && !Number.isFinite(maxPrecipitation) && (hasWetCondition || maxRainProbability >= 60)) {
    return { level: "required", title: "우비 또는 방수 아우터 우선", reason: "바람이 강해 장우산보다 착용형 비 대응이 안전" };
  }

  // Rain observations remain actionable even without a probability/amount.
  if (currentIsRainy && !(maxPrecipitation >= 1) && !(maxRainProbability >= 60)) {
    return { level: "recommended", title: "3단 우산 추천", reason: "현재 비 신호가 있어 가까운 이동에는 휴대 가능한 우산이 안전" };
  }

  if (!hasWetCondition && rainCoverageComplete && maxPrecipitation === 0 && maxRainProbability < 40) {
    return {
      level: "none",
      title: "우산 불필요",
      reason: `${timeRangeLabel}에 강수 확률과 예상 강수량이 모두 없음`,
    };
  }

  if (maxWind >= 7 && maxPrecipitation >= 1) {
    return {
      level: "required",
      title: "우비 또는 방수 아우터 우선",
      reason: "바람이 강해 장우산보다 착용형 비 대응이 안전",
    };
  }

  if (maxPrecipitation >= 10) {
    return {
      level: "required",
      title: "장우산 또는 우비 필요",
      reason: `${timeRangeLabel}의 강수량이 높아 작은 우산만으로는 부족`,
    };
  }

  if (maxPrecipitation >= 5 || rainyHours >= 3) {
    return {
      level: "required",
      title: "큰 3단 우산 추천",
      reason: `${timeRangeLabel}에 비가 오래 이어질 가능성이 있어 넓은 커버가 유리`,
    };
  }

  if (maxRainProbability >= 60 || maxPrecipitation >= 1) {
    return {
      level: "recommended",
      title: "3단 우산 추천",
      reason: `${timeRangeLabel}의 강수확률 또는 예상 강수량이 외출 판단 기준을 넘음`,
    };
  }

  if (hasWetCondition) return { level: "recommended", title: "3단 우산 추천", reason: "가까운 시간대 비 신호가 있어 휴대 가능한 우산이 안전" };

  return {
    level: "notice",
    title: "소형 우산 선택",
    reason: `${timeRangeLabel}에 약한 비 가능성은 있으나 강도는 낮아 가벼운 대비로 충분`,
  };
}

function hasForecastTimeGap(hours: readonly (HourlyWeather & { at?: number })[]): boolean {
  // Prefer the caller's timezone-resolved epoch. Support legacy ISO/clock
  // inputs as well; midnight rollover is not an omitted interval.
  const hourMs = 3_600_000;
  const dayMs = 24 * hourMs;
  let previous: number | undefined;
  let previousClock = false;
  let dayOffset = 0;
  for (const hour of hours) {
    const clock = hour.time.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
    const clockOnly = !Number.isFinite(hour.at) && !!clock;
    let at = Number.isFinite(hour.at) ? hour.at! : clockOnly ? (+clock![1] * 60 + +clock![2]) * 60_000 + dayOffset : Date.parse(hour.time);
    if (previous !== undefined && clockOnly && previousClock && at < previous) {
      dayOffset += dayMs;
      at += dayMs;
    }
    if (!Number.isFinite(at) || (previous !== undefined && (clockOnly !== previousClock || at <= previous || at - previous > hourMs))) return true;
    previous = at;
    previousClock = clockOnly;
  }
  return false;
}

function getRecommendationHours(hours: HourlyWeather[], forecastWindowHours: number | undefined): HourlyWeather[] {
  if (typeof forecastWindowHours !== "number" || !Number.isFinite(forecastWindowHours)) return hours;
  return hours.slice(0, Math.max(0, Math.floor(forecastWindowHours)));
}

/** Missing measurements stay NaN internally; a real zero remains a number. */
export function umbrellaMeasurement(value: number, available: boolean, max = Infinity): number {
  return available && Number.isFinite(value) && value >= 0 && value <= max ? value : NaN;
}

export function umbrellaMaximum(values: readonly number[]): number {
  const known = values.filter(Number.isFinite);
  return known.length ? Math.max(...known) : NaN;
}

export function normalizeUmbrellaHour(hour: HourlyWeather, allowUnflagged = true): HourlyWeather {
  const known = (field: keyof NonNullable<HourlyWeather["available"]>) => hour.available?.[field] ?? allowUnflagged;
  const rainProbabilityPct = umbrellaMeasurement(hour.rainProbabilityPct, (hour.available?.rainProbability ?? (allowUnflagged || hour.rainProbabilityPct > 0)), 100);
  const precipitationMm = umbrellaMeasurement(hour.precipitationMm, (hour.available?.precipitation ?? (allowUnflagged || hour.precipitationMm > 0)));
  const windMs = umbrellaMeasurement(hour.windMs, (hour.available?.wind ?? (allowUnflagged || hour.windMs > 0)));
  const conditionAvailable = (hour.available?.condition ?? (hour.available !== undefined || allowUnflagged || isRainCondition(hour.condition))) && hour.condition !== "unknown";
  return {
    ...hour, rainProbabilityPct, precipitationMm, windMs,
    condition: conditionAvailable ? hour.condition : "unknown",
    available: {
      temp: known("temp") && Number.isFinite(hour.tempC),
      rainProbability: Number.isFinite(rainProbabilityPct),
      precipitation: Number.isFinite(precipitationMm),
      wind: Number.isFinite(windMs),
      condition: conditionAvailable,
    },
  };
}

export function getUmbrellaCurrentHour(weather: WeatherSnapshot): HourlyWeather {
  const current = weather.current;
  // Older snapshots may lack current presence flags. Trust normal legacy
  // fixture-style input, but never treat zero placeholders in an old cache or
  // a partially described provider response as confirmed dry weather.
  const legacyKnown = !weather.stale && current.condition !== "unknown"
    && current.rainProbabilityAvailable === undefined && current.precipitationAvailable === undefined && current.windAvailable === undefined
    && weather.hourly.every(hour => !hour.available);
  const currentPrecipitationEvidence = current.atmosphere?.precipitationMm;
  const precipitationKnown = current.precipitationAvailable ?? (
    (typeof currentPrecipitationEvidence === "number" && Number.isFinite(currentPrecipitationEvidence) && currentPrecipitationEvidence === current.precipitationMm) || legacyKnown || current.precipitationMm > 0
  );
  return normalizeUmbrellaHour({
    time: weather.observedAt,
    tempC: current.tempC,
    rainProbabilityPct: current.rainProbabilityPct,
    precipitationMm: current.precipitationMm,
    windMs: current.windMs,
    condition: current.condition,
    available: {
      temp: current.tempAvailable ?? legacyKnown,
      rainProbability: current.rainProbabilityAvailable ?? (legacyKnown || current.rainProbabilityPct > 0),
      precipitation: precipitationKnown,
      wind: current.windAvailable ?? (legacyKnown || current.windMs > 0),
      condition: current.atmosphere?.conditionAvailable ?? (current.condition !== "unknown"),
    },
  });
}

function isHailCondition(condition: string): boolean {
  return condition === "hail" || condition === "storm-hail";
}

function isRainCondition(condition: string): boolean {
  return ["rain", "storm", "sleet", "hail", "storm-hail", "mixed"].includes(condition);
}
