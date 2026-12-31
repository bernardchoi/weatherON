import type { WeatherSnapshot } from "@weatheron/shared";
import type { TravelEstimateResult } from "./travelEstimateClient";

export const departureLiveActivityAutoLeadMinutes = 60;
export type DepartureGuidanceKind = "rain-wind" | "rain" | "wind" | "clear" | "unknown";

export type DepartureLiveActivityInput = {
  destinationId: string;
  /** An explicit saved trip/care choice may replace the previous countdown. */
  replaceExistingActivity?: boolean;
  /** Unverified route: retain only the exact accepted trip; never start/update. */
  preserveExistingOnly?: boolean;
  destinationName: string;
  departureAt: string;
  departureTimeLabel: string;
  guidance: string;
  guidanceKind?: DepartureGuidanceKind;
  guidanceSymbol: string;
  deepLink: string;
};

export type DepartureActivityDiagnostics = {
  activityCount: number;
  activeCount: number;
  scheduledCount: number;
  staleCount: number;
};

export type DepartureLiveActivityStatus = {
  supported: boolean;
  enabled: boolean;
  active: boolean;
  scheduled?: boolean;
  automaticStartSupported?: boolean;
  automaticEndScheduled?: boolean;
  activityId?: string;
  destinationId?: string;
  departureAt?: string;
  guidance?: string;
  lifecycle?: "inactive" | "scheduled" | "active" | "stale";
  /** Native enumeration counts; this does not report Dynamic Island visibility. */
  diagnostics?: DepartureActivityDiagnostics;
};

export const unavailableDepartureLiveActivityStatus: DepartureLiveActivityStatus = {
  supported: false,
  enabled: false,
  active: false,
};

export function isDepartureLiveActivityAutoWindow(
  departureAt: string,
  nowMs = Date.now(),
  leadMinutes = departureLiveActivityAutoLeadMinutes,
): boolean {
  const departureMs = new Date(departureAt).getTime();
  if (!Number.isFinite(departureMs)) return false;
  const remainingMs = departureMs - nowMs;
  return remainingMs > 0 && remainingMs <= leadMinutes * 60_000;
}

export function getDepartureLiveActivityActivationDelay(
  departureAt: string,
  nowMs = Date.now(),
  leadMinutes = departureLiveActivityAutoLeadMinutes,
): number | null {
  const departureMs = new Date(departureAt).getTime();
  if (!Number.isFinite(departureMs) || departureMs <= nowMs) return null;
  return Math.max(0, departureMs - leadMinutes * 60_000 - nowMs);
}

export function getDepartureWeatherGuidance(
  weather: WeatherSnapshot,
  rainThresholdPct: number,
  windThresholdMs: number,
): string {
  return getDepartureWeatherGuidanceLabel(getDepartureWeatherGuidanceKind(weather, rainThresholdPct, windThresholdMs));
}

export function getDepartureWeatherGuidanceKind(
  weather: WeatherSnapshot,
  rainThresholdPct: number,
  windThresholdMs: number,
): DepartureGuidanceKind {
  if (weather.source === "fallback" || weather.locationUnverified) return "unknown";

  // Provider fallbacks can be zero (or a synthesized estimate). Only include
  // available measurements, and never let a gap suppress a known warning.
  const reading = (value: number, available?: boolean, limit = Infinity) => {
    if (available === false || (weather.source === "weatherkit" && available !== true)) return -Infinity;
    return Number.isFinite(value) && value >= 0 && value <= limit ? value : -Infinity;
  };
  const upcoming = weather.hourly.slice(0, 6);
  const maxRainProbabilityPct = Math.max(
    reading(weather.current.rainProbabilityPct, weather.current.rainProbabilityAvailable, 100),
    ...upcoming.map(hour => reading(hour.rainProbabilityPct, hour.available?.rainProbability, 100)),
  );
  const maxWindMs = Math.max(
    reading(weather.current.windMs, weather.current.windAvailable),
    ...upcoming.map(hour => reading(hour.windMs, hour.available?.wind)),
  );
  const rainRisk = maxRainProbabilityPct >= rainThresholdPct;
  const windRisk = maxWindMs >= windThresholdMs;
  if (rainRisk && windRisk) return "rain-wind";
  if (rainRisk) return "rain";
  if (windRisk) return "wind";
  if (!Number.isFinite(maxRainProbabilityPct) || !Number.isFinite(maxWindMs)
    || weather.stale || weather.source === "cache") return "unknown";
  return "clear";
}

