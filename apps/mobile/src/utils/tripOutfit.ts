import type { OutfitRecommendation, Purpose, WardrobeCategory } from "@weatheron/shared";
import { getForecastLocalDate, isValidIanaTimeZone } from "@weatheron/shared";
import type { DeviceLocationState } from "../providers/deviceLocation";
import type { SavedDestination, SmartCareScenario, WeatherLocationMode } from "../state/appStateTypes";
import type { SavedOutfitSnapshot } from "./savedOutfit";

type Coordinate = { latitude: number; longitude: number };
export type OutfitItemReference = Partial<Record<WardrobeCategory, string>>;
export type OutfitVisitPurpose = Purpose;
export type TripOutfitStage = "prepare" | "away" | "return-home" | "return-lodging" | "arrived" | "unknown";
export type OutfitJourney = {
  key: string;
  destinationId: string;
  stage: TripOutfitStage;
  label: string;
  autoPurpose?: Purpose;
  purpose?: Purpose;
  manualPurpose?: Purpose;
  canChoosePurpose: boolean;
  referenceApplied?: boolean;
};
export type OutfitPurposeChoice = { key: string; purpose: Purpose };
export type OutfitReference = { localDay: string; timezone: string; items: OutfitItemReference };
export type OutfitOrigin = { coordinate: Coordinate; accuracy: number; timezone: string; kind: "home" | "work" | "school" | "hotel" | "away" | "unknown"; placeId?: string };

const hour = 3_600_000;
const radiusNear = 150; // include the uncertainty radius before claiming proximity
const radiusFar = 300;
const validCoordinate = ({ latitude, longitude }: Coordinate) =>
  Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;

