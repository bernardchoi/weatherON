import { isGoogleProvider } from "../utils/googleMapsContent";
import type { TodayOutfitContext } from "../utils/todayOutfit";
import {
  buildDestinationCare,
  defaultNotificationRules,
  defaultPreferenceProfile,
  evaluateNotificationRules,
  RAIN_NOTIFICATION_THRESHOLD_PCT,
  UMBRELLA_FORECAST_WINDOW_HOURS,
  type UserPreferenceProfile,
  presetWardrobe,
  recommendOutfit,
  recommendUmbrella,
} from "@weatheron/shared";
import type {
  DestinationAlertCondition,
  DestinationCare,
  DestinationTransportMode,
  NotificationRuleEvaluation,
  PlaceSearchResult,
  WardrobeItem,
  WeatherSnapshot,
} from "@weatheron/shared";
import { runtimeWeatherProvider } from "../providers/weatherProvider";
import { Platform } from "../localization/react-native";
import { getUmbrellaForecastHours } from "../utils/umbrellaRainSignals";
import type { WeatherProviderMode, WeatherProviderResult } from "../providers/weatherProvider";
import {
  addZonedCalendarDays,
  addMinutesToTime,
  createDateAtTimeInZone,
  getZonedDateTimeParts,
  parseDateTimeInZone,
} from "../utils/zonedDateTime";
import type { TravelEstimateResult } from "../providers/travelEstimateClient";
import { getDestinationTiming, type getDestinationLeavingNowTiming } from "../state/appStateHelpers";
import { getTravelMinutesForTransport, formatRouteClock, canScheduleTravelEstimate } from "../utils/travelEstimate";

export type DemoState = ReturnType<typeof buildDemoStateFromWeatherResult>;

export type DemoStateOptions = {
  leavingNow?: ReturnType<typeof getDestinationLeavingNowTiming>;
  hasDestination?: boolean;
  destinationCareEnabled?: boolean;
  destination?: Pick<PlaceSearchResult, "id" | "name" | "category" | "countryCode" | "timezone">;
  destinationAlertCondition?: DestinationAlertCondition;
  destinationSchedule?: DestinationScheduleInput;
  savedDestinations?: DestinationNotificationInput[];
  wardrobe?: WardrobeItem[];
  preferenceProfile?: UserPreferenceProfile;
  notificationNow?: number;
};

export type DestinationScheduleInput = Partial<TravelEstimateResult> & {
  timeBasis?: "arrival" | "departure";
  targetArrivalTime: string;
  originPlaceId?: string;
  travelMinutes?: number;
  distanceMeters?: number;
  bufferMinutes?: number;
  transportMode?: DestinationTransportMode;
  repeatEnabled?: boolean;
  repeatDays?: Array<"mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun">;
  travelProvider?: "kakao" | "kakao-transit" | "google" | "google-transit" | "fallback";
  travelStatus?: "idle" | "loading" | "ready" | "fallback" | "error";
};

export type DestinationNotificationInput = {
  place: Pick<PlaceSearchResult, "id" | "name" | "category" | "countryCode" | "timezone">;
  careEnabled: boolean;
  alertCondition: DestinationAlertCondition;
  schedulePreference?: Pick<DestinationScheduleInput, "timeBasis" | "targetArrivalTime" | "transportMode" | "repeatEnabled" | "repeatDays">;
  // 저장된 목적지는 실제 TravelEstimateResult(provider/status 필드명)를, 미저장 임시 목적지는
  // DestinationScheduleInput(travelProvider/travelStatus 필드명)을 그대로 재사용해 넘기므로 두 필드명을 모두 허용한다.
  travelEstimate?: Partial<TravelEstimateResult> & Pick<DestinationScheduleInput, "originPlaceId" | "travelMinutes" | "distanceMeters" | "travelProvider" | "travelStatus"> & {
    provider?: DestinationScheduleInput["travelProvider"];
    status?: DestinationScheduleInput["travelStatus"];
  };
};

