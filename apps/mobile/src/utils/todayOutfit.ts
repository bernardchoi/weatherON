import { isValidIanaTimeZone, validTemperature, recommendOutfit, type WeatherSnapshot, type UserPreferenceProfile, type WardrobeItem } from "@weatheron/shared";
import type { OutfitItemReference, OutfitJourney } from "./tripOutfit";
import { forecastHours, snapshotReliable, type ForecastHour } from "./homeOuting";
import { addZonedCalendarDays, createDateAtTimeInZone, getZonedDateTimeParts, parseDateTimeInZone } from "./zonedDateTime";

export type TodayOutfitContext = {
  status: string;
  observedLabel?: string;
  currentBasis?: "forecast";
  currentAvailable: boolean;
  temperature?: { value: number; basis: "feelsLike" | "air" };
  weather: WeatherSnapshot;
  complete: boolean;
  reliable: boolean;
  journey?: OutfitJourney;
};

const hourMs = 3_600_000;
const explicitTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/u;
const wallTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::(\d{2})(\.\d+)?)?$/u;

function observationTime(value: string, zone?: string): number {
  if (explicitTimestamp.test(value)) return Date.parse(value);
  const wall = wallTimestamp.exec(value);
  if (!wall || !zone) return NaN;
  return parseDateTimeInZone(value, zone).getTime() + Number(wall[1] ?? 0) * 1000 + Number(wall[2] ?? 0) * 1000;
}

