import { isGoogleProvider } from "../utils/googleMapsContent";
import { toggleAlertGroup, type AlertPreferenceGroup } from "./alertPreferenceGroups";
import { homeRouteRequestKey, finishHomeRouteRequest } from "../utils/homeUpdateState";
import { createSavedOutfitSnapshot, getSavedOutfitPhotoUris, getUnusedOutfitPhotoUris, isCurrentOutfitSaved, type SavedOutfitSnapshot } from "../utils/savedOutfit";
import { toStoredWardrobePhotoUri } from "../utils/wardrobePhotoUri";
import { readPendingAccountDeletion, writePendingAccountDeletion } from "../providers/accountDeletionState";
import { buildTodayOutfit } from "../utils/todayOutfit";
import { makeOutfitReference, referenceForOutfitJourney, resolveOutfitJourney, resolveOutfitOrigin, type OutfitPurposeChoice, type OutfitReference, type OutfitVisitPurpose } from "../utils/tripOutfit";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createNotificationSync } from "../providers/notificationSync";
import { AppState, Platform } from "../localization/react-native";
import type { PlaceSearchResult, WardrobeItem } from "@weatheron/shared";
import { getWeatherObservationTime, getPlaceSearchQueryAlias, presetWardrobe, recommendOutfit, recommendUmbrella, type UserPreferenceProfile } from "@weatheron/shared";
import { buildDemoStateFromWeatherResult } from "../data/demoState";
import { isLaunchHiddenRoute, isP0Route, type AppRouteId, type P0RouteId } from "../navigation/routes";
import {
  initialDeviceLocationState,
  requestDeviceWeatherLocation,
  syncDeviceWeatherLocationPermission,
  type DeviceLocationState,
} from "../providers/deviceLocation";
import { getFallbackSnapshots, getKmaAlertPresentation, runtimeWeatherProvider } from "../providers/weatherProvider";
import type { WeatherProviderMode, WeatherProviderResult } from "../providers/weatherProvider";
import {
  defaultSeoulWeatherLocation,
  seongsuWeatherLocation,
  type KmaWeatherLocationPreset,
  type WeatherLocationPreset,
} from "../providers/weatherLocations";
import { getDeviceSearchLocale, runtimePlaceSearchClient } from "../providers/placeSearchClient";
import { sortPlaceSearchResults } from "../utils/placeSearchRanking";
import { runtimeTravelEstimateClient } from "../providers/travelEstimateClient";
import {
  createWeatheronWidgetLocationSnapshot,
  createWeatheronWidgetStoreSnapshot,
  getWeatheronDestinationDeepLink,
  saveWeatheronWidgetSnapshot,
  saveWeatheronWidgetLocations,
  type WeatheronWidgetLocationSnapshot,
} from "../providers/widgetSnapshot";
import { createWidgetLocations } from "../providers/widgetLocations";
import {
  AccountAuthError,
  acceptAccountTerms,
  clearLocalAccountSession,
  deleteAccountSession,
  restoreAccountSession,
  getAccountAuthDisplayMessage,
  isAccountAuthCancellation,
  signInWithAppleAccount,
  signInWithOAuthAccount,
  signOutAccountSession,
  subscribeToAppleCredentialRevocation,
  type AccountProvider,
  type AccountProfile,
} from "../providers/accountAuth";
import { consumePersistedWardrobePhotoApproval, removePersistedWardrobePhotos } from "../providers/wardrobePhoto";
import {
  addLocalNotificationReceivedListener,
  addLocalNotificationResponseListener,
  checkLocalNotificationPermission,
  requestLocalNotificationPermission,
  scheduleLocalNotificationTest,
  syncLocalWeatherNotifications,
} from "../providers/localNotifications";
import { formatRouteClock, getTravelMinutesForTransport, canScheduleTravelEstimate, getLeavingNowRouteKey, isLeavingNowRouteResult, type LeavingNowRouteState } from "../utils/travelEstimate";
import {
  getDepartureLiveActivityActivationDelay,
  syncAutomaticDepartureLiveActivity,
  type DepartureLiveActivityInput,
} from "../providers/departureLiveActivity";
import {
  departureRouteRequiresConfirmation,
  getDepartureGuidanceSymbol,
  getDepartureRouteGuidance,
  getDepartureWeatherGuidanceKind,
  getDepartureWeatherGuidanceLabel,
} from "../providers/departureLiveActivity.shared";
import { normalizePlaceSearchResultCategory } from "../utils/destination-visual-resolver";
import { getZonedDateTimeParts } from "../utils/zonedDateTime";
import {
  defaultAlertPreferences,
  defaultDestinationAlertCondition,
  defaultNotificationDeliveryStatus,
} from "./appStateTypes";
import type {
  AccountGateResultState,
  AccountAuthStatus,
  AccountGateReturnRouteId,
  AccountGateState,
  AccountPendingAction,
  AdConsentMode,
  AgeBand,
  AlertPreferenceKey,
  AlertPreferences,
  AlertSettingsFocus,
  AlertSettingsRouteState,
  DestinationAddReturnRouteId,
  DestinationAlertCondition,
  DestinationLabel,
  DestinationRepeatDay,
  DestinationSchedulePreference,
  DestinationTransportMode,
  DestinationTravelEstimate,
  DistanceUnit,
  FitPreference,
  GateReason,
  NotificationDeliveryStatus,
  NotificationHistoryItem,
  PermissionGateReason,
  PermissionGateResultState,
  PermissionGateState,
  PermissionReturnRouteId,
  PlaceSearchStatus,
  PolicyDocumentType,
  SavedDestination,
  SmartCareScenario,
  StyleGender,
  TemperatureUnit,
  ThemeMode,
  UnitPreferenceSource,
  WeatherLocationMode,
} from "./appStateTypes";
import {
  addNotificationHistoryItem,
  createAccountGateResult,
  createAccountGateState,
  createDefaultTravelEstimate,
  createDestinationTravelEstimate,
  createNotificationHistoryId,
  createPermissionGateResult,
  createPermissionGateSkipResult,
  createPermissionGateState,
  createWeatherLocationFromPlace,
  compareRepeatDays,
  getAccountResultReturnRoute,
  getActiveWeatherLocation,
  getAlertSettingsFocusFromRoute,
  getDestinationTiming,
  getDestinationLeavingNowTiming,
  getBackRoute,
  getDefaultDestinationPlace,
  getDefaultDestinationSchedulePreference,
  getLocalNotificationResultLabel,
  getNotificationDestinationPlaceId,
  getNotificationHistoryTitle,
  getNotificationOpenResultLabel,
  getP0RouteFromNotificationPayload,
  getPlaceSearchOrigin,
  getRouteArrivalTimeIso,
  getTestNotificationBody,
  getTestNotificationTitle,
  getTodayRepeatDay,
  isValidTimeText,
  shouldScheduleLocalNotification,
} from "./appStateHelpers";
import {
  createClearedAccountState,
  normalizePersistedWeatherProviderResult,
  readPersistedAppState,
  readPersistedNotificationState,
  readPersistedWeatherProviderResult,
  saveNotificationState,
  savePersistedAppState,
  type PersistedAppState,
  type OnboardingProgress,
  savePersistedWeatherProviderResult,
  shouldKeepPersistedWeatherResult,
} from "./persistedAppState";
import {
  resolveDepartureActivityHomeDestination,
  resolveDepartureActivityIntentDestinationId,
  resolveDepartureActivityReconcileValue,
} from "./departureActivityIntent";
import { formatDisplayTime, getLocalePolicy, subscribeLocalePolicy, translateText } from "../localization/localization";
import { canSaveDestination } from "./destinationLimit";

// 화면들이 이 모듈에서 타입을 임포트하던 기존 경로를 유지하기 위해 재노출한다.
export type {
  AccountGateResultState,
  AccountAuthStatus,
  AccountGateReturnRouteId,
  AccountGateState,
  AccountPendingAction,
  AdConsentMode,
  AgeBand,
  AlertPreferenceKey,
  AlertPreferences,
  AlertSettingsFocus,
  AlertSettingsRouteState,
  DestinationAddReturnRouteId,
  DestinationAlertCondition,
  DestinationLabel,
  DestinationRepeatDay,
  DestinationSchedulePreference,
  DestinationTransportMode,
  DestinationTravelEstimate,
  DistanceUnit,
  FitPreference,
  GateReason,
  NotificationDeliveryStatus,
  NotificationHistoryItem,
  PermissionGateReason,
  PermissionGateResultState,
  PermissionGateState,
  PermissionReturnRouteId,
  PlaceSearchStatus,
  PolicyDocumentType,
  SavedDestination,
  SmartCareScenario,
  StyleGender,
  TemperatureUnit,
  ThemeMode,
  UnitPreferenceSource,
  WeatherLocationMode,
};

const OVERLAY_RETURN_ROUTE_IDS = ["H2", "H4", "H3", "C2", "C3"] as const;
type OverlayReturnRouteId = (typeof OVERLAY_RETURN_ROUTE_IDS)[number];
function isOverlayReturnRouteId(value: AppRouteId): value is OverlayReturnRouteId {
  return (OVERLAY_RETURN_ROUTE_IDS as readonly string[]).includes(value);
}