export function buildDemoStateFromWeatherResult(
  weatherProviderResult: WeatherProviderResult,
  useDestinationWeather: boolean,
  options: DemoStateOptions = {},
) {
  const hasDestination = options.hasDestination ?? Boolean(options.destination || options.savedDestinations?.length);
  const destinationWeatherById = buildDestinationWeatherById(
    options.savedDestinations,
    weatherProviderResult.destinationSnapshots,
    weatherProviderResult.destination,
  );
  const destinationWeather = getDestinationWeatherSnapshot(
    weatherProviderResult.destination,
    weatherProviderResult.destinationSnapshots,
    options.destination,
    destinationWeatherById,
  );
  const activeWeather = useDestinationWeather ? destinationWeather : weatherProviderResult.current;
  const wardrobe = options.wardrobe?.length ? options.wardrobe : presetWardrobe;
  const preferenceProfile = options.preferenceProfile ?? defaultPreferenceProfile;
  const outfit = recommendOutfit(activeWeather, preferenceProfile, wardrobe);
  // Use the same forecast hours for the native recommendation and chart.
  const umbrella = recommendUmbrella(
    activeWeather,
    Platform.OS === "ios" || Platform.OS === "android"
      ? { forecastWindowHours: UMBRELLA_FORECAST_WINDOW_HOURS, forecastHours: getUmbrellaForecastHours(activeWeather) }
      : undefined,
  );
  const baseNotificationRules = defaultNotificationRules.filter((rule) => rule.type !== "destination");
  const notificationNow = options.notificationNow ?? Date.now();
  const notificationTimeZone = activeWeather.timezone
    ?? (useDestinationWeather ? options.destination?.timezone : undefined)
    ?? (activeWeather.countryCode === "GLOBAL" ? undefined : getDefaultTimeZone(activeWeather.countryCode));
  const notifications = withScheduledNotificationTimes(
    evaluateNotificationRules(activeWeather, {
      rules: baseNotificationRules,
      nowMs: notificationNow,
      timeZone: notificationTimeZone,
    }),
    activeWeather,
    notificationNow,
    notificationTimeZone,
  );
  const destinationNotifications = hasDestination
    ? buildDestinationNotifications(activeWeather, weatherProviderResult.destination, {
        originWeather: weatherProviderResult.current,
        destination: options.destination,
        destinationAlertCondition: options.destinationAlertCondition,
        destinationSnapshots: weatherProviderResult.destinationSnapshots,
        destinationCareOn: options.destinationCareEnabled ?? true,
        savedDestinations: options.savedDestinations,
        fallbackSchedule: options.destinationSchedule,
        nowMs: options.notificationNow ?? Date.now(),
      })
    : [];
  const destinationTravelMinutes = getTravelMinutes(
    options.destinationSchedule?.transportMode,
    options.destinationSchedule,
    weatherProviderResult.current.countryCode,
    options.destination?.countryCode,
    weatherProviderResult.current.locationId,
  );
  const selectedTargetTime = options.destinationSchedule?.targetArrivalTime ?? "13:00";
  const destinationCare = buildDestinationCare({
    destinationId: options.destination?.id ?? "destination-empty",
    name: options.destination?.name ?? "목적지 미등록",
    category: options.destination?.category ?? "custom",
    originWeather: weatherProviderResult.current,
    destinationWeather,
    careOn: hasDestination ? options.destinationCareEnabled ?? true : false,
    alertCondition: options.destinationAlertCondition,
    travelMinutes: destinationTravelMinutes,
    targetArrivalTime: options.destinationSchedule?.timeBasis === "departure" && typeof destinationTravelMinutes === "number"
      ? addMinutesToTime(selectedTargetTime, destinationTravelMinutes)
      : selectedTargetTime,
    bufferMinutes: options.destinationSchedule?.timeBasis === "departure" ? 0 : options.destinationSchedule?.bufferMinutes,
    transportMode: options.destinationSchedule?.transportMode ?? "auto",
    travelProvider: options.destinationSchedule?.travelProvider,
    travelStatus: options.destinationSchedule?.travelStatus,
  });

  const scheduleInput = options.destinationSchedule;
  const timing = scheduleInput && options.destination ? getDestinationTiming(
    { ...scheduleInput, travelMinutes: scheduleInput.travelMinutes ?? 0, distanceMeters: scheduleInput.distanceMeters ?? 0, status: scheduleInput.status ?? scheduleInput.travelStatus ?? "idle", provider: scheduleInput.provider ?? scheduleInput.travelProvider },
    { timeBasis: scheduleInput.timeBasis ?? "arrival", targetArrivalTime: scheduleInput.targetArrivalTime, transportMode: scheduleInput.transportMode ?? "auto", repeatEnabled: scheduleInput.repeatEnabled ?? false, repeatDays: scheduleInput.repeatDays ?? [] },
    options.destination.timezone, options.notificationNow ?? Date.now(), weatherProviderResult.current.countryCode, options.destination.countryCode, weatherProviderResult.current.locationId,
  ) : undefined;
  if (destinationCare.departureAdvice) {
    Object.assign(destinationCare.departureAdvice, {
      departureAt: timing?.departureAt, arrivalAt: timing?.arrivalAt, targetAt: timing?.targetAt,
      ...options.leavingNow,
      durationSeconds: timing?.durationSeconds, bufferMinutes: timing ? timing.bufferSeconds / 60 : undefined,
      recommendedDepartureTime: timing ? formatRouteClock(timing.departureAt, options.destination!.timezone) : undefined,
      travelMinutes: timing ? Math.ceil(timing.durationSeconds / 60) : undefined,
      routeMessage: scheduleInput?.cacheStatus === "stale" ? `이전 조회 결과 · ${scheduleInput.message}` : scheduleInput?.message,
      routeUpdatedAt: scheduleInput?.updatedAt,
      targetArrivalTime: timing && scheduleInput?.timeBasis === "departure" ? formatRouteClock(timing.arrivalAt, options.destination!.timezone) : scheduleInput?.targetArrivalTime,
    });
  }

  return {
    hasDestination,
    weather: activeWeather,
    outfit,
    outfitContext: undefined as TodayOutfitContext | undefined,
    umbrella,
    notifications: [...notifications, ...destinationNotifications],
    officialSpecialAlert: weatherProviderResult.officialSpecialAlert,
    officialSpecialAlerts: weatherProviderResult.officialSpecialAlerts,
    kmaAlertFeed: weatherProviderResult.kmaAlertFeed,
    japanWeatherAlerts: weatherProviderResult.japanWeatherAlerts,
    destinationCare,
    destinationWeatherById,
    weatherProvider: {
      status: weatherProviderResult.status,
      message: weatherProviderResult.message,
      retryable: weatherProviderResult.retryable,
      fallbackUsed: weatherProviderResult.fallbackUsed,
      currentSource: weatherProviderResult.current.source,
      destinationSource: weatherProviderResult.destination.source,
      currentObservedAt: weatherProviderResult.current.observedAt,
      destinationObservedAt: weatherProviderResult.destination.observedAt,
    },
  };
}