// Scope the recommendation to the selected location's remaining calendar day
// on both mobile platforms. Never use the device timezone for local timestamps.
export function buildTodayOutfit(weather: WeatherSnapshot, profile: UserPreferenceProfile, wardrobe: WardrobeItem[], now: number, trip?: { journey?: OutfitJourney; referenceItems?: OutfitItemReference }) {
  const rawZone = weather.source === "kma" && weather.countryCode === "KR" &&
    (!weather.timezone || weather.timezone === "+09:00") ? "Asia/Seoul" : weather.timezone;
  const zone = isValidIanaTimeZone(rawZone) ? rawZone : undefined;
  const observed = observationTime(weather.observedAt, zone);
  const normalizedWeather = { ...weather, timezone: zone, observedAt: Number.isFinite(observed) ? new Date(observed).toISOString() : "" };

  let end = NaN;
  let hours: ForecastHour[] = [];
  if (zone) {
    const day = getZonedDateTimeParts(new Date(now), zone);
    end = createDateAtTimeInZone(addZonedCalendarDays(day, 1), "00:00", zone).getTime();
    // Clock-only values cannot establish which calendar day the provider meant.
    hours = forecastHours({ ...normalizedWeather, hourly: weather.hourly.filter(h => /^\d{4}-\d{2}-\d{2}T/.test(h.time)) })
      .filter(h => h.at + hourMs > now && h.at < end);
  }
  const zoneValid = Number.isFinite(end) && end > now;
  const coveringHour = hours.find(h => h.at <= now && h.at + hourMs > now);
  const fromKmaForecast = weather.source === "kma";
  const known = (hour: ForecastHour, key: keyof NonNullable<ForecastHour["available"]>) =>
    hour.available?.[key] !== false && (weather.source !== "weatherkit" || hour.available?.[key] === true);
  // Korean village forecasts have no current observation. Only a forecast
  // covering now can stand in; the first row often belongs to a different hour.
  const verifiedSnapshot = weather.source !== "fallback" && !weather.locationUnverified;
  const current = fromKmaForecast ? {
    ...weather.current,
    tempC: coveringHour?.tempC ?? NaN,
    tempAvailable: Boolean(coveringHour && known(coveringHour, "temp")),
    feelsLikeC: weather.current.feelsLikeC,
    feelsLikeAvailable: coveringHour?.at === observed && weather.current.feelsLikeAvailable === true,
    windMs: coveringHour?.windMs ?? NaN,
    windAvailable: Boolean(coveringHour && known(coveringHour, "wind")),
    humidityPct: coveringHour?.at === observed ? weather.current.humidityPct : undefined,
    humidityAvailable: coveringHour?.at === observed && weather.current.humidityAvailable !== false,
    condition: coveringHour && known(coveringHour, "condition") ? coveringHour.condition as WeatherSnapshot["current"]["condition"] : "unknown" as const,
  } : {
    ...weather.current,
    condition: weather.current.atmosphere?.conditionAvailable === false ? "unknown" as const : weather.current.condition,
  };
  const observationAvailable = verifiedSnapshot && (fromKmaForecast ? Boolean(coveringHour) : Number.isFinite(observed));
  const present = (value: number, flag?: boolean) => Number.isFinite(validTemperature(value)) && flag !== false && (weather.source !== "weatherkit" || flag === true);
  const temperature: TodayOutfitContext["temperature"] = !observationAvailable ? undefined
    : present(current.feelsLikeC, current.feelsLikeAvailable) ? { value: current.feelsLikeC, basis: "feelsLike" }
    : present(current.tempC, current.tempAvailable) ? { value: current.tempC, basis: "air" } : undefined;
  const currentAvailable = temperature !== undefined;
  const reliable = fromKmaForecast ? verifiedSnapshot && !weather.stale && Boolean(coveringHour) : snapshotReliable(normalizedWeather, now);
  const usable = hours.filter(h => known(h, "temp") && known(h, "wind") && known(h, "rainProbability") && known(h, "precipitation")
    && Number.isFinite(validTemperature(h.tempC)) && Number.isFinite(h.windMs) && h.windMs >= 0
    && Number.isFinite(h.rainProbabilityPct) && h.rainProbabilityPct >= 0 && h.rainProbabilityPct <= 100
    && Number.isFinite(h.precipitationMm) && h.precipitationMm >= 0);
  let coveredTo = now;
  for (const h of usable) {
    if (h.at > coveredTo) break;
    coveredTo = Math.max(coveredTo, h.at + hourMs);
  }
  const complete = reliable && zoneValid && coveredTo >= end;
  // Completeness and each individual signal are independent: missing rain/wind
  // must not discard a real cold temperature in the same forecast hour.
  const usableHours = reliable && zoneValid ? hours.map(h => ({ ...h,
    tempC: validTemperature(h.tempC, known(h, "temp")),
    windMs: !known(h, "wind") ? NaN : h.windMs,
    rainProbabilityPct: !known(h, "rainProbability") ? NaN : h.rainProbabilityPct,
    precipitationMm: !known(h, "precipitation") ? NaN : h.precipitationMm,
    condition: !known(h, "condition") ? "unknown" : h.condition,
  })) : [];
  // Provider current probability/amount may come from its first forecast hour.
  // Recompute them from the interval containing now; preserve actual condition.
  const currentHour = usableHours.find(h => h.at <= now && h.at + hourMs > now);
  const rainProbabilityAvailable = Number.isFinite(currentHour?.rainProbabilityPct);
  const scoped: WeatherSnapshot = { ...normalizedWeather, daily: undefined, hourly: usableHours,
    current: { ...current, rainProbabilityPct: rainProbabilityAvailable ? currentHour!.rainProbabilityPct : 0,
      rainProbabilityAvailable, precipitationAvailable: Number.isFinite(currentHour?.precipitationMm), precipitationMm: Number.isFinite(currentHour?.precipitationMm) ? currentHour!.precipitationMm : 0 } };
  const canUseJourney = reliable && currentAvailable;
  const journey = trip?.journey;
  const referenceItems = canUseJourney && !journey?.purpose ? trip?.referenceItems : undefined;
  const outfit = recommendOutfit(scoped, profile, wardrobe, { temperature: temperature ?? null, purpose: canUseJourney ? journey?.purpose : undefined, referenceItems });
  const referenceApplied = Boolean(referenceItems && Object.entries(outfit.items).some(([slot, item]) => Boolean(item && referenceItems[slot as keyof OutfitItemReference] === item.id)));
  const currentForecastMissing = fromKmaForecast && verifiedSnapshot && !weather.stale && !coveringHour;
  const coverageStatus = !hours.length ? "오늘 남은 시간 예보 없음" : !complete ? "오늘 예보 일부 미확인" : "오늘 남은 시간 기준";
  const status = !zoneValid && verifiedSnapshot ? "위치 시간대 확인 필요"
    : !reliable && !currentForecastMissing ? "최근 자료 · 최신 확인 필요" : coverageStatus;
  const wet = usableHours.find(h => ["rain", "storm", "snow", "sleet", "hail", "storm-hail", "mixed"].includes(h.condition) || h.rainProbabilityPct >= 50 || h.precipitationMm > 0);
  let decision = outfit.decisionText;
  if (!zoneValid && verifiedSnapshot) decision = "위치 시간대를 확인한 뒤 코디를 안내해요";
  else if (!reliable && !currentForecastMissing) decision = "최신 날씨를 확인한 뒤 코디를 안내해요";
  else if (!currentAvailable) decision = "온도를 확인한 뒤 옷차림을 추천해요";
  else if (wet && wet.at > now && !["rain", "storm", "snow", "sleet", "hail", "storm-hail", "mixed"].includes(current.condition)
    && !(currentHour && (currentHour.rainProbabilityPct >= 60 || currentHour.precipitationMm >= 1))) {
    const p = getZonedDateTimeParts(new Date(wet.at), zone!);
    const clock = `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
    const advice = wet.condition === "snow" ? `오늘 ${clock} 무렵 눈 예보`
      : wet.condition === "sleet" || wet.condition === "hail" || wet.condition === "storm-hail" || wet.condition === "mixed" ? `오늘 ${clock} 무렵 얼음·혼합 강수 예보`
      : wet.condition === "rain" || wet.condition === "storm" ? `오늘 ${clock} 무렵 비 예보`
      : `오늘 ${clock} 무렵 강수 가능`;
    decision = `${decision} · ${advice}`;
  } else if (!complete) decision = `${decision} · 예보를 확인한 뒤 오늘 코디를 준비해요`;
  let observedLabel: string | undefined;
  if (!fromKmaForecast && observationAvailable && zone) {
    const p = getZonedDateTimeParts(new Date(observed), zone);
    observedLabel = `${p.month}/${p.day} ${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
  }
  return { outfit: { ...outfit, decisionText: decision,
    reasons: reliable && complete ? outfit.reasons : [],
    timeAdvice: reliable && zoneValid ? outfit.timeAdvice : [] },
    outfitContext: { status, observedLabel, currentBasis: fromKmaForecast ? "forecast" : undefined, currentAvailable, temperature, weather: scoped, complete, reliable, ...(journey ? { journey: { ...journey, referenceApplied } } : {}) } satisfies TodayOutfitContext };
}
