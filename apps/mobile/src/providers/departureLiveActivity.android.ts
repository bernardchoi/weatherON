import WeatheronWidgetDataModule from "../../modules/weatheron-widget-data/src/WeatheronWidgetDataModule";
import {
  isDepartureLiveActivityAutoWindow,
  parseDepartureLiveActivityStatus,
  unavailableDepartureLiveActivityStatus,
  type DepartureLiveActivityInput,
  type DepartureLiveActivityStatus,
} from "./departureLiveActivity.shared";

export type { DepartureLiveActivityInput, DepartureLiveActivityStatus } from "./departureLiveActivity.shared";
export {
  departureLiveActivityAutoLeadMinutes,
  getDepartureLiveActivityActivationDelay,
  getDepartureGuidanceSymbol,
  getDepartureWeatherGuidance,
  getDepartureWeatherGuidanceKind,
  isDepartureLiveActivityAutoWindow,
} from "./departureLiveActivity.shared";

export async function getDepartureLiveActivityStatus(): Promise<DepartureLiveActivityStatus> {
  if (!WeatheronWidgetDataModule) return unavailableDepartureLiveActivityStatus;
  try {
    return parseDepartureLiveActivityStatus(await WeatheronWidgetDataModule.getDepartureActivityStatus());
  } catch {
    return unavailableDepartureLiveActivityStatus;
  }
}

export async function startDepartureLiveActivity(input: DepartureLiveActivityInput): Promise<DepartureLiveActivityStatus> {
  if (!WeatheronWidgetDataModule) throw new Error("이 빌드에서는 실시간 출발 현황을 지원하지 않음");
  return parseDepartureLiveActivityStatus(await WeatheronWidgetDataModule.startDepartureActivity(JSON.stringify(input)));
}

export async function endDepartureLiveActivity(): Promise<boolean> {
  try {
    return await WeatheronWidgetDataModule?.endDepartureActivity() ?? false;
  } catch {
    return false;
  }
}

let automaticSyncQueue = Promise.resolve<DepartureLiveActivityStatus>(unavailableDepartureLiveActivityStatus);
let automaticSyncRevision = 0;

export async function syncAutomaticDepartureLiveActivity(
  input: DepartureLiveActivityInput | null,
): Promise<DepartureLiveActivityStatus> {
  const revision = ++automaticSyncRevision;
  automaticSyncQueue = automaticSyncQueue.then(async () => {
    const status = await getDepartureLiveActivityStatus();
    // The user may have changed or cancelled the trip while native status was in flight.
    if (revision !== automaticSyncRevision || !status.supported || !status.enabled) return status;
    const departureMs = input ? new Date(input.departureAt).getTime() : Number.NaN;
    const accepted = status.active || status.scheduled;
    if (!input || !Number.isFinite(departureMs) || departureMs <= Date.now()) {
      if (accepted) await endDepartureLiveActivity();
      return getDepartureLiveActivityStatus();
    }
    const sameAcceptedTrip = accepted && status.destinationId === input.destinationId &&
      status.departureAt && Math.abs(Date.parse(status.departureAt) - departureMs) < 1_000;
    if (input.preserveExistingOnly) {
      if (!sameAcceptedTrip && accepted) await endDepartureLiveActivity();
      return getDepartureLiveActivityStatus();
    }
    // Browsing another destination must not replace a confirmed countdown.
    if (accepted && status.destinationId && status.destinationId !== input.destinationId && !input.replaceExistingActivity) return status;
    const inWindow = isDepartureLiveActivityAutoWindow(input.departureAt, Date.now());
    if (!status.automaticStartSupported && !inWindow) return status;
    // An inexact Android alarm can be delayed. Catch up when the app resumes.
    if (sameAcceptedTrip && status.guidance === input.guidance && !(status.scheduled && inWindow)) return status;
    return startDepartureLiveActivity(input);
  }).catch(() => getDepartureLiveActivityStatus());
  return automaticSyncQueue;
}