function buildDestinationWeatherById(
  savedDestinations: DestinationNotificationInput[] | undefined,
  destinationSnapshots: WeatherSnapshot[],
  fallbackDestinationWeather: WeatherSnapshot,
): Record<string, WeatherSnapshot> {
  if (!savedDestinations?.length) return {};
  return savedDestinations.reduce<Record<string, WeatherSnapshot>>((acc, destination) => {
    const destinationWeather =
      destinationSnapshots.find((snapshot) => snapshot.locationId === destination.place.id) ??
      relabelWeatherSnapshot(fallbackDestinationWeather, destination.place);
    acc[destination.place.id] = destinationWeather;
    return acc;
  }, {});
}

function buildDestinationNotifications(
  activeWeather: WeatherSnapshot,
  fallbackDestinationWeather: WeatherSnapshot,
  options: {
    originWeather: Pick<WeatherSnapshot, "locationId" | "countryCode">;
    destination?: DemoStateOptions["destination"];
    destinationAlertCondition?: DestinationAlertCondition;
    destinationSnapshots: WeatherSnapshot[];
    destinationCareOn: boolean;
    savedDestinations?: DestinationNotificationInput[];
    fallbackSchedule?: DestinationScheduleInput;
    nowMs: number;
  },
): NotificationRuleEvaluation[] {
  const destinationRule = defaultNotificationRules.find((rule) => rule.type === "destination");
  if (!destinationRule) return [];
  const destinations =
    options.savedDestinations && options.savedDestinations.length > 0
      ? options.savedDestinations
      : [
          {
            place: {
              id: options.destination?.id ?? fallbackDestinationWeather.locationId,
              name: options.destination?.name ?? fallbackDestinationWeather.locationName,
              category: options.destination?.category ?? "beach",
              countryCode: options.destination?.countryCode ?? fallbackDestinationWeather.countryCode,
              timezone: options.destination?.timezone ?? getDefaultTimeZone(options.destination?.countryCode ?? fallbackDestinationWeather.countryCode),
            },
            careEnabled: options.destinationCareOn,
            alertCondition:
              options.destinationAlertCondition ?? destinationWeatherAlertConditionFallback(),
            schedulePreference: options.fallbackSchedule,
            travelEstimate: options.fallbackSchedule,
          },
        ];

  return destinations.map((destination) => {
    const destinationWeather =
      options.destinationSnapshots.find((snapshot) => snapshot.locationId === destination.place.id) ??
      relabelWeatherSnapshot(fallbackDestinationWeather, destination.place);
    const timing = getDestinationNotificationTiming(destination, destinationWeather, options.originWeather, options.nowMs);
    const weatherAtDeparture = timing
      ? getWeatherAtDeparture(destinationWeather, timing.departureAt, destination.place.timezone)
      : undefined;
    const [notification] = evaluateNotificationRules(activeWeather, {
      rules: [{ ...destinationRule, id: `${destinationRule.id}:${destination.place.id}` }],
      destinationAlertCondition: destination.alertCondition,
      destinationCareOn: destination.careEnabled,
      destinationCategory: destination.place.category,
      destinationWeather: weatherAtDeparture ?? destinationWeather,
    });
    return {
      ...notification,
      title: `${destination.place.name} 알림`,
      pushTitle: `${destination.place.name} 가는 길, 미리 살펴봐요`,
      active: Boolean(timing && notification.active),
      reason: timing && notification.active ? `${notification.reason} · ${destination.travelEstimate?.message ?? "이동시간 근거 확인 필요"}${destination.travelEstimate?.cacheStatus === "stale" ? " · 이전 조회 결과" : ""}` : "도착 희망시간 기준 예보 확인 대기",
      pushBody: `${notification.pushBody} · ${destination.travelEstimate?.message ?? "이동시간 근거 확인 필요"}${destination.travelEstimate?.cacheStatus === "stale" ? " · 이전 조회 결과" : ""}`,
      scheduledAt: timing && notification.active ? timing.scheduledAt.toISOString() : undefined,
    };
  });
}

