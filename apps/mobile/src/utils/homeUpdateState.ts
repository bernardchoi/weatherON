import { getCoordinateDistanceMeters } from "./placeSearchRanking";
import type { PlaceSearchResult } from "@weatheron/shared";
import type { WeatherLocationPreset } from "../providers/weatherLocations";
import { canScheduleTravelEstimate, getLeavingNowRouteKey, isLeavingNowRouteResult, type LeavingNowRouteState } from "./travelEstimate";
import type { DestinationSchedulePreference, DestinationTravelEstimate } from "../state/appStateTypes";

type HomeLeavingNowRoute = { key: string; state?: LeavingNowRouteState };

export type HomeUpdateState = {
  routePending: boolean;
  currentWeatherPending: boolean;
  destinationWeatherPending: boolean;
  currentWeatherRevision?: number;
  leavingNowRoute?: HomeLeavingNowRoute;
  scheduledRoutePointKey?: string;
};

/** Request identity is shared with the existing fetch effect, not a new request. */
export function homeRouteRequestKey(origin: unknown, place: unknown, schedule: unknown, targetAt: string | null | undefined) {
  return JSON.stringify({ origin, place, schedule, targetAt });
}

export function homeRouteStatus(estimate: DestinationTravelEstimate, pending: boolean, validTiming: boolean, queryTime?: string, now = Date.now()) {
  if (pending) return validTiming ? "이동시간 확인 중 · 이전 조회 기준" : "새 일정의 이동시간 확인 중";
  if (!validTiming) return estimate.status === "error" ? "경로 확인 실패 · 다시 시도해 주세요" : "경로 확인 필요";
  const reference = estimate.cacheStatus === "stale" || estimate.status !== "ready" || !(Date.parse(estimate.expiresAt ?? "") > now);
  return `${reference ? "이전 조회 기준 · 다시 확인 필요" : "조회한 경로 기준"}${queryTime ? ` · 조회 ${queryTime}` : ""}`;
}

/** An obsolete request must never clear a newer request's busy state. */
export function finishHomeRouteRequest(current: Record<string, number>, key: string, revision: number) {
  if (current[key] !== revision) return current;
  const next = { ...current }; delete next[key]; return next;
}

// A Korean geocoder can repeat a neighborhood token or omit the district.
// Match the numbered street/lot, not a POI name, district alone or forecast grid.
function koreanAddressKey(value: string) {
  const words = [...new Set(value.normalize("NFKC").trim().split(/\s+/u))];
  const match = words.join(" ").match(/(?:^|\s)([가-힣0-9·]+(?:로|길|동|리|[0-9]가))\s+(\d+(?:-\d+)?)(?=\s|$)/u);
  if (!match) return null;
  const prefix = words.join(" ").slice(0, match.index).split(/\s+/u);
  const area = prefix.filter(part => /(?:특별시|광역시|자치시|자치도|시|도|군|구)$|^(?:서울|부산|대구|인천|광주|대전|울산|세종)$/u.test(part));
  return { premise: match[1] + " " + match[2], area };
}

// Match the selected point, not a shared forecast grid or display name alone.
// The second branch tolerates GPS/geocoder drift only with the same full address.
export function homeDestinationMatchesOrigin(origin: WeatherLocationPreset | null | undefined, destination: PlaceSearchResult) {
  if (!origin || origin.countryCode !== destination.countryCode) return false;
  if (origin.countryIsoCode && destination.countryIsoCode && origin.countryIsoCode !== destination.countryIsoCode) return false;
  const a = origin.coordinate, b = destination.coordinate;
  if (![a.latitude, a.longitude, b.latitude, b.longitude].every(Number.isFinite)
    || Math.abs(a.latitude) > 90 || Math.abs(b.latitude) > 90 || Math.abs(a.longitude) > 180 || Math.abs(b.longitude) > 180) return false;
  if (origin.locationId === destination.id) return true;
  const meters = getCoordinateDistanceMeters(a, b);
  const normalize = (value: string) => value.normalize("NFKC").replace(/\s+/gu, "");
  const address = normalize(destination.address);
  if (meters <= 75 && /\d/u.test(address) && normalize(origin.locationName) === address) return true;
  if (meters > 45) return false;
  if (origin.countryCode !== "KR") return meters < 1;
  const originKey = koreanAddressKey(origin.locationName);
  const destinationKey = koreanAddressKey(destination.address);
  if (!originKey || !destinationKey) return meters < 1;
  return sameNumberedPremise(originKey, destinationKey);
}