function distance(a: Coordinate, b: Coordinate): number {
  if (!validCoordinate(a) || !validCoordinate(b)) return NaN;
  const deg = Math.PI / 180;
  const lat = (b.latitude - a.latitude) * deg;
  const lng = (b.longitude - a.longitude) * deg;
  const h = Math.sin(lat / 2) ** 2 + Math.cos(a.latitude * deg) * Math.cos(b.latitude * deg) * Math.sin(lng / 2) ** 2;
  return 6_371_000 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
function isNear(origin: Pick<OutfitOrigin, "coordinate" | "accuracy">, place: SavedDestination): boolean {
  return distance(origin.coordinate, place.place.coordinate) + origin.accuracy <= radiusNear;
}
function isFar(origin: Pick<OutfitOrigin, "coordinate" | "accuracy">, place: SavedDestination): boolean {
  return distance(origin.coordinate, place.place.coordinate) - origin.accuracy >= radiusFar;
}

/** Use only an already obtained, recent precise fix. Never request more GPS or infer a place from a weather grid/manual location. */
export function resolveOutfitOrigin(mode: WeatherLocationMode, device: DeviceLocationState, saved: readonly SavedDestination[], now: number): OutfitOrigin | undefined {
  const fix = device.positionEvidence, location = device.location;
  if (mode !== "auto" || device.status !== "granted" || !location || !fix || !validCoordinate(location.coordinate)
    || !isValidIanaTimeZone(location.timezone) || !Number.isFinite(now) || !Number.isFinite(fix.observedAtMs)
    || now - fix.observedAtMs > 15 * 60_000 || fix.observedAtMs - now > 60_000
    || !Number.isFinite(fix.accuracyMeters) || fix.accuracyMeters < 0 || fix.accuracyMeters > 100) return undefined;
  const origin: OutfitOrigin = { coordinate: location.coordinate, accuracy: fix.accuracyMeters, timezone: location.timezone, kind: "unknown" };
  const matches = saved.filter(item => isNear(origin, item));
  if (matches.length === 1) {
    const match = matches[0];
    const kind = match.label === "home" ? "home" : match.label === "work" ? "work"
      : match.place.category === "school" ? "school" : match.place.category === "hotel" ? "hotel" : "away";
    return { ...origin, kind, placeId: match.place.id };
  }
  const homes = saved.filter(item => item.label === "home");
  if (!matches.length && homes.length && homes.every(item => isFar(origin, item))) return { ...origin, kind: "away" };
  return origin;
}

function purposeFor(destination: SavedDestination): Purpose | undefined {
  if (destination.label === "home") return undefined;
  if (destination.label === "work") return "commute";
  switch (destination.place.category) {
    case "work": return "commute";
    case "school": return "school";
    case "airport": case "transit": case "hotel": return "travel";
    case "mountain": case "beach": return "outdoor";
    case "shopping": case "dining": case "culture": case "leisure": case "residential": return "daily";
    // A stadium may be spectating, a gym may be exercise; don't assume a dress code for medical or religious venues.
    default: return undefined;
  }
}

export function outfitPurposeLabel(purpose: Purpose): string {
  switch (purpose) {
    case "commute": return "업무 일정";
    case "school": return "등교 일정";
    case "travel": return "여행·이동";
    case "outdoor": return "야외활동";
    case "formal": return "격식 있는 일정";
    case "daily": return "일상 외출";
  }
}

export function resolveOutfitJourney(input: {
  destination?: SavedDestination;
  explicitWeatherChoice: boolean;
  /** A recent explicit Home trip pick, separate from browsing a search result. */
  explicitTripChoice?: boolean;
  targetAt?: string;
  departureAt?: string;
  arrivalAt?: string;
  now: number;
  origin?: OutfitOrigin;
  scenario: SmartCareScenario;
  previouslyVisitedHotelId?: string;
  choice?: OutfitPurposeChoice | null;
}): OutfitJourney | undefined {
  const { destination, now, origin } = input;
  if (!destination || !Number.isFinite(now)) return undefined;
  const timezone = destination.place.timezone;
  if (!isValidIanaTimeZone(timezone)) return undefined;
  const day = getForecastLocalDate(new Date(now).toISOString(), timezone);
  if (!day) return undefined;
  const target = input.targetAt ? Date.parse(input.targetAt) : NaN;
  const departure = input.departureAt ? Date.parse(input.departureAt) : NaN;
  const arrival = input.arrivalAt ? Date.parse(input.arrivalAt) : NaN;
  const start = Number.isFinite(departure) ? departure : target;
  const end = Number.isFinite(arrival) ? arrival : target;
  const recentlyRelevant = Number.isFinite(start) && Number.isFinite(end)
    && start <= now + 6 * hour && end >= now - 30 * 60_000
    // An upcoming plan for tomorrow must not change today's outfit.
    && (start <= now || getForecastLocalDate(new Date(start).toISOString(), timezone) === day);
  // A fresh explicit choice to go home can inform departure preparation
  // without inventing an ETA, unless it refers to a known future plan.
  const explicitReturn = Boolean(input.explicitTripChoice && destination.label === "home" && (!Number.isFinite(end) || end < now - 30 * 60_000));
  if (!recentlyRelevant && !input.explicitWeatherChoice && !input.explicitTripChoice) return undefined;
  const key = JSON.stringify([destination.place.id, day, input.targetAt ?? "explicit"]);
  const placePurpose = purposeFor(destination);
  let stage: TripOutfitStage = "unknown";
  let autoPurpose: Purpose | undefined;
  // Explicit destination-weather selection is a context for manual advice,
  // but alone cannot prove departure, arrival, or a currently relevant trip.
  if (origin && (recentlyRelevant || explicitReturn)) {
    if (isNear(origin, destination)) stage = "arrived";
    else if (isFar(origin, destination)) {
      if (destination.label === "home") stage = "return-home";
      else if (destination.place.category === "hotel" && input.scenario === "travel" && input.previouslyVisitedHotelId === destination.place.id) stage = "return-lodging";
      else if (origin.kind === "home" || (origin.kind === "hotel" && input.scenario === "travel")) {
        stage = "prepare"; autoPurpose = placePurpose;
      } else if (origin.kind !== "unknown" || (Number.isFinite(departure) && now > departure)) stage = "away";
    }
  }
  const canChoosePurpose = stage !== "return-home" && stage !== "return-lodging" && stage !== "arrived"
    && destination.label !== "home"
    && (stage === "unknown" || !placePurpose || ["sports", "dining", "culture", "leisure", "residential", "hotel"].includes(destination.place.category));
  const manualPurpose = canChoosePurpose && input.choice?.key === key && ["commute", "school", "travel", "outdoor", "formal", "daily"].includes(input.choice.purpose) ? input.choice.purpose : undefined;
  const purpose = manualPurpose ?? autoPurpose;
  const label = stage === "return-home" ? "귀가 준비" : stage === "return-lodging" ? "호텔 복귀 준비"
    : stage === "arrived" ? "목적지 근처 · 날씨 대비"
    : purpose ? outfitPurposeLabel(purpose)
    : stage === "away" ? "이동 준비" : stage === "prepare" ? "외출 준비" : "날씨 기준 코디";
  return { key, destinationId: destination.place.id, stage, label, autoPurpose, purpose, manualPurpose, canChoosePurpose };
}

export function makeOutfitReference(outfit: OutfitRecommendation, timezone: string, now: number): OutfitReference | undefined {
  if (!Number.isFinite(now) || !isValidIanaTimeZone(timezone)) return undefined;
  const localDay = getForecastLocalDate(new Date(now).toISOString(), timezone);
  const items = Object.fromEntries(Object.entries(outfit.items).flatMap(([slot, item]) => item?.id ? [[slot, item.id]] : [])) as OutfitItemReference;
  return localDay && items.top && items.bottom ? { localDay, timezone, items } : undefined;
}

export function referenceForOutfitJourney(
  journey: OutfitJourney | undefined, prior: OutfitReference | null,
  saved: SavedOutfitSnapshot | null, timezone: string | undefined, now: number,
): OutfitItemReference | undefined {
  if (!journey || journey.purpose || !["away", "return-home", "return-lodging", "arrived"].includes(journey.stage)
    || !timezone || !isValidIanaTimeZone(timezone) || !Number.isFinite(now)) return undefined;
  const today = getForecastLocalDate(new Date(now).toISOString(), timezone);
  if (!today) return undefined;
  // Saved suggestions are references, not evidence that these are worn.
  const savedAt = saved ? Date.parse(saved.savedAt) : NaN;
  if (saved && savedAt <= now && getForecastLocalDate(saved.savedAt, timezone) === today) {
    const reference = makeOutfitReference(saved.outfit, timezone, savedAt);
    if (reference) return reference.items;
  }
  return prior?.timezone === timezone && prior.localDay === today ? prior.items : undefined;
}