type DestinationNotificationTiming = {
  departureAt: Date;
  scheduledAt: Date;
};

function getDestinationNotificationTiming(
  destination: DestinationNotificationInput,
  weather: WeatherSnapshot,
  originWeather: Pick<WeatherSnapshot, "locationId" | "countryCode">,
  nowMs: number,
): DestinationNotificationTiming | null {
  if (weather.locationUnverified || weather.stale || weather.source === "fallback") return null;
  const schedule = destination.schedulePreference;
  const targetArrivalTime = schedule?.targetArrivalTime;
  if (!targetArrivalTime || !isValidTimeText(targetArrivalTime)) return null;

  const estimate = destination.travelEstimate;
  if (isGoogleProvider(estimate?.provider ?? estimate?.travelProvider)) return null;
  if (!estimate || !canScheduleTravelEstimate({ ...estimate, provider: estimate.provider ?? estimate.travelProvider, status: estimate.status ?? estimate.travelStatus }, nowMs)) return null;
  const timing = getDestinationTiming(
    { ...estimate, provider: estimate.provider ?? estimate.travelProvider, status: estimate.status ?? estimate.travelStatus ?? "idle", travelMinutes: estimate.travelMinutes ?? 0, distanceMeters: estimate.distanceMeters ?? 0 },
    { timeBasis: schedule.timeBasis ?? "arrival", targetArrivalTime, transportMode: schedule.transportMode ?? "auto", repeatEnabled: schedule.repeatEnabled ?? false, repeatDays: schedule.repeatDays ?? [] },
    destination.place.timezone, nowMs, originWeather.countryCode, destination.place.countryCode, originWeather.locationId,
  );
  if (!timing) return null;
  const departureAt = new Date(timing.departureAt);
  const scheduledAt = new Date(departureAt.getTime() - destination.alertCondition.leadTimeMinutes * 60000);
  if (scheduledAt.getTime() <= nowMs || !getWeatherAtDeparture(weather, departureAt, destination.place.timezone)) return null;
  return { departureAt, scheduledAt };
}

