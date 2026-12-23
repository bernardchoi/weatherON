import type { UserPreferenceProfile } from "../types/profile";
import type { WardrobeCategory, WardrobeItem, WeatherTag, Purpose } from "../types/wardrobe";
import type { WeatherSignals } from "./weatherSignals";

export function selectWardrobeItem(
  wardrobe: WardrobeItem[],
  category: WardrobeCategory,
  signals: WeatherSignals,
  profile: UserPreferenceProfile,
  context?: { purpose?: Purpose; referenceItemId?: string },
): WardrobeItem {
  const candidates = wardrobe.filter((item) => item.category === category);
  if (candidates.length === 0) {
    throw new Error(`Missing wardrobe preset for category: ${category}`);
  }

  const desiredTags = getDesiredWeatherTags(signals);
  const seasonReadyCandidates = candidates.filter((item) => isThermallyCompatible(item, signals));
  // 우천 보호가 필요한 슬롯은 heat/wind 태그 하나만 맞아도 통과시키지 않는다.
  // 온열 조건을 충족한 비 대응 품목 안에서만 보유품을 우선한다.
  const needsRainProtection = signals.isRainy && ["outer", "shoes", "accessory"].includes(category);
  const weatherReadyCandidates = seasonReadyCandidates.filter((item) =>
    needsRainProtection ? hasSuitableRainProtection(item, signals) : matchesDesiredWeather(item, desiredTags));
  // If nothing meets the stronger requirement, retain the best partial outfit.
  // The same suitability check in recommendOutfit leaves its protection gap open.
  const rainFallback = needsRainProtection && weatherReadyCandidates.length === 0
    ? seasonReadyCandidates.filter(isRainReady) : [];
  const usableCandidates = rainFallback.length > 0 ? rainFallback : weatherReadyCandidates;
  const weatherReadyOwnedCandidates = usableCandidates.filter((item) => item.owned);
  const rankingCandidates =
    weatherReadyOwnedCandidates.length > 0
      ? weatherReadyOwnedCandidates
      : usableCandidates.length > 0
        ? usableCandidates
        : seasonReadyCandidates.length > 0
          ? seasonReadyCandidates
          : candidates;
  // A prior suggestion may stay only within the current safe candidate tier;
  // never let it bypass rain protection or the existing owned-item priority.
  if (context?.referenceItemId && weatherReadyCandidates.length) {
    const retained = rankingCandidates.find(item => item.id === context.referenceItemId && weatherReadyCandidates.includes(item));
    if (retained) return retained;
  }
  const ranked = [...rankingCandidates].sort((a, b) => scoreItem(b, signals, profile, context?.purpose) - scoreItem(a, signals, profile, context?.purpose));
  return ranked[0];
}

export function requiresWaterproofOuterwear(signals: WeatherSignals): boolean {
  return signals.isRainy && (signals.isHeavyRain || signals.maxWindMs >= 8);
}

export function hasSuitableRainProtection(item: WardrobeItem | undefined, signals: WeatherSignals): boolean {
  if (!item || !isThermallyCompatible(item, signals)) return false;
  return item.category === "outer" && requiresWaterproofOuterwear(signals)
    ? item.outerwearRainProtection === "waterproof" : isRainReady(item);
}

function isRainReady(item: WardrobeItem): boolean {
  return item.weatherTags.includes("rain") || (item.category === "outer" && (item.outerwearRainProtection === "waterproof" || item.outerwearRainProtection === "water-repellent"));
}

function scoreItem(item: WardrobeItem, signals: WeatherSignals, profile: UserPreferenceProfile, purpose?: Purpose): number {
  const desiredTags = getDesiredWeatherTags(signals);
  const desiredPurpose = purpose ?? (profile.routine === "free" ? "daily" : profile.routine);
  const purposeScore = item.purposes.includes(desiredPurpose) ? 14 : item.purposes.includes("daily") ? 7 : 0;
  const weatherScore = desiredTags.reduce((score, tag) => score + (item.weatherTags.includes(tag) ? 18 : 0), 0);
  const seasonScore = item.seasons.some((season) => signals.recommendedSeasons.includes(season)) ? 16 : -30;
  const thermalConflictScore =
    (signals.thermalProfile === "hot" && item.weatherTags.includes("cold")) ||
    (signals.thermalProfile === "cold" && item.weatherTags.includes("heat"))
      ? -36
      : 0;
  const ownedScore = item.owned ? 6 : 0;
  const formalScore = profile.fit === "formal" && item.purposes.includes("formal") ? 10 : 0;
  const outdoorScore = profile.fit === "outdoor" && item.purposes.includes("outdoor") ? 10 : 0;

  return purposeScore + weatherScore + seasonScore + thermalConflictScore + ownedScore + formalScore + outdoorScore;
}

function matchesDesiredWeather(item: WardrobeItem, desiredTags: WeatherTag[]): boolean {
  return desiredTags.some((tag) => item.weatherTags.includes(tag));
}

function isThermallyCompatible(item: WardrobeItem, signals: WeatherSignals): boolean {
  if (!item.seasons.some((season) => signals.recommendedSeasons.includes(season))) return false;
  if (signals.thermalProfile === "hot") {
    return item.seasons.includes("summer") && !item.weatherTags.includes("cold");
  }
  if (signals.thermalProfile === "warm") {
    return !item.weatherTags.includes("cold");
  }
  if (signals.thermalProfile === "cold") {
    return item.seasons.includes("winter") && !item.weatherTags.includes("heat")
      && (!["outer", "top"].includes(item.category) || item.weatherTags.includes("cold"));
  }
  if (signals.thermalProfile === "cool") {
    return !item.weatherTags.includes("heat");
  }
  return true;
}

function getDesiredWeatherTags(signals: WeatherSignals): WeatherTag[] {
  const tags: WeatherTag[] = [];
  if (signals.isRainy) tags.push("rain");
  if (signals.isWindy) tags.push("wind");
  if (signals.isCold) tags.push("cold");
  if (signals.isHot || signals.isHighUv) tags.push("heat");
  if (tags.length === 0) tags.push("dry");
  return tags;
}