export function getDepartureWeatherGuidanceLabel(kind: DepartureGuidanceKind): string {
  if (kind === "rain-wind") return "우산 챙기고 강풍 조심해요";
  if (kind === "rain") return "우산 챙겨요";
  if (kind === "wind") return "바람이 강해요";
  if (kind === "unknown") return "날씨 확인 필요";
  return "가볍게 출발해요";
}

export function getDepartureGuidanceSymbol(kind: DepartureGuidanceKind): string {
  if (kind === "rain" || kind === "rain-wind") return "umbrella.fill";
  if (kind === "wind") return "wind";
  if (kind === "unknown") return "questionmark.circle.fill";
  return "figure.walk.departure";
}

// This provider supplies durations without timetable or waiting-time data.
export function departureRouteRequiresConfirmation(estimate: TravelEstimateResult): boolean {
  return estimate.provider === "kakao-transit" && estimate.status === "ready" && estimate.timingBasis === "route"
    && (estimate.durationSeconds ?? estimate.travelMinutes * 60) > 0;
}

// Keep the full route provenance on the destination screen. The activity gets
// the actionable part of a multi-clause estimate, ahead of any truncation.
export function getDepartureRouteGuidance(estimate: TravelEstimateResult): string {
  if (estimate.cacheStatus === "stale") return "이전 조회 결과";
  if (estimate.arrivalFeasible === false) return "지각 가능";
  if (estimate.durationSeconds === 0 && estimate.distanceMeters === 0) return "이동 없음";
  const [basis, detail] = estimate.message.split(" · ");
  if (!detail) return basis;
  if (departureRouteRequiresConfirmation(estimate)) return "운행·대기 확인";
  if (estimate.transportMode === "walk") return "시간대 미반영";
  return basis;
}

export function parseDepartureLiveActivityStatus(value: string): DepartureLiveActivityStatus {
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    return {
      supported: parsed.supported === true,
      enabled: parsed.enabled === true,
      active: parsed.active === true,
      scheduled: parsed.scheduled === true,
      automaticStartSupported: parsed.automaticStartSupported === true,
      automaticEndScheduled: typeof parsed.automaticEndScheduled === "boolean" ? parsed.automaticEndScheduled : undefined,
      activityId: typeof parsed.activityId === "string" && parsed.activityId ? parsed.activityId : undefined,
      destinationId: typeof parsed.destinationId === "string" && parsed.destinationId ? parsed.destinationId : undefined,
      departureAt: typeof parsed.departureAt === "string" && parsed.departureAt ? parsed.departureAt : undefined,
      guidance: typeof parsed.guidance === "string" && parsed.guidance ? parsed.guidance : undefined,
      diagnostics: parseDepartureActivityDiagnostics(parsed.diagnostics),
      lifecycle: ["inactive", "scheduled", "active", "stale"].includes(String(parsed.lifecycle))
        ? parsed.lifecycle as DepartureLiveActivityStatus["lifecycle"]
        : undefined,
    };
  } catch {
    return unavailableDepartureLiveActivityStatus;
  }
}

function parseDepartureActivityDiagnostics(value: unknown): DepartureActivityDiagnostics | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const keys = ["activityCount", "activeCount", "scheduledCount", "staleCount"] as const;
  if (!keys.every(key => typeof raw[key] === "number" && Number.isSafeInteger(raw[key]) && Number(raw[key]) >= 0)) return undefined;
  const result = {
    activityCount: Number(raw.activityCount), activeCount: Number(raw.activeCount),
    scheduledCount: Number(raw.scheduledCount), staleCount: Number(raw.staleCount),
  };
  return result.activeCount + result.scheduledCount + result.staleCount <= result.activityCount ? result : undefined;
}