function getWeatherAtDeparture(weather: WeatherSnapshot, departureAt: Date, timeZone: string): WeatherSnapshot | null {
  const departureMs = departureAt.getTime();
  const closestHour = weather.hourly.reduce<{ hour: WeatherSnapshot["hourly"][number]; distance: number } | null>((closest, hour) => {
    const hourMs = getWeatherHourTimestamp(hour.time, weather.observedAt, timeZone, departureAt);
    if (!Number.isFinite(hourMs)) return closest;
    const candidate = { hour, distance: Math.abs(hourMs - departureMs) };
    return !closest || candidate.distance < closest.distance ? candidate : closest;
  }, null);
  if (!closestHour || closestHour.distance > 2 * 60 * 60_000) return null;
  return {
    ...weather,
    current: {
      ...weather.current,
      rainProbabilityAvailable: closestHour.hour.available?.rainProbability,
      precipitationAvailable: closestHour.hour.available?.precipitation,
      windAvailable: closestHour.hour.available?.wind,
      atmosphere: { conditionAvailable: closestHour.hour.available?.condition !== false && closestHour.hour.condition !== "unknown" },
      rainProbabilityPct: closestHour.hour.rainProbabilityPct,
      precipitationMm: closestHour.hour.precipitationMm,
      windMs: closestHour.hour.windMs,
      condition: closestHour.hour.condition as WeatherSnapshot["current"]["condition"],
    },
    hourly: [closestHour.hour],
  };
}

function getWeatherHourTimestamp(hourTime: string, observedAt: string, timeZone: string, baseDate = parseDateTimeInZone(observedAt, timeZone)): number {
  if (isValidTimeText(hourTime)) {
    const [hourText, minuteText] = hourTime.split(":");
    const observedParts = getZonedDateTimeParts(baseDate, timeZone);
    return createDateAtTimeInZone(observedParts, `${hourText}:${minuteText}`, timeZone).getTime();
  }
  return parseDateTimeInZone(hourTime, timeZone).getTime();
}