export function useWeatherOnAppState() {
  const localePolicy = useSyncExternalStore(subscribeLocalePolicy, getLocalePolicy, getLocalePolicy);
  const [route, setRoute] = useState<AppRouteId>("O1");
  const [appStateHydrated, setAppStateHydrated] = useState(false);
  const [storageLoadError, setStorageLoadError] = useState(false);
  const [storageRetryTick, setStorageRetryTick] = useState(0);
  const persistedStateRef = useRef<PersistedAppState | null>(null);
  const photoSaveInFlightRef = useRef<Promise<void> | null>(null);
  const outfitSaveInFlightRef = useRef<Promise<void> | null>(null);
  const [leavingNowRoutes, setLeavingNowRoutes] = useState<Record<string, LeavingNowRouteState>>({});
  const [nowMinuteTick, setNowMinuteTick] = useState(() => Date.now());
  const [useDestinationWeather, setUseDestinationWeather] = useState(false);
  const [umbrellaReviewed, setUmbrellaReviewed] = useState(false);
  // 오버레이 화면(H4/H3/C2/C3)은 코디 메인(C1)·코디 상세(C4) 등 여러 진입점에서 열릴 수 있어,
  // 뒤로가기가 항상 고정된 화면으로 가면 실제 진입 경로와 다른 곳으로 튄다. 진입 시점의
  // 실제 이전 화면을 오버레이별로 하나의 맵에 기억해두고 뒤로가기에서 그대로 되돌린다.
  const [overlayReturnRoutes, setOverlayReturnRoutes] = useState<Record<OverlayReturnRouteId, P0RouteId>>({
    H2: "H1",
    H4: "H1",
    H3: "H1",
    C2: "C1",
    C3: "C1",
  });
  const [smartCareEnabled, setSmartCareEnabled] = useState(true);
  const [weatherProviderMode, setWeatherProviderMode] = useState<WeatherProviderMode>("ready");
  const [weatherLocationMode, setWeatherLocationMode] = useState<WeatherLocationMode>("auto");
  const [deviceLocationState, setDeviceLocationState] = useState<DeviceLocationState>(initialDeviceLocationState);
  const [deviceWeatherLocation, setDeviceWeatherLocation] = useState<KmaWeatherLocationPreset | null>(null);
  const [manualWeatherLocation, setManualWeatherLocation] = useState<WeatherLocationPreset>(defaultSeoulWeatherLocation);
  const [savedDestinations, setSavedDestinations] = useState<SavedDestination[]>([]);
  const savedDestinationsRef = useRef<SavedDestination[]>([]);
  const [departureActivityIntentDestinationId, setDepartureActivityIntentDestinationId] = useState<string | null>(null);
  // Selection is editor/preview state. Keep the Home counterpart pinned to a
  // separately committed id until a user explicitly saves or toggles a trip.
  const [committedDepartureDestinationId, setCommittedDepartureDestinationId] = useState<string | null>(null);
  const [departureActivityReplacementDestinationId, setDepartureActivityReplacementDestinationId] = useState<string | null>(null);
  const departureActivitySyncRevisionRef = useRef(0);
  const [recentlyRemovedDestination, setRecentlyRemovedDestination] = useState<SavedDestination | null>(null);
  const [destinationLimitNotice, setDestinationLimitNotice] = useState(false);
  const [previewDestinationCareEnabled, setPreviewDestinationCareEnabled] = useState(true);
  const [previewDestinationAlertCondition, setPreviewDestinationAlertCondition] = useState<DestinationAlertCondition>(defaultDestinationAlertCondition);
  const [selectedDestinationPlace, setSelectedDestinationPlace] = useState<PlaceSearchResult>(getDefaultDestinationPlace());
  const [previewDestinationSchedulePreference, setPreviewDestinationSchedulePreferenceState] = useState<DestinationSchedulePreference>(() =>
    getDefaultDestinationSchedulePreference(getDefaultDestinationPlace()),
  );
  // Keep event-time state current even when several taps arrive before React renders.
  const previewDestinationSchedulePreferenceRef = useRef(previewDestinationSchedulePreference);
  const setPreviewDestinationSchedulePreference = useCallback((next: DestinationSchedulePreference) => {
    previewDestinationSchedulePreferenceRef.current = next;
    setPreviewDestinationSchedulePreferenceState(next);
  }, []);
  const [previewDestinationTravelEstimate, setPreviewDestinationTravelEstimate] = useState<DestinationTravelEstimate>(() =>
    createDefaultTravelEstimate(seongsuWeatherLocation, getDefaultDestinationPlace()),
  );
  const [homeRouteRequests, setHomeRouteRequests] = useState<Record<string, number>>({});
  const homeRouteRevisionRef = useRef(0);
  const [homeWeatherCompletionRevision, setHomeWeatherCompletionRevision] = useState(0);
  const [pendingWeatherLocations, setPendingWeatherLocations] = useState<string[]>([]);
  const [destinationTravelEstimateRequestStatus, setDestinationTravelEstimateRequestStatus] = useState<"idle" | "loading" | "error">("idle");
  const [destinationSelectionReady, setDestinationSelectionReady] = useState(false);
  const [placeSearchQuery, setPlaceSearchQuery] = useState("");
  const [placeSearchResults, setPlaceSearchResults] = useState<PlaceSearchResult[]>([]);
  const [isPlaceSearchLoading, setIsPlaceSearchLoading] = useState(false);
  const [placeSearchStatus, setPlaceSearchStatus] = useState<PlaceSearchStatus>("idle");
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>([]);
  const [notificationHistory, setNotificationHistory] = useState<NotificationHistoryItem[]>([]);
  const [alertPreferences, setAlertPreferences] = useState<AlertPreferences>(defaultAlertPreferences);
  const [notificationDeliveryStatus, setNotificationDeliveryStatus] = useState<NotificationDeliveryStatus>(defaultNotificationDeliveryStatus);
  const [alertSettingsRouteState, setAlertSettingsRouteState] = useState<AlertSettingsRouteState | null>(null);
  const [selectedPolicyDocument, setSelectedPolicyDocument] = useState<PolicyDocumentType>("privacy");
  const [policyHubReturnRoute, setPolicyHubReturnRoute] = useState<"M1" | "A4">("M1");
  const [policyDocumentReturnRoute, setPolicyDocumentReturnRoute] = useState<"R1" | "A3">("R1");
  const [adConsentMode, setAdConsentMode] = useState<AdConsentMode>("pending");
  const [temperatureUnit, setTemperatureUnit] = useState<TemperatureUnit>(() => localePolicy.temperatureUnit);
  const [distanceUnit, setDistanceUnit] = useState<DistanceUnit>(() => localePolicy.distanceUnit);
  const [temperatureUnitSource, setTemperatureUnitSource] = useState<UnitPreferenceSource>("device");
  const [distanceUnitSource, setDistanceUnitSource] = useState<UnitPreferenceSource>("device");
  const [themeMode, setThemeMode] = useState<ThemeMode>("system");
  const [reducedTransparency, setReducedTransparency] = useState(false);
  const [dynamicColorEnabled, setDynamicColorEnabled] = useState(false);
  const [styleProfileSaved, setStyleProfileSaved] = useState(false);
  const [styleGender, setStyleGender] = useState<StyleGender>("all");
  const [ageBand, setAgeBand] = useState<AgeBand>("20-30");
  const [fitPreference, setFitPreference] = useState<FitPreference>("standard");
  const [selectedStyles, setSelectedStyles] = useState<string[]>(["미니멀", "캐주얼"]);
  const [smartCareScenario, setSmartCareScenario] = useState<SmartCareScenario>("outing");
  const [wardrobeOwnedItemIds, setWardrobeOwnedItemIds] = useState<string[]>([]);
  const [photoWardrobeItems, setPhotoWardrobeItems] = useState<WardrobeItem[]>([]);
  const [selectedWardrobeItemId, setSelectedWardrobeItemId] = useState<string>(presetWardrobe[0]?.id ?? "");
  const [recentlyRemovedWardrobeItemId, setRecentlyRemovedWardrobeItemId] = useState<string | null>(null);
  const [onboardingCompleted, setOnboardingCompleted] = useState(false);
  const [onboardingProgress, setOnboardingProgress] = useState<OnboardingProgress>({ route: "O1", locationHandled: false, notificationHandled: false, destinationSelected: false });
  const [styleProfileReturnRoute, setStyleProfileReturnRoute] = useState<P0RouteId | null>(null);
  const [destinationAddReturnRoute, setDestinationAddReturnRoute] = useState<DestinationAddReturnRouteId>("G1");
  const [accountLinked, setAccountLinked] = useState(false);
  const [accountProfile, setAccountProfile] = useState<AccountProfile | null>(null);
  const [accountAuthStatus, setAccountAuthStatus] = useState<AccountAuthStatus>("restoring");
  const [accountAuthMessage, setAccountAuthMessage] = useState<string | null>(null);
  // Gate navigation can be cancelled without discarding an authenticated session.
  const accountActionRevisionRef = useRef(0);
  const accountSessionRevisionRef = useRef(0);
  const accountActionInFlightRef = useRef(false);
  const accountSessionReadyRef = useRef(false);
  const accountDataClearingRef = useRef(false);
  const accountDeletionCompletedRef = useRef(false);
  const accountCleanupPendingRef = useRef(false);
  useEffect(() => () => {
    accountSessionRevisionRef.current += 1;
    accountActionRevisionRef.current += 1;
  }, []);
  const [termsRequiredAccepted, setTermsRequiredAccepted] = useState(false);
  const [locationReady, setLocationReady] = useState(false);
  const [permissionReady, setPermissionReady] = useState(false);
  const [savedOutfitSnapshot, setSavedOutfitSnapshot] = useState<SavedOutfitSnapshot | null>(null);
  // These are transient, per-session recommendation aids, not location history or proof of what is worn.
  const [outfitPurposeChoice, setOutfitPurposeChoice] = useState<OutfitPurposeChoice | null>(null);
  const priorOutfitReferenceRef = useRef<{ scope: string; reference: OutfitReference } | null>(null);
  const visitedHotelRef = useRef<{ id: string; seenAt: number } | undefined>(undefined);
  const [outfitHomeChoice, setOutfitHomeChoice] = useState<{ id: string; pickedAt: number } | null>(null);
  const [outfitSavePending, setOutfitSavePending] = useState(false);
  const [outfitSaveMessage, setOutfitSaveMessage] = useState<string | null>(null);
  const [gate, setGate] = useState<AccountGateState | null>(null);
  const [accountGateResult, setAccountGateResult] = useState<AccountGateResultState | null>(null);
  const [permissionGate, setPermissionGate] = useState<PermissionGateState | null>(null);
  const [permissionGateResult, setPermissionGateResult] = useState<PermissionGateResultState | null>(null);
  const [weatherRefreshTick, setWeatherRefreshTick] = useState(0);
  const weatherRefreshAttemptAtRef = useRef(0);
  const manualWeatherRefreshTickRef = useRef<number | null>(null);
  const foregroundWeatherRefreshAtRef = useRef(0);
  const weatherRequestInFlightRef = useRef(false);
  const weatherRequestSequenceRef = useRef(0);
  const [weatherProviderResult, setWeatherProviderResult] = useState(() => getFallbackSnapshots("stale"));
  const [isWeatherLoading, setIsWeatherLoading] = useState(true);
  const localNotificationSync = useMemo(() => createNotificationSync(syncLocalWeatherNotifications), []);
  const placeSearchRequestSeqRef = useRef(0);
  const recentlyRemovedDestinationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deviceLocationRequestInFlightRef = useRef<number | null>(null);
  const deviceLocationRequestSequenceRef = useRef(0);
  const locationIntentRevisionRef = useRef(0);
  const locationMountedRef = useRef(false);
  const weatherLocationModeRef = useRef(weatherLocationMode);
  const previousRouteRef = useRef<AppRouteId | null>(null);
  const widgetSnapshotContentKeyRef = useRef("");
  const androidWidgetSelectionKeyRef = useRef("");
  const widgetLocationsKeyRef = useRef("");
  const appLifecycleStateRef = useRef(AppState.currentState);
  const weatherLoadedFromNetworkRef = useRef(false);
  const locallyRestoredAccountLinkedRef = useRef(false);
  const persistedWeatherProviderResultRef = useRef<WeatherProviderResult | null>(null);
  const currentWeatherSnapshotRef = useRef<WeatherProviderResult["current"] | null>(null);
  const selectedDestinationPlaceIdRef = useRef(selectedDestinationPlace.id);
  const previousWeatherRequestRef = useRef<{
    currentLocationId: string;
    mode: WeatherProviderMode;
    refreshTick: number;
  } | null>(null);
  const updateSavedDestinations = useCallback((update: (current: SavedDestination[]) => SavedDestination[]) => {
    const next = update(savedDestinationsRef.current);
    savedDestinationsRef.current = next;
    setSavedDestinations(next);
    return next;
  }, []);
  const savedDestinationWeatherKey = savedDestinations
    .map((destination) => `${destination.place.id}:${destination.place.coordinate.latitude}:${destination.place.coordinate.longitude}`)
    .join("|");
  const savedDestinationWeatherLocations = useMemo(
    () => savedDestinations.map((destination) => createWeatherLocationFromPlace(destination.place)),
    [savedDestinationWeatherKey],
  );
  useEffect(() => {
    selectedDestinationPlaceIdRef.current = selectedDestinationPlace.id;
  }, [selectedDestinationPlace.id]);
  const fallbackDestinationWeatherLocation = useMemo(
    () => (savedDestinationWeatherLocations.length ? undefined : createWeatherLocationFromPlace(selectedDestinationPlace)),
    [savedDestinationWeatherLocations.length, savedDestinationWeatherLocations.length ? null : selectedDestinationPlace],
  );
  const selectedSavedDestination = useMemo(
    () => savedDestinations.find((destination) => destination.place.id === selectedDestinationPlace.id),
    [savedDestinations, selectedDestinationPlace.id],
  );
  const placeSearchOrigin = getPlaceSearchOrigin(
    weatherLocationMode,
    manualWeatherLocation,
    deviceLocationState.location,
    deviceWeatherLocation,
  );
  const destinationSaved = Boolean(selectedSavedDestination);
  const destinationCareEnabled = selectedSavedDestination?.careEnabled ?? previewDestinationCareEnabled;
  const selectedDestinationAlertCondition = selectedSavedDestination?.alertCondition ?? previewDestinationAlertCondition;
  const selectedDestinationSchedulePreference = selectedSavedDestination?.schedulePreference ?? previewDestinationSchedulePreference;
  const storedDestinationTravelEstimate = selectedSavedDestination?.travelEstimate ?? previewDestinationTravelEstimate;
  const selectedDestinationTravelEstimate = !placeSearchOrigin
    ? { ...storedDestinationTravelEstimate, status: "idle" as const }
    : (destinationTravelEstimateRequestStatus === "idle" || (storedDestinationTravelEstimate.status === "ready"
      && canScheduleTravelEstimate(storedDestinationTravelEstimate, Date.now())
      && getDestinationTiming(storedDestinationTravelEstimate, selectedDestinationSchedulePreference, selectedDestinationPlace.timezone, nowMinuteTick, placeSearchOrigin.countryCode, selectedDestinationPlace.countryCode, placeSearchOrigin.locationId)))
      ? storedDestinationTravelEstimate
      : { ...storedDestinationTravelEstimate, status: destinationTravelEstimateRequestStatus };
  const activeWeatherLocation = getActiveWeatherLocation(weatherLocationMode, manualWeatherLocation, deviceWeatherLocation);
  const activeKmaAlertLocationId = (weatherLocationMode === "manual" || deviceWeatherLocation) && activeWeatherLocation.countryCode === "KR"
    ? activeWeatherLocation.locationId
    : undefined;
  const kmaAlertPresentation = useMemo(() => getKmaAlertPresentation(
    weatherProviderResult,
    activeKmaAlertLocationId ? { locationId: activeKmaAlertLocationId, countryCode: "KR" } : null,
    weatherProviderMode === "ready" ? "checking" : "unavailable",
  ), [weatherProviderResult, activeKmaAlertLocationId, weatherProviderMode]);
  const selectedDestinationTravelMinutes = getTravelMinutesForTransport(
    selectedDestinationTravelEstimate,
    selectedDestinationSchedulePreference.transportMode,
    activeWeatherLocation.countryCode,
    selectedDestinationPlace.countryCode,
    placeSearchOrigin?.locationId,
  );
  const selectedDestinationTiming = placeSearchOrigin ? getDestinationTiming(
    selectedDestinationTravelEstimate, selectedDestinationSchedulePreference, selectedDestinationPlace.timezone, nowMinuteTick,
    activeWeatherLocation.countryCode, selectedDestinationPlace.countryCode, placeSearchOrigin.locationId,
  ) : undefined;
  const routeRequests = [...savedDestinations.map(destination => ({ place: destination.place, schedule: destination.schedulePreference })),
    ...(!destinationSaved ? [{ place: selectedDestinationPlace, schedule: selectedDestinationSchedulePreference }] : [])];
  const destinationLeavingNow = useMemo(() => {
    // A response can be newer than the last minute tick; use one clock for every display.
    const nowMs = Date.now();
    return Object.fromEntries(routeRequests.map(({ place, schedule }) => {
      const estimate = savedDestinations.find(item => item.place.id === place.id)?.travelEstimate ?? storedDestinationTravelEstimate;
      return [place.id, placeSearchOrigin ? getDestinationLeavingNowTiming(estimate, schedule, place.timezone, nowMs,
        placeSearchOrigin.countryCode, place.countryCode, placeSearchOrigin.locationId,
        leavingNowRoutes[getLeavingNowRouteKey(placeSearchOrigin, place, schedule.transportMode)]) : undefined];
    }));
  }, [savedDestinations, selectedDestinationPlace, selectedDestinationSchedulePreference, storedDestinationTravelEstimate, placeSearchOrigin, nowMinuteTick, leavingNowRoutes]);
  const selectedDestinationBufferMinutes = selectedDestinationTiming ? selectedDestinationTiming.bufferSeconds / 60 : undefined;
  const userPreferenceProfile = useMemo<UserPreferenceProfile>(
    () => ({
      gender: styleGender === "men" ? "male" : styleGender === "women" ? "female" : "any",
      ageBand,
      styleTags: selectedStyles,
      fit: fitPreference,
      routine: smartCareScenario === "outing" ? "free" : smartCareScenario === "commute" ? "commute" : "travel",
      alertMode: "auto-care",
    }),
    [ageBand, fitPreference, selectedStyles, smartCareScenario, styleGender],
  );
  const canReadAccountData = accountSessionReadyRef.current && accountLinked && accountAuthStatus !== "restoring" && accountAuthStatus !== "signing-out" && !accountDeletionCompletedRef.current && !accountCleanupPendingRef.current;
  const wardrobe = useMemo(
    () => [...(canReadAccountData ? photoWardrobeItems : []), ...presetWardrobe].map((item) => ({ ...item, owned: wardrobeOwnedItemIds.includes(item.id) })),
    [canReadAccountData, photoWardrobeItems, wardrobeOwnedItemIds],
  );
  const recommendationWardrobe = useMemo(
    () => wardrobe.filter((item) => item.source === "preset" || item.owned),
    [wardrobe],
  );
  const widgetStoreSnapshot = useMemo(() => {
    const currentWeather = weatherProviderResult.current;
    const current = createWeatheronWidgetLocationSnapshot(
      currentWeather,
      recommendOutfit(currentWeather, userPreferenceProfile, recommendationWardrobe),
      recommendUmbrella(currentWeather),
      {
        coordinate: activeWeatherLocation.coordinate,
        timeZone: activeWeatherLocation.timezone,
      },
    );
    const destinations = savedDestinations.reduce<WeatheronWidgetLocationSnapshot[]>((items, destination) => {
      const weather = weatherProviderResult.destinationSnapshots.find((snapshot) => snapshot.locationId === destination.place.id);
      if (!weather || weather.source === "fallback" || (Platform.OS === "android" && weather.locationUnverified)) return items;
      const travelMinutes = placeSearchOrigin
        ? getTravelMinutesForTransport(
            destination.travelEstimate,
            destination.schedulePreference.transportMode,
            placeSearchOrigin.countryCode,
            destination.place.countryCode,
            placeSearchOrigin.locationId,
          )
        : undefined;
      const timing = placeSearchOrigin ? getDestinationTiming(destination.travelEstimate, destination.schedulePreference, destination.place.timezone, nowMinuteTick, placeSearchOrigin.countryCode, destination.place.countryCode, placeSearchOrigin.locationId) : undefined;
      const departureTime = timing ? formatRouteClock(timing.departureAt, destination.place.timezone) : undefined;
      const arrivalTime = timing ? formatRouteClock(timing.arrivalAt, destination.place.timezone) : undefined;
      const routeStale = !canScheduleTravelEstimate(destination.travelEstimate, Date.now());
      items.push(createWeatheronWidgetLocationSnapshot(
        weather,
        recommendOutfit(weather, userPreferenceProfile, recommendationWardrobe),
        recommendUmbrella(weather),
        {
          id: destination.place.id,
          kind: "destination",
          coordinate: destination.place.coordinate,
          timeZone: destination.place.timezone,
          // The widget snapshot is written to the shared app group.
          ...(placeSearchOrigin?.countryCode === "KR" && destination.place.countryCode === "KR"
            && !isGoogleProvider(destination.travelEstimate.provider) ? {
            departureTime,
            arrivalTime,
            departureAt: timing?.departureAt,
            arrivalAt: timing?.arrivalAt,
            durationSeconds: timing?.durationSeconds,
            bufferSeconds: timing?.bufferSeconds,
            routeMessage: translateText(destination.travelEstimate.cacheStatus === "stale" || Date.parse(destination.travelEstimate.expiresAt ?? "") <= nowMinuteTick ? `이전 조회 결과 · ${destination.travelEstimate.message}` : destination.travelEstimate.message, localePolicy.language),
            routeUpdatedAt: destination.travelEstimate.updatedAt,
            routeExpiresAt: routeStale ? undefined : destination.travelEstimate.expiresAt,
            routeStale,
            routeRequiresConfirmation: departureRouteRequiresConfirmation(destination.travelEstimate),
            nowArrivalAt: destinationLeavingNow[destination.place.id]?.nowArrivalAt,
            nowArrivalDescription: translateText(destinationLeavingNow[destination.place.id]?.nowArrivalDescription ?? "", localePolicy.language) || undefined,
            nowArrivalReferenceDescription: translateText(destinationLeavingNow[destination.place.id]?.nowArrivalReferenceDescription ?? "", localePolicy.language) || undefined,
            nowRouteUpdatedAt: destinationLeavingNow[destination.place.id]?.nowRouteUpdatedAt,
            nowRouteExpiresAt: destinationLeavingNow[destination.place.id]?.nowRouteExpiresAt,
            travelMinutes,
          } : {}),
          transportMode: destination.schedulePreference.transportMode,
          deepLink: getWeatheronDestinationDeepLink(destination.place.id),
        },
      ));
      return items;
    }, []);
    const snapshot = createWeatheronWidgetStoreSnapshot(
      current,
      destinations,
      destinations.some((destination) => destination.id === selectedDestinationPlace.id) ? selectedDestinationPlace.id : undefined,
      { ...localePolicy, temperatureUnit, distanceUnit },
    );
    // Android follows the saved selection even if that location has no weather yet.
    // A missing response must not silently switch the widget to the origin.
    if (Platform.OS === "android" && selectedSavedDestination) {
      snapshot.selectedDestinationId = selectedSavedDestination.place.id;
      snapshot.selectedDestinationName = selectedSavedDestination.place.name;
    }
    return snapshot;
  }, [
    activeWeatherLocation.countryCode,
    activeWeatherLocation.coordinate.latitude,
    activeWeatherLocation.coordinate.longitude,
    activeWeatherLocation.locationId,
    activeWeatherLocation.timezone,
    nowMinuteTick,
    savedDestinations,
    destinationLeavingNow,
    selectedDestinationPlace.id,
    selectedSavedDestination,
    userPreferenceProfile,
    recommendationWardrobe,
    weatherProviderResult.current,
    weatherProviderResult.destinationSnapshots,
    localePolicy.language,
    localePolicy.languageTag,
    localePolicy.uses24HourClock,
    temperatureUnit,
    distanceUnit,
  ]);
  const widgetSnapshotContentKey = useMemo(
    () => JSON.stringify({
      schemaVersion: widgetStoreSnapshot.schemaVersion,
      localization: widgetStoreSnapshot.localization,
      selectedDestinationId: widgetStoreSnapshot.selectedDestinationId,
      selectedDestinationName: widgetStoreSnapshot.selectedDestinationName,
      current: widgetStoreSnapshot.current,
      destinations: widgetStoreSnapshot.destinations,
    }),
    [widgetStoreSnapshot],
  );
  const reconcileNotificationPermission = useCallback(async () => {
    const result = await checkLocalNotificationPermission();
    if (result.status === "unavailable") return;
    setPermissionReady(result.granted);
  }, []);

  const invalidateLocationRequest = useCallback(() => {
    locationIntentRevisionRef.current += 1;
    deviceLocationRequestInFlightRef.current = null;
    if (locationMountedRef.current) {
      setDeviceLocationState((current) => current.status === "requesting" ? initialDeviceLocationState : current);
    }
  }, []);

  // Record user intent before React renders, including auto -> manual -> auto.
  const recordLocationIntent = useCallback((mode: WeatherLocationMode) => {
    invalidateLocationRequest();
    weatherLocationModeRef.current = mode;
    setWeatherLocationMode(mode);
  }, [invalidateLocationRequest]);

  useEffect(() => {
    locationMountedRef.current = true;
    return () => {
      locationMountedRef.current = false;
      invalidateLocationRequest();
    };
  }, [invalidateLocationRequest]);

  const resolveLocationRequest = useCallback(async (request: () => Promise<DeviceLocationState>) => {
    if (!locationMountedRef.current) return null;
    const revision = locationIntentRevisionRef.current;
    const requestId = ++deviceLocationRequestSequenceRef.current;
    deviceLocationRequestInFlightRef.current = requestId;
    const isCurrent = () => locationMountedRef.current
      && revision === locationIntentRevisionRef.current
      && deviceLocationRequestInFlightRef.current === requestId;
    try {
      let result: DeviceLocationState;
      try {
        result = await request();
      } catch {
        result = { status: "error", message: "현재 위치 확인 실패 · 다시 시도해 주세요" };
      }
      if (!isCurrent()) return null;
      setDeviceLocationState(result);
      if (result.status === "granted" && result.location) {
        setLocationReady(true);
        setDeviceWeatherLocation(result.location);
      } else if (result.status === "denied") {
        setLocationReady(false);
        setDeviceWeatherLocation(null);
        if (weatherLocationModeRef.current === "auto") {
          weatherLocationModeRef.current = "manual";
          setWeatherLocationMode("manual");
          setUseDestinationWeather(false);
        }
      }
      // Transient GPS/network failures retain auto intent for foreground recovery.
      setWeatherRefreshTick((value) => value + 1);
      return result;
    } finally {
      // An older completion must never release a newer request's busy ownership.
      if (deviceLocationRequestInFlightRef.current === requestId) {
        deviceLocationRequestInFlightRef.current = null;
      }
    }
  }, []);

  const reconcileDeviceLocationPermission = useCallback(async () => {
    // Do not race a user-triggered permission dialog on foreground transitions.
    if (deviceLocationRequestInFlightRef.current) return null;
    return resolveLocationRequest(syncDeviceWeatherLocationPermission);
  }, [resolveLocationRequest]);

  useEffect(() => {
    let active = true;
    Promise.all([
      readPersistedWeatherProviderResult(),
      readPersistedAppState(),
      readPersistedNotificationState(),
    ])
      .then(([persistedWeatherResult, persistedState, persistedNotificationState]) => {
        if (!active) return;
        if (persistedState && !persistedState.accountLinked) persistedState = createClearedAccountState(persistedState, false);
        if (persistedWeatherResult) {
          persistedWeatherProviderResultRef.current = persistedWeatherResult;
          setWeatherProviderResult(persistedWeatherResult);
        }
        if (!persistedState) {
          setReadNotificationIds(persistedNotificationState.readNotificationIds);
          setNotificationHistory(persistedNotificationState.notificationHistory);
          setRoute("O1");
          return;
        }
        setOnboardingCompleted(persistedState.onboardingCompleted);
        setOnboardingProgress(persistedState.onboardingProgress);
        setDestinationSelectionReady(persistedState.onboardingProgress.destinationSelected);
        setSmartCareEnabled(persistedState.smartCareEnabled);
        locallyRestoredAccountLinkedRef.current = persistedState.accountLinked;
        setAccountLinked(persistedState.accountLinked);
        setTermsRequiredAccepted(persistedState.termsRequiredAccepted);
        setLocationReady(persistedState.locationReady);
        setPermissionReady(persistedState.permissionReady);
        setSavedOutfitSnapshot(persistedState.accountLinked ? persistedState.savedOutfitSnapshot : null);
        setStyleProfileSaved(persistedState.styleProfileSaved);
        setStyleGender(persistedState.styleGender);
        setAgeBand(persistedState.ageBand);
        setFitPreference(persistedState.fitPreference);
        setSelectedStyles(persistedState.selectedStyles);
        setSmartCareScenario(persistedState.smartCareScenario);
        setWardrobeOwnedItemIds(persistedState.wardrobeOwnedItemIds);
        setPhotoWardrobeItems(persistedState.accountLinked ? persistedState.photoWardrobeItems : []);
        setSelectedWardrobeItemId(persistedState.selectedWardrobeItemId);
        savedDestinationsRef.current = persistedState.savedDestinations;
        setSavedDestinations(persistedState.savedDestinations);
        setSelectedDestinationPlace(persistedState.selectedDestinationPlace);
        const restoredDepartureDestinationId = resolveDepartureActivityIntentDestinationId(
          persistedState.savedDestinations,
          persistedState.departureActivityIntentDestinationId,
          persistedState.selectedDestinationPlace.id,
        );
        setDepartureActivityIntentDestinationId(restoredDepartureDestinationId);
        setCommittedDepartureDestinationId(restoredDepartureDestinationId);
        setPreviewDestinationCareEnabled(persistedState.previewDestinationCareEnabled);
        setPreviewDestinationAlertCondition(persistedState.previewDestinationAlertCondition);
        setPreviewDestinationSchedulePreference(persistedState.previewDestinationSchedulePreference);
        setPreviewDestinationTravelEstimate(persistedState.previewDestinationTravelEstimate);
        recordLocationIntent(persistedState.weatherLocationMode);
        setTemperatureUnit(persistedState.temperatureUnit);
        setDistanceUnit(persistedState.distanceUnit);
        setTemperatureUnitSource(persistedState.temperatureUnitSource);
        setDistanceUnitSource(persistedState.distanceUnitSource);
        setThemeMode(persistedState.themeMode);
        setReducedTransparency(persistedState.reducedTransparency);
        setDynamicColorEnabled(persistedState.dynamicColorEnabled);
        setAdConsentMode(persistedState.adConsentMode);
        setReadNotificationIds(persistedState.readNotificationIds);
        setNotificationHistory(persistedState.notificationHistory);
        setAlertPreferences(persistedState.alertPreferences);
        if (persistedState.locationReady) setDeviceLocationState({ status: "idle", message: "현재 위치 재확인 필요" });
        setManualWeatherLocation(persistedState.manualWeatherLocation);
        setRoute(persistedState.onboardingCompleted ? "H1" : persistedState.onboardingProgress.route);
      })
      .then(() => {
        if (!active) return;
        setStorageLoadError(false);
        setAppStateHydrated(true);
      })
      .catch(() => {
        if (active) setStorageLoadError(true);
      });

    return () => {
      active = false;
    };
  }, [storageRetryTick]);

  useEffect(() => {
    if (!appStateHydrated) return;
    if (temperatureUnitSource === "device") setTemperatureUnit(localePolicy.temperatureUnit);
    if (distanceUnitSource === "device") setDistanceUnit(localePolicy.distanceUnit);
  }, [appStateHydrated, distanceUnitSource, localePolicy.distanceUnit, localePolicy.temperatureUnit, temperatureUnitSource]);

  useEffect(() => {
    if (!appStateHydrated) return;
    let active = true;
    const revision = accountActionRevisionRef.current;
    const sessionRevision = accountSessionRevisionRef.current;
    const isCurrent = () => active && sessionRevision === accountSessionRevisionRef.current;
    void restoreAccountSession(isCurrent).then((restoredAccount) => {
      if (!isCurrent() || revision !== accountActionRevisionRef.current) return;
      if (restoredAccount.status === "cleanup-required") {
        accountCleanupPendingRef.current = true;
        accountDeletionCompletedRef.current = restoredAccount.serverDeleted;
        accountSessionReadyRef.current = false;
        setAccountAuthStatus("error");
        setAccountAuthMessage(restoredAccount.serverDeleted
          ? "계정은 삭제됐지만 기기 저장 정보를 정리하지 못했어요. 다시 시도해 주세요."
          : "탈퇴 결과를 확인하지 못했어요. 연결 상태를 확인한 뒤 다시 시도해 주세요.");
        setRoute("A4");
        return;
      }
      if (restoredAccount.status === "authenticated") {
        accountSessionReadyRef.current = true;
        setAccountLinked(true);
        setAccountProfile(restoredAccount.account);
        setTermsRequiredAccepted(restoredAccount.account.termsAccepted);
        setAccountAuthStatus("ready");
        setAccountAuthMessage(null);
        return;
      }
      if (restoredAccount.status === "offline" && locallyRestoredAccountLinkedRef.current) {
        accountSessionReadyRef.current = true;
        setAccountProfile(null);
        setAccountAuthStatus("offline");
        setAccountAuthMessage("오프라인 상태예요. 연결되면 계정을 다시 확인해요.");
        return;
      }
      accountSessionReadyRef.current = false;
      accountSessionRevisionRef.current += 1;
      setAccountLinked(false);
      setAccountProfile(null);
      setTermsRequiredAccepted(false);
      // Account-only content is never exposed to a signed-out session. Keep
      // guest destinations, preset ownership and preferences unchanged.
      setSavedOutfitSnapshot(null);
      setPhotoWardrobeItems([]);
      setWardrobeOwnedItemIds(current => current.filter(id => presetWardrobe.some(item => item.id === id)));
      setAccountAuthStatus("idle");
      setAccountAuthMessage(null);
    }).catch(() => {
      if (!isCurrent() || revision !== accountActionRevisionRef.current) return;
      accountCleanupPendingRef.current = true;
      accountSessionReadyRef.current = false;
      setAccountAuthStatus("error");
      setAccountAuthMessage("계정 정리 상태를 확인하지 못했어요. 다시 시도해 주세요.");
      setRoute("A4");
    });
    return () => {
      active = false;
    };
  }, [appStateHydrated]);

  const outfitOrigin = useMemo(() => resolveOutfitOrigin(weatherLocationMode, deviceLocationState, savedDestinations, nowMinuteTick), [weatherLocationMode, deviceLocationState, savedDestinations, nowMinuteTick]);
  useEffect(() => {
    if (smartCareScenario !== "travel" || weatherLocationMode !== "auto") visitedHotelRef.current = undefined;
    else if (outfitOrigin?.kind === "hotel" && outfitOrigin.placeId) visitedHotelRef.current = { id: outfitOrigin.placeId, seenAt: nowMinuteTick };
  }, [smartCareScenario, weatherLocationMode, outfitOrigin, nowMinuteTick]);

  const outfitTrip = useMemo(() => {
    // An editor search/selection is not a trip choice. Prefer an explicit saved
    // destination-weather selection, otherwise the committed care plan only.
    const explicitWeatherChoice = useDestinationWeather && Boolean(selectedSavedDestination);
    const committed = smartCareEnabled ? savedDestinations.find(item => item.place.id === committedDepartureDestinationId && item.careEnabled) : undefined;
    const directHomeChoice = outfitHomeChoice && nowMinuteTick >= outfitHomeChoice.pickedAt - 60_000 && nowMinuteTick - outfitHomeChoice.pickedAt <= 6 * 3_600_000
      ? savedDestinations.find(item => item.place.id === outfitHomeChoice.id) : undefined;
    const destination = explicitWeatherChoice ? selectedSavedDestination : committed ?? directHomeChoice;
    if (!destination) return undefined;
    const schedule = destination.schedulePreference;
    const targetAt = getRouteArrivalTimeIso(schedule.targetArrivalTime, destination.place.timezone, nowMinuteTick, schedule.repeatEnabled, schedule.repeatDays) ?? undefined;
    const timing = placeSearchOrigin && canScheduleTravelEstimate(destination.travelEstimate, nowMinuteTick)
      ? getDestinationTiming(destination.travelEstimate, schedule, destination.place.timezone, nowMinuteTick, placeSearchOrigin.countryCode, destination.place.countryCode, placeSearchOrigin.locationId)
      : undefined;
    const explicitTripChoice = Boolean(outfitHomeChoice?.id === destination.place.id && nowMinuteTick - outfitHomeChoice.pickedAt >= -60_000 && nowMinuteTick - outfitHomeChoice.pickedAt <= 60 * 60_000);
    const journey = resolveOutfitJourney({ destination, explicitWeatherChoice, explicitTripChoice, targetAt, departureAt: timing?.departureAt, arrivalAt: timing?.arrivalAt,
      now: nowMinuteTick, origin: outfitOrigin, scenario: smartCareScenario, previouslyVisitedHotelId: visitedHotelRef.current && nowMinuteTick - visitedHotelRef.current.seenAt <= 24 * 3_600_000 ? visitedHotelRef.current.id : undefined, choice: outfitPurposeChoice });
    return journey;
  }, [useDestinationWeather, selectedSavedDestination, smartCareEnabled, savedDestinations, committedDepartureDestinationId, nowMinuteTick, placeSearchOrigin, outfitOrigin, smartCareScenario, outfitPurposeChoice, outfitHomeChoice]);
  const outfitReferenceScope = JSON.stringify([userPreferenceProfile, canReadAccountData, accountLinked]);
  useEffect(() => { priorOutfitReferenceRef.current = null; }, [outfitReferenceScope]);
  const outfitTripOptions = useMemo(() => {
    const reference = priorOutfitReferenceRef.current?.scope === outfitReferenceScope ? priorOutfitReferenceRef.current.reference : null;
    const referenceItems = referenceForOutfitJourney(outfitTrip, reference, canReadAccountData ? savedOutfitSnapshot : null, outfitOrigin?.timezone, nowMinuteTick);
    return { journey: outfitTrip, referenceItems };
  }, [outfitTrip, outfitReferenceScope, canReadAccountData, savedOutfitSnapshot, outfitOrigin?.timezone, nowMinuteTick]);
  const chooseOutfitVisitPurpose = useCallback((purpose: OutfitVisitPurpose | null) => {
    if (!outfitTrip?.canChoosePurpose) return;
    if (purpose !== null && !["commute", "school", "travel", "outdoor", "formal", "daily"].includes(purpose)) return;
    setOutfitPurposeChoice(purpose ? { key: outfitTrip.key, purpose } : null);
  }, [outfitTrip]);

  const state = useMemo(
    () => {
      const hasSavedDestination = savedDestinations.length > 0;
      const base = buildDemoStateFromWeatherResult({ ...weatherProviderResult, ...kmaAlertPresentation }, useDestinationWeather, {
        hasDestination: hasSavedDestination,
        destinationCareEnabled: hasSavedDestination ? destinationCareEnabled : false,
        wardrobe: recommendationWardrobe,
        preferenceProfile: userPreferenceProfile,
        destination: hasSavedDestination
          ? {
              id: selectedDestinationPlace.id,
              name: selectedDestinationPlace.name,
              category: selectedDestinationPlace.category,
              countryCode: selectedDestinationPlace.countryCode,
              timezone: selectedDestinationPlace.timezone,
            }
          : undefined,
        destinationAlertCondition: selectedDestinationAlertCondition,
        destinationSchedule: {
          ...selectedDestinationTravelEstimate,
          ...selectedDestinationSchedulePreference,
          status: selectedDestinationTiming ? selectedDestinationTravelEstimate.status : "idle",
          bufferMinutes: selectedDestinationBufferMinutes,
          // 공통 계산에 초 단위 원본과 조회 근거를 함께 전달함.
          travelMinutes: selectedDestinationTravelEstimate.travelMinutes,
          distanceMeters: selectedDestinationTravelEstimate.distanceMeters,
          originPlaceId: selectedDestinationTravelEstimate.originPlaceId,
          travelProvider: selectedDestinationTravelEstimate.provider,
          travelStatus: selectedDestinationTravelEstimate.status,
        },
        leavingNow: destinationLeavingNow[selectedDestinationPlace.id],
        savedDestinations,
        notificationNow: Date.now(),
      });
      return Platform.OS === "ios" || Platform.OS === "android" ? { ...base, ...buildTodayOutfit(base.weather, userPreferenceProfile, recommendationWardrobe, nowMinuteTick,
        !useDestinationWeather || base.weather.locationId === outfitTripOptions.journey?.destinationId ? outfitTripOptions : undefined) } : base;
    },
    [
      destinationCareEnabled,
      destinationLeavingNow,
      savedDestinations,
      selectedDestinationAlertCondition,
      selectedDestinationBufferMinutes,
      selectedDestinationPlace,
      selectedDestinationSchedulePreference,
      selectedDestinationTravelEstimate,
      selectedDestinationTravelMinutes,
      selectedDestinationTiming?.departureAt,
      useDestinationWeather,
      userPreferenceProfile,
      recommendationWardrobe,
      weatherProviderResult,
      kmaAlertPresentation,
      nowMinuteTick,
      outfitTripOptions,
    ],
  );

  // A selected destination can be an in-progress preview. The Home card is
  // also the in-app representation of the automatic Live Activity, so every
  // value it renders must follow the explicit committed Activity owner, not
  // the destination currently open in the editor.
  const homeDepartureDestination = useMemo(() => {
    return resolveDepartureActivityHomeDestination(
      smartCareEnabled,
      committedDepartureDestinationId,
      savedDestinations,
    );
  }, [committedDepartureDestinationId, savedDestinations, smartCareEnabled]);

  useEffect(() => {
    if (!["H1", "C1", "C4"].includes(route) || !outfitOrigin || !state.outfitContext?.reliable || !state.outfitContext.currentAvailable
      || (outfitTrip && outfitTrip.stage !== "prepare")) return;
    if (outfitOrigin.kind !== "home" && !(outfitOrigin.kind === "hotel" && smartCareScenario === "travel")) return;
    const reference = makeOutfitReference(state.outfit, outfitOrigin.timezone, nowMinuteTick);
    if (reference) priorOutfitReferenceRef.current = { scope: outfitReferenceScope, reference };
  }, [outfitOrigin, state.outfit, state.outfitContext, outfitTrip, smartCareScenario, nowMinuteTick, outfitReferenceScope, route]);

  const homeState = useMemo(() => {
    const activeDestination = homeDepartureDestination;
    if (!activeDestination || activeDestination.place.id === selectedDestinationPlace.id) return state;
    const travelEstimate = !placeSearchOrigin
      ? { ...activeDestination.travelEstimate, status: "idle" as const }
      : activeDestination.travelEstimate;
    const travelMinutes = getTravelMinutesForTransport(
      travelEstimate,
      activeDestination.schedulePreference.transportMode,
      activeWeatherLocation.countryCode,
      activeDestination.place.countryCode,
      placeSearchOrigin?.locationId,
    );
    const timing = placeSearchOrigin ? getDestinationTiming(travelEstimate, activeDestination.schedulePreference, activeDestination.place.timezone, nowMinuteTick, activeWeatherLocation.countryCode, activeDestination.place.countryCode, placeSearchOrigin.locationId) : undefined;
    const bufferMinutes = timing ? timing.bufferSeconds / 60 : undefined;
    const base = buildDemoStateFromWeatherResult({ ...weatherProviderResult, ...kmaAlertPresentation }, useDestinationWeather, {
      hasDestination: true,
      destinationCareEnabled: true,
      wardrobe: recommendationWardrobe,
      preferenceProfile: userPreferenceProfile,
      destination: {
        id: activeDestination.place.id,
        name: activeDestination.place.name,
        category: activeDestination.place.category,
        countryCode: activeDestination.place.countryCode,
        timezone: activeDestination.place.timezone,
      },
      destinationAlertCondition: activeDestination.alertCondition,
      destinationSchedule: {
        ...travelEstimate,
        ...activeDestination.schedulePreference,
        status: timing ? travelEstimate.status : "idle",
        bufferMinutes,
        travelMinutes: travelEstimate.travelMinutes,
        distanceMeters: travelEstimate.distanceMeters,
        originPlaceId: travelEstimate.originPlaceId,
        travelProvider: travelEstimate.provider,
        travelStatus: travelEstimate.status,
      },
      leavingNow: destinationLeavingNow[activeDestination.place.id],
      savedDestinations,
      notificationNow: Date.now(),
    });
    // Home's committed destination card stays independent of the editor.
    // The outfit preview, however, must open the exact same outfit and weather
    // evidence on C1/C4 even when a different saved destination is in preview.
    return Platform.OS === "ios" || Platform.OS === "android"
      ? { ...base, outfit: state.outfit, outfitContext: state.outfitContext }
      : base;
  }, [
    activeWeatherLocation.countryCode,
    kmaAlertPresentation,
    homeDepartureDestination,
    destinationLeavingNow,
    nowMinuteTick,
    placeSearchOrigin,
    recommendationWardrobe,
    savedDestinations,
    selectedDestinationPlace.id,
    smartCareEnabled,
    state,
    useDestinationWeather,
    userPreferenceProfile,
    weatherProviderResult,
  ]);

  useEffect(() => {
    const intervalId = setInterval(() => setNowMinuteTick(Date.now()), 60 * 1000);
    return () => clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (!appStateHydrated || AppState.currentState !== "active") return;
    const now = Date.now();
    const nextExpiry = Math.min(...Object.values(destinationLeavingNow).map(value => Date.parse(value?.nowRouteExpiresAt ?? "")).filter(value => value > now));
    if (!Number.isFinite(nextExpiry)) return;
    const timer = setTimeout(() => setNowMinuteTick(Date.now()), nextExpiry - now + 1);
    return () => clearTimeout(timer);
  }, [appStateHydrated, destinationLeavingNow]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      const previousState = appLifecycleStateRef.current;
      appLifecycleStateRef.current = nextState;
      if ((previousState === "background" || previousState === "inactive") && nextState === "active") {
        // Retry delivery/reload even if the weather response has not changed.
        widgetSnapshotContentKeyRef.current = "";
        widgetLocationsKeyRef.current = "";
        localNotificationSync.retry();
        // Foreground recovery is deliberately softer than an explicit refresh:
        // avoid re-requesting every saved destination when the app bounces
        // through inactive/active or a request is already underway.
        const now = Date.now();
        routeAttemptsRef.current.clear();
        setNowMinuteTick(now);
        if (!weatherRequestInFlightRef.current && now - foregroundWeatherRefreshAtRef.current >= 5 * 60_000) {
          foregroundWeatherRefreshAtRef.current = now;
          setWeatherRefreshTick((value) => value + 1);
        }
      }
    });
    return () => subscription.remove();
  }, [localNotificationSync]);

  useEffect(() => {
    if (!appStateHydrated || Platform.OS !== "ios") return;
    const locations = createWidgetLocations(activeWeatherLocation.locationName, savedDestinations);
    const key = JSON.stringify(locations);
    if (widgetLocationsKeyRef.current === key) return;
    if (saveWeatheronWidgetLocations(locations)) widgetLocationsKeyRef.current = key;
  }, [appStateHydrated, activeWeatherLocation.locationName, savedDestinations, weatherRefreshTick, nowMinuteTick]);

  useEffect(() => {
    if (!appStateHydrated || (Platform.OS !== "ios" && Platform.OS !== "android")) return;
    if (weatherProviderResult.current.locationId !== activeWeatherLocation.locationId) return;
    if (Platform.OS === "android") {
      let delivery = widgetStoreSnapshot;
      let deliveryKey = widgetSnapshotContentKey;
      const selectedId = widgetStoreSnapshot.selectedDestinationId;
      const displayedId = selectedId ?? activeWeatherLocation.locationId;
      const selectionKey = JSON.stringify([selectedId ? "destination" : "current", displayedId, widgetStoreSnapshot.selectedDestinationName]);
      const pending = weatherProviderResult.pendingLocationIds;
      const displayedPending = isWeatherLoading && (!pending || pending.includes(displayedId));
      if (displayedPending) {
        // Keep an already published selection during refresh, but never leave
        // the previous destination on the launcher when the selection changes.
        if (androidWidgetSelectionKeyRef.current === selectionKey) return;
        deliveryKey = `pending:${selectionKey}`;
        delivery = selectedId
          ? { ...widgetStoreSnapshot, destinations: widgetStoreSnapshot.destinations.filter(item => item.id !== selectedId) }
          : { ...widgetStoreSnapshot, current: { ...widgetStoreSnapshot.current,
              temperatureAvailable: false, feelsLikeAvailable: false,
              rainProbabilityAvailable: false, conditionAvailable: false,
              humidityAvailable: false, windAvailable: false, hourly: [], preparationUnavailable: true,
              weatherValidInstant: undefined, weatherStale: true,
            } };
      }
      if (widgetSnapshotContentKeyRef.current === deliveryKey) return;
      if (saveWeatheronWidgetSnapshot(delivery)) {
        widgetSnapshotContentKeyRef.current = deliveryKey;
        androidWidgetSelectionKeyRef.current = selectionKey;
      }
      return;
    }
    if (weatherProviderResult.current.source === "fallback") return;
    if (widgetSnapshotContentKeyRef.current === widgetSnapshotContentKey) return;
    if (saveWeatheronWidgetSnapshot(widgetStoreSnapshot)) {
      widgetSnapshotContentKeyRef.current = widgetSnapshotContentKey;
    }
  }, [appStateHydrated, isWeatherLoading, widgetSnapshotContentKey, widgetStoreSnapshot, weatherRefreshTick, nowMinuteTick, weatherProviderResult.current, weatherProviderResult.pendingLocationIds, activeWeatherLocation.locationId]);

  useEffect(() => {
    if (!appStateHydrated) return;
    weatherRefreshAttemptAtRef.current = Date.now();
    const requestSequence = ++weatherRequestSequenceRef.current;
    weatherRequestInFlightRef.current = true;
    let active = true;
    setIsWeatherLoading(true);
    const currentLocation = getActiveWeatherLocation(weatherLocationMode, manualWeatherLocation, deviceWeatherLocation);
    // 홈 저장 목적지 전환은 이미 받은 목적지 스냅샷만 바꿔 보여준다.
    // 선택값을 이 요청의 의존성으로 두면 칩을 누를 때마다 전체 날씨 요청이 다시 발생한다.
    const destinationLocation = savedDestinationWeatherLocations[0] ?? fallbackDestinationWeatherLocation;
    // Do not present an old active alert as current while a new request checks
    // it; this feed does not provide a reliable explicit expiry on every alert.
    setWeatherProviderResult(previous => ({
      ...previous,
      ...getKmaAlertPresentation(
        { ...previous, kmaAlertFeed: undefined },
        currentLocation,
        weatherProviderMode === "ready" ? "checking" : "unavailable",
      ),
    }));
    setPendingWeatherLocations([currentLocation.locationId, ...savedDestinationWeatherLocations.map(item => item.locationId), destinationLocation.locationId]);
    const previousRequest = previousWeatherRequestRef.current;
    const currentSnapshot = previousRequest?.currentLocationId === currentLocation.locationId
      && previousRequest.mode === weatherProviderMode
      && previousRequest.refreshTick === weatherRefreshTick
      && currentWeatherSnapshotRef.current?.locationId === currentLocation.locationId
      ? currentWeatherSnapshotRef.current
      : undefined;
    const applyResult = (result: WeatherProviderResult) => {
      if (active) {
        const persistedWeatherResult = persistedWeatherProviderResultRef.current;
        const nextResult = shouldKeepPersistedWeatherResult(result, persistedWeatherResult)
          ? {
            ...persistedWeatherResult,
            officialSpecialAlert: result.officialSpecialAlert,
            officialSpecialAlerts: result.officialSpecialAlerts,
            kmaAlertFeed: result.kmaAlertFeed,
            japanWeatherAlerts: result.japanWeatherAlerts,
          } : result;
        weatherLoadedFromNetworkRef.current = true;
        currentWeatherSnapshotRef.current = nextResult.current;
        previousWeatherRequestRef.current = {
          currentLocationId: currentLocation.locationId,
          mode: weatherProviderMode,
          refreshTick: weatherRefreshTick,
        };
        setWeatherProviderResult(nextResult);
        setPendingWeatherLocations(result.pendingLocationIds ?? []);
        if (!(result.pendingLocationIds ?? []).includes(currentLocation.locationId)) setHomeWeatherCompletionRevision(requestSequence);
        if ([result.current, ...result.destinationSnapshots].some((snapshot) => snapshot.source !== "fallback")) {
          persistedWeatherProviderResultRef.current = normalizePersistedWeatherProviderResult(result);
          savePersistedWeatherProviderResult(result);
        }
      }
    };
    const persisted = persistedWeatherProviderResultRef.current;
    runtimeWeatherProvider
      .getSnapshots(weatherProviderMode, {
        currentLocation,
        currentSnapshot,
        destinationLocation,
        destinationLocations: savedDestinationWeatherLocations,
        language: localePolicy.language,
        cachedSnapshots: persisted ? [persisted.current, ...persisted.destinationSnapshots] : [],
        // A manual retry always reaches the current-weather endpoint. A
        // foreground recovery relies on the normal freshness cache, while its
        // five-minute throttle above prevents repeated destination fan-out.
        forceRefresh: manualWeatherRefreshTickRef.current === weatherRefreshTick,
        onUpdate: applyResult,
      })
      .then(applyResult)
      .finally(() => {
        if (active && weatherRequestSequenceRef.current === requestSequence) {
          weatherRequestInFlightRef.current = false;
          setIsWeatherLoading(false);
          setPendingWeatherLocations([]);
        }
      });

    return () => {
      active = false;
    };
  }, [appStateHydrated, localePolicy.language, weatherProviderMode, weatherRefreshTick, weatherLocationMode, deviceWeatherLocation, manualWeatherLocation, savedDestinationWeatherLocations, fallbackDestinationWeatherLocation]);

  useEffect(() => {
    if (!appStateHydrated || AppState.currentState !== "active" || isWeatherLoading) return;
    const snapshot = currentWeatherSnapshotRef.current;
    if (!snapshot) return;
    const age = nowMinuteTick - getWeatherObservationTime(snapshot);
    const expired = snapshot.stale || !Number.isFinite(age) || age < 0 || age >= 15 * 60_000;
    if (expired && nowMinuteTick - weatherRefreshAttemptAtRef.current >= 15 * 60_000) {
      setWeatherRefreshTick((value) => value + 1);
    }
  }, [appStateHydrated, isWeatherLoading, nowMinuteTick]);

  // 다음 출발/도착 목표의 ISO 값은 목표 시각을 지난 시점(보통 하루 한 번)에만 바뀐다.
  // nowMinuteTick을 이 계산에만 쓰고, 아래 요청 effect는 계산된 문자열에만 의존시켜야
  // 분마다 바뀌는 nowMinuteTick 때문에 경로 재요청이 매분 발생하지 않는다.
  const destinationTargetTimeIso = useMemo(
    () =>
      getRouteArrivalTimeIso(
        selectedDestinationSchedulePreference.targetArrivalTime,
        selectedDestinationPlace.timezone,
        nowMinuteTick,
        selectedDestinationSchedulePreference.repeatEnabled,
        selectedDestinationSchedulePreference.repeatDays,
      ),
    [
      selectedDestinationSchedulePreference.repeatDays,
      selectedDestinationSchedulePreference.repeatEnabled,
      selectedDestinationSchedulePreference.targetArrivalTime,
      selectedDestinationPlace.timezone,
      nowMinuteTick,
    ],
  );
  const selectedDestinationDepartureAt = selectedDestinationTiming?.departureAt;

  // Keep Home's schedule props in the same destination context as homeState.
  // Without this, a preview could render one trip's card with another trip's
  // arrival/departure time even though the native Activity owner was retained.
  const homeDestinationSchedulePreference = homeDepartureDestination?.schedulePreference ?? selectedDestinationSchedulePreference;
  const homeDestinationPlace = homeDepartureDestination?.place ?? selectedDestinationPlace;
  const homeDestinationEstimate = homeDepartureDestination?.travelEstimate ?? selectedDestinationTravelEstimate;
  // Track exact request points only in memory, never in saved trip data.
  const scheduledRoutePointKeys = useRef(new WeakMap<DestinationTravelEstimate, string>());
  const homeLeavingNowKey = placeSearchOrigin && destinationLeavingNow[homeDestinationPlace.id]
    ? getLeavingNowRouteKey(placeSearchOrigin, homeDestinationPlace, homeDestinationSchedulePreference.transportMode)
    : undefined;
  const homeDestinationTargetAt = useMemo(() => {
    if (!homeDepartureDestination || homeDepartureDestination.place.id === selectedDestinationPlace.id) return destinationTargetTimeIso ?? undefined;
    return getRouteArrivalTimeIso(
      homeDepartureDestination.schedulePreference.targetArrivalTime,
      homeDepartureDestination.place.timezone,
      nowMinuteTick,
      homeDepartureDestination.schedulePreference.repeatEnabled,
      homeDepartureDestination.schedulePreference.repeatDays,
    ) ?? undefined;
  }, [destinationTargetTimeIso, homeDepartureDestination, nowMinuteTick, selectedDestinationPlace.id]);
  const homeDestinationDepartureAt = useMemo(() => {
    if (!homeDepartureDestination || homeDepartureDestination.place.id === selectedDestinationPlace.id) return selectedDestinationDepartureAt;
    if (!homeDestinationTargetAt) return undefined;
    if (!placeSearchOrigin) return undefined;
    return getDestinationTiming(homeDepartureDestination.travelEstimate, homeDepartureDestination.schedulePreference, homeDepartureDestination.place.timezone, nowMinuteTick, activeWeatherLocation.countryCode, homeDepartureDestination.place.countryCode, placeSearchOrigin.locationId)?.departureAt;
  }, [
    activeWeatherLocation.countryCode,
    homeDepartureDestination,
    homeDestinationTargetAt,
    nowMinuteTick,
    placeSearchOrigin,
    selectedDestinationDepartureAt,
    selectedDestinationPlace.id,
  ]);

  const routeRequestKey = JSON.stringify({ origin: placeSearchOrigin, routes: routeRequests, leavingNow: routeRequests.map(({ place }) => Boolean(destinationLeavingNow[place.id])) });
  const routeAttemptsRef = useRef(new Map<string, number>());
  useEffect(() => {
    if (!appStateHydrated || !placeSearchOrigin || AppState.currentState !== "active") return;
    let active = true;
    const pendingKeys = new Set<string>();
    const uiRevisions = new Map<string, number>();
    const origin = placeSearchOrigin;
    void (async () => {
      for (const { place, schedule } of routeRequests) {
        if (!active) return;
        const targetAt = getRouteArrivalTimeIso(schedule.targetArrivalTime, place.timezone, nowMinuteTick, schedule.repeatEnabled, schedule.repeatDays);
        if (!targetAt) continue;
        const leavingNow = Boolean(destinationLeavingNow[place.id]);
        const nowKey = getLeavingNowRouteKey(origin, place, schedule.transportMode);
        const lastNow = leavingNowRoutes[nowKey]?.result;
        const previousNow = isGoogleProvider(lastNow?.provider) ? undefined : lastNow;
        const key = leavingNow ? `now:${nowKey}` : homeRouteRequestKey(origin, place, schedule, targetAt);
        const updateNow = (value: LeavingNowRouteState) => setLeavingNowRoutes(current => ({
          ...Object.fromEntries(Object.entries(current).filter(([key]) => key !== nowKey).slice(-31)), [nowKey]: value,
        }));
        const stored = savedDestinationsRef.current.find(item => item.place.id === place.id)?.travelEstimate ?? previewDestinationTravelEstimate;
        const previousAttempt = routeAttemptsRef.current.get(key);
        if (previousAttempt && nowMinuteTick < previousAttempt) {
          if (place.id === selectedDestinationPlace.id) setDestinationTravelEstimateRequestStatus("idle");
          continue;
        }
        // Use the same target-aligned departure deadline as notifications and ActivityKit.
        const scheduledTiming = getDestinationTiming(stored, schedule, place.timezone, nowMinuteTick, origin.countryCode, place.countryCode, origin.locationId);
        const departureMs = scheduledTiming ? Date.parse(scheduledTiming.departureAt)
          : Date.parse(targetAt) - (schedule.timeBasis === "arrival" ? (stored.durationSeconds ?? stored.travelMinutes * 60) * 1000 : 0);
        const remainingMs = departureMs - Date.now();
        const nearDeparture = leavingNow || remainingMs > 0 && remainingMs <= 3600000;
        const retryAt = Date.now() + (nearDeparture ? 60000 : 600000);
        routeAttemptsRef.current.set(key, retryAt);
        pendingKeys.add(key);
        const uiRevision = ++homeRouteRevisionRef.current;
        uiRevisions.set(key, uiRevision);
        setHomeRouteRequests(current => ({ ...current, [key]: uiRevision }));
        if (leavingNow) {
          updateNow({ status: "loading", result: previousNow });
          if (place.id === selectedDestinationPlace.id) setDestinationTravelEstimateRequestStatus("idle");
        }
        else if (place.id === selectedDestinationPlace.id) setDestinationTravelEstimateRequestStatus("loading");
        try {
          const result = await runtimeTravelEstimateClient.estimateRoute({
            origin: origin.coordinate, destination: place.coordinate,
            originName: origin.locationName, destinationName: place.name,
            originCountryCode: origin.countryCode, destinationCountryCode: place.countryCode,
            transportMode: schedule.transportMode,
            departureTime: !leavingNow && schedule.timeBasis === "departure" ? targetAt : undefined,
            arrivalTime: !leavingNow && schedule.timeBasis === "arrival" ? targetAt : undefined,
            arrivalBufferSeconds: 0,
          });
          if (!active) return;
          if (leavingNow) {
            const usable = isLeavingNowRouteResult(result, Date.now());
            updateNow({ status: usable && result.cacheStatus !== "stale" && Date.parse(result.expiresAt!) > Date.now() ? "ready" : "error", result: usable ? result : previousNow });
            continue;
          }
          const estimate = createDestinationTravelEstimate(origin.locationId, place.id, result);
          scheduledRoutePointKeys.current.set(estimate, nowKey);
          if (place.id === selectedDestinationPlace.id) setPreviewDestinationTravelEstimate(estimate);
          updateSavedDestinations(current => current.map(destination => destination.place.id === place.id ? { ...destination, travelEstimate: estimate } : destination));
          if (place.id === selectedDestinationPlace.id) setDestinationTravelEstimateRequestStatus("idle");
        } catch (error) {
          if (!active) return;
          if (leavingNow) {
            updateNow({ status: error instanceof TypeError && /offline|network|fetch/i.test(error.message) ? "offline" : "error", result: previousNow });
            continue;
          }
          // Retain a previous result with its original timestamp and visible failure provenance.
          const estimate: DestinationTravelEstimate = stored.status === "ready" && !isGoogleProvider(stored.provider)
            ? { ...stored, cacheStatus: "stale", message: `이전 조회 결과 · 갱신 실패 · ${stored.message.replace(/^이전 조회 결과 · 갱신 실패 · /, "")}` }
            : createDefaultTravelEstimate(origin, place, "error");
          if (place.id === selectedDestinationPlace.id) { setPreviewDestinationTravelEstimate(estimate); setDestinationTravelEstimateRequestStatus("idle"); }
          updateSavedDestinations(current => current.map(destination => destination.place.id === place.id ? { ...destination, travelEstimate: estimate } : destination));
        } finally {
          pendingKeys.delete(key);
          setHomeRouteRequests(current => finishHomeRouteRequest(current, key, uiRevision));
        }
      }
    })();
    return () => {
      active = false;
      for (const key of pendingKeys) routeAttemptsRef.current.delete(key);
      for (const [key, revision] of uiRevisions) setHomeRouteRequests(current => finishHomeRouteRequest(current, key, revision));
    };
  }, [appStateHydrated, routeRequestKey, nowMinuteTick, weatherRefreshTick, updateSavedDestinations]);

  useEffect(() => {
    if (!appStateHydrated) return;
    saveNotificationState({ readNotificationIds, notificationHistory });
  }, [appStateHydrated, notificationHistory, readNotificationIds]);

  const automaticDepartureActivityInput = useMemo<DepartureLiveActivityInput | null | undefined>(() => {
    if (Platform.OS !== "ios" && Platform.OS !== "android") return undefined;
    return resolveDepartureActivityReconcileValue({
      smartCareEnabled,
      intentDestinationId: departureActivityIntentDestinationId,
      savedDestinations,
      buildInput: (destination) => {
        if (isGoogleProvider(destination.travelEstimate.provider)) return null;
        // A route response may be newer than the last minute tick.
        const nowMs = Date.now();
        const targetTimeIso = getRouteArrivalTimeIso(
          destination.schedulePreference.targetArrivalTime,
          destination.place.timezone,
          nowMs,
          destination.schedulePreference.repeatEnabled,
          destination.schedulePreference.repeatDays,
        );
        if (!targetTimeIso || !placeSearchOrigin) return undefined;
        const timing = getDestinationTiming(destination.travelEstimate, destination.schedulePreference, destination.place.timezone, nowMs, activeWeatherLocation.countryCode, destination.place.countryCode, placeSearchOrigin.locationId);
        // A mismatched time/mode/date is not a temporary route TTL expiry.
        if (!timing) return null;
        const departureAt = timing.departureAt;
        if (new Date(departureAt).getTime() <= nowMs) return null;
        const weather = weatherProviderResult.destinationSnapshots.find((snapshot) => snapshot.locationId === destination.place.id);
        const guidanceKind = weather ? getDepartureWeatherGuidanceKind(weather, destination.alertCondition.rainThresholdPct, destination.alertCondition.windThresholdMs) : "unknown";
        const guidance = getDepartureWeatherGuidanceLabel(guidanceKind);
        return {
          destinationId: destination.place.id,
          // An expired route may retain only this exact accepted native trip.
          // The provider must not create/replace or retain a different plan.
          preserveExistingOnly: !weather || !canScheduleTravelEstimate(destination.travelEstimate, nowMs),
          replaceExistingActivity: departureActivityReplacementDestinationId === destination.place.id,
          destinationName: destination.place.name,
          departureAt,
          departureTimeLabel: formatDisplayTime(departureAt, destination.place.timezone),
          guidance: translateText(guidance, localePolicy.language) + " · " + translateText(getDepartureRouteGuidance(destination.travelEstimate), localePolicy.language),
          guidanceKind,
          guidanceSymbol: getDepartureGuidanceSymbol(guidanceKind),
          deepLink: `weatheron://destination?id=${encodeURIComponent(destination.place.id)}`,
        };
      },
    });
  }, [
    activeWeatherLocation.countryCode,
    departureActivityReplacementDestinationId,
    departureActivityIntentDestinationId,
    localePolicy.language,
    nowMinuteTick,
    placeSearchOrigin,
    savedDestinations,
    smartCareEnabled,
    weatherProviderResult.destinationSnapshots,
  ]);

  useEffect(() => {
    if (!appStateHydrated) return;
    void reconcileNotificationPermission();
    void reconcileDeviceLocationPermission();
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void reconcileNotificationPermission();
        void reconcileDeviceLocationPermission();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [
    appStateHydrated,
    reconcileDeviceLocationPermission,
    reconcileNotificationPermission,
  ]);

  useEffect(() => {
    if (!appStateHydrated) return;
    let active = true;
    const syncRevision = ++departureActivitySyncRevisionRef.current;
    let activationTimer: ReturnType<typeof setTimeout> | null = null;
    const syncActivity = async () => {
      if (activationTimer) clearTimeout(activationTimer);
      activationTimer = null;
      // A confirmed trip can temporarily lack an arrival/departure estimate.
      // Preserve an existing Activity until the replacement has valid input.
      if (automaticDepartureActivityInput === undefined) {
        return;
      }
      const status = await syncAutomaticDepartureLiveActivity(automaticDepartureActivityInput);
      if (
        active &&
        departureActivitySyncRevisionRef.current === syncRevision &&
        automaticDepartureActivityInput?.replaceExistingActivity &&
        (status.active || status.scheduled) &&
        status.destinationId === automaticDepartureActivityInput.destinationId &&
        status.departureAt &&
        Math.abs(Date.parse(status.departureAt) - Date.parse(automaticDepartureActivityInput.departureAt)) < 1000
      ) {
        setDepartureActivityReplacementDestinationId((currentDestinationId) => (
          currentDestinationId === automaticDepartureActivityInput.destinationId ? null : currentDestinationId
        ));
      }
      if (!active || status.automaticStartSupported || !automaticDepartureActivityInput) return;
      const delay = getDepartureLiveActivityActivationDelay(automaticDepartureActivityInput.departureAt);
      if (delay !== null && delay > 0) {
        activationTimer = setTimeout(() => void syncActivity(), Math.min(delay + 500, 2_147_483_647));
      }
    };
    void syncActivity();

    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") void syncActivity();
    });
    return () => {
      active = false;
      subscription.remove();
      if (activationTimer) clearTimeout(activationTimer);
    };
  }, [appStateHydrated, automaticDepartureActivityInput]);

  useEffect(() => {
    if (!appStateHydrated) return;
    const notifications = state.notifications
      .filter((item) => shouldScheduleLocalNotification(item, alertPreferences))
      .map((item) => ({ ...item, pushTitle: translateText(item.pushTitle, localePolicy.language), pushBody: translateText(item.pushBody, localePolicy.language) }));
    const syncKey = JSON.stringify({
      permissionReady,
      smartCareEnabled,
      preferences: alertPreferences,
      language: localePolicy.language,
      notifications,
    });
    localNotificationSync.request(syncKey, {
      enabled: permissionReady && smartCareEnabled,
      notifications,
      reducedInterruptions: alertPreferences.quietHours,
      contentRevision: localePolicy.language,
    }, (result) => {
      if (__DEV__) console.info("[WeatherON notification sync]", JSON.stringify(result));
      setNotificationDeliveryStatus(result);
    });
  }, [alertPreferences, appStateHydrated, localePolicy.language, permissionReady, smartCareEnabled, state.notifications, localNotificationSync, nowMinuteTick]);

  useEffect(() => () => localNotificationSync.stop(), [localNotificationSync]);

  useEffect(() => {
    if (!appStateHydrated || onboardingCompleted || !["O1", "O2", "O7", "O4", "O5", "O6"].includes(route)) return;
    setOnboardingProgress((current) => current.route === route ? current : { ...current, route: route as OnboardingProgress["route"] });
  }, [appStateHydrated, onboardingCompleted, route]);

  persistedStateRef.current = {
    onboardingCompleted,
    onboardingProgress: { ...onboardingProgress, destinationSelected: !onboardingCompleted && destinationSelectionReady },
    smartCareEnabled,
    accountLinked,
    termsRequiredAccepted,
    locationReady,
    permissionReady,
    savedOutfitSnapshot,
    styleProfileSaved,
    styleGender,
    ageBand,
    fitPreference,
    selectedStyles,
    smartCareScenario,
    wardrobeOwnedItemIds,
    photoWardrobeItems,
    selectedWardrobeItemId,
    savedDestinations,
    departureActivityIntentDestinationId,
    selectedDestinationPlace,
    previewDestinationCareEnabled,
    previewDestinationAlertCondition,
    previewDestinationSchedulePreference,
    previewDestinationTravelEstimate,
    weatherLocationMode,
    manualWeatherLocation,
    temperatureUnit,
    distanceUnit,
    temperatureUnitSource,
    distanceUnitSource,
    themeMode,
    reducedTransparency,
    dynamicColorEnabled,
    adConsentMode,
    readNotificationIds,
    notificationHistory,
    alertPreferences,
  };

  useEffect(() => {
    if (!appStateHydrated || accountAuthStatus === "restoring" || accountDataClearingRef.current || photoSaveInFlightRef.current || outfitSaveInFlightRef.current) return;
    void savePersistedAppState(persistedStateRef.current!).catch(() => {
      // 기존 트랜잭션은 보존하며, 다음 상태 변경 때 다시 저장한다.
    });
  }, [
    accountLinked,
    accountAuthStatus,
    adConsentMode,
    ageBand,
    alertPreferences,
    appStateHydrated,
    fitPreference,
    locationReady,
    notificationHistory,
    onboardingCompleted,
    onboardingProgress,
    destinationSelectionReady,
    savedOutfitSnapshot,
    outfitSavePending,
    permissionReady,
    previewDestinationAlertCondition,
    previewDestinationCareEnabled,
    previewDestinationSchedulePreference,
    previewDestinationTravelEstimate,
    readNotificationIds,
    reducedTransparency,
    dynamicColorEnabled,
    departureActivityIntentDestinationId,
    savedDestinations,
    selectedDestinationPlace,
    selectedStyles,
    selectedWardrobeItemId,
    smartCareEnabled,
    smartCareScenario,
    styleGender,
    styleProfileSaved,
    temperatureUnit,
    distanceUnit,
    temperatureUnitSource,
    distanceUnitSource,
    termsRequiredAccepted,
    themeMode,
    wardrobeOwnedItemIds,
    photoWardrobeItems,
    weatherLocationMode,
    manualWeatherLocation,
  ]);

  const setWeatherMode = useCallback((mode: WeatherProviderMode) => {
    setWeatherProviderMode(mode);
    setWeatherRefreshTick((value) => value + 1);
  }, []);

  const refreshWeather = useCallback(() => {
    setWeatherProviderMode("ready");
    setWeatherRefreshTick((value) => {
      const next = value + 1;
      manualWeatherRefreshTickRef.current = next;
      return next;
    });
  }, []);

  const setLocationMode = useCallback((mode: WeatherLocationMode) => {
    recordLocationIntent(mode);
    setWeatherProviderMode("ready");
    setUseDestinationWeather(false);
    setWeatherRefreshTick((value) => value + 1);
  }, [recordLocationIntent]);

  const selectWeatherLocation = useCallback((place: PlaceSearchResult) => {
    setManualWeatherLocation(createWeatherLocationFromPlace(place));
    recordLocationIntent("manual");
    setWeatherProviderMode("ready");
    setUseDestinationWeather(false);
    setWeatherRefreshTick((value) => value + 1);
  }, [recordLocationIntent]);

  const applyCurrentLocationWeather = useCallback(async (requestingMessage: string) => {
    if (!locationMountedRef.current) return null;
    recordLocationIntent("auto");
    setWeatherProviderMode("ready");
    setUseDestinationWeather(false);
    setDeviceLocationState({ status: "requesting", message: requestingMessage });
    return resolveLocationRequest(requestDeviceWeatherLocation);
  }, [recordLocationIntent, resolveLocationRequest]);

  const requestCurrentLocation = useCallback(async () => {
    if (deviceLocationRequestInFlightRef.current) return;
    const pending = applyCurrentLocationWeather("위치 권한 및 현재 위치 확인 중");
    const revision = locationIntentRevisionRef.current;
    const result = await pending;
    if (!result || !locationMountedRef.current || revision !== locationIntentRevisionRef.current) return;
    setOnboardingProgress((current) => ({ ...current, locationHandled: true }));
  }, [applyCurrentLocationWeather]);

  const requestOnboardingNotificationPermission = useCallback(async () => {
    const result = await requestLocalNotificationPermission();
    setPermissionReady(result.granted);
    setOnboardingProgress((current) => ({ ...current, notificationHandled: true }));
    return result.granted;
  }, []);

  useEffect(() => {
    if (!appStateHydrated || weatherLocationMode !== "auto") return;
    if (deviceWeatherLocation || weatherLocationModeRef.current !== "auto") return;
    void reconcileDeviceLocationPermission();
  }, [appStateHydrated, deviceWeatherLocation, weatherLocationMode, reconcileDeviceLocationPermission]);

  const resetPlaceSearch = useCallback(() => {
    placeSearchRequestSeqRef.current += 1;
    setPlaceSearchQuery("");
    setPlaceSearchResults([]);
    setIsPlaceSearchLoading(false);
    setPlaceSearchStatus("idle");
  }, []);

  const dismissRemovedDestination = useCallback(() => {
    if (recentlyRemovedDestinationTimerRef.current) {
      clearTimeout(recentlyRemovedDestinationTimerRef.current);
      recentlyRemovedDestinationTimerRef.current = null;
    }
    setRecentlyRemovedDestination(null);
  }, []);

  useEffect(() => () => {
    if (recentlyRemovedDestinationTimerRef.current) clearTimeout(recentlyRemovedDestinationTimerRef.current);
  }, []);

  useEffect(() => {
    const previousRoute = previousRouteRef.current;
    previousRouteRef.current = route;
    if (previousRoute && previousRoute !== "P1" && route === "P1") resetPlaceSearch();
    if (Platform.OS !== "ios" && previousRoute === "G1" && route !== "G1") dismissRemovedDestination();
  }, [dismissRemovedDestination, resetPlaceSearch, route]);

  const navigate = useCallback((nextRoute: AppRouteId) => {
    if (route === "O3" && nextRoute !== "O3") invalidateLocationRequest();
    if (route === "O7" && nextRoute === "O5") setOnboardingProgress((current) => ({ ...current, locationHandled: true }));
    setAlertSettingsRouteState(null);
    if (nextRoute === "R1") setPolicyHubReturnRoute(route === "A4" ? "A4" : "M1");
    if (nextRoute === "O4" && isP0Route(route)) setStyleProfileReturnRoute(route);
    if (nextRoute === "P1") setDestinationAddReturnRoute(route === "O6" ? "O6" : "G1");
    // 오버레이 화면들(우산 H4, 알림센터 H3, 옷장 C2, 프리셋 C3)은 여러 진입점에서 열릴 수 있어,
    // 뒤로가기가 항상 고정된 화면으로 가면 실제 진입 경로와 다른 곳으로 튄다. 실제 진입 경로를 기억한다.
    if (isOverlayReturnRouteId(nextRoute) && isP0Route(route) && route !== nextRoute) {
      setOverlayReturnRoutes((current) => ({ ...current, [nextRoute]: route }));
    }
    setRoute(isLaunchHiddenRoute(nextRoute) ? "H1" : nextRoute);
  }, [route, invalidateLocationRequest]);

  const returnFromDestinationAdd = useCallback(() => {
    setRoute(destinationAddReturnRoute);
  }, [destinationAddReturnRoute]);

  useEffect(() => {
    if (route !== "O4" && styleProfileReturnRoute) setStyleProfileReturnRoute(null);
  }, [route, styleProfileReturnRoute]);

  const openAlertSettings = useCallback((returnTo: P0RouteId, focus: AlertSettingsFocus = "general") => {
    setAlertSettingsRouteState({ returnTo, focus });
    setRoute("M2");
  }, []);

  const requestPermissionGate = useCallback((reason: PermissionGateReason, returnTo: PermissionReturnRouteId, alertFocus?: AlertSettingsFocus) => {
    invalidateLocationRequest();
    const ready = reason === "location" ? locationReady : permissionReady;
    if (ready) {
      setPermissionGateResult(createPermissionGateResult(reason, returnTo));
      setRoute(returnTo);
      return;
    }
    setPermissionGate(createPermissionGateState(reason, returnTo, selectedDestinationPlace.name, alertFocus));
    setRoute("O3");
  }, [locationReady, permissionReady, selectedDestinationPlace.name, invalidateLocationRequest]);

  const openPolicyDocument = useCallback((type: PolicyDocumentType) => {
    setSelectedPolicyDocument(type);
    setPolicyDocumentReturnRoute(route === "A3" ? "A3" : "R1");
    setRoute("R2");
  }, [route]);

  const returnFromPolicyDocument = useCallback(() => {
    setRoute(policyDocumentReturnRoute);
  }, [policyDocumentReturnRoute]);

  const clearLinkedAccountState = useCallback(async (isCurrent: () => boolean) => {
    await photoSaveInFlightRef.current?.catch(() => {});
    await outfitSaveInFlightRef.current?.catch(() => {});
    if (!isCurrent()) return;
    const previousState = persistedStateRef.current!;
    const clearedState = createClearedAccountState(previousState);
    // Do not publish success, delete photo files, or remove the session before
    // the account-data transaction commits. A failed write leaves a retryable
    // signed-in state with the original data and files intact.
    await savePersistedAppState(clearedState);
    if (!isCurrent()) return;
    persistedStateRef.current = clearedState;
    setAccountLinked(false);
    setAccountProfile(null);
    setTermsRequiredAccepted(false);
    setSavedOutfitSnapshot(null);
    setOutfitSaveMessage(null);
    updateSavedDestinations(() => []);
    setManualWeatherLocation(clearedState.manualWeatherLocation);
    setRecentlyRemovedDestination(null);
    setWardrobeOwnedItemIds(clearedState.wardrobeOwnedItemIds);
    removePersistedWardrobePhotos([
      ...previousState.photoWardrobeItems.map((item) => item.imageUrl),
      ...getSavedOutfitPhotoUris(previousState.savedOutfitSnapshot),
    ]);
    setPhotoWardrobeItems([]);
    setSelectedWardrobeItemId(clearedState.selectedWardrobeItemId);
    setOnboardingProgress(clearedState.onboardingProgress);
    setDestinationSelectionReady(false);
    setSelectedDestinationPlace(clearedState.selectedDestinationPlace);
    setDepartureActivityIntentDestinationId(null);
    setCommittedDepartureDestinationId(null);
    setDepartureActivityReplacementDestinationId(null);
    setRecentlyRemovedWardrobeItemId(null);
    setAccountGateResult(null);
  }, [updateSavedDestinations]);

  const signOutAccount = useCallback(async () => {
    const sessionWasReady = accountSessionReadyRef.current;
    accountSessionReadyRef.current = false;
    const sessionRevision = ++accountSessionRevisionRef.current;
    accountActionRevisionRef.current += 1;
    accountActionInFlightRef.current = true;
    accountDataClearingRef.current = true;
    const isCurrent = () => sessionRevision === accountSessionRevisionRef.current;
    setAccountAuthStatus("signing-out");
    setAccountAuthMessage(null);
    try {
      await clearLinkedAccountState(isCurrent);
      if (!isCurrent()) return;
      await signOutAccountSession(isCurrent);
      if (isCurrent()) {
        accountDeletionCompletedRef.current = false;
        setAccountAuthStatus("idle");
        setRoute("M1");
      }
    } catch {
      if (!isCurrent()) return;
      accountSessionReadyRef.current = sessionWasReady && persistedStateRef.current?.accountLinked === true;
      setAccountAuthStatus("error");
      setAccountAuthMessage("로그아웃을 완료하지 못했어요. 다시 시도해 주세요.");
    } finally {
      if (isCurrent()) {
        accountDataClearingRef.current = false;
        accountActionInFlightRef.current = false;
      }
    }
  }, [clearLinkedAccountState]);

  useEffect(() => {
    if (!appStateHydrated) return;
    let active = true;
    let unsubscribe = () => {};
    void subscribeToAppleCredentialRevocation(() => {
      if (active) void signOutAccount();
    }).then((remove) => {
      if (active) unsubscribe = remove;
      else remove();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [appStateHydrated, signOutAccount]);

  const toggleStyleTag = useCallback((tag: string) => {
    setSelectedStyles((current) => {
      if (current.includes(tag)) return current.filter((item) => item !== tag);
      return [...current, tag].slice(0, 4);
    });
  }, []);

  const setWardrobeItemOwned = useCallback((itemId: string, owned: boolean) => {
    if (owned) {
      setWardrobeOwnedItemIds((current) => (current.includes(itemId) ? current : [itemId, ...current]));
      return;
    }
    setWardrobeOwnedItemIds((current) => current.filter((id) => id !== itemId));
  }, []);

  const savePhotoWardrobeItem = useCallback(async (item: WardrobeItem) => {
    if (item.source !== "photo" || !appStateHydrated || !accountSessionReadyRef.current || accountDataClearingRef.current || accountDeletionCompletedRef.current || photoSaveInFlightRef.current || outfitSaveInFlightRef.current) {
      throw new Error("사진을 저장할 수 없어요. 다시 시도해 주세요.");
    }
    const current = persistedStateRef.current!;
    const existingItem = current.photoWardrobeItems.find((entry) => entry.id === item.id);
    const imageChanged = !existingItem || existingItem.imageUrl !== item.imageUrl;
    if (
      Platform.OS === "ios" &&
      imageChanged &&
      !consumePersistedWardrobePhotoApproval(item.imageUrl, item.photoPolicyVersion, item.photoDigest)
    ) throw new Error("사진 확인을 마친 뒤 다시 저장해 주세요.");
    const nextItems = (existingItem
      ? current.photoWardrobeItems.map((entry) => entry.id === item.id ? { ...item, owned: true } : entry)
      : [{ ...item, owned: true }, ...current.photoWardrobeItems]).slice(0, 120);
    const nextOwnedIds = current.wardrobeOwnedItemIds.includes(item.id)
      ? current.wardrobeOwnedItemIds : [item.id, ...current.wardrobeOwnedItemIds];
    const save = savePersistedAppState({
      ...current,
      photoWardrobeItems: nextItems,
      wardrobeOwnedItemIds: nextOwnedIds,
      selectedWardrobeItemId: item.id,
    });
    photoSaveInFlightRef.current = save;
    try {
      await save;
      persistedStateRef.current = { ...persistedStateRef.current!, photoWardrobeItems: nextItems, wardrobeOwnedItemIds: nextOwnedIds, selectedWardrobeItemId: item.id };
      if (imageChanged && existingItem && !getSavedOutfitPhotoUris(persistedStateRef.current.savedOutfitSnapshot).includes(toStoredWardrobePhotoUri(existingItem.imageUrl))) {
        removePersistedWardrobePhotos([existingItem.imageUrl]);
      }
      setPhotoWardrobeItems(nextItems);
      setWardrobeOwnedItemIds((ids) => ids.includes(item.id) ? ids : [item.id, ...ids]);
      setSelectedWardrobeItemId(item.id);
      setRecentlyRemovedWardrobeItemId(null);
      setRoute("C2");
    } finally {
      photoSaveInFlightRef.current = null;
    }
  }, [appStateHydrated]);

  const openWardrobeItem = useCallback((itemId: string) => {
    setSelectedWardrobeItemId(itemId);
    setRoute("C3");
  }, []);

  const openWardrobeAdd = useCallback(() => {
    setSelectedWardrobeItemId("");
    navigate("C3");
  }, [navigate]);

  const removeWardrobeItem = useCallback((itemId: string) => {
    setWardrobeOwnedItemIds((current) => current.filter((id) => id !== itemId));
    setRecentlyRemovedWardrobeItemId(itemId);
  }, []);

  const restoreRemovedWardrobeItem = useCallback(() => {
    if (!recentlyRemovedWardrobeItemId) return;
    setWardrobeOwnedItemIds((current) =>
      current.includes(recentlyRemovedWardrobeItemId) ? current : [recentlyRemovedWardrobeItemId, ...current],
    );
    setRecentlyRemovedWardrobeItemId(null);
  }, [recentlyRemovedWardrobeItemId]);

  useEffect(() => {
    if (!recentlyRemovedWardrobeItemId) return;
    if (route !== "C2" || wardrobeOwnedItemIds.includes(recentlyRemovedWardrobeItemId)) {
      setRecentlyRemovedWardrobeItemId(null);
      return;
    }
    const timeout = setTimeout(() => setRecentlyRemovedWardrobeItemId(null), 5_000);
    return () => clearTimeout(timeout);
  }, [recentlyRemovedWardrobeItemId, route, wardrobeOwnedItemIds]);

  const saveStyleProfile = useCallback((returnTo: PermissionReturnRouteId = "O5", draft?: {
    fitPreference: FitPreference; ageBand: AgeBand; styleGender: StyleGender; selectedStyles: string[];
  }) => {
    if (draft) {
      setFitPreference(draft.fitPreference);
      setAgeBand(draft.ageBand);
      setStyleGender(draft.styleGender);
      setSelectedStyles(draft.selectedStyles);
    }
    setStyleProfileSaved(true);
    setRoute(returnTo);
  }, []);

  const completeSmartCareOnboarding = useCallback(() => {
    setOnboardingProgress((current) => ({ ...current, notificationHandled: true }));
    setSmartCareEnabled(true);
    setRoute("O6");
  }, []);

  const completeOnboarding = useCallback((routeTo: P0RouteId = "H1") => {
    setOnboardingCompleted(true);
    setRoute(routeTo);
  }, []);

  const returnFromAlertSettings = useCallback(() => {
    const returnTo = alertSettingsRouteState?.returnTo ?? "H1";
    setAlertSettingsRouteState(null);
    setRoute(returnTo);
  }, [alertSettingsRouteState?.returnTo]);

  const toggleWeather = () => {
    setUseDestinationWeather((value) => !value);
    setUmbrellaReviewed(false);
  };

  const markNotificationRead = useCallback((id: string) => {
    const wasObserved = notificationHistory.some((item) => item.notificationId === id && (item.action === "received" || item.action === "open"));
    if (!wasObserved) return;
    setReadNotificationIds((current) => (current.includes(id) ? current : [...current, id]));
    setNotificationHistory((current) =>
      addNotificationHistoryItem(current, {
        id: createNotificationHistoryId(id, "read"),
        notificationId: id,
        title: current.find((item) => item.notificationId === id)?.title ?? "알림",
        action: "read",
        statusLabel: "읽음 처리",
        occurredAt: new Date().toISOString(),
      }),
    );
  }, [notificationHistory]);

  const markAllNotificationsRead = useCallback(() => {
    const activeNotificationIds = [...new Set(notificationHistory
      .filter((item) => item.action === "received" || item.action === "open")
      .map((item) => item.notificationId))];
    if (activeNotificationIds.length === 0) return;
    setReadNotificationIds((current) => [...new Set([...current, ...activeNotificationIds])]);
    const occurredAt = new Date().toISOString();
    setNotificationHistory((current) => activeNotificationIds.reduce((items, id) => {
      const notification = items.find((item) => item.notificationId === id);
      return addNotificationHistoryItem(items, {
        id: createNotificationHistoryId(id, "read", notification?.route),
        notificationId: id,
        title: notification?.title ?? "알림",
        action: "read",
        route: notification?.route,
        statusLabel: "읽음 처리",
        occurredAt,
      });
    }, current));
  }, [notificationHistory]);

  const clearNotificationHistory = useCallback(() => {
    setNotificationHistory([]);
  }, []);

  const toggleAlertPreferenceGroup = useCallback((group: AlertPreferenceGroup) => {
    setAlertPreferences((current) => toggleAlertGroup(current, group));
  }, []);

  const toggleAlertPreference = useCallback((key: AlertPreferenceKey) => {
    setAlertPreferences((current) => ({ ...current, [key]: !current[key] }));
  }, []);

  // 알림·목적지 진입점 3곳(알림 조건 수정, 알림 조건 편집, 딥링크)이 공유하는 저장 목적지 포커스 처리.
  const focusSavedDestination = useCallback((destination: SavedDestination) => {
    setSelectedDestinationPlace(destination.place);
    setDestinationSelectionReady(true);
    setPreviewDestinationCareEnabled(destination.careEnabled);
    setPreviewDestinationAlertCondition(destination.alertCondition);
    setUseDestinationWeather(false);
    setWeatherProviderMode("ready");
  }, []);

  const editDestinationAlertCondition = useCallback((placeId: string) => {
    const matchedDestination = savedDestinations.find((destination) => destination.place.id === placeId);
    if (matchedDestination) focusSavedDestination(matchedDestination);
    setRoute("G2");
  }, [focusSavedDestination, savedDestinations]);

  const editNotificationCondition = useCallback((id: string, route: P0RouteId) => {
    const destinationPlaceId = getNotificationDestinationPlaceId(id);
    if (destinationPlaceId) {
      const matchedDestination = savedDestinations.find((destination) => destination.place.id === destinationPlaceId);
      if (matchedDestination) focusSavedDestination(matchedDestination);
      setAlertSettingsRouteState({ returnTo: "G2", focus: "destination" });
      setRoute("M2");
      return;
    }
    setAlertSettingsRouteState({ returnTo: route, focus: getAlertSettingsFocusFromRoute(route) });
    setRoute("M2");
  }, [focusSavedDestination, savedDestinations]);

  const openNotificationDeepLink = useCallback((id: string, route: P0RouteId, title?: string) => {
    setReadNotificationIds((current) => (current.includes(id) ? current : [...current, id]));
    const destinationPlaceId = getNotificationDestinationPlaceId(id);
    const missingDestination = destinationPlaceId && route === "G2" && !savedDestinations.some((item) => item.place.id === destinationPlaceId);
    const resolvedRoute = missingDestination ? "G1" : route;
    setNotificationHistory((current) => {
      const existingOpen = current.find((item) => item.notificationId === id && item.action === "open");
      return addNotificationHistoryItem(current, {
        id: createNotificationHistoryId(id, "open", route),
        notificationId: id,
        title: title ?? notificationHistory.find((item) => item.notificationId === id)?.title ?? getNotificationHistoryTitle(id),
        action: "open",
        route: resolvedRoute,
        statusLabel: missingDestination ? "목적지 없음 · 목록 이동" : getNotificationOpenResultLabel(id, resolvedRoute),
        occurredAt: existingOpen?.occurredAt ?? new Date().toISOString(),
      });
    });
    if (destinationPlaceId && resolvedRoute === "G2") {
      const matchedDestination = savedDestinations.find((destination) => destination.place.id === destinationPlaceId);
      if (matchedDestination) focusSavedDestination(matchedDestination);
    }
    if (resolvedRoute === "M2") {
      setAlertSettingsRouteState({ returnTo: "H1", focus: "general" });
    }
    if (resolvedRoute === "H3") {
      setOverlayReturnRoutes((current) => ({ ...current, H3: "H1" }));
    }
    setRoute(resolvedRoute);
  }, [focusSavedDestination, notificationHistory, savedDestinations]);

  const sendTestNotification = useCallback(async (route: P0RouteId = "M2") => {
    if (!permissionReady) {
      setPermissionGate(createPermissionGateState("notification", "M2", selectedDestinationPlace.name, "general"));
      setRoute("O3");
      return;
    }
    const result = await scheduleLocalNotificationTest({
      route,
      title: getTestNotificationTitle(route),
      body: getTestNotificationBody(route),
    });
    setNotificationDeliveryStatus(result);
    setNotificationHistory((current) =>
      addNotificationHistoryItem(current, {
        id: createNotificationHistoryId("local-test", "sent", route),
        notificationId: "local-test",
        title: getTestNotificationTitle(route),
        action: "sent",
        route,
        statusLabel: getLocalNotificationResultLabel(result),
        occurredAt: new Date().toISOString(),
      }),
    );
  }, [permissionReady, selectedDestinationPlace.name]);

  useEffect(() => {
    if (!appStateHydrated) return;
    let removeResponseListener: (() => void) | undefined;
    let removeReceivedListener: (() => void) | undefined;
    let active = true;
    void addLocalNotificationReceivedListener((payload) => {
      if (!active) return;
      const notificationId = payload.ruleId ?? payload.notificationId ?? "local-notification";
      const routeFromPayload = getP0RouteFromNotificationPayload(payload.route) ?? "M2";
      setNotificationHistory((current) =>
        addNotificationHistoryItem(current, {
          id: createNotificationHistoryId(notificationId, "received", routeFromPayload),
          notificationId,
          title: payload.title ?? getNotificationHistoryTitle(notificationId, getTestNotificationTitle(routeFromPayload)),
          action: "received",
          route: routeFromPayload,
          statusLabel: "수신 확인",
          occurredAt: new Date().toISOString(),
        }),
      );
    }).then((remove) => {
      if (active) {
        removeReceivedListener = remove;
        return;
      }
      remove();
    });
    void addLocalNotificationResponseListener((payload) => {
      if (!active) return;
      const routeFromPayload = getP0RouteFromNotificationPayload(payload.route);
      if (!routeFromPayload) return;
      openNotificationDeepLink(payload.ruleId ?? "local-notification", routeFromPayload, payload.title);
    }).then((remove) => {
      if (active) {
        removeResponseListener = remove;
        return;
      }
      remove();
    });
    return () => {
      active = false;
      removeReceivedListener?.();
      removeResponseListener?.();
    };
  }, [appStateHydrated, openNotificationDeepLink]);

  const searchPlaces = useCallback(async (query: string) => {
    const requestSeq = placeSearchRequestSeqRef.current + 1;
    placeSearchRequestSeqRef.current = requestSeq;
    setPlaceSearchQuery(query);
    if (query.trim().length < 2) {
      setPlaceSearchResults([]);
      setIsPlaceSearchLoading(false);
      setPlaceSearchStatus("idle");
      return;
    }
    // Avoid selecting a result from the previous query while the next one is in flight.
    setPlaceSearchResults([]);
    setIsPlaceSearchLoading(true);
    setPlaceSearchStatus("loading");
    try {
      const searchOrigin = deviceLocationState.location
        ?? deviceWeatherLocation
        ?? (weatherLocationMode === "manual" ? manualWeatherLocation : null);
      const results = await runtimePlaceSearchClient.searchPlaces({
        query,
        locale: getDeviceSearchLocale(),
        origin: searchOrigin?.coordinate,
      });
      if (placeSearchRequestSeqRef.current !== requestSeq) return;
      const relevanceFirst = Platform.OS === "ios" || Platform.OS === "android";
      setPlaceSearchResults(sortPlaceSearchResults(results, relevanceFirst ? getPlaceSearchQueryAlias(query) : query, searchOrigin, relevanceFirst));
      setPlaceSearchStatus(results.length > 0 ? "ready" : "empty");
    } catch {
      if (placeSearchRequestSeqRef.current !== requestSeq) return;
      setPlaceSearchResults([]);
      setPlaceSearchStatus("error");
    } finally {
      if (placeSearchRequestSeqRef.current === requestSeq) setIsPlaceSearchLoading(false);
    }
  }, [deviceLocationState.location, deviceWeatherLocation, manualWeatherLocation, weatherLocationMode]);

  const selectDestinationPlace = useCallback((place: PlaceSearchResult) => {
    const normalizedPlace = normalizePlaceSearchResultCategory(place);
    if (selectedDestinationPlaceIdRef.current === normalizedPlace.id) return;
    selectedDestinationPlaceIdRef.current = normalizedPlace.id;
    setSelectedDestinationPlace(normalizedPlace);
    // A new preview must not borrow the last preview's ETA before its effect runs.
    setPreviewDestinationTravelEstimate(createDefaultTravelEstimate(placeSearchOrigin ?? seongsuWeatherLocation, normalizedPlace, "loading"));
    setPreviewDestinationSchedulePreference(getDefaultDestinationSchedulePreference(normalizedPlace));
    setDestinationSelectionReady(true);
    setPreviewDestinationCareEnabled(true);
    setUseDestinationWeather(false);
  }, [placeSearchOrigin]);

  // Home's saved-destination picker is an explicit trip choice, unlike a
  // search result or editor preview. Commit it immediately so the Home card,
  // its time/weather payload, and the reconciled Activity all move together.
  const selectHomeDestinationPlace = useCallback((place: PlaceSearchResult) => {
    const normalizedPlace = normalizePlaceSearchResultCategory(place);
    const savedDestination = savedDestinationsRef.current.find((item) => item.place.id === normalizedPlace.id);
    if (!savedDestination) {
      selectDestinationPlace(normalizedPlace);
      return;
    }
    selectedDestinationPlaceIdRef.current = normalizedPlace.id;
    setSelectedDestinationPlace(savedDestination.place);
    setPreviewDestinationSchedulePreference(savedDestination.schedulePreference);
    setPreviewDestinationAlertCondition(savedDestination.alertCondition);
    setPreviewDestinationCareEnabled(savedDestination.careEnabled);
    setDestinationSelectionReady(true);
    setUseDestinationWeather(false);
    setOutfitHomeChoice({ id: savedDestination.place.id, pickedAt: Date.now() });
    // A direct Home choice supersedes an older native owner. The reconciliation
    // effect will replace or end that Activity from the new saved trip.
    departureActivitySyncRevisionRef.current += 1;
    setDepartureActivityIntentDestinationId(savedDestination.careEnabled ? savedDestination.place.id : null);
    setCommittedDepartureDestinationId(savedDestination.careEnabled ? savedDestination.place.id : null);
    setDepartureActivityReplacementDestinationId(savedDestination.careEnabled ? savedDestination.place.id : null);
  }, [selectDestinationPlace]);

  const saveSelectedDestination = useCallback((careEnabled = true) => {
    const current = savedDestinationsRef.current;
    if (!canSaveDestination(current, selectedDestinationPlace.id)) {
      setDestinationLimitNotice(true);
      return false;
    }
    const exists = current.some((destination) => destination.place.id === selectedDestinationPlace.id);
    const nextDestination: SavedDestination = {
      place: selectedDestinationPlace,
      label: selectedSavedDestination?.label ?? null,
      careEnabled,
      alertCondition: selectedSavedDestination?.alertCondition ?? previewDestinationAlertCondition,
      schedulePreference: selectedSavedDestination?.schedulePreference ?? previewDestinationSchedulePreference,
      travelEstimate: selectedSavedDestination?.travelEstimate ?? previewDestinationTravelEstimate,
      savedAtLabel: exists ? "업데이트됨" : "방금 저장",
      changeStatus: exists ? "updated" : "saved",
    };
    updateSavedDestinations((current) => {
      const exists = current.some((destination) => destination.place.id === selectedDestinationPlace.id);
      return exists
        ? current.map((destination) => (destination.place.id === selectedDestinationPlace.id ? nextDestination : destination))
        : [nextDestination, ...current];
    });
    if (careEnabled) setOutfitHomeChoice(null);
    setDepartureActivityIntentDestinationId((currentIntentDestinationId) => {
      if (careEnabled) return selectedDestinationPlace.id;
      return currentIntentDestinationId === selectedDestinationPlace.id ? null : currentIntentDestinationId;
    });
    setDepartureActivityReplacementDestinationId((currentDestinationId) => (
      careEnabled ? selectedDestinationPlace.id : currentDestinationId === selectedDestinationPlace.id ? null : currentDestinationId
    ));
    setCommittedDepartureDestinationId((currentCommittedDestinationId) => {
      if (careEnabled) return selectedDestinationPlace.id;
      return currentCommittedDestinationId === selectedDestinationPlace.id ? null : currentCommittedDestinationId;
    });
    setDestinationSelectionReady(true);
    setDestinationLimitNotice(false);
    return true;
  }, [
    previewDestinationAlertCondition,
    previewDestinationSchedulePreference,
    previewDestinationTravelEstimate,
    selectedDestinationPlace,
    selectedSavedDestination?.alertCondition,
    selectedSavedDestination?.schedulePreference,
    selectedSavedDestination?.travelEstimate,
    updateSavedDestinations,
  ]);

  const startAccountGate = useCallback((reason: GateReason, returnTo: AccountGateReturnRouteId, selectedDestinationName?: string, outfitSnapshot?: SavedOutfitSnapshot) => {
    setGate(createAccountGateState(reason, returnTo, selectedDestinationName, state.outfit.variant, outfitSnapshot));
    setRoute(accountLinked ? "A3" : "A2");
  }, [accountLinked, state.outfit.variant]);

  const saveDestination = useCallback((returnTo: P0RouteId = "G1") => {
    if (!saveSelectedDestination(permissionReady)) return false;
    resetPlaceSearch();
    setPreviewDestinationCareEnabled(permissionReady);
    setAccountGateResult(createAccountGateResult("destination-care", returnTo));
    if (route === "O6" || destinationAddReturnRoute === "O6") setOnboardingCompleted(true);
    setDestinationAddReturnRoute("G1");
    setRoute(returnTo);
    return true;
  }, [destinationAddReturnRoute, permissionReady, resetPlaceSearch, route, saveSelectedDestination]);

  const toggleDestinationCare = useCallback(() => {
    const nextCareEnabled = !destinationCareEnabled;
    if (nextCareEnabled && !permissionReady) {
      setPermissionGate(createPermissionGateState("destination-care", "G2", selectedDestinationPlace.name, "destination"));
      setRoute("O3");
      return;
    }
    if (destinationSaved) {
      setOutfitHomeChoice(current => nextCareEnabled || current?.id === selectedDestinationPlace.id ? null : current);
      updateSavedDestinations((current) =>
        current.map((destination) =>
          destination.place.id === selectedDestinationPlace.id ? { ...destination, careEnabled: nextCareEnabled, savedAtLabel: "업데이트됨", changeStatus: "updated" } : destination,
        ),
      );
      setDepartureActivityIntentDestinationId((currentIntentDestinationId) => (
        nextCareEnabled || currentIntentDestinationId === selectedDestinationPlace.id
          ? (nextCareEnabled ? selectedDestinationPlace.id : null)
          : currentIntentDestinationId
      ));
      setDepartureActivityReplacementDestinationId((currentDestinationId) => (
        nextCareEnabled ? selectedDestinationPlace.id : currentDestinationId === selectedDestinationPlace.id ? null : currentDestinationId
      ));
      setCommittedDepartureDestinationId((currentCommittedDestinationId) => (
        nextCareEnabled || currentCommittedDestinationId === selectedDestinationPlace.id
          ? (nextCareEnabled ? selectedDestinationPlace.id : null)
          : currentCommittedDestinationId
      ));
    } else {
      if (!saveSelectedDestination(nextCareEnabled)) return;
    }
    setPreviewDestinationCareEnabled(nextCareEnabled);
  }, [destinationCareEnabled, destinationSaved, permissionReady, saveSelectedDestination, selectedDestinationPlace.id, selectedDestinationPlace.name, updateSavedDestinations]);

  const toggleSavedDestinationCare = useCallback((placeId: string) => {
    const matchedDestination = savedDestinations.find((destination) => destination.place.id === placeId);
    const nextCareEnabled = !matchedDestination?.careEnabled;
    if (nextCareEnabled && !permissionReady) {
      setPermissionGate(createPermissionGateState("destination-care", "G1", matchedDestination?.place.name, "destination"));
      setRoute("O3");
      return;
    }
    setOutfitHomeChoice(current => nextCareEnabled || current?.id === placeId ? null : current);
    updateSavedDestinations((current) =>
      current.map((destination) =>
        destination.place.id === placeId ? { ...destination, careEnabled: !destination.careEnabled, savedAtLabel: "업데이트됨", changeStatus: "updated" } : destination,
      ),
    );
    if (nextCareEnabled) {
      setDepartureActivityIntentDestinationId(placeId);
      setDepartureActivityReplacementDestinationId(placeId);
      setCommittedDepartureDestinationId(placeId);
    } else if (departureActivityIntentDestinationId === placeId) {
      setDepartureActivityIntentDestinationId(null);
      setDepartureActivityReplacementDestinationId((currentDestinationId) => currentDestinationId === placeId ? null : currentDestinationId);
      setCommittedDepartureDestinationId((currentCommittedDestinationId) => currentCommittedDestinationId === placeId ? null : currentCommittedDestinationId);
    }
  }, [departureActivityIntentDestinationId, permissionReady, savedDestinations, updateSavedDestinations]);

  const setSelectedDestinationSchedulePreference = useCallback((update: DestinationSchedulePreference | ((current: DestinationSchedulePreference) => DestinationSchedulePreference)) => {
    const currentPreference = savedDestinationsRef.current.find((destination) => destination.place.id === selectedDestinationPlace.id)?.schedulePreference
      ?? previewDestinationSchedulePreferenceRef.current;
    const nextPreference = typeof update === "function" ? update(currentPreference) : update;
    setPreviewDestinationSchedulePreference(nextPreference);
    if (destinationSaved) {
      updateSavedDestinations((current) =>
        current.map((destination) =>
          destination.place.id === selectedDestinationPlace.id
            ? { ...destination, schedulePreference: nextPreference, savedAtLabel: "업데이트됨", changeStatus: "updated" }
            : destination,
        ),
      );
    }
    return nextPreference;
  }, [destinationSaved, selectedDestinationPlace.id, updateSavedDestinations]);

  const setSelectedDestinationLabel = useCallback((label: DestinationLabel | null) => {
    if (!destinationSaved) return;
    updateSavedDestinations((current) =>
      current.map((destination) =>
        destination.place.id === selectedDestinationPlace.id
          ? { ...destination, label, savedAtLabel: "업데이트됨", changeStatus: "updated" }
          : destination,
      ),
    );
  }, [destinationSaved, selectedDestinationPlace.id, updateSavedDestinations]);

  const setSelectedDestinationTargetArrivalTime = useCallback((targetArrivalTime: string, timeBasis?: DestinationSchedulePreference["timeBasis"]) => {
    if (!isValidTimeText(targetArrivalTime)) return;
    setSelectedDestinationSchedulePreference((current) => ({ ...current, targetArrivalTime, timeBasis: timeBasis ?? current.timeBasis }));
  }, [setSelectedDestinationSchedulePreference]);

  const setSelectedDestinationTimeBasis = useCallback((timeBasis: DestinationSchedulePreference["timeBasis"]) => {
    setSelectedDestinationSchedulePreference((current) => ({ ...current, timeBasis }));
  }, [setSelectedDestinationSchedulePreference]);

  const setSelectedDestinationTransportMode = useCallback((transportMode: DestinationTransportMode) => {
    setSelectedDestinationSchedulePreference((current) => ({ ...current, transportMode }));
  }, [setSelectedDestinationSchedulePreference]);

  const toggleSelectedDestinationRepeat = useCallback(() => {
    return setSelectedDestinationSchedulePreference((currentPreference) => {
      const repeatEnabled = !currentPreference.repeatEnabled;
      return {
        ...currentPreference,
        repeatEnabled,
        repeatDays: repeatEnabled && currentPreference.repeatDays.length === 0 ? [getTodayRepeatDay()] : currentPreference.repeatDays,
      };
    });
  }, [setSelectedDestinationSchedulePreference]);

  const toggleSelectedDestinationRepeatDay = useCallback((day: DestinationRepeatDay) => {
    return setSelectedDestinationSchedulePreference((currentPreference) => {
      const repeatDays = currentPreference.repeatDays.includes(day)
        ? currentPreference.repeatDays.filter((item) => item !== day)
        : [...currentPreference.repeatDays, day].sort(compareRepeatDays);
      return { ...currentPreference, repeatEnabled: repeatDays.length > 0, repeatDays };
    });
  }, [setSelectedDestinationSchedulePreference]);

  const removeSavedDestination = useCallback((placeId: string) => {
    const current = savedDestinationsRef.current;
    const removedDestination = current.find((destination) => destination.place.id === placeId);
    if (!removedDestination) return;
    const nextDestinations = current.filter((destination) => destination.place.id !== placeId);
    updateSavedDestinations(() => nextDestinations);
    if (departureActivityIntentDestinationId === placeId) setDepartureActivityIntentDestinationId(null);
    setCommittedDepartureDestinationId((currentCommittedDestinationId) => currentCommittedDestinationId === placeId ? null : currentCommittedDestinationId);
    setDestinationLimitNotice(false);
    if (recentlyRemovedDestinationTimerRef.current) clearTimeout(recentlyRemovedDestinationTimerRef.current);
    setRecentlyRemovedDestination({ ...removedDestination, savedAtLabel: "방금 삭제", changeStatus: "removed" });
    if (Platform.OS !== "ios") recentlyRemovedDestinationTimerRef.current = setTimeout(() => {
      recentlyRemovedDestinationTimerRef.current = null;
      setRecentlyRemovedDestination(null);
    }, 4000);
    if (selectedDestinationPlace.id === placeId) {
      const nextSelectedPlace = nextDestinations[0]?.place ?? getDefaultDestinationPlace();
      setSelectedDestinationPlace(nextSelectedPlace);
      setDestinationSelectionReady(nextDestinations.length > 0);
      setPreviewDestinationCareEnabled(nextDestinations[0]?.careEnabled ?? false);
      setPreviewDestinationAlertCondition(nextDestinations[0]?.alertCondition ?? defaultDestinationAlertCondition);
      setWeatherProviderMode("ready");
      setWeatherRefreshTick((value) => value + 1);
    }
  }, [departureActivityIntentDestinationId, selectedDestinationPlace.id, updateSavedDestinations]);

  const restoreRemovedDestination = useCallback(() => {
    if (!recentlyRemovedDestination) return;
    const restoredDestination: SavedDestination = { ...recentlyRemovedDestination, savedAtLabel: "복구됨", changeStatus: "restored" };
    if (!canSaveDestination(savedDestinationsRef.current, restoredDestination.place.id)) {
      setDestinationLimitNotice(true);
      return;
    }
    updateSavedDestinations((current) => {
      const exists = current.some((destination) => destination.place.id === restoredDestination.place.id);
      return exists
        ? current.map((destination) => (destination.place.id === restoredDestination.place.id ? restoredDestination : destination))
        : [restoredDestination, ...current];
    });
    setDepartureActivityIntentDestinationId((currentIntentDestinationId) => {
      if (restoredDestination.careEnabled) return restoredDestination.place.id;
      return currentIntentDestinationId === restoredDestination.place.id ? null : currentIntentDestinationId;
    });
    setDepartureActivityReplacementDestinationId((currentDestinationId) => (
      restoredDestination.careEnabled ? restoredDestination.place.id : currentDestinationId === restoredDestination.place.id ? null : currentDestinationId
    ));
    setCommittedDepartureDestinationId((currentCommittedDestinationId) => {
      if (restoredDestination.careEnabled) return restoredDestination.place.id;
      return currentCommittedDestinationId === restoredDestination.place.id ? null : currentCommittedDestinationId;
    });
    setSelectedDestinationPlace(restoredDestination.place);
    setDestinationSelectionReady(true);
    setPreviewDestinationCareEnabled(restoredDestination.careEnabled);
    setPreviewDestinationAlertCondition(restoredDestination.alertCondition);
    dismissRemovedDestination();
    setWeatherProviderMode("ready");
    setWeatherRefreshTick((value) => value + 1);
    setDestinationLimitNotice(false);
  }, [dismissRemovedDestination, recentlyRemovedDestination, updateSavedDestinations]);

  const saveOutfitSnapshot = useCallback(async (snapshot: SavedOutfitSnapshot | undefined): Promise<boolean> => {
    if (outfitSaveInFlightRef.current) return false;
    if (!snapshot || !appStateHydrated || !accountSessionReadyRef.current || accountDataClearingRef.current || accountDeletionCompletedRef.current || photoSaveInFlightRef.current) {
      setOutfitSaveMessage("코디를 저장할 수 없어요. 다시 시도해 주세요.");
      return false;
    }
    const sessionRevision = accountSessionRevisionRef.current;
    const previousSnapshot = persistedStateRef.current!.savedOutfitSnapshot;
    setOutfitSavePending(true);
    setOutfitSaveMessage(null);
    const save = savePersistedAppState({ ...persistedStateRef.current!, savedOutfitSnapshot: snapshot });
    outfitSaveInFlightRef.current = save;
    try {
      await save;
      if (sessionRevision !== accountSessionRevisionRef.current) return false;
      persistedStateRef.current = { ...persistedStateRef.current!, savedOutfitSnapshot: snapshot };
      removePersistedWardrobePhotos(getUnusedOutfitPhotoUris(previousSnapshot, snapshot, persistedStateRef.current.photoWardrobeItems));
      setSavedOutfitSnapshot(snapshot);
      return true;
    } catch {
      if (sessionRevision === accountSessionRevisionRef.current) {
        const message = "코디를 저장하지 못했어요. 다시 시도해 주세요.";
        setOutfitSaveMessage(message);
        setAccountAuthMessage(message);
      }
      return false;
    } finally {
      if (outfitSaveInFlightRef.current === save) {
        outfitSaveInFlightRef.current = null;
        setOutfitSavePending(false);
      }
    }
  }, [appStateHydrated]);

  const requestAccountGate = async (reason: GateReason, returnTo: AccountGateReturnRouteId) => {
    if (reason === "save-outfit" && accountAuthStatus === "restoring") {
      setOutfitSaveMessage("계정을 확인하고 있어요. 잠시 후 다시 저장해 주세요.");
      return;
    }
    const outfitSnapshot = reason === "save-outfit" ? createSavedOutfitSnapshot(state.outfit, state.weather) : undefined;
    if (reason === "save-outfit" && !outfitSnapshot) {
      setOutfitSaveMessage("날씨와 추천 품목을 확인한 뒤 코디를 저장해 주세요.");
      return;
    }
    if (accountLinked && termsRequiredAccepted) {
      if (reason === "save-outfit") {
        if (await saveOutfitSnapshot(outfitSnapshot ?? undefined)) setAccountGateResult(createAccountGateResult(reason, returnTo));
        return;
      }
      if (reason === "destination-care") {
        if (!permissionReady) {
          setPermissionGate(createPermissionGateState("destination-care", returnTo === "A4" ? "M1" : returnTo, selectedDestinationPlace.name, "destination"));
          setRoute("O3");
          return;
        }
        if (!saveSelectedDestination(true)) return;
        setPreviewDestinationCareEnabled(true);
      }
      setAccountGateResult(createAccountGateResult(reason, returnTo));
      setRoute(returnTo);
      return;
    }
    startAccountGate(reason, returnTo, reason === "destination-care" ? selectedDestinationPlace.name : undefined, outfitSnapshot ?? undefined);
  };

  const dismissAccountGateResult = useCallback(() => {
    setAccountGateResult(null);
  }, []);

  const completeAccountAction = async (pendingGate: AccountGateState | null) => {
    if (!pendingGate) return true;
    if (pendingGate.reason === "save-outfit" && !await saveOutfitSnapshot(pendingGate.outfitSnapshot)) return false;
    if (pendingGate.reason === "destination-care") {
      if (!saveSelectedDestination(permissionReady)) {
        setAccountAuthMessage("목적지는 최대 3개까지 등록할 수 있어요.\n기존 목적지를 삭제한 뒤 추가해 주세요.");
        return false;
      }
      setPreviewDestinationCareEnabled(permissionReady);
    }
    setAccountGateResult(createAccountGateResult(pendingGate.reason, pendingGate.returnTo));
    return true;
  };

  const signInWithProvider = async (provider: AccountProvider) => {
    if (accountActionInFlightRef.current) return;
    const sessionWasReady = accountSessionReadyRef.current;
    accountActionInFlightRef.current = true;
    const revision = ++accountActionRevisionRef.current;
    const sessionRevision = ++accountSessionRevisionRef.current;
    const isCurrent = () => sessionRevision === accountSessionRevisionRef.current;
    accountSessionReadyRef.current = false;
    setAccountAuthStatus("signing-in");
    setAccountAuthMessage(null);
    try {
      let pendingDeletion;
      try { pendingDeletion = await readPendingAccountDeletion(); }
      catch (error) { accountCleanupPendingRef.current = true; throw error; }
      accountCleanupPendingRef.current = pendingDeletion !== null;
      if (pendingDeletion === "requested" && !accountDeletionCompletedRef.current) {
        throw new AccountAuthError("account_cleanup_required", "계정 정리를 완료한 뒤 다시 연결해 주세요.");
      }
      if (pendingDeletion === "server-deleted" || accountDeletionCompletedRef.current) {
        await clearLocalAccountSession(isCurrent);
        if (!isCurrent()) return;
        await clearLinkedAccountState(isCurrent);
        if (!isCurrent()) return;
        await writePendingAccountDeletion(null);
        if (!isCurrent()) return;
        accountCleanupPendingRef.current = false;
        accountDeletionCompletedRef.current = false;
      }
      const result = provider === "apple" ? await signInWithAppleAccount(undefined, isCurrent) : await signInWithOAuthAccount(provider, undefined, isCurrent);
      if (!isCurrent()) return;
      accountDeletionCompletedRef.current = false;
      accountSessionReadyRef.current = true;
      setAccountLinked(true);
      setAccountProfile(result.account);
      setTermsRequiredAccepted(result.account.termsAccepted);
      setAccountAuthStatus("ready");
      if (revision !== accountActionRevisionRef.current) return;
      if (!result.account.termsAccepted) {
        setRoute("A3");
        return;
      }
      const returnTo = gate?.returnTo ?? "H1";
      const completed = await completeAccountAction(gate);
      if (!isCurrent() || revision !== accountActionRevisionRef.current) return;
      if (completed) {
        setRoute(returnTo);
        setGate(null);
      }
    } catch (error) {
      if (!isCurrent()) return;
      accountSessionReadyRef.current = sessionWasReady && !accountDeletionCompletedRef.current && !accountCleanupPendingRef.current;
      const message = getAccountAuthDisplayMessage(error);
      setAccountAuthStatus(isAccountAuthCancellation(error) ? "idle" : "error");
      setAccountAuthMessage(message);
    } finally {
      if (isCurrent()) accountActionInFlightRef.current = false;
    }
  };

  const deleteAccount = async () => {
    if (accountActionInFlightRef.current) return;
    const sessionWasReady = accountSessionReadyRef.current;
    accountSessionReadyRef.current = false;
    accountActionInFlightRef.current = true;
    accountDataClearingRef.current = true;
    const sessionRevision = ++accountSessionRevisionRef.current;
    accountActionRevisionRef.current += 1;
    const isCurrent = () => sessionRevision === accountSessionRevisionRef.current;
    setAccountAuthStatus("signing-out");
    setAccountAuthMessage(null);
    try {
      // A retry after server success/local failure must not require a deleted
      // account's token or submit another server deletion.
      if (!accountDeletionCompletedRef.current) {
        await deleteAccountSession(isCurrent, () => {
          if (isCurrent()) { accountDeletionCompletedRef.current = true; accountCleanupPendingRef.current = true; }
        });
      } else {
        await clearLocalAccountSession(isCurrent);
      }
      if (!isCurrent()) return;
      accountDeletionCompletedRef.current = true;
      await clearLinkedAccountState(isCurrent);
      if (!isCurrent()) return;
      await writePendingAccountDeletion(null);
      if (!isCurrent()) return;
      accountCleanupPendingRef.current = false;
      accountDeletionCompletedRef.current = false;
      setAccountAuthStatus("idle");
      setRoute("M1");
    } catch (error) {
      if (!isCurrent()) return;
      const pendingDeletion = await readPendingAccountDeletion().catch(() => "requested" as const);
      if (!isCurrent()) return;
      accountCleanupPendingRef.current = pendingDeletion !== null;
      if (pendingDeletion === "server-deleted") accountDeletionCompletedRef.current = true;
      if (!accountDeletionCompletedRef.current && !accountCleanupPendingRef.current) accountSessionReadyRef.current = sessionWasReady;
      if (error instanceof AccountAuthError && error.code === "recent_auth_required" && accountProfile) {
        setAccountAuthStatus("signing-in");
        try {
          const result = accountProfile.provider === "apple"
            ? await signInWithAppleAccount(accountProfile.userId, isCurrent)
            : await signInWithOAuthAccount(accountProfile.provider, accountProfile.userId, isCurrent);
          if (!isCurrent()) return;
          setAccountProfile(result.account);
          // Reauthentication never implies deletion consent. Keep the dialog open
          // and require another explicit press after authentication completes.
          setAccountAuthStatus("ready");
          setAccountAuthMessage("본인 확인을 완료했어요. 삭제 내용을 확인한 뒤 탈퇴하기를 다시 눌러 주세요.");
        } catch (reauthError) {
          if (!isCurrent()) return;
          setAccountAuthStatus("error");
          setAccountAuthMessage(getAccountAuthDisplayMessage(reauthError));
        }
        return;
      }
      setAccountAuthStatus("error");
      setAccountAuthMessage(accountDeletionCompletedRef.current
        ? "계정은 삭제됐지만 기기 저장 정보를 정리하지 못했어요. 다시 시도해 주세요."
        : error instanceof Error ? error.message : "회원 탈퇴를 완료하지 못했습니다.");
    } finally {
      if (isCurrent()) {
        accountDataClearingRef.current = false;
        accountActionInFlightRef.current = false;
      }
    }
  };

  const completeTerms = async () => {
    if (accountActionInFlightRef.current) return;
    accountActionInFlightRef.current = true;
    const revision = ++accountActionRevisionRef.current;
    const sessionRevision = ++accountSessionRevisionRef.current;
    const isCurrent = () => sessionRevision === accountSessionRevisionRef.current;
    setAccountAuthStatus("saving-terms");
    setAccountAuthMessage(null);
    try {
      const profile = await acceptAccountTerms();
      if (!isCurrent()) return;
      accountSessionReadyRef.current = true;
      setAccountProfile(profile);
      setTermsRequiredAccepted(profile.termsAccepted);
      setAccountAuthStatus("ready");
      if (revision !== accountActionRevisionRef.current) return;
      const returnTo = gate?.returnTo ?? "H1";
      const completed = await completeAccountAction(gate);
      if (!isCurrent() || revision !== accountActionRevisionRef.current) return;
      if (completed) {
        setRoute(returnTo);
        setGate(null);
      }

    } catch (error) {
      if (!isCurrent()) return;
      setAccountAuthStatus("error");
      setAccountAuthMessage(error instanceof Error ? error.message : "약관 동의를 저장하지 못했습니다.");
      return;
    } finally {
      if (isCurrent()) accountActionInFlightRef.current = false;
    }
  };

  const completePermissionGate = async () => {
    let permissionCompleted = true;
    let notificationCompleted = permissionReady;
    if (permissionGate?.reason === "location") {
      if (locationReady && deviceWeatherLocation) {
        recordLocationIntent("auto");
        setWeatherProviderMode("ready");
        setUseDestinationWeather(false);
        setDeviceLocationState({ status: "granted", message: "현재 위치 사용 가능", location: deviceWeatherLocation });
        setWeatherRefreshTick((value) => value + 1);
      } else {
        const pending = applyCurrentLocationWeather("현재 위치 확인 중");
        const revision = locationIntentRevisionRef.current;
        const result = await pending;
        if (!result || !locationMountedRef.current || revision !== locationIntentRevisionRef.current) return;
        permissionCompleted = result.status === "granted";
      }
    }
    if (permissionGate?.reason !== "location") {
      const result = await requestLocalNotificationPermission();
      notificationCompleted = result.granted;
      permissionCompleted = notificationCompleted;
      setPermissionReady(result.granted);
    }
    if (permissionGate?.reason === "destination-care") {
      if (!saveSelectedDestination(permissionCompleted)) return;
      setPreviewDestinationCareEnabled(permissionCompleted);
    }
    if (permissionGate?.reason === "account-setup" && permissionGate.pendingAccountAction) {
      if (permissionGate.pendingAccountAction === "save-outfit" && !await saveOutfitSnapshot(permissionGate.outfitSnapshot)) return;
      if (permissionGate.pendingAccountAction === "destination-care") {
        if (!saveSelectedDestination(notificationCompleted)) return;
        setPreviewDestinationCareEnabled(notificationCompleted);
      }
      setAccountGateResult(createAccountGateResult(permissionGate.pendingAccountAction, getAccountResultReturnRoute(permissionGate.returnTo)));
    }
    if (permissionGate) {
      setPermissionGateResult(
        permissionCompleted
          ? createPermissionGateResult(permissionGate.reason, permissionGate.returnTo)
          : createPermissionGateSkipResult(permissionGate.reason, permissionGate.returnTo, true),
      );
    }
    if (permissionGate?.returnTo === "M2") setAlertSettingsRouteState(null);
    setRoute(permissionGate?.returnTo ?? "H1");
    setPermissionGate(null);
  };

  const skipPermissionGate = async () => {
    if (permissionGate) setPermissionGateResult(createPermissionGateSkipResult(permissionGate.reason, permissionGate.returnTo));
    if (permissionGate?.reason === "destination-care") {
      if (!saveSelectedDestination(false)) return;
      setPreviewDestinationCareEnabled(false);
    }
    if (permissionGate?.reason === "account-setup" && permissionGate.pendingAccountAction) {
      if (permissionGate.pendingAccountAction === "save-outfit" && !await saveOutfitSnapshot(permissionGate.outfitSnapshot)) return;
      if (permissionGate.pendingAccountAction === "destination-care") {
        if (!saveSelectedDestination(false)) return;
        setPreviewDestinationCareEnabled(false);
      }
      setAccountGateResult(createAccountGateResult(permissionGate.pendingAccountAction, getAccountResultReturnRoute(permissionGate.returnTo)));
    }
    if (permissionGate?.reason === "location") {
      setLocationReady(false);
      setDeviceWeatherLocation(null);
      setDeviceLocationState({ status: "denied", message: "위치 권한 나중에 설정" });
      recordLocationIntent("manual");
      setWeatherProviderMode("ready");
      setWeatherRefreshTick((value) => value + 1);
    }
    setRoute(permissionGate?.returnTo ?? "H1");
    setPermissionGate(null);
  };

  const cancelAccountGate = () => {
    accountActionRevisionRef.current += 1;
    setRoute(gate?.returnTo ?? "H1");
    setGate(null);
  };

  // One return target drives both the native stack and explicit back actions.
  const backRoute =
    route === "A2" || route === "A3" ? gate?.returnTo ?? "H1" :
    route === "O3" ? permissionGate?.returnTo ?? "H1" :
    route === "R2" ? policyDocumentReturnRoute :
    route === "R1" ? policyHubReturnRoute :
    route === "O4" && styleProfileReturnRoute ? styleProfileReturnRoute :
    route === "P1" ? destinationAddReturnRoute :
    isOverlayReturnRouteId(route) ? overlayReturnRoutes[route] : getBackRoute(route);

  const goBack = useCallback(() => {
    if (route === "A1" || route === "H1" || route === "O1" || route === "O2") return false;
    if (route === "A2" || route === "A3") {
      accountActionRevisionRef.current += 1;
      setGate(null);
    }
    if (route === "O3") {
      invalidateLocationRequest();
      setPermissionGate(null);
    }
    setRoute(backRoute);
    return true;
  }, [backRoute, route, invalidateLocationRequest]);

  const canGoBack = route !== "A1" && route !== "H1" && route !== "O1" && route !== "O2";

  return {
    appStateHydrated,
    storageLoadError,
    retryStorageLoad: () => setStorageRetryTick((value) => value + 1),
    route,
    styleProfileReturnRoute,
    overlayReturnRoutes,
    state,
    homeState,
    homeUpdateState: {
      currentWeatherRevision: homeWeatherCompletionRevision,
      currentWeatherPending: pendingWeatherLocations.includes(homeState.destinationCare.originWeather.locationId),
      destinationWeatherPending: pendingWeatherLocations.includes(homeState.destinationCare.destinationWeather.locationId),
      routePending: Boolean(placeSearchOrigin && homeRouteRequests[homeLeavingNowKey
        ? `now:${homeLeavingNowKey}`
        : homeRouteRequestKey(placeSearchOrigin, homeDestinationPlace, homeDestinationSchedulePreference, homeDestinationTargetAt)]),
      scheduledRoutePointKey: scheduledRoutePointKeys.current.get(homeDestinationEstimate),
      leavingNowRoute: homeLeavingNowKey ? { key: homeLeavingNowKey, state: leavingNowRoutes[homeLeavingNowKey] } : undefined,
    },
    homeDestinationEstimate,
    useDestinationWeather,
    umbrellaReviewed,
    smartCareEnabled,
    weatherProviderMode,
    weatherLocationMode,
    deviceLocationState,
    placeSearchOrigin,
    destinationSaved,
    destinationLeavingNow,
    savedDestinations,
    destinationLimitNotice,
    recentlyRemovedDestination,
    destinationCareEnabled,
    selectedDestinationAlertCondition,
    selectedDestinationSchedulePreference,
    selectedDestinationTravelEstimate,
    selectedDestinationDepartureAt,
    selectedDestinationTargetAt: destinationTargetTimeIso ?? undefined,
    selectedDestinationPlace,
    homeDestinationSchedulePreference,
    homeDestinationDepartureAt,
    homeDestinationTargetAt,
    homeDestinationPlace,
    destinationSelectionReady,
    placeSearchQuery,
    placeSearchResults,
    isPlaceSearchLoading,
    placeSearchStatus,
    readNotificationIds,
    notificationHistory,
    alertPreferences,
    notificationDeliveryStatus,
    alertSettingsRouteState,
    selectedPolicyDocument,
    policyDocumentReturnRoute,
    adConsentMode,
    temperatureUnit,
    distanceUnit,
    temperatureUnitSource,
    distanceUnitSource,
    themeMode,
    reducedTransparency,
    dynamicColorEnabled,
    styleProfileSaved,
    styleGender,
    ageBand,
    fitPreference,
    selectedStyles,
    wardrobe,
    selectedWardrobeItemId,
    recentlyRemovedWardrobeItemId,
    smartCareScenario,
    onboardingCompleted,
    isWeatherLoading,
    onboardingProgress,
    accountLinked,
    accountProfile,
    accountAuthStatus,
    accountCleanupPending: accountCleanupPendingRef.current,
    accountAuthMessage,
    termsRequiredAccepted,
    locationReady,
    permissionReady,
    chooseOutfitVisitPurpose,
    outfitSaved: canReadAccountData && isCurrentOutfitSaved(savedOutfitSnapshot, state.outfit, state.weather),
    savedOutfitSnapshot: canReadAccountData ? savedOutfitSnapshot : null,
    outfitSavePending,
    outfitSaveMessage,
    accountGateResult,
    dismissAccountGateResult,
    permissionGateResult,
    gate,
    permissionGate,
    navigate,
    goBack,
    canGoBack,
    backRoute,
    openAlertSettings,
    returnFromAlertSettings,
    openPolicyDocument,
    returnFromPolicyDocument,
    setAdConsentMode,
    setTemperatureUnit: (unit: TemperatureUnit) => {
      setTemperatureUnitSource("explicit");
      setTemperatureUnit(unit);
    },
    setDistanceUnit: (unit: DistanceUnit) => {
      setDistanceUnitSource("explicit");
      setDistanceUnit(unit);
    },
    setThemeMode,
    toggleReducedTransparency: () => setReducedTransparency((value) => !value),
    toggleDynamicColor: () => setDynamicColorEnabled((value) => !value),
    setStyleGender,
    setAgeBand,
    setFitPreference,
    toggleStyleTag,
    setWardrobeItemOwned,
    savePhotoWardrobeItem,
    openWardrobeItem,
    openWardrobeAdd,
    removeWardrobeItem,
    restoreRemovedWardrobeItem,
    saveStyleProfile,
    setSmartCareScenario,
    completeSmartCareOnboarding,
    completeOnboarding,
    toggleWeather,
    markUmbrellaReviewed: () => setUmbrellaReviewed(true),
    toggleSmartCare: () => setSmartCareEnabled((value) => !value),
    setWeatherProviderMode: setWeatherMode,
    setWeatherLocationMode: setLocationMode,
    requestCurrentLocation,
    requestOnboardingNotificationPermission,
    selectWeatherLocation,
    saveDestination,
    returnFromDestinationAdd,
    toggleDestinationCare,
    toggleSavedDestinationCare,
    setSelectedDestinationLabel,
    setSelectedDestinationTargetArrivalTime,
    setSelectedDestinationTimeBasis,
    setSelectedDestinationTransportMode,
    toggleSelectedDestinationRepeat,
    toggleSelectedDestinationRepeatDay,
    removeSavedDestination,
    restoreRemovedDestination,
    dismissRemovedDestination,
    dismissDestinationLimitNotice: () => setDestinationLimitNotice(false),
    searchPlaces,
    selectDestinationPlace,
    selectHomeDestinationPlace,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotificationHistory,
    toggleAlertPreference,
    toggleAlertPreferenceGroup,
    editDestinationAlertCondition,
    editNotificationCondition,
    openNotificationDeepLink,
    sendTestNotification,
    refreshWeather,
    requestAccountGate,
    signOutAccount,
    requestPermissionGate,
    signInWithProvider,
    deleteAccount,
    completeTerms,
    cancelAccountGate,
    completePermissionGate,
    skipPermissionGate,
  };
}