type NumberedPremise = NonNullable<ReturnType<typeof koreanAddressKey>>;

function sameNumberedPremise(originKey: NumberedPremise, destinationKey: NumberedPremise) {
  if (originKey.premise !== destinationKey.premise) return false;
  // Missing district is OK, conflicting explicitly known districts are not.
  const canonical = (area: string) => area.replace(/^(서울|부산|대구|인천|광주|대전|울산|세종)(?:특별자치시|특별시|광역시|시)$/u, "$1");
  const conflict = (kind: RegExp) => {
    const a = originKey.area.filter(part => kind.test(part)).map(canonical);
    const b = destinationKey.area.filter(part => kind.test(part)).map(canonical);
    return a.length > 0 && b.length > 0 && !a.some(part => b.includes(part));
  };
  return !conflict(/도$/u) && !conflict(/시$|^(?:서울|부산|대구|인천|광주|대전|울산|세종)$/u) && !conflict(/(?:구|군)$/u);
}

// For an existing Korean POI, iOS and the search provider may use different
// address systems. Compare the device geocoder's premise at both points.
export function needsHomePremiseLookup(origin: WeatherLocationPreset | null | undefined, place: PlaceSearchResult) {
  if (origin?.countryCode !== "KR" || place.countryCode !== "KR" || place.provider !== "kakao") return false;
  const gps = koreanAddressKey(origin.locationName);
  const saved = koreanAddressKey(place.address);
  if (!gps || !saved || !(getCoordinateDistanceMeters(origin.coordinate, place.coordinate) <= 120)) return false;
  const isStreet = (key: NumberedPremise) => /(?:로|길) \d/u.test(key.premise);
  return isStreet(gps) !== isStreet(saved) || sameNumberedPremise(gps, saved);
}

export function homePremiseMatchesAlias(locationName: string, aliases: readonly string[]) {
  const origin = koreanAddressKey(locationName);
  return Boolean(origin && aliases.some(address => {
    const alias = koreanAddressKey(address);
    return alias && sameNumberedPremise(origin, alias);
  }));
}

// A matching address is weaker evidence than a fresh route for the displayed
// trip. True same-point matches remain compact regardless of provider noise.
export function homeSamePremiseCanHideRoute(
  origin: WeatherLocationPreset,
  place: PlaceSearchResult,
  schedule: DestinationSchedulePreference,
  estimate: DestinationTravelEstimate,
  targetAt: string | undefined,
  leavingNow: HomeLeavingNowRoute | undefined,
  scheduledRoutePointKey: string | undefined,
  now: number,
): boolean {
  if (origin.locationId === place.id || getCoordinateDistanceMeters(origin.coordinate, place.coordinate) < 1) return true;
  const mode = schedule.transportMode === "auto" ? "drive" : schedule.transportMode;
  const matchesMode = (value: DestinationTravelEstimate["transportMode"]) => (value === "auto" ? "drive" : value) === mode;
  const pointKey = getLeavingNowRouteKey(origin, place, schedule.transportMode);
  if (leavingNow) {
    const result = leavingNow.state?.result;
    return !(leavingNow.key === pointKey
      && leavingNow.state?.status === "ready"
      && isLeavingNowRouteResult(result, now)
      && matchesMode(result.transportMode)
      && result.cacheStatus !== "stale"
      && Date.parse(result.expiresAt!) > now
      && Number.isFinite(result.distanceMeters) && result.distanceMeters > 0
      && result.durationSeconds! > 0);
  }

  const matchesTarget = Boolean(targetAt && (schedule.timeBasis === "arrival"
    ? estimate.requestArrivalTime === targetAt && !estimate.requestDepartureTime
    : estimate.requestDepartureTime === targetAt && !estimate.requestArrivalTime));
  const seconds = estimate.durationSeconds ?? estimate.travelMinutes * 60;
  return !(scheduledRoutePointKey === pointKey
    && estimate.originPlaceId === origin.locationId
    && estimate.destinationPlaceId === place.id
    && matchesMode(estimate.transportMode)
    && estimate.requestKind !== "now"
    && matchesTarget
    && (estimate.timingBasis === "predicted" || estimate.timingBasis === "current" || estimate.timingBasis === "route")
    && canScheduleTravelEstimate(estimate, now)
    && Number.isFinite(estimate.distanceMeters) && estimate.distanceMeters > 0
    && Number.isFinite(seconds) && seconds > 0 && seconds <= 7 * 86400);
}