function getTravelMinutes(
  mode: DestinationTransportMode | undefined,
  travelEstimate: DestinationNotificationInput["travelEstimate"],
  originCountryCode: PlaceSearchResult["countryCode"] | undefined,
  destinationCountryCode: PlaceSearchResult["countryCode"] | undefined,
  currentOriginPlaceId?: string,
): number | undefined {
  const baseTravelMinutes = travelEstimate?.travelMinutes;
  if (typeof baseTravelMinutes !== "number" || baseTravelMinutes < 0) return undefined;
  return getTravelMinutesForTransport(
    {
      ...travelEstimate,
      originPlaceId: travelEstimate?.originPlaceId,
      travelMinutes: baseTravelMinutes,
      distanceMeters: travelEstimate?.distanceMeters ?? 0,
      provider: travelEstimate?.provider ?? travelEstimate?.travelProvider,
      status: travelEstimate?.status ?? travelEstimate?.travelStatus ?? "fallback",
    },
    mode ?? "auto",
    originCountryCode,
    destinationCountryCode,
    currentOriginPlaceId,
  );
}

function isValidTimeText(value: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(value)) return false;
  const [hourText, minuteText] = value.split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

function destinationWeatherAlertConditionFallback(): DestinationAlertCondition {
  return {
    rainThresholdPct: 50,
    leadTimeMinutes: 60,
    windThresholdMs: 8,
  };
}

function getDefaultTimeZone(countryCode: PlaceSearchResult["countryCode"]): string {
  if (countryCode === "KR") return "Asia/Seoul";
  if (countryCode === "JP") return "Asia/Tokyo";
  return "UTC";
}

const bedtimeReminderHour = 21;
const routineReminderHour = 7;
const routineReminderMinute = 30;
const weatherAlertDeliveryLeadMs = 5_000;

function withScheduledNotificationTimes(
  notifications: NotificationRuleEvaluation[],
  weather: WeatherSnapshot,
  nowMs: number,
  timeZone: string | undefined,
): NotificationRuleEvaluation[] {
  // 이전 버전의 해외 캐시는 시간대가 없으므로 새 예보를 받기 전 예약을 보류한다.
  if (!timeZone) return notifications.map((item) => ({ ...item, active: false, scheduledAt: undefined }));
  const rainEvent = getRainEvent(weather, nowMs, timeZone);
  return notifications.map((input) => {
    const notification = { ...input, scheduleTimeZone: timeZone };
    if (notification.type === "routine") {
      return {
        ...notification,
        scheduledAt: getNextDailyReminderAt(nowMs, timeZone, routineReminderHour, routineReminderMinute).toISOString(),
      };
    }
    if (notification.type === "bedtime") {
      return { ...notification, scheduledAt: getNextDailyReminderAt(nowMs, timeZone, bedtimeReminderHour).toISOString() };
    }
    if ((notification.type === "rain" || notification.type === "umbrella" || notification.type === "shoes") && notification.active) {
      if (!rainEvent) {
        return {
          ...notification,
          active: false,
          scheduledAt: undefined,
          deliveryKey: undefined,
          reason: `강수확률 ${RAIN_NOTIFICATION_THRESHOLD_PCT}% 이상 비 시작 예보 대기`,
        };
      }
      const leadMinutes = notification.type === "rain" ? 60 : notification.type === "umbrella" ? 45 : 10;
      const desiredAt = rainEvent.timestamp - leadMinutes * 60_000;
      const scheduledAt = Math.max(nowMs + weatherAlertDeliveryLeadMs, desiredAt);
      return {
        ...notification,
        scheduledAt: new Date(scheduledAt).toISOString(),
        deliveryKey: `${notification.id}:${encodeURIComponent(weather.locationId)}:${rainEvent.key}`,
      };
    }
    if (notification.type === "heatwave" && notification.active) {
      const eventDate = notification.forecastEventDate;
      if (!eventDate || !/^\d{4}-\d{2}-\d{2}$/u.test(eventDate)) return { ...notification, active: false, scheduledAt: undefined };
      const [year, month, day] = eventDate.split("-").map(Number);
      const morningAt = createDateAtTimeInZone({ year, month, day }, "07:30", timeZone).getTime();
      const expiresAt = createDateAtTimeInZone({ year, month, day }, "18:00", timeZone).getTime();
      if (expiresAt <= nowMs) return { ...notification, active: false, scheduledAt: undefined };
      return { ...notification, scheduledAt: new Date(Math.max(nowMs + weatherAlertDeliveryLeadMs, morningAt)).toISOString() };
    }
    if (notification.type === "heavy-rain" && notification.active) {
      return { ...notification, scheduledAt: new Date(nowMs + weatherAlertDeliveryLeadMs).toISOString() };
    }
    return notification;
  });
}

