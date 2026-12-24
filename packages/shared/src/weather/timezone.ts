const forecastDateFormatters = new Map<string, Intl.DateTimeFormat>();

function forecastDateFormatter(timeZone: string) {
  let formatter = forecastDateFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    forecastDateFormatters.set(timeZone, formatter);
  }
  return formatter;
}

export function isValidIanaTimeZone(value?: string): value is string {
  if (!value?.trim()) return false;
  try {
    forecastDateFormatter(value);
    return true;
  } catch {
    return false;
  }
}

export function getForecastLocalDate(value: string, timeZone: string): string {
  // 공급자가 지역 벽시계로 준 값은 그대로, offset/Z가 있으면 예보 지역 날짜로 변환한다.
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/u.test(value)) return value.slice(0, 10);
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = Object.fromEntries(forecastDateFormatter(timeZone).formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// Weather timestamps describe the provider location, never the host's local
// timezone. An explicit timestamp/offset takes precedence over the zone.
// Without an offset, resolve only a unique wall-clock instant; DST gaps and
// ambiguous repeated hours remain unknown rather than guessing.
const observationFormatters = new Map<string, Intl.DateTimeFormat>();
type ObservationClock = { observedAt: string; observedAtUtcOffsetSeconds?: number; timezone?: string; countryCode?: string };

export function getWeatherObservationTime(weather: ObservationClock): number {
  const value = weather.observedAt;
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?$/u.exec(value);
  if (!match) return NaN;
  const [, minute, second = "00", fraction = "", explicit] = match;
  const localIso = `${minute}:${second}Z`;
  const wall = Date.parse(localIso);
  if (!Number.isFinite(wall) || !new Date(wall).toISOString().startsWith(localIso.slice(0, -1))) return NaN;
  const millis = Math.floor(Number(fraction || "0") * 1000);
  if (explicit) return Date.parse(`${minute}:${second}${fraction}${explicit}`);
  const offset = weather.observedAtUtcOffsetSeconds;
  if (typeof offset === "number" && Number.isInteger(offset) && Math.abs(offset) <= 18 * 3600) return wall + millis - offset * 1000;
  const zone = weather.timezone ?? (weather.countryCode === "KR" ? "Asia/Seoul" : weather.countryCode === "JP" ? "Asia/Tokyo" : undefined);
  if (!isValidIanaTimeZone(zone)) return NaN;
  let formatter = observationFormatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
    observationFormatters.set(zone, formatter);
  }
  const wallAt = (epoch: number) => {
    const p = Object.fromEntries(formatter!.formatToParts(new Date(epoch)).map(part => [part.type, part.value]));
    return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);
  };
  // Discover offsets on both sides of a possible DST/offset transition.
  const offsets = new Set<number>();
  for (let delta = -36; delta <= 36; delta += 12) {
    const sample = wall + delta * 3_600_000;
    offsets.add(wallAt(sample) - sample);
  }
  const candidates = [...offsets].map(delta => wall - delta).filter(epoch => Number.isFinite(epoch) && wallAt(epoch) === wall);
  return candidates.length === 1 ? candidates[0] + millis : NaN;
}