function getNextDailyReminderAt(nowMs: number, timeZone: string, hour: number, minute = 0): Date {
  const reminderTime = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  const nowParts = getZonedDateTimeParts(new Date(nowMs), timeZone);
  const todayAt = createDateAtTimeInZone(nowParts, reminderTime, timeZone);
  if (todayAt.getTime() > nowMs) return todayAt;
  return createDateAtTimeInZone(addZonedCalendarDays(nowParts, 1), reminderTime, timeZone);
}

function getRainEvent(weather: WeatherSnapshot, nowMs: number, timeZone: string): { timestamp: number; key: string } | null {
  const isHail = (condition: string) => condition === "hail" || condition === "storm-hail";
  // Current hail has no future hourly onset to wait for. Keep it inside the
  // short native lead window so the safety message can surface immediately.
  if (isHail(weather.current.condition)) {
    return { timestamp: nowMs, key: `hail-current:${weather.observedAt}` };
  }
  const forecastHours = weather.hourly
    .map((hour) => ({
      timestamp: getWeatherHourTimestamp(hour.time, weather.observedAt, timeZone),
      key: hour.time,
      rainProbabilityPct: hour.rainProbabilityPct,
      condition: hour.condition,
    }))
    .filter((item) => Number.isFinite(item.timestamp))
    .sort((left, right) => left.timestamp - right.timestamp);
  return forecastHours.find((item, index) => {
    const previous = forecastHours[index - 1];
    return (
      item.timestamp >= nowMs &&
      (isHail(item.condition)
        ? !previous || !isHail(previous.condition)
        : item.rainProbabilityPct >= RAIN_NOTIFICATION_THRESHOLD_PCT &&
          (!previous || previous.rainProbabilityPct < RAIN_NOTIFICATION_THRESHOLD_PCT))
    );
  }) ?? null;
}

function getDestinationWeatherSnapshot(
  fallbackDestinationWeather: WeatherSnapshot,
  destinationSnapshots: WeatherSnapshot[],
  destination?: DemoStateOptions["destination"],
  destinationWeatherById: Record<string, WeatherSnapshot> = {},
): WeatherSnapshot {
  if (!destination) return fallbackDestinationWeather;
  return (
    destinationWeatherById[destination.id] ??
    destinationSnapshots.find((snapshot) => snapshot.locationId === destination.id) ??
    relabelWeatherSnapshot(fallbackDestinationWeather, destination)
  );
}

function relabelWeatherSnapshot(
  snapshot: WeatherSnapshot,
  place: Pick<PlaceSearchResult, "id" | "name" | "countryCode">,
): WeatherSnapshot {
  return {
    ...snapshot,
    locationUnverified: snapshot.locationUnverified || snapshot.locationId !== place.id,
    locationId: place.id,
    locationName: place.name,
    countryCode: place.countryCode,
    current: { ...snapshot.current },
    hourly: snapshot.hourly.map((hour) => ({ ...hour })),
    daily: snapshot.daily?.map((day) => ({ ...day })),
  };
}

export async function buildDemoState(
  useDestinationWeather: boolean,
  weatherProviderMode: WeatherProviderMode = "ready",
  options: DemoStateOptions = {},
) {
  const weatherProviderResult = await runtimeWeatherProvider.getSnapshots(weatherProviderMode);
  return buildDemoStateFromWeatherResult(weatherProviderResult, useDestinationWeather, options);
}
