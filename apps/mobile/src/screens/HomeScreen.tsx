import { WeatherAttributionFooter, AppleWeatherAttribution, GoogleMapsAttribution } from "../components/ProviderAttribution";
import { JapanWeatherAlertCard } from "../components/JapanWeatherAlertCard";
import { HomeWeatherScene } from "../components/HomeWeatherScene";
import { HomeWeatherMascot } from "../components/HomeWeatherMascot";
import { resolveMascotClothing, withMascotClothing } from "../utils/mascotOutfit";
import { homeMascotWind, resolveHomeMascotState } from "../utils/homeMascotState";
import { ambientMotion } from "../theme/ambientMotion";
import { AmbientChange, AmbientReveal, useAmbientEntrance } from "../components/AmbientReveal";
import { OutfitMotionImage } from "../components/OutfitMotion";
import { HomeUpdateStatus } from "../components/HomeUpdateStatus";
import { HomeUpdateRegion } from "../components/HomeUpdateRegion";
import { getDeviceAddressAliases } from "../providers/deviceLocation";
import { homeDestinationMatchesOrigin, homePremiseMatchesAlias, homeRouteStatus, homeSamePremiseCanHideRoute, needsHomePremiseLookup } from "../utils/homeUpdateState";
import { getDestinationTiming } from "../state/appStateHelpers";
import { writeAmbientTouchEvidence } from "../debug/ambientTouchEvidence";
import { File, Paths } from "expo-file-system";
import { createAmbientTouchController, type AmbientContact, type AmbientTouchSample } from "../utils/ambientTouch";
import type { AmbientReadRegion } from "../utils/ambientSky";
import { prioritizeHomeDeparture, resolveHomeCardDensity, resolveHomeViewportSpacing } from "../theme/homeViewport";
import { HomeViewportContext } from "../components/HomeViewportContext";
import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Animated, AppState, Easing, Image, Platform, Pressable, RawText, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "../localization/react-native";
import { getOutfitImageSource, uiIconAssets } from "../assets";
import { IosSelectionRow } from "../components/IosSelectionRow";
import { useConfirmedOptionFeedback } from "../hooks/useConfirmedOptionFeedback";
import { BottomSheet } from "../components/BottomSheet";
import { FeedbackPressable } from "../components/FeedbackPressable";
import { HomePlanMaterial } from "../components/HomePlanMaterial";
import { IosGlassBackdrop } from "../components/IosGlassBackdrop";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HomeAmbientPortal } from "../components/HomeAmbientHost";
import { AmbientSurfaceBackground } from "../components/AmbientSurfaceBackground";
import { ambientHomeTheme, ambientPalette } from "../theme/ambientSurface";
import { ambientUiIcons, ambientWeatherIcon } from "../ambientAssets";
import { WeatherStatusPanel } from "../components/WeatherStatusPanel";
import type { P0RouteId } from "../navigation/routes";
import type { P0ScreenProps } from "../navigation/types";
import { getDestinationLabelText, type DestinationLabel } from "../state/appStateTypes";
import { useAppTheme } from "../theme/AppThemeContext";
import { pageStyles } from "../theme/pageStyles";
import { iosGlassSurface } from "../theme/iosGlass";
import { useResponsiveLayout, type ResponsiveLayout } from "../theme/responsiveLayout";
import { radius, spacing, type AppTheme } from "../theme/tokens";
import { getDisplayLocationName } from "../utils/locationDisplay";
import { getDestinationVisualKind } from "../utils/destination-visual-resolver";
import { resolveWeatherTimeZone } from "../utils/weatherDaylight";
import { useAmbientDaylight, useIsNightHour } from "../utils/useIsNightHour";
import { dailyValueAvailable } from "../utils/iosDailyForecast";
import { formatTemperature, formatTemperatureDelta } from "../utils/units";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { getHomeDepartureSummary } from "../utils/homeCompanion";
import { OutfitPrecipitationRow } from "../components/OutfitPrecipitationRow";
import { additionalPlanAdvice, buildOutfitPreview, summarizeHomeOutfit } from "../utils/homeOutfitSummary";
import { buildHomePreparation, buildRainForecast, forecastTime, hasFeelsLike, snapshotReliable } from "../utils/homeOuting";
import { useForecastNow } from "../hooks/useForecastNow";
import { getConditionLabel } from "../utils/weatherPresentation";
import { defaultSeoulWeatherLocation } from "../providers/weatherLocations";
import { LocalizationContext } from "../localization/LocalizationProvider";
import { translateText } from "../localization/localization";

// 2026-07-08 출시 로드맵: 코디가 출시 범위에 포함되어 홈 코디 카드 노출.
const AmbientHomeScrollView = Platform.OS === "ios" ? Animated.ScrollView : ScrollView;
const HOME_OUTFIT_CARD_VISIBLE = true;

// Keep the native SVG module unevaluated on Android/web; their original text remains.
const IosHomeWordmark = Platform.OS === "ios"
  ? require("../components/IosHomeWordmark").IosHomeWordmark as typeof import("../components/IosHomeWordmark").IosHomeWordmark
  : null;

export function HomeScreen({
  state,
  savedDestinations,
  selectedDestinationPlace,
  selectedDestinationDepartureAt,
  selectedDestinationTargetAt,
  selectedDestinationSchedulePreference,
  readNotificationIds,
  notificationHistory,
  smartCareEnabled,
  isWeatherLoading,
  homeUpdateState,
  homeMotionActive = true,
  selectedDestinationTravelEstimate,
  locationReady,
  weatherLocationMode,
  placeSearchOrigin,
  temperatureUnit,
  onNavigate,
  onOpenRainForecast,
  onSetWeatherProviderMode,
  onRefreshWeather,
  onSelectHomeDestinationPlace,
  onSelectDestinationPlace,
}: P0ScreenProps) {
  const theme = ambientHomeTheme(useAppTheme(), Platform.OS === "ios");
  const androidHome = Platform.OS === "android";
  const nativeHome = Platform.OS === "ios" || androidHome;
  const ambientInsets = useSafeAreaInsets();
  const [touchPulse, setTouchPulse] = useState(0);
  const [touchContact, setTouchContact] = useState<AmbientContact>({ id: 0, phase: "cancel" });
  const touchPoint = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const touchEvidence = useRef({ down: 0, move: 0, up: 0, cancel: 0, measured: 0 });
  const touchController = useRef(createAmbientTouchController((x, y) => touchPoint.setValue({ x, y }), contact => {
    if (contact.phase === "down") touchEvidence.current.measured++;
    if (__DEV__) console.info("Ambient touch evidence", JSON.stringify({ phase: contact.phase, ...touchEvidence.current }));
    writeAmbientTouchEvidence(touchEvidence.current, contact.phase);
    setTouchContact(contact);
  })).current;
  // Only iOS starts suspended while waiting for the native power-state callback.
  const [lowPowerMode, setLowPowerMode] = useState(Platform.OS === "ios");
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    touchController.cancel();
    writeAmbientTouchEvidence(touchEvidence.current, "policy", { lowPowerMode, reducedMotion, reducedTransparency: theme.reducedTransparency });
    if (__DEV__) console.info("Ambient policy evidence", JSON.stringify({ lowPowerMode, reducedMotion, reducedTransparency: theme.reducedTransparency }));
  }, [reducedMotion, theme.reducedTransparency, lowPowerMode, touchController]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => { if (state !== "active") touchController.cancel(); });
    return () => { subscription.remove(); touchController.cancel(); };
  }, [touchController]);
  const sampleTouch = (event: import("react-native").GestureResponderEvent): AmbientTouchSample => {
    const first = event.nativeEvent.touches[0] ?? event.nativeEvent.changedTouches[0] ?? event.nativeEvent;
    return { identifier: Number(first.identifier), pageX: first.pageX, pageY: first.pageY, count: event.nativeEvent.touches.length || event.nativeEvent.changedTouches.length };
  };
  const surfaceRef = useRef<View>(null);
  const { language } = React.use(LocalizationContext);
  const layout = useResponsiveLayout();
  const viewportHeight = useContext(HomeViewportContext);
  const [scrollHeight, setScrollHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const { fontScale } = useWindowDimensions();
  const [weatherCreditHeight, setWeatherCreditHeight] = useState(0);
  const currentWeather = state.destinationCare.originWeather;
  const outfitAttributionWeather = state.outfitContext?.weather ?? state.weather;
  const needsAppleWeatherFooter = nativeHome && (
    currentWeather.source === "weatherkit"
    || (HOME_OUTFIT_CARD_VISIBLE && outfitAttributionWeather.source === "weatherkit")
    || (state.hasDestination && state.destinationCare.destinationWeather.source === "weatherkit")
  );
  // iOS places its dock inside the native stack. Use the actual ScrollView
  // height so neither the dock nor the weather credit rows count as free space.
  const screenHeight = scrollHeight || viewportHeight;
  const availableCardHeight = nativeHome && screenHeight > 0
    ? Math.max(1, screenHeight - weatherCreditHeight)
    : viewportHeight;
  const viewportSpacing = resolveHomeViewportSpacing(availableCardHeight);
  // Share spare space between cards. At the scroll limit each spacer returns to the original gap.
  const cardSpacer = nativeHome ? <View pointerEvents="none" style={{ flexGrow: 1, minHeight: viewportSpacing.contentGap, maxHeight: viewportSpacing.maxContentGap }} /> : null;
  const density = resolveHomeCardDensity(nativeHome ? availableCardHeight : 0, layout.width, fontScale);
  // Debug evidence is limited to layout numbers; never user content or stored records.
  useEffect(() => {
    if (!__DEV__ || Platform.OS !== "ios" || screenHeight === 0 || contentHeight === 0) return;
    const timer = setTimeout(() => {
      try {
        const file = new File(Paths.cache, "ambient-home-layout-debug-20261009.json");
        file.write(JSON.stringify({ viewportHeight: screenHeight, contentHeight, fontScale, overflow: Math.max(0, contentHeight - screenHeight) }));
      } catch { /* Layout diagnostics must never affect weather or navigation. */ }
    }, 500);
    return () => clearTimeout(timer);
  }, [screenHeight, contentHeight, fontScale]);
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);
  const [refreshCompletedAt, setRefreshCompletedAt] = useState(0);
  const pullRefreshObservedLoadingRef = useRef(false);
  const pullRefreshRevisionRef = useRef(0);
  const activeWeatherAlert = state.officialSpecialAlert.active ? state.officialSpecialAlert : null;
  const unreadNotificationCount = notificationHistoryUnreadCount(notificationHistory, readNotificationIds);
  const destinationReady = state.hasDestination;
  const planFirst = Platform.OS === "ios" && destinationReady && !layout.useSideNavigation
    && prioritizeHomeDeparture(layout.width, layout.height, fontScale);
  const homeDecision = nativeHome ? null : buildHomeDecision(state.destinationCare, destinationReady, temperatureUnit);
  // Native transitions can keep a previously rendered screen alive for a
  // moment. Use the state payload as the single source for the Home trip so
  // its place, schedule and weather never come from different destinations.
  const homeDestination = savedDestinations.find((destination) => (
    destination.place.id === state.destinationCare.destinationId
  )) ?? null;
  const homeDestinationPlace = homeDestination?.place ?? selectedDestinationPlace;
  const homeSchedulePreference = homeDestination?.schedulePreference ?? selectedDestinationSchedulePreference;
  const homeDepartureAt = state.destinationCare.departureAdvice?.departureAt;
  const currentWeatherPending = homeUpdateState?.currentWeatherPending ?? isWeatherLoading;
  const routePending = homeUpdateState?.routePending ?? selectedDestinationTravelEstimate.status === "loading";
  const destinationWeatherPending = destinationReady && (homeUpdateState?.destinationWeatherPending ?? isWeatherLoading);
  const todayMinMax = getTodayMinMax(currentWeather);
  const rawCurrentLocationName = getDisplayLocationName(currentWeather.locationName);
  const currentLocationName = currentWeather.locationId === defaultSeoulWeatherLocation.locationId
    ? translateText(rawCurrentLocationName, language)
    : rawCurrentLocationName;
  const current = currentWeather.current;
  const isNight = useIsNightHour({
    coordinate: placeSearchOrigin?.coordinate,
    timeZone: resolveWeatherTimeZone(currentWeather.countryCode, placeSearchOrigin?.timezone ?? currentWeather.timezone),
  });
  const ambientLocation = placeSearchOrigin?.locationId === currentWeather.locationId ? placeSearchOrigin
    : currentWeather.locationId === defaultSeoulWeatherLocation.locationId ? defaultSeoulWeatherLocation : null;
  const ambientDaylight = useAmbientDaylight({ coordinate: ambientLocation?.coordinate, timeZone: resolveWeatherTimeZone(currentWeather.countryCode, ambientLocation?.timezone ?? currentWeather.timezone) }, Platform.OS !== "ios");
  const readHeaderRef = useRef<View>(null);
  const readPlanRef = useRef<View>(null);
  const [readRegions, setReadRegions] = useState<Record<string, AmbientReadRegion>>({});
  const ambientScrollOffset = useRef(new Animated.Value(0)).current;
  const [meteorScrollY, setMeteorScrollY] = useState(0);
  const [ambientScrolling, setAmbientScrolling] = useState(false);
  const androidInteraction = React.useMemo(() => ({ touchPulse: 0, scrolling: ambientScrolling }), [ambientScrolling]);
  const [mascotVisible, setMascotVisible] = useState(true);
  const mascotVisibleRef = useRef(true);
  const ambientScrollRef = useRef(0);
  const measureReadArea = useCallback((id: string, node: Pick<View, "measureInWindow"> | null) => {
    if (Platform.OS !== "ios") return;
    node?.measureInWindow((x, y, width, height) => surfaceRef.current?.measureInWindow((ox, oy) => {
      const area = { x: x - ox, y: y - oy + ambientScrollRef.current, width, height };
      setReadRegions(previous => {
        const old = previous[id];
        return old && Object.keys(area).every(key => Math.abs(old[key as keyof AmbientReadRegion] - area[key as keyof AmbientReadRegion]) < .5) ? previous : { ...previous, [id]: area };
      });
    }));
  }, []);
  const forecastNow = useForecastNow();
  const routeNow = Date.now();
  const homeTiming = placeSearchOrigin ? getDestinationTiming(selectedDestinationTravelEstimate, homeSchedulePreference, homeDestinationPlace.timezone, routeNow, placeSearchOrigin.countryCode, homeDestinationPlace.countryCode, placeSearchOrigin.locationId) : undefined;
  const validHomeTiming = Boolean(homeTiming);
  const canComparePlaces = (Platform.OS === "ios" || Platform.OS === "android") && destinationReady && locationReady;
  const directMatch = canComparePlaces && homeDestinationMatchesOrigin(placeSearchOrigin, homeDestinationPlace);
  const lookupPremise = canComparePlaces && !directMatch && weatherLocationMode === "auto"
    && needsHomePremiseLookup(placeSearchOrigin, homeDestinationPlace);
  const { latitude, longitude } = homeDestinationPlace.coordinate;
  const pointKey = lookupPremise ? latitude + "," + longitude : "";
  const [resolvedPremise, setResolvedPremise] = useState<{ key: string; aliases: string[] } | null>(null);
  useEffect(() => {
    if (!pointKey) return;
    let active = true;
    void getDeviceAddressAliases(latitude, longitude).then(aliases => {
      if (active) setResolvedPremise({ key: pointKey, aliases });
    });
    return () => { active = false; };
  }, [pointKey, latitude, longitude]);
  const sameHomePremise = directMatch || Boolean(lookupPremise && resolvedPremise?.key === pointKey
    && placeSearchOrigin && homePremiseMatchesAlias(placeSearchOrigin.locationName, resolvedPremise.aliases));
  const sameHomeDestination = Boolean(sameHomePremise && placeSearchOrigin && homeSamePremiseCanHideRoute(
    placeSearchOrigin, homeDestinationPlace, homeSchedulePreference, selectedDestinationTravelEstimate,
    homeTiming?.targetAt, homeUpdateState?.leavingNowRoute, homeUpdateState?.scheduledRoutePointKey, routeNow,
  ));
  const targetMs = Date.parse(state.destinationCare.departureAdvice?.arrivalAt ?? "");
  const targetAt = destinationReady && Number.isFinite(targetMs) ? new Date(targetMs).toISOString() : undefined;
  const useOriginForSamePlace = sameHomeDestination && !targetAt;
  const outingWeather = destinationReady && !useOriginForSamePlace ? state.destinationCare.destinationWeather : currentWeather;
  const locationStatus = getHomeLocationStatus(locationReady, weatherLocationMode, currentWeather.locationId);
  const refreshMessage = currentWeatherPending ? "날씨 확인 중이에요" : refreshCompletedAt > Date.now() - 10_000 ? "방금 확인했어요" : "";
  const statusInline = nativeHome && fontScale <= 1.15 && layout.width >= (language === "ko" ? 350 : 390)
    && currentLocationName.length <= 9 && !currentWeather.locationId.startsWith("google-");
  const updateStatus = <HomeUpdateStatus active={homeMotionActive && !lowPowerMode} testID="home-weather-update"
    pending={currentWeatherPending} label={refreshMessage || locationStatus.value} color={theme.muted} />;
  const originBasis = locationStatus.value === "내 위치로 보는 중" ? "현재 위치" : locationStatus.value;
  const basisLabel = destinationReady && !useOriginForSamePlace
    ? !targetAt && nativeHome ? "목적지 현재 날씨" : homeSchedulePreference.timeBasis === "arrival" ? "도착 기준" : "도착 예상"
    : originBasis;
  const rainContext = { locationId: outingWeather.locationId, targetAt, basisLabel };
  const rainForecast = buildRainForecast(outingWeather, rainContext, forecastNow);
  const preparation = buildHomePreparation(outingWeather, targetAt, destinationReady, forecastNow, value => formatTemperature(value, temperatureUnit));
  const preparationStatus = useOriginForSamePlace && preparation.status === "도착 시각 미확인 · 현재 기준" ? "" : preparation.status;
  const preparationBasisInline = density.compact && destinationReady && preparationStatus === "도착 시각 미확인 · 현재 기준";
  const preparationPending = !useOriginForSamePlace && destinationWeatherPending;
  const reliableWeather = snapshotReliable(currentWeather, forecastNow);
  // Clothing and props share the card's scoped place/time, not origin weather.
  // Android's mascot is beside the current-weather reading; never decorate it
  // with another destination's forecast. The existing iOS scope stays intact.
  const mascotWeather = androidHome ? currentWeather : state.outfitContext?.weather ?? state.weather;
  const mascotCurrent = mascotWeather.current;
  const mascotReliable = snapshotReliable(mascotWeather, forecastNow)
    && (androidHome || (state.outfitContext?.reliable ?? true));
  const mascotClothing = resolveMascotClothing(state.outfit, {
    reliable: mascotReliable,
    currentAvailable: (!androidHome ? state.outfitContext?.currentAvailable : undefined) ?? (mascotCurrent.tempAvailable !== false && Number.isFinite(mascotCurrent.tempC)),
    pending: androidHome ? currentWeatherPending : isWeatherLoading,
    weatherSnapshotId: mascotWeather.id ?? mascotWeather.locationId,
  });
  const mascotState = withMascotClothing(resolveHomeMascotState({
    condition: mascotCurrent.atmosphere?.kind ?? mascotCurrent.condition,
    reliable: mascotReliable && !mascotWeather.locationUnverified && mascotWeather.source !== "fallback" && mascotCurrent.atmosphere?.conditionAvailable !== false,
    pending: androidHome ? currentWeatherPending : isWeatherLoading,
    tempC: mascotCurrent.tempC,
    tempAvailable: mascotCurrent.tempAvailable,
    daylight: mascotWeather.locationId === currentWeather.locationId ? ambientDaylight.phase : "unknown",
  }), mascotClothing);
  // Share the full weather summary's height, rather than adding a separate row.
  const mascotSize = Math.min(density.mascotMax, layout.width < 360 ? (density.compact ? 110 : 152) : layout.width < 390 ? 152 : 176, Math.max(0, layout.width - 2 * layout.screenHorizontalPadding));
  // Keep the decoration within the existing weather row and leave the text
  // the entire width when a narrow pane or accessibility text needs it.
  const androidMascotSize = androidHome && fontScale <= 1.3 && layout.width >= 320
    ? Math.min(layout.isShort ? 148 : 176, Math.floor((layout.width - 2 * layout.screenHorizontalPadding) * (fontScale > 1.1 ? 0.37 : 0.45)))
    : 0;
  const sceneSize = androidHome ? androidMascotSize : mascotSize;
  const onAndroidMascotScroll = (event: import("react-native").NativeSyntheticEvent<import("react-native").NativeScrollEvent>) => {
    const visible = event.nativeEvent.contentOffset.y < 220;
    if (visible !== mascotVisibleRef.current) { mascotVisibleRef.current = visible; setMascotVisible(visible); }
  };
  useEffect(() => {
    if (!__DEV__) return;
    try {
      new File(Paths.cache, "ambient-home-solar-debug-20261010.json").write(JSON.stringify({
        reliable: reliableWeather && !isWeatherLoading ? 1 : 0,
        clear: current.condition === "clear" ? 1 : 0,
        solarPhase: { unknown: 0, night: 1, twilight: 2, day: 3 }[ambientDaylight.phase],
      }));
    } catch { /* Numeric diagnosis cannot affect the actual weather policy. */ }
  }, [reliableWeather, isWeatherLoading, current.condition, ambientDaylight.phase]);
  const outfitSummary = summarizeHomeOutfit(state.outfit.decisionText, forecastNow, outfitAttributionWeather.timezone);
  const companionMessage = nativeHome && HOME_OUTFIT_CARD_VISIBLE
    ? additionalPlanAdvice(
        summarizeHomeOutfit(preparation.copy, forecastNow, outingWeather.timezone),
        buildOutfitPreview(outfitSummary, state.outfitContext?.status),
      )
    : preparation.copy;
  const companionBasis = `${preparation.basis === "목적지 도착 무렵" && homeSchedulePreference.timeBasis === "departure" ? "목적지 도착 예상" : preparation.basis}${targetAt && preparation.basis === "목적지 도착 무렵" ? ` · ${forecastTime(targetMs, outingWeather)}` : ""}`;
  const compactSameDestination = sameHomeDestination;
  const departureSummary = compactSameDestination ? { value: weatherLocationMode === "manual" ? "선택한 위치와 같은 곳" : "현재 위치와 같은 곳", body: "", soon: false } : getHomeDepartureSummary(
    state.destinationCare,
    destinationReady,
    homeDepartureAt,
    forecastNow,
    homeSchedulePreference.timeBasis,
  );
  const routeAdvice = state.destinationCare.departureAdvice;
  const plansArrival = homeSchedulePreference.timeBasis === "arrival";
  const routeArrivalLabel = routeAdvice?.arrivalAt
    ? plansArrival ? `목표 도착 ${routeAdvice.targetArrivalTime}` : `${forecastTime(Date.parse(routeAdvice.arrivalAt), outingWeather)} 도착 예상`
    : "";
  const routeTimeline = routeAdvice?.nowArrivalDescription ?? (routeArrivalLabel ? `${routeArrivalLabel} · 예상 소요 ${routeAdvice?.travelMinutes}분` : "");
  const departureExplanation = compactSameDestination ? "" : routeAdvice?.nowArrivalDescription ?? `${routeTimeline} · ${departureSummary.body} · ${routeAdvice?.routeMessage ?? "경로 확인 필요"}${routeAdvice?.routeUpdatedAt ? ` · 조회 ${forecastTime(Date.parse(routeAdvice.routeUpdatedAt), outingWeather)}` : ""}`;
  const stackedPlanControls = layout.width < (density.compact && fontScale <= 1.1 ? 350 : 390)
    || fontScale > (androidHome ? 1.15 : 1.3) || compactSameDestination;
  const planGap = nativeHome ? density.cardGap : spacing.md;
  const showDepartureExplanation = destinationReady && !compactSameDestination && (Boolean(routeAdvice?.nowArrivalDescription) || routeAdvice?.travelStatus !== "ready" || !/^\d{2}:\d{2}$/.test(departureSummary.value));
  const departureSummaryLabel = !plansArrival ? "도착 예상" : routeAdvice?.travelStatus === "ready" ? "추천 출발" : "출발 예상";
  const homeTimingText = /^\d{2}:\d{2}$/.test(departureSummary.value)
    ? !plansArrival ? `도착 예상 ${departureSummary.value}`
      : routeAdvice?.travelStatus === "ready" ? `추천 출발 ${departureSummary.value}`
      : `출발 예상 ${departureSummary.value}`
    : departureSummary.value;
  const routeStatus = homeRouteStatus(selectedDestinationTravelEstimate, routePending, validHomeTiming, routeAdvice?.routeUpdatedAt ? forecastTime(Date.parse(routeAdvice.routeUpdatedAt), outingWeather) : undefined, forecastNow);
  const routeNeedsRetry = !routePending && /실패|다시 확인/.test(routeStatus);
  const compactRouteRetriesHere = Platform.OS !== "ios" && density.compact && routeNeedsRetry && !compactSameDestination
    && departureSummary.value === "경로 확인 필요" && !routeAdvice?.nowArrivalDescription;
  const compactRoutePendingHere = density.compact && routePending && !validHomeTiming && departureSummary.value === "경로 확인 중"
    && !routeAdvice?.nowArrivalDescription;
  const departureDisplay = compactRouteRetriesHere && selectedDestinationTravelEstimate.status === "error" ? "경로 확인 실패" : departureSummary.value;
  const showPlanPreparation = destinationReady && !useOriginForSamePlace && (!density.compact
    || Boolean(targetAt && !preparationPending && (!preparation.status || preparation.status === "일부 예보 미확인") && !compactSameDestination));
  const showFullRouteExplanation = showDepartureExplanation && (!density.compact || Boolean(routeAdvice?.nowArrivalDescription));
  const showRouteRegion = destinationReady && !compactSameDestination && !compactRouteRetriesHere && !compactRoutePendingHere
    && (Platform.OS === "web" || routePending || showFullRouteExplanation || /이전 조회|실패|다시 확인/.test(routeStatus));
  const alertWeatherProvider = !isWeatherLoading && (state.weatherProvider.status !== "ready" || state.weatherProvider.retryable || state.weatherProvider.fallbackUsed);
  const selectedDestination = homeDestination ?? savedDestinations.find((destination) => destination.place.id === selectedDestinationPlace.id) ?? savedDestinations[0] ?? null;

  const refreshFromPull = useCallback(() => {
    pullRefreshObservedLoadingRef.current = false;
    pullRefreshRevisionRef.current = homeUpdateState?.currentWeatherRevision ?? 0;
    setRefreshCompletedAt(0);
    setIsPullRefreshing(true);
    onRefreshWeather();
  }, [onRefreshWeather, homeUpdateState?.currentWeatherRevision]);

  useEffect(() => {
    if (!isPullRefreshing) return;
    if (currentWeatherPending) {
      pullRefreshObservedLoadingRef.current = true;
      return;
    }
    if (pullRefreshObservedLoadingRef.current || (homeUpdateState?.currentWeatherRevision ?? 0) > pullRefreshRevisionRef.current) {
      setIsPullRefreshing(false);
      if (reliableWeather) setRefreshCompletedAt(Date.now());
    }
  }, [isPullRefreshing, currentWeatherPending, reliableWeather, homeUpdateState?.currentWeatherRevision]);

  useEffect(() => {
    if (!refreshCompletedAt) return;
    const timer = setTimeout(() => setRefreshCompletedAt(0), 10_000);
    return () => clearTimeout(timer);
  }, [refreshCompletedAt]);

  // In a narrow pane the location row needs the full width below the bell.
  const narrowHeader = Platform.OS === "ios" && !statusInline && layout.width < 320 * Math.max(1, fontScale);
  const wordmarkWidth = narrowHeader
    ? Math.max(1, Math.min(180, layout.width - 2 * layout.screenHorizontalPadding - 44 - spacing.xs))
    : undefined;
  const notificationBell = (
    <NotificationBellButton
      unreadCount={unreadNotificationCount}
      smartCareEnabled={smartCareEnabled}
      theme={theme}
      onPress={() => onNavigate("H3")}
    />
  );

  return (
    <View ref={surfaceRef} collapsable={false} {...(Platform.OS === "ios" ? {
      // RN's native phased touch events observe input before child bubbling.
      // They never claim the scroll/button responder or stop propagation.
      onTouchStartCapture: (event: import("react-native").GestureResponderEvent) => {
        touchEvidence.current.down++;
        writeAmbientTouchEvidence(touchEvidence.current, "start-received");
        touchController.down(sampleTouch(event), done => surfaceRef.current?.measureInWindow(done));
      },
      onTouchMoveCapture: (event: import("react-native").GestureResponderEvent) => { touchEvidence.current.move++; if (touchEvidence.current.move === 1) writeAmbientTouchEvidence(touchEvidence.current, "move-received"); touchController.move(sampleTouch(event)); },
      onTouchEndCapture: () => { touchEvidence.current.up++; writeAmbientTouchEvidence(touchEvidence.current, "end-received"); touchController.up(); },
      onTouchCancelCapture: () => { touchEvidence.current.cancel++; writeAmbientTouchEvidence(touchEvidence.current, "cancel-received"); touchController.cancel(); },
    } : androidHome ? {} : { onTouchStart: () => setTouchPulse(value => value + 1) })} style={[styles.screenWrap, { backgroundColor: nativeHome ? "transparent" : theme.background }]}>
      <HomeAmbientPortal enabled={nativeHome} interaction={androidHome ? androidInteraction : { contentOrigin: { x: ambientInsets.left, y: ambientInsets.top }, touchPulse, touchContact, touchPoint, onLowPowerChange: setLowPowerMode, readingAreas: Object.values(readRegions), scrollOffset: ambientScrollOffset, meteorScrollY, scrolling: ambientScrolling }}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <AmbientSurfaceBackground contentOrigin={Platform.OS === "ios" ? { x: ambientInsets.left, y: ambientInsets.top } : undefined} condition={current.condition} theme={theme} windMs={current.windMs} precipitationMm={current.precipitationMm} reliable={reliableWeather && !currentWeatherPending} touchPulse={touchPulse} touchContact={touchContact} touchPoint={touchPoint} lowPowerMode={lowPowerMode} onLowPowerChange={setLowPowerMode} daylight={ambientDaylight} readingAreas={Object.values(readRegions)} scrollOffset={ambientScrollOffset} meteorScrollY={meteorScrollY} scrolling={ambientScrolling} />
      </View>
      </HomeAmbientPortal>
      <AmbientHomeScrollView
        testID="home-scroll"
        onLayout={event => setScrollHeight(event.nativeEvent.layout.height)}
        scrollEventThrottle={Platform.OS === "ios" || androidHome ? 64 : undefined}
        onScroll={Platform.OS === "ios" ? Animated.event([{ nativeEvent: { contentOffset: { y: ambientScrollOffset } } }], { useNativeDriver: true, listener: event => { ambientScrollRef.current = (event as import("react-native").NativeSyntheticEvent<import("react-native").NativeScrollEvent>).nativeEvent.contentOffset.y; const visible = ambientScrollRef.current < 300; if (visible !== mascotVisibleRef.current) { mascotVisibleRef.current = visible; setMascotVisible(visible); } } }) : androidHome ? onAndroidMascotScroll : undefined}
        onScrollBeginDrag={() => { touchController.cancel(); if (Platform.OS === "ios" || androidHome) setAmbientScrolling(true); }}
        onScrollEndDrag={event => { if (Platform.OS === "ios") { setMeteorScrollY(ambientScrollRef.current); if (!event.nativeEvent.velocity?.y) setAmbientScrolling(false); } else if (androidHome) setAmbientScrolling(false); }}
        onMomentumScrollEnd={() => { if (Platform.OS === "ios") { setMeteorScrollY(ambientScrollRef.current); setAmbientScrolling(false); } else if (androidHome) setAmbientScrolling(false); }}
        onMomentumScrollBegin={() => { touchController.cancel(); if (Platform.OS === "ios" || androidHome) setAmbientScrolling(true); }}
        onContentSizeChange={(_, height) => setContentHeight(height)}
        style={styles.homeScroll}
        contentContainerStyle={[
          styles.homeContent,
          {
            maxWidth: layout.contentMaxWidth,
            gap: nativeHome ? 0 : Math.max(layout.isShort ? 6 : 8, layout.homeContentGap),
            paddingHorizontal: layout.screenHorizontalPadding,
            // Align the first line of each primary tab.
            paddingTop: nativeHome ? viewportSpacing.topPadding : layout.weatherTopPadding + (44 - pageStyles.title.lineHeight) / 2,
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isPullRefreshing}
            onRefresh={refreshFromPull}
            tintColor={theme.clear}
            colors={[theme.clear]}
            progressBackgroundColor={theme.cardStrong}
          />
        }
      >
        <View ref={readHeaderRef} onLayout={() => measureReadArea("header", readHeaderRef.current)} style={[styles.topBar, nativeHome && { marginBottom: viewportSpacing.contentGap }]}>
          <View style={styles.iosLocationHeader}>
            <View style={narrowHeader && [styles.topBar, { alignItems: "center" }]}>
              {IosHomeWordmark ? <IosHomeWordmark theme={theme} width={wordmarkWidth} /> : <RawText accessibilityLabel="WeatherON" style={[styles.homeWordmark, { color: theme.muted }]}>Weather<RawText style={{ color: ambientPalette(theme).wordmarkOn }}>ON</RawText></RawText>}
              {narrowHeader && notificationBell}
            </View>
            <View style={narrowHeader ? { alignItems: "stretch" } : { flexDirection: "row", alignItems: "center" }}>
              <FeedbackPressable accessibilityRole="button" accessibilityLabel={`${currentLocationName}, ${locationStatus.value}, 위치 변경`} onPress={() => onNavigate("H2")} style={[styles.homeLocationAction, { flex: statusInline || narrowHeader ? undefined : 1, flexShrink: 1 }]}>
                <Image source={ambientUiIcons.location} style={{ width: 18, height: 18, tintColor: theme.clear }} />
                <RawText style={[styles.iosLocationName, { color: theme.text }, statusInline || Platform.OS === "ios" ? { flexShrink: 1 } : { flex: 1 }]} numberOfLines={narrowHeader && layout.width < 260 ? undefined : 2}>{currentLocationName}</RawText>
                {nativeHome && <Image source={ambientUiIcons.expand} style={{ width: 15, height: 15, tintColor: theme.clear }} />}
              </FeedbackPressable>
              {statusInline && <View style={{ flex: 1, marginLeft: 10, paddingTop: 4 }}>{updateStatus}</View>}
              <GoogleMapsAttribution provider={currentWeather.locationId.startsWith("google-") ? "google" : undefined} />
            </View>
            {!statusInline && updateStatus}
          </View>
          {!narrowHeader && notificationBell}
        </View>

        <View testID="home-decision-stack" style={styles.decisionStack}>
          <HomeDecisionHero
            mascot={Platform.OS === "ios" || androidMascotSize > 0 ? (
              <View>
                <HomeWeatherScene size={sceneSize} dark={theme.name === "dark"} weather={mascotState.weather} daylight={mascotState.daylight} />
                <HomeWeatherMascot state={mascotState} size={sceneSize} darkMode={theme.name === "dark"}
                  active={homeMotionActive} visible={mascotVisible} reducedMotion={reducedMotion}
                  wind={homeMascotWind(mascotCurrent.windMs, mascotState.weather !== "neutral" && mascotCurrent.windAvailable !== false)}
                  accentColor={theme.sky} lowPowerMode={lowPowerMode} scrolling={ambientScrolling} />
              </View>
            ) : null}
            onReadingRegion={measureReadArea}
            heroGap={viewportSpacing.heroGap}
            density={density}
            mascotSize={sceneSize}
            current={current}
            feelsLikeAvailable={hasFeelsLike(currentWeather)}
            isNight={isNight}
            companionMessage={nativeHome ? undefined : companionMessage}
            companionBasis={companionBasis}
            weatherStatus={nativeHome && !reliableWeather ? "최근 정보" : undefined}
            currentLocationName={currentLocationName}
            todayMinMax={todayMinMax}
            temperatureUnit={temperatureUnit}
            theme={theme}
            onOpenForecast={() => onNavigate("H6")}
          />
          {!nativeHome && <AppleWeatherAttribution modified source={currentWeather.source} />}
          {activeWeatherAlert ? (
            <SpecialWeatherAlertCard
              alert={activeWeatherAlert}
              additionalCount={Math.max(0, state.officialSpecialAlerts.length - 1)}
              compact={density.compact}
              theme={theme}
              onPress={() => onNavigate("H3")}
            />
          ) : null}
          {(Platform.OS === "ios" || androidHome) && placeSearchOrigin?.countryCode === "JP" && state.japanWeatherAlerts
            && state.japanWeatherAlerts.locationId === placeSearchOrigin.locationId ? (
            <JapanWeatherAlertCard key={placeSearchOrigin.locationId} result={state.japanWeatherAlerts} now={forecastNow} theme={theme} />
          ) : null}
        </View>

        <HomeCards planFirst={planFirst} spacer={cardSpacer} outfit={HOME_OUTFIT_CARD_VISIBLE ? (
          <HomeOutfitPreviewCard entranceOrder={planFirst ? 2 : 1} onReadingLayout={event => { if (Platform.OS === "ios") { const area = { ...event.nativeEvent.layout }; setReadRegions(old => ({ ...old, "outfit-card": area })); } }} viewportSpacing={viewportSpacing} density={density} outfit={state.outfit} summary={outfitSummary} locationName={outfitAttributionWeather.locationName} weatherBasis={outfitAttributionWeather.locationId === state.destinationCare.originWeather.locationId ? originBasis : "목적지"} forecastStatus={state.outfitContext?.status ?? "제공된 예보 기준"} theme={theme} onPress={() => onNavigate("C1")} />
        ) : null}>
        <View
          ref={readPlanRef} onLayout={() => measureReadArea("plan", readPlanRef.current)}
          testID="home-plan-card"
          style={[
            styles.homePlanCard,
            {
              paddingVertical: nativeHome ? viewportSpacing.planPadding : layout.homePanelPadding,
              marginTop: nativeHome && !density.compact ? 4 : 0,
              gap: planGap,
              paddingHorizontal: nativeHome ? (layout.width < 260 ? 10 : 20) : 0,
              backgroundColor: androidHome ? theme.card : "transparent",
              borderColor: theme.border,
              borderRadius: nativeHome ? 24 : undefined,
            },

          ]}
        >
          {Platform.OS === "ios" ? <HomePlanMaterial theme={theme} /> : null}
          <AmbientReveal testID="home-plan-content" order={planFirst ? 1 : 2} style={{ gap: planGap }}>
          <AmbientChange changeKey={`${selectedDestination?.place.id}:${departureSummary.value}`} testID="home-plan-controls" style={nativeHome ? { flexDirection: stackedPlanControls ? "column" : "row", alignItems: stackedPlanControls ? "stretch" : "center", gap: density.compact ? 8 : 14 } : undefined}>
          <View style={{ flex: nativeHome && stackedPlanControls ? undefined : 1, minWidth: 0 }}>
          <DestinationSelectorCard
            savedDestinations={savedDestinations}
            selectedDestinationId={selectedDestination?.place.id}
            theme={theme}
            onSelect={onSelectHomeDestinationPlace}
            onAdd={() => onNavigate("P1")}
            targetTime={nativeHome && !compactSameDestination && homeSchedulePreference.timeBasis === "arrival" && routeAdvice?.travelStatus === "ready" && !routeAdvice.nowArrivalDescription && /^\d{2}:\d{2}$/.test(departureSummary.value) ? routeAdvice.targetArrivalTime : undefined}
          />
          </View>
          {destinationReady ? (
            <HomeValueTransition testID="home-departure-control" style={nativeHome ? { minWidth: 0, flexShrink: 1, maxWidth: stackedPlanControls ? "100%" : "48%" } : undefined} value={nativeHome ? "" : `${selectedDestination?.place.id}:${departureSummary.value}`}>
              <FeedbackPressable
                accessibilityRole="button"
                accessibilityState={{ busy: routePending && !compactSameDestination }}
                accessibilityLabel={compactSameDestination ? departureSummary.value : compactRouteRetriesHere ? `${routeStatus}. ${departureExplanation}` : [homeTimingText, departureExplanation].filter(Boolean).map(text => translateText(text, language)).join(". ") + (Platform.OS === "ios" && selectedDestination ? `. ${selectedDestination.place.name}, ${translateText("일정 보기", language)}` : "")}
                onPress={compactRouteRetriesHere ? onRefreshWeather : () => {
                  if (Platform.OS === "ios" && selectedDestination) onSelectDestinationPlace(selectedDestination.place);
                  onNavigate(destinationReady ? "G2" : "P1");
                }}
                style={[styles.iosDeparture, { borderColor: theme.border }, isHomeTightLayout(layout) && styles.iosDepartureCompact, nativeHome && [styles.ambientDepartureChip, { borderWidth: 0, paddingHorizontal: 0, borderTopWidth: 0 }], androidHome && { minHeight: 48 }, density.compact && { paddingVertical: 2 }]}
              >
                {compactRoutePendingHere ? <HomeUpdateStatus active={homeMotionActive && !lowPowerMode} testID="home-route-update" pending={true} label={departureDisplay} color={theme.muted} /> : <View style={styles.ambientDepartureRow}>
                  {!nativeHome ? <Image source={ambientUiIcons.time} style={{ width: 24, height: 24, tintColor: theme.muted }} /> : null}
                  <View style={nativeHome ? styles.ambientDepartureInline : { flex: 1, minWidth: 0 }}>
                    {!nativeHome && !compactSameDestination ? <Text style={[styles.iosSecondaryText, { color: theme.muted }]}>{departureSummaryLabel}</Text> : null}
                    {nativeHome && homeTimingText !== departureSummary.value && !compactRouteRetriesHere ? (
                      <View style={{ flexShrink: 1, alignItems: stackedPlanControls ? "flex-start" : "flex-end" }}>
                        <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18, fontWeight: "600" }}>{departureSummaryLabel}</Text>
                        <RawText testID="home-plan-clock" style={[styles.ambientDepartureValue, { color: theme.actionFill, fontSize: 30, lineHeight: 35, fontWeight: "700" }]}>
                          {departureSummary.value}<RawText style={{ fontSize: 19 }}> ›</RawText>
                        </RawText>
                      </View>
                    ) : (
                      <Text style={[styles.ambientDepartureValue, { color: theme.clear }]}>{compactRouteRetriesHere ? departureDisplay : nativeHome ? homeTimingText : departureDisplay}{Platform.OS === "ios" || compactRouteRetriesHere ? " ›" : ""}</Text>
                    )}
                  </View>
                </View>}
                {!nativeHome && departureExplanation ? <Text style={[styles.iosSecondaryText, { color: theme.muted }]}>{departureExplanation}</Text> : null}
              </FeedbackPressable>
            </HomeValueTransition>
          ) : null}
          </AmbientChange>
          <GoogleMapsAttribution provider={homeDestinationPlace.provider === "google" ? "google" : selectedDestinationTravelEstimate.provider} />
          {nativeHome && showPlanPreparation && companionMessage ? <AmbientChange changeKey={`${selectedDestination?.place.id}:${companionMessage}`} order={1} testID="home-plan-preparation" style={{ gap: 6 }}>
            <Text style={{ color: theme.text, fontSize: 15, lineHeight: 21 }}>{companionMessage}</Text>
          </AmbientChange> : null}
          <HomeUpdateRegion testID="home-route-update-region" contentKey={homeDestinationPlace.id} spacing={planGap} visible={showRouteRegion}>
            {present => <View>
              <HomeUpdateStatus active={present && homeMotionActive && !lowPowerMode} testID="home-route-update" pending={routePending} label={routeStatus} color={theme.muted} onRetry={!routePending && /실패|다시 확인/.test(routeStatus) ? onRefreshWeather : undefined} />
              {nativeHome && showFullRouteExplanation ? <Text testID="home-departure-explanation" style={[styles.iosSecondaryText, { color: theme.muted }]}>{routeAdvice?.nowArrivalDescription ?? departureSummary.body}</Text> : null}
            </View>}
          </HomeUpdateRegion>
          {nativeHome ? <AmbientChange changeKey={`${selectedDestination?.place.id}:${preparation.evidence}:${rainForecast.maxProbability}`} order={2} testID="home-outing-check" style={{ gap: planGap }}>
            <HomeUpdateRegion testID="home-preparation-update-region" contentKey={homeDestinationPlace.id} spacing={planGap} visible={Boolean(preparationPending || (preparationStatus && !preparationBasisInline && !(density.compact && !destinationReady)))}>
              {present => <HomeUpdateStatus active={present && homeMotionActive && !lowPowerMode} testID="home-preparation-update" pending={preparationPending} label={preparationPending ? "목적지 날씨 확인 중" : preparationStatus} color={theme.muted} />}
            </HomeUpdateRegion>
            <FeedbackPressable accessibilityRole="button" accessibilityLabel={preparationStatus
              ? `${getDisplayLocationName(outingWeather.locationName)} ${basisLabel}. ${preparationStatus}. ${rainForecast.summary}. 강수 예보 보기`
              : `${getDisplayLocationName(outingWeather.locationName)} ${basisLabel}. ${rainForecast.summary}. 강수 예보 보기`} onPress={() => onOpenRainForecast?.(rainContext)} style={{ minHeight: androidHome ? 48 : 44, flexDirection: fontScale > 1.3 ? "column" : "row", alignItems: fontScale > 1.3 ? "flex-start" : "center", borderTopWidth: 1, borderTopColor: theme.border, gap: 8 }}>
              <Image accessibilityElementsHidden source={ambientUiIcons.droplet} style={{ width: 18, height: 18, tintColor: theme.sky }} />
              <RawText style={{ color: theme.sky, fontSize: 15, fontWeight: "500", lineHeight: 22, flexShrink: 1 }}>
                {[
                  translateText(preparation.evidence, language),
                  !preparation.rainEvidence && rainForecast.maxProbability !== undefined && rainForecast.reliable && rainForecast.covered
                    ? translateText("강수 최대 {0}%", language).replace("{0}", String(rainForecast.maxProbability)) : translateText("강수 예보", language),
                  preparationBasisInline ? translateText("현재 기준", language) : "",
                ].filter(Boolean).join(" · ")} ›
              </RawText>
            </FeedbackPressable>
            {androidHome && destinationReady && preparation.rainEvidence && state.weather.locationId === outingWeather.locationId ? (
              <FeedbackPressable accessibilityRole="button" accessibilityLabel="우산 추천" onPress={() => onNavigate("H4")} style={{ minHeight: 48, justifyContent: "center" }}>
                <Text style={{ color: theme.gold, fontSize: 15 }}>{translateText("우산 추천", language)}{" ›"}</Text>
              </FeedbackPressable>
            ) : null}
          </AmbientChange> : destinationReady && homeDecision ? <HomeValueTransition value={`${selectedDestination?.place.id}:${state.destinationCare.destinationWeather.current.rainProbabilityPct}:${homeDecision.rainCompactTitle}:${homeDecision.packTitle}`}>
          <View style={[styles.visualDecisionGrid, isHomeTightLayout(layout) && styles.visualDecisionGridCompact]}>
            <VisualDecisionCard
              label={"목적지 강수"}
              value={destinationReady ? `${state.destinationCare.destinationWeather.current.rainProbabilityPct}%` : "목적지 선택"}
              helper={"시간별 예보 보기"}
              accent={theme.muted}
              icon={ambientUiIcons.droplet}
              theme={theme}
              onPress={() => onNavigate(destinationReady ? "H5" : "P1")}
            />
            <VisualDecisionCard
              label={destinationReady ? "목적지 준비물" : "오늘 챙길 것"}
              value={homeDecision.packTitle}
              helper={homeDecision.packBody}
              accent={theme.gold}
              icon={homeDecision.packFocus === "umbrella" ? ambientUiIcons.umbrella : homeDecision.packIcon}
              theme={theme}
              onPress={() =>
                onNavigate(homeDecision.packFocus === "umbrella" ? (destinationReady ? "H4" : "P1") : "C1")
              }
            />
          </View>
          </HomeValueTransition> : null}
          </AmbientReveal>
        </View>
        </HomeCards>

        {alertWeatherProvider ? <View style={[styles.cardStack, Platform.OS === "ios" && { marginTop: viewportSpacing.contentGap }]}>
            <WeatherStatusPanel
              status={state.weatherProvider.status}
              message={state.weatherProvider.message}
              retryable={state.weatherProvider.retryable}
              loading={isWeatherLoading}
              onSetMode={onSetWeatherProviderMode}
              onRetry={onRefreshWeather}
            />
        </View> : null}
        <WeatherAttributionFooter openMeteoTimezone appleModified
          appleSource={needsAppleWeatherFooter ? "weatherkit" : undefined}
          onLayout={event => setWeatherCreditHeight(event.nativeEvent.layout.height)} />
      </AmbientHomeScrollView>
    </View>
  );
}

function getHomeLocationStatus(
  locationReady: boolean,
  weatherLocationMode: P0ScreenProps["weatherLocationMode"],
  locationId: string,
): { value: string; tone: "clear" | "sky" | "warm" } {
  if (locationId === defaultSeoulWeatherLocation.locationId) return { value: "기본 위치", tone: "sky" };
  if (locationReady && weatherLocationMode === "auto") return { value: "내 위치로 보는 중", tone: "clear" };
  if (weatherLocationMode === "manual") return { value: "직접 고른 지역", tone: "sky" };
  return { value: "위치 확인 필요", tone: "warm" };
}

function isHomeTightLayout(layout: ResponsiveLayout) {
  return layout.isShort || (layout.isNarrow && layout.homeCompact);
}

function DestinationSelectorCard({
  targetTime,
  savedDestinations,
  selectedDestinationId,
  theme,
  onSelect,
  onAdd,
}: {
  savedDestinations: P0ScreenProps["savedDestinations"];
  targetTime?: string;
  selectedDestinationId?: string;
  theme: AppTheme;
  onSelect: (place: P0ScreenProps["selectedDestinationPlace"]) => void;
  onAdd: () => void;
}) {
  const hasDestinations = savedDestinations.length > 0;
  const selectedDestination = savedDestinations.find((destination) => destination.place.id === selectedDestinationId) ?? savedDestinations[0];
  const [selectorOpen, setSelectorOpen] = useState(false);
  const selectionFeedback = useConfirmedOptionFeedback(selectedDestination?.place.id ?? "");
  const android = Platform.OS === "android";
  const native = Platform.OS === "ios" || android;
  const reducedMotion = useReducedMotion();

  return (
    <View style={styles.destinationSelectorCard}>
      {!hasDestinations ? (
        <FeedbackPressable
          accessibilityLabel="자주 가는 곳 추가"
          accessibilityRole="button"
          onPress={onAdd}
          style={styles.destinationEmptySelector}
        >
          <Image source={ambientUiIcons.add} style={{ width: 24, height: 24, tintColor: theme.clear }} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={[styles.destinationEmptyTitle, { color: theme.clear }]}>자주 가는 곳 추가</Text>
            <Text style={[styles.destinationEmptyBody, { color: theme.subtle }]}>날씨와 출발 시간을 맞춰드림</Text>
          </View>
        </FeedbackPressable>
      ) : (
        <FeedbackPressable
          accessibilityLabel={[`오늘의 목적지 ${selectedDestination.place.name}. 저장한 목적지 목록 열기`, targetTime ? `목표 도착 ${targetTime}` : ""].filter(Boolean).join(" · ")}
          accessibilityRole="button"
          accessibilityState={{ expanded: selectorOpen }}
          onPress={() => setSelectorOpen(true)}
          style={({ pressed }) => [
            styles.destinationSelectButton,
            { backgroundColor: "transparent", borderColor: "transparent" },
            native && { minHeight: android ? 48 : 44, paddingHorizontal: 0 },
            native && { gap: 6 },
            { transform: [{ scale: pressed && reducedMotion === false ? 0.98 : 1 }] },

          ]}
        >

          <View style={[styles.destinationSelectCopy, native && { flex: 0, flexShrink: 1 }]}>
            <View style={styles.destinationChipTitleRow}>
              <Image source={ambientUiIcons.location} resizeMode="contain" style={[styles.destinationSelectIcon, { tintColor: theme.clear }]} />
              <RawText style={[styles.destinationChipTitle, { color: theme.text }, native && {
                flex: 0, flexShrink: 1, fontSize: 20, lineHeight: 28, fontWeight: "700",
              }]} numberOfLines={native ? 2 : 1}>{selectedDestination.place.name}</RawText>
              <Image source={ambientUiIcons.expand} style={{ width: 17, height: 17, tintColor: theme.muted, flexShrink: 0 }} />
            </View>
            {targetTime ? <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{`목표 도착 ${targetTime}`}</Text> : null}
          </View>
        </FeedbackPressable>
      )}

      <BottomSheet visible={selectorOpen} onClose={() => { selectionFeedback.cancel(); setSelectorOpen(false); }} accessibilityLabel="저장한 목적지 선택 시트">
        <View style={styles.destinationSheetHeader}>
          <Text style={[styles.destinationSheetTitle, { color: theme.text }]}>목적지 선택</Text>
          <Text style={[styles.destinationSheetCaption, { color: theme.muted }]}>저장한 {savedDestinations.length}곳 중 오늘 갈 곳을 선택</Text>
        </View>
        <View style={[styles.destinationSheetList, { borderColor: theme.border }, Platform.OS === "ios" && { borderWidth: 0, borderRadius: 0 }]}>
          {savedDestinations.map((destination, index) => {
            const selected = destination.place.id === selectedDestination.place.id;
            if (Platform.OS === "ios") return <IosSelectionRow key={destination.place.id} rawLabel label={destination.place.name} description={[destination.label ? getDestinationLabelText(destination.label) : "", getDestinationSelectorMeta(destination.place)].filter(Boolean).join(" · ")} icon={getDestinationTypeIcon(destination.place)} selected={selected} last={index === savedDestinations.length - 1} onPress={() => {
              selectionFeedback.request(destination.place.id);
              setSelectorOpen(false);
              onSelect(destination.place);
            }} />;
            return (
              <FeedbackPressable
                key={destination.place.id}
                accessibilityLabel={`${destination.place.name} 목적지${selected ? ", 현재 선택됨" : " 선택"}`}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                  setSelectorOpen(false);
                  onSelect(destination.place);
                }}
                style={[
                  styles.destinationSheetOption,
                  index < savedDestinations.length - 1 ? { borderBottomColor: theme.border, borderBottomWidth: 1 } : null,
                  selected ? { backgroundColor: theme.cardMuted } : null,
                ]}
              >
                <View style={[styles.destinationSheetIconFrame, { backgroundColor: `${theme.clear}18` }]} accessibilityElementsHidden>
                  <Image source={getDestinationTypeIcon(destination.place)} resizeMode="contain" style={[styles.destinationSheetIcon, { tintColor: theme.clear }]} />
                </View>
                <View style={styles.destinationSelectCopy}>
                  <View style={styles.destinationChipTitleRow}>
                    {destination.label ? <DestinationLabelPill label={destination.label} theme={theme} /> : null}
                    <RawText style={[styles.destinationSheetOptionTitle, { color: selected ? theme.clear : theme.text }]} numberOfLines={1}>{destination.place.name}</RawText>
                  </View>
                  <Text style={[styles.destinationSheetOptionMeta, { color: theme.subtle }]} numberOfLines={1}>{getDestinationSelectorMeta(destination.place)}</Text>
                </View>
                {selected ? <Image source={uiIconAssets.check} resizeMode="contain" style={[styles.destinationSheetCheck, { tintColor: theme.clear }]} /> : null}
              </FeedbackPressable>
            );
          })}
        </View>
        <FeedbackPressable
          accessibilityLabel="새 목적지 추가"
          accessibilityRole="button"
          onPress={() => {
            setSelectorOpen(false);
            onAdd();
          }}
          style={[styles.destinationSheetAddButton, { backgroundColor: `${theme.gold}18`, borderColor: theme.gold }]}
        >
          <Text style={[styles.destinationSheetAddText, { color: theme.gold }]}>새 목적지 추가</Text>
        </FeedbackPressable>
      </BottomSheet>
    </View>
  );
}

function DestinationLabelPill({ label, theme }: { label: DestinationLabel; theme: AppTheme }) {
  return (
    <View style={[styles.destinationLabelPill, { backgroundColor: `${theme.clear}18` }]}>
      <Text style={[styles.destinationLabelText, { color: theme.clear }]}>{getDestinationLabelText(label)}</Text>
    </View>
  );
}

function getDestinationSelectorMeta(place: P0ScreenProps["selectedDestinationPlace"]) {
  const addressParts = place.address.replace(/,/g, " ").split(" ").filter(Boolean);
  const city = addressParts.find((part) => !isSelectorAddressNoise(part));
  const category = getDestinationCategoryLabel(place.category);
  if (city) return `${trimSelectorAddress(city)} · ${category}`;
  if (place.countryCode === "GLOBAL") return `해외 · ${category}`;
  return category;
}

function isSelectorAddressNoise(value: string) {
  return value === "대한민국" || value === "한국" || value === "South" || value === "Korea";
}

function trimSelectorAddress(value: string) {
  return value.replace(/(특별자치시|특별자치도|광역시|특별시|시|군|구)$/u, "");
}

function getDestinationCategoryLabel(category: string) {
  if (category === "work") return "업무";
  if (category === "school") return "학교";
  if (category === "sports") return "스포츠";
  if (category === "mountain") return "산행";
  if (category === "beach") return "해변";
  if (category === "residential") return "주거지";
  if (category === "transit") return "교통";
  if (category === "medical") return "의료";
  if (category === "culture") return "문화";
  if (category === "religious") return "종교시설";
  if (category === "shopping") return "쇼핑";
  if (category === "leisure") return "여가";
  if (category === "dining") return "식음";
  if (category === "airport") return "공항";
  if (category === "hotel") return "숙소";
  return "목적지";
}

function getDestinationTypeIcon(place: P0ScreenProps["selectedDestinationPlace"]) {
  const kind = getDestinationVisualKind(place);
  if (kind === "church") return uiIconAssets.placeChurch;
  if (kind === "temple") return uiIconAssets.placeTemple;
  if (kind === "hospital") return uiIconAssets.placeMedical;
  if (["airport", "bus", "ferry", "metro", "rail", "transit"].includes(kind)) return uiIconAssets.placeTransit;
  if (kind === "residential") return uiIconAssets.placeHome;
  if (["office", "school", "museum", "convention", "shopping", "hotel", "culture", "work"].includes(kind)) return uiIconAssets.placeBuilding;
  if (["baseball", "football", "arena", "mountain", "beach", "park", "amusement", "camping", "ski", "leisure", "sports"].includes(kind)) return uiIconAssets.placeOutdoors;
  if (kind === "dining") return uiIconAssets.placeDining;
  return uiIconAssets.pin;
}

function buildHomeDecision(
  care: P0ScreenProps["state"]["destinationCare"],
  destinationReady: boolean,
  temperatureUnit: P0ScreenProps["temperatureUnit"],
) {
  const targetArrivalTime = care.departureAdvice?.targetArrivalTime ?? "13:00";
  const travelMinutes = care.departureAdvice?.travelMinutes;
  const routeTimingReady = typeof travelMinutes === "number";
  const departureTime = routeTimingReady
    ? care.departureAdvice?.recommendedDepartureTime ?? subtractMinutes(targetArrivalTime, travelMinutes)
    : "계산 중";
  const routeStatusLabel = care.departureAdvice?.routeMessage ?? getRouteStatusLabel(care.departureAdvice?.travelStatus);
  const destinationDiff = destinationReady
    ? buildDestinationDiff(care, temperatureUnit)
    : {
        title: "아직 고른 곳 없음",
        body: "목적지를 고르면 출발 시간까지 챙겨드림",
      };
  const rainWindow = destinationReady
    ? buildRainWindow(care)
    : {
        title: "목적지 고르면 안내 시작",
        body: "가는 곳 기준으로 비 시작과 잦아드는 때를 알려드림",
        compactTitle: "대기",
        compactBody: "목적지 추가",
      };

  return {
    departureTime,
    departureBody: destinationReady
      ? routeTimingReady
        ? `${targetArrivalTime} 도착 · 이동 ${travelMinutes}분 · ${routeStatusLabel}`
        : `${targetArrivalTime} 도착 · 해외 경로 확인 전`
      : "현재 위치 날씨를 보고 있음 · 목적지를 고르면 출발 시간까지 챙겨드림",
    destinationTitle: destinationDiff.title,
    destinationBody: destinationDiff.body,
    rainTitle: rainWindow.title,
    rainBody: destinationReady ? rainWindow.body : rainWindow.body,
    rainCompactTitle: rainWindow.compactTitle,
    rainCompactBody: rainWindow.compactBody,
    ...buildPackDecision(destinationReady ? care.destinationWeather : care.originWeather),
  };
}

function getRouteStatusLabel(status?: NonNullable<P0ScreenProps["state"]["destinationCare"]["departureAdvice"]>["travelStatus"]) {
  if (status === "ready") return "길 안내 준비됨";
  if (status === "error") return "길 안내 다시 확인 필요";
  return "길 찾는 중";
}

function buildDestinationDiff(
  care: P0ScreenProps["state"]["destinationCare"],
  temperatureUnit: P0ScreenProps["temperatureUnit"],
) {
  const origin = care.originWeather.current;
  const destination = care.destinationWeather.current;
  const tempDiff = Math.round(destination.tempC - origin.tempC);
  const rainDiff = Math.round(destination.rainProbabilityPct - origin.rainProbabilityPct);
  const windDiff = Number((destination.windMs - origin.windMs).toFixed(1));
  const titleParts = [
    formatTemperatureDelta(tempDiff, temperatureUnit),
    `${destination.rainProbabilityPct}%`,
  ];
  const diffParts = [
    rainDiff === 0 ? "강수 차이 없음" : `강수 ${rainDiff > 0 ? "+" : ""}${rainDiff}%`,
    windDiff === 0 ? "바람 차이 없음" : `바람 ${windDiff > 0 ? "+" : ""}${windDiff}m/s`,
  ];
  return {
    title: titleParts.join(" · "),
    body: `${getDisplayLocationName(care.originWeather.locationName)}과 비교 · ${diffParts.join(" · ")} · 가는 곳 기준으로 준비`,
  };
}

function buildRainWindow(care: P0ScreenProps["state"]["destinationCare"]) {
  const threshold = care.alertCondition?.rainThresholdPct ?? 50;
  const rainyHours = care.destinationWeather.hourly.filter((hour) => hour.rainProbabilityPct >= threshold || hour.precipitationMm > 0);
  if (rainyHours.length === 0) {
    const maxRain = Math.max(care.destinationWeather.current.rainProbabilityPct, ...care.destinationWeather.hourly.map((hour) => hour.rainProbabilityPct));
    return {
      title: `비 올 가능성 최대 ${Math.round(maxRain)}%`,
      body: `${care.name} 기준 ${threshold}% 미만 · 우산 알림은 잠시 쉬어감`,
      compactTitle: "비 소식 없음",
      compactBody: `최대 ${Math.round(maxRain)}%`,
    };
  }
  const firstRain = rainyHours[0];
  const lastRain = rainyHours[rainyHours.length - 1];
  return {
    title: `비 시작 ${formatHour(firstRain.time)} · 완화 ${formatHour(lastRain.time)}`,
    body: `${care.name}에 비 올 가능성 ${threshold}% 기준 · 알림 시간은 타임라인에서 바꿀 수 있음`,
    compactTitle: formatHour(lastRain.time),
    compactBody: `${formatHour(firstRain.time)} 시작`,
  };
}

function buildPackDecision(weather: P0ScreenProps["state"]["destinationCare"]["originWeather"]) {
  if ([weather.current.condition, ...weather.hourly.map((hour) => hour.condition)].some((condition) => condition === "hail" || condition === "storm-hail")) return { packTitle: "실외 이동 보류", packBody: "우박 신호 · 실내 대기 우선", packIcon: uiIconAssets.cloud, packTone: "warm" as const, packFocus: "outfit" as const };
  if (weather.current.rainProbabilityPct >= 50 || weather.current.precipitationMm > 0) {
    return { packTitle: "우산", packBody: "비 오기 전 챙기기", packIcon: uiIconAssets.umbrella, packTone: "sky" as const, packFocus: "umbrella" as const };
  }
  if (weather.current.windMs >= 7) {
    return { packTitle: "바람막이", packBody: "바람 막아줄 한 겹", packIcon: uiIconAssets.shirt, packTone: "warm" as const, packFocus: "outfit" as const };
  }
  if (weather.current.feelsLikeC <= 5) {
    return { packTitle: "겉옷", packBody: "쌀쌀함 막아줄 한 겹", packIcon: uiIconAssets.shirt, packTone: "warm" as const, packFocus: "outfit" as const };
  }
  return { packTitle: "가볍게", packBody: "가벼운 차림이면 충분", packIcon: uiIconAssets.check, packTone: "clear" as const, packFocus: "outfit" as const };
}

function getInfoAccent(theme: AppTheme): string {
  return theme.skyLite;
}

function getPackAccent(tone: ReturnType<typeof buildPackDecision>["packTone"], theme: AppTheme): string {
  if (tone === "sky") return getInfoAccent(theme);
  if (tone === "warm") return theme.warm;
  return theme.success;
}

function subtractMinutes(time: string, minutes: number) {
  const [hourText, minuteText] = time.split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return time;
  const dayMinutes = 24 * 60;
  const total = ((hour * 60 + minute - minutes) % dayMinutes + dayMinutes) % dayMinutes;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function formatHour(value: string) {
  const directTime = value.match(/(\d{1,2}):(\d{2})/);
  if (directTime) return `${directTime[1].padStart(2, "0")}:${directTime[2]}`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${String(date.getHours()).padStart(2, "0")}:00`;
}

function getTodayMinMax(
  weather: P0ScreenProps["state"]["destinationCare"]["originWeather"],
): { minTempC: number; maxTempC: number } | null {
  const today = weather.daily?.[0];
  if (today) {
    if (!dailyValueAvailable(today, "minTemp") || !dailyValueAvailable(today, "maxTemp") || today.minTempC > today.maxTempC) return null;
    return { minTempC: today.minTempC, maxTempC: today.maxTempC };
  }
  const temperatures = weather.hourly
    .filter(hour => hour.available?.temp !== false && Number.isFinite(hour.tempC))
    .map(hour => hour.tempC);
  if (!temperatures.length) return null;
  return { minTempC: Math.min(...temperatures), maxTempC: Math.max(...temperatures) };
}

function getHeroTemperatureRange(
  todayMinMax: { minTempC: number; maxTempC: number },
  temperatureUnit: P0ScreenProps["temperatureUnit"],
) {
  return `최고 ${formatTemperature(todayMinMax.maxTempC, temperatureUnit)} · 최저 ${formatTemperature(todayMinMax.minTempC, temperatureUnit)}`;
}

function HomeDecisionHero({
  onReadingRegion,
  heroGap = 14,
  density,
  mascotSize,
  mascot,
  current,
  feelsLikeAvailable,
  isNight,
  currentLocationName,
  companionMessage,
  companionBasis,
  weatherStatus,
  todayMinMax,
  temperatureUnit,
  theme,
  onOpenForecast,
}: {
  onReadingRegion?: (id: string, node: Pick<View, "measureInWindow"> | null) => void;
  heroGap?: number;
  density: ReturnType<typeof resolveHomeCardDensity>;
  mascotSize: number;
  mascot?: React.ReactNode;
  feelsLikeAvailable?: boolean;
  current: P0ScreenProps["state"]["destinationCare"]["originWeather"]["current"];
  isNight: boolean;
  currentLocationName: string;
  companionMessage?: string;
  companionBasis?: string;
  weatherStatus?: string;
  todayMinMax: { minTempC: number; maxTempC: number } | null;
  temperatureUnit: P0ScreenProps["temperatureUnit"];
  theme: AppTheme;
  onOpenForecast: () => void;
}) {
  const layout = useResponsiveLayout();
  const copyReadRef = useRef<View>(null);
  const detailsReadRef = useRef<View>(null);
  const companionReadRef = useRef<React.ElementRef<typeof Text>>(null);
  const android = Platform.OS === "android";
  const native = Platform.OS === "ios" || android;
  const condition = current.atmosphere?.conditionAvailable === false ? "unknown" : current.condition;
  const weatherIcon = ambientWeatherIcon(condition, isNight, theme);
  const temperature = current.tempAvailable !== false && Number.isFinite(current.tempC) ? formatTemperature(current.tempC, temperatureUnit) : "—";
  const feelsLike = feelsLikeAvailable !== false && Number.isFinite(current.feelsLikeC) ? `체감 ${formatTemperature(current.feelsLikeC, temperatureUnit)}` : "체감 정보 없음";
  const hasRainProbability = current.rainProbabilityAvailable !== false && Number.isFinite(current.rainProbabilityPct)
    && current.rainProbabilityPct >= 0 && current.rainProbabilityPct <= 100;
  const rain = hasRainProbability ? `강수 ${current.rainProbabilityPct}%` : "강수 확률 확인 중";
  const range = todayMinMax ? getHeroTemperatureRange(todayMinMax, temperatureUnit) : "";
  const { fontScale: heroFontScale } = useWindowDimensions();
  const stackedWeatherDetails = Platform.OS === "ios" && (heroFontScale > 1.3 || layout.width < (density.compact ? 320 : 360));
  // A reserved display region can leave a pane narrower than an ordinary phone.
  const weatherContentWidth = Math.max(0, layout.width - 2 * layout.screenHorizontalPadding);
  const characterWidth = mascot && !stackedWeatherDetails ? Math.min(mascotSize, weatherContentWidth) + (android ? 8 : 12) : 0;
  const temperatureSize = Math.min(density.compact ? density.heroTemperature : layout.isShort ? 84 : 96, Math.max(0, weatherContentWidth - characterWidth) / 2);
  // Android's larger font metrics need extra leading and enough room for
  // a sign or a three-digit Fahrenheit temperature beside the character.
  const displayScale = Math.min(heroFontScale, 1.3);
  const displaySize = Math.min(temperatureSize,
    Math.max(0, weatherContentWidth - characterWidth) / Math.max(2, temperature.length * 0.62 * displayScale));
  const temperatureLine = android ? Math.ceil(displaySize * 1.14) : density.compact ? density.heroLine : layout.isShort ? 84 : 92;
  const { language } = React.use(LocalizationContext);
  const companionCopy = companionMessage === "오늘 날씨에 맞춰, 나갈 준비를 함께해요." ? "나갈 준비를 함께해요." : companionMessage;
  // Translate the intact key first, then break at the first sentence boundary.
  // Longer translations and Dynamic Type can wrap beyond two lines without truncation.
  const iosCompanionCopy = translateText(companionCopy ?? "", language).replace(/([.!?])\s+|([。！？])(?=\S)/, "$1$2\n");
  // Weather is a compact reading cue; atmosphere belongs to the background.
  const heroIconSize = native ? 28 : 72;
  return (
      <View testID="home-weather" style={[styles.iosWeatherHero, { paddingVertical: native ? 2 : layout.homePanelPadding, gap: native ? heroGap : 8 }]}>
        <FeedbackPressable
          testID="home-weather-main"
          accessibilityRole="button"
          accessibilityLabel={[`${currentLocationName} ${temperature === "—" ? translateText("온도 정보 없음", language) : temperature}`,
            getConditionLabel(condition), feelsLike, weatherStatus, range, rain, "날씨 상세"]
            .filter((label): label is string => Boolean(label)).map(label => translateText(label, language)).join(", ")}
          onPress={onOpenForecast}
          style={[styles.iosWeatherMain, native && {
            flexDirection: stackedWeatherDetails ? "column" : "row",
            alignItems: stackedWeatherDetails ? "stretch" : "center",
            gap: android ? 8 : 12,
          }]}
        >
          <View testID="home-weather-summary" style={[styles.iosWeatherCopy, native && { flex: stackedWeatherDetails ? 0 : 1, minWidth: 0, gap: density.compact ? 4 : 8 }]}>
            <View ref={copyReadRef} onLayout={() => onReadingRegion?.("hero-copy", copyReadRef.current)} style={!native ? { gap: 2 } : undefined}>
              <HomeValueTransition value={`${temperature}:${temperatureUnit}`}>
                <Text testID="home-current-temperature" numberOfLines={Platform.OS === "ios" ? undefined : 1}
                  adjustsFontSizeToFit={Platform.OS !== "ios"} minimumFontScale={0.8} maxFontSizeMultiplier={native ? 1.3 : undefined}
                  style={[styles.iosTemperature, {
                    color: theme.text,
                    fontSize: native ? displaySize : layout.isShort ? 76 : 94,
                    lineHeight: native ? temperatureLine : layout.isShort ? 84 : 102,
                  }]}>{temperature}</Text>
              </HomeValueTransition>
              {!native ? <>
                <Text style={[styles.iosCondition, { color: theme.text }]}>{getConditionLabel(condition)}</Text>
                <Text style={[styles.iosSecondaryText, { color: theme.muted }]}>{range}</Text>
              </> : null}
            </View>
            {native ? <View ref={detailsReadRef} onLayout={() => onReadingRegion?.("hero-details", detailsReadRef.current)} testID="home-weather-details" style={{ minWidth: 0, gap: density.compact ? 2 : 5 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                {weatherIcon ? <Image testID="home-weather-status-icon" accessibilityElementsHidden importantForAccessibility="no" accessibilityIgnoresInvertColors source={weatherIcon.source} resizeMode="contain" style={{ tintColor: weatherIcon.tintColor, width: heroIconSize, height: heroIconSize }} /> : null}
                <Text style={[styles.iosCondition, { color: theme.text, fontSize: 21, lineHeight: 29, fontWeight: "700", flexShrink: 1 }]}>{getConditionLabel(condition)}</Text>
              </View>
              <Text testID="home-feels-like" style={{ color: theme.muted, fontSize: 16, lineHeight: 23 }}>
                {feelsLike}{android && hasRainProbability ? ` · ${rain}` : ""}{weatherStatus ? android && hasRainProbability ? `\n${weatherStatus}` : ` · ${weatherStatus}` : ""}
              </Text>
              {range ? <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 22 }}>{range}</Text> : null}
              <Text style={{ color: theme.clear, marginTop: 3, fontSize: 14, lineHeight: 20, fontWeight: "700", textDecorationLine: "underline" }}>시간별·주간 예보 ›</Text>
            </View> : null}
          </View>
          {Platform.OS === "ios" && mascot ? <View testID="home-weather-character-slot" pointerEvents="none" style={{ flexShrink: 0, alignSelf: stackedWeatherDetails ? "flex-end" : "center" }}>{mascot}</View> : null}
          {android && mascot ? <View testID="home-android-weather-character-slot" pointerEvents="none" importantForAccessibility="no-hide-descendants" style={{ flexShrink: 0 }}>{mascot}</View> : null}
          {!native && weatherIcon ? <Image accessibilityIgnoresInvertColors source={weatherIcon.source} resizeMode="contain" style={{ tintColor: weatherIcon.tintColor, width: heroIconSize, height: heroIconSize, marginHorizontal: 12 }} /> : null}
        </FeedbackPressable>
        {companionMessage ? <HomeValueTransition value={companionMessage}>
          {Platform.OS === "ios" ? <View style={{ gap: 8, marginTop: 20, marginBottom: 8 }}>{companionBasis ?  <Text style={{ color: theme.muted, fontSize: 17, lineHeight: 24 }}>{companionBasis}</Text> : null}<Text lineBreakStrategyIOS="hangul-word" ref={companionReadRef} onLayout={() => onReadingRegion?.("companion", companionReadRef.current)} style={[styles.iosCompanion, { color: theme.text, fontSize: 26, lineHeight: 34 }]}>{iosCompanionCopy}</Text></View> : <View style={{ gap: 8 }}>{companionBasis ? <Text style={{ color: theme.muted, fontSize: 17, lineHeight: 24 }}>{companionBasis}</Text> : null}<Text style={[styles.iosCompanion, { color: theme.text }]}>{companionMessage}</Text></View>}
        </HomeValueTransition> : null}
        {!native ? <Text style={[styles.iosSecondaryText, { color: theme.muted }]}>{feelsLike} · {rain}</Text> : null}
      </View>
    );
}

function VisualDecisionCard({
  label,
  value,
  helper,
  accent,
  icon,
  theme,
  onPress,
}: {
  label: string;
  value: string;
  helper: string;
  accent: string;
  icon: number;
  theme: AppTheme;
  onPress: () => void;
}) {
  return (
      <FeedbackPressable
        accessibilityRole="button"
        accessibilityLabel={`${label} ${value}. ${helper}`}
        onPress={onPress}
        style={[styles.iosSupportingAction, { backgroundColor: "transparent" }]}
      >
        <View style={[styles.iosSupportingIconFrame, { backgroundColor: "transparent" }]} accessibilityElementsHidden>
          <Image source={icon} resizeMode="contain" style={[styles.iosSupportingIcon, { tintColor: accent }]} />
        </View>
        <View style={styles.iosSupportingCopy}>
          <Text style={[styles.iosSupportingLabel, { color: theme.muted }]}>{label}</Text>
          <Text style={[styles.iosSupportingTitle, { color: theme.text }]} numberOfLines={1}>{value}</Text>
          <Text style={[styles.iosSupportingHelper, { color: theme.subtle }]} numberOfLines={2}>{helper}</Text>
        </View>
      </FeedbackPressable>
    );
}

// Preserve native reading order and direct ScrollView coordinates for ambient effects.
function HomeCards({ planFirst, outfit, spacer, children }: {
  planFirst: boolean;
  outfit: React.ReactNode;
  spacer: React.ReactNode;
  children: React.ReactNode;
}) {
  return <>
    {!planFirst && outfit && <>{spacer}{outfit}</>}
    {spacer}
    {children}
    {planFirst && outfit && <>{spacer}{outfit}</>}
  </>;
}

function HomeOutfitPreviewCard({
  entranceOrder = 1,
  onReadingLayout,
  viewportSpacing,
  density,
  outfit,
  summary,
  forecastStatus,
  locationName,
  weatherBasis,
  theme,
  onPress,
}: {
  entranceOrder?: number;
  onReadingLayout?: (event: import("react-native").LayoutChangeEvent) => void;
  viewportSpacing: ReturnType<typeof resolveHomeViewportSpacing>;
  density: ReturnType<typeof resolveHomeCardDensity>;
  outfit: P0ScreenProps["state"]["outfit"];
  summary: string;
  forecastStatus?: string;
  locationName: string;
  weatherBasis: string;
  theme: AppTheme;
  onPress: () => void;
}) {
  const layout = useResponsiveLayout();
  const tightLayout = isHomeTightLayout(layout);
  const { fontScale } = useWindowDimensions();
  const { language } = useContext(LocalizationContext);
  const [copyWidth, setCopyWidth] = useState(0);
  const [overflowKey, setOverflowKey] = useState<string>();
  const entrance = useAmbientEntrance(entranceOrder);
  const { advice, precipitation } = buildOutfitPreview(summary, forecastStatus);
  const androidOutfit = Platform.OS === "android";
  const itemNames = Object.values(outfit.items).filter(Boolean).map(item => translateText(item!.name)).join(" + ");
  const previewSummary = (androidOutfit ? [forecastStatus, ...advice, precipitation, itemNames] : [forecastStatus ?? "", outfit.decisionText, itemNames]).filter((value): value is string => Boolean(value)).map(value => translateText(value)).join(" · ");
  // The approved Home composition pairs the recommended layer and footwear;
  // both remain actual recommendation items, never the board's example clothing.
  const ios = Platform.OS === "ios";
  const native = ios || androidOutfit;
  const photos = (native ? [outfit.items.outer ?? outfit.items.top, outfit.items.shoes] : Object.values(outfit.items))
    .filter(item => getOutfitImageSource(item?.imageUrl)).slice(0, 2);
  const railHeight = androidOutfit ? Math.min(density.outfitPhotoHeight, tightLayout || layout.width < 390 ? 64 : 82) : density.outfitPhotoHeight;
  const photosBesideCopy = native && !density.stackOutfit && photos.length > 0;
  const adviceText = advice.map(clause => translateText(clause, language)).join("\n");
  const fitKey = JSON.stringify([layout.width, copyWidth, fontScale, language, adviceText]);
  const adviceBesidePhotos = photosBesideCopy && overflowKey !== fitKey;
  // Measure untruncated text at its actual width. Moving only the copy keeps both
  // images in the same rail; no second measurement at the wider width can undo the decision.
  const adviceContent = native ? <View testID="home-outfit-guidance" style={{ gap: 2 }}>
    {adviceText ? <RawText key={adviceBesidePhotos ? fitKey : undefined}
      testID={androidOutfit ? "home-android-outfit-advice" : "home-outfit-advice"} style={{ color: theme.text, fontSize: 15, lineHeight: density.short ? 20 : 22 }}
      onTextLayout={adviceBesidePhotos && copyWidth > 0 ? event => {
        if (event.nativeEvent.lines.length > 2) setOverflowKey(fitKey);
      } : undefined}>
      {adviceText}
    </RawText> : null}
    <OutfitPrecipitationRow testID={androidOutfit ? "home-android-outfit-precipitation" : "home-outfit-precipitation"} forecast={precipitation} theme={theme} />
  </View> : <Text style={[styles.iosSecondaryText, { color: theme.text, fontSize: 18, lineHeight: 26 }]}>{summary}</Text>;
  const photoRail = photos.length > 0 ? (
    <View testID="home-outfit-photo-rail" style={[styles.ambientOutfitPhotos, native && { height: railHeight, width: photosBesideCopy ? "34%" : "100%", backgroundColor: theme.name === "dark" ? "#D7EAF7" : undefined, borderRadius: 16 }]}>
      {photos.map((item, index) => {
        const height = index === 0 ? railHeight : Math.round(railHeight * 0.8);
        return <OutfitMotionImage key={index} outfitItemId={item!.id} imageKey={item!.imageUrl} source={getOutfitImageSource(item?.imageUrl)} resizeMode="contain" style={native ? {
          position: "absolute", width: photos.length === 1 ? "80%" : index === 0 ? "56%" : "48%",
          height, top: (railHeight - height) / 2,
          left: photos.length === 1 ? "10%" : index === 0 ? 0 : undefined,
          right: photos.length > 1 && index === 1 ? 0 : undefined,
        } : { width: photos.length > 1 ? "46%" : "80%", height: tightLayout ? 100 : 132 }} />;
      })}
    </View>
  ) : null;
  return (
    <FeedbackPressable testID="home-outfit-card" onLayout={onReadingLayout} accessibilityLabel={`${getDisplayLocationName(locationName)} 기준 코디. ${previewSummary}. 코디 자세히 보기`} accessibilityRole="button" onPress={onPress}
      style={[styles.ambientOutfit, { borderColor: theme.border }, native && {
        borderTopWidth: 0, borderRadius: 24, paddingHorizontal: layout.width < 260 ? 10 : 20,
        paddingTop: viewportSpacing.outfitTop, paddingBottom: viewportSpacing.outfitBottom, gap: density.cardGap,
        backgroundColor: theme.card,
      }, entrance]}>
      <View testID="home-outfit-layout" style={native ? { flexDirection: photosBesideCopy ? "row" : "column", alignItems: "center", gap: density.compact ? 8 : 16 } : undefined}>
        <View onLayout={photosBesideCopy ? event => setCopyWidth(event.nativeEvent.layout.width) : undefined}
          style={{ ...(photosBesideCopy || !native ? { flex: 1 } : {}), alignSelf: "stretch", minWidth: 0, justifyContent: "center", gap: density.short ? 3 : 5 }}>
          <View style={styles.ambientOutfitHeading}>
            <Text style={[styles.ambientOutfitTitle, { color: theme.text }, native && { fontSize: 20, lineHeight: 28, flexShrink: 1 }]}>오늘의 코디</Text>
            {native ? <Image source={ambientUiIcons.expand} style={{ width: 17, height: 17, tintColor: theme.clear, transform: [{ rotate: "-90deg" }] }} /> : <Text style={[styles.iosSecondaryText, { color: theme.muted }]}>보기</Text>}
          </View>
          <RawText style={{ color: theme.muted, fontSize: 13, lineHeight: 19 }}>{translateText(weatherBasis, language)}{forecastStatus ? ` · ${translateText(forecastStatus, language)}` : ""}</RawText>
          {adviceBesidePhotos ? adviceContent : null}
        </View>
        {photoRail}
      </View>
      {!adviceBesidePhotos ? adviceContent : null}
    </FeedbackPressable>
  );
}

function SpecialWeatherAlertCard({
  alert,
  additionalCount,
  compact,
  theme,
  onPress,
}: {
  alert: P0ScreenProps["state"]["officialSpecialAlert"];
  additionalCount: number;
  compact: boolean;
  theme: AppTheme;
  onPress: () => void;
}) {
  const layout = useResponsiveLayout();
  const tightLayout = isHomeTightLayout(layout);
  const isHeavyRain = alert.type === "heavy-rain";
  const accent = isHeavyRain ? theme.skyLite : theme.warm;
  const copy = getHomeSpecialAlertCopy(alert);
  const countLabel = additionalCount > 0 ? translateText(`외 ${additionalCount}건`) : null;
  return (
    <FeedbackPressable
      accessibilityLabel={[
        translateText(`${copy.title}. ${copy.body}. 특보 기준 상세 보기`),
        countLabel,
      ].filter(Boolean).join(" · ")}
      accessibilityRole="button"
      onPress={onPress}
      style={[
        styles.specialAlertCard,
        {
          minHeight: compact ? 44 : layout.homeSpecialAlertMinHeight,
          paddingHorizontal: layout.homeSpecialAlertPaddingHorizontal,
          paddingVertical: compact ? 4 : layout.homeSpecialAlertPaddingVertical,
          backgroundColor: `${accent}16`,
          borderColor: `${accent}70`,
        },
      ]}
    >
      <View
        style={[
          styles.specialAlertIconFrame,
          {
            width: layout.homeSpecialAlertIconSize,
            height: layout.homeSpecialAlertIconSize,
            backgroundColor: accent,
          },
        ]}
        accessibilityElementsHidden
      >
        <Text
          style={[
            styles.specialAlertWarningMark,
            {
              color: theme.onAccent,
              fontSize: Math.max(15, Math.round(layout.homeSpecialAlertIconSize * 0.72)),
              lineHeight: layout.homeSpecialAlertIconSize,
            },
          ]}
        >
          !
        </Text>
      </View>
      <View style={styles.specialAlertCopy}>
        {tightLayout || compact ? null : <Text style={[styles.specialAlertLabel, { color: accent }]}>날씨 주의</Text>}
        <View style={styles.specialAlertTitleRow}>
          <Text
            style={[
              styles.specialAlertTitle,
              countLabel && styles.specialAlertTitleWithCount,
              {
                color: theme.text,
                fontSize: layout.homeSpecialAlertTitleFontSize,
                lineHeight: layout.homeSpecialAlertTitleLineHeight,
              },
            ]}
            numberOfLines={1}
          >
            {copy.title}
          </Text>
          {countLabel ? <Text style={[styles.specialAlertCount, { color: theme.text }]}>{countLabel}</Text> : null}
        </View>
        <Text
          style={[
            styles.specialAlertBody,
            {
              color: theme.muted,
              fontSize: layout.homeSpecialAlertBodyFontSize,
              lineHeight: layout.homeSpecialAlertBodyLineHeight,
            },
          ]}
          numberOfLines={1}
        >
          {copy.body}
        </Text>
      </View>
      <Text style={[styles.specialAlertChevron, { color: accent }]}>›</Text>
    </FeedbackPressable>
  );
}

function getHomeSpecialAlertCopy(alert: P0ScreenProps["state"]["officialSpecialAlert"]) {
  if (alert.type === "heatwave" && alert.level === "critical") {
    return {
      title: "폭염중대경보",
      body: "야외 활동을 피하고 실내에서 쉬어요",
    };
  }

  const isWarning = alert.level === "warning";
  const reason = alert.reason ?? "";
  const tempMatch = reason.match(/(\d+)℃/u)?.[1];
  const rainWindowMatch = reason.match(/((?:3|12)시간\s+\d+mm)/u)?.[1];

  if (alert.type === "heatwave") {
    return {
      title: isWarning ? "오늘은 더위 조심해요" : "한낮엔 잠깐 쉬어가요",
      body: tempMatch ? `최고 ${tempMatch}℃ · 물·그늘·실내 휴식` : "물·그늘·실내 휴식",
    };
  }

  if (alert.type === "heavy-rain") {
    return {
      title: isWarning ? "비가 많이 와요, 천천히 가요" : "비가 꽤 올 수 있어요",
      body: rainWindowMatch ? `${rainWindowMatch} · 배수·교통 확인` : "이동 전 배수·교통 확인",
    };
  }

  return {
    title: (alert.title ?? "기상청 특보가 있어요").replace(/\s+/gu, " ").trim(),
    body: reason.replace(/\s+/gu, " ").trim() || "기상청 발표 내용을 확인해요",
  };
}

function NotificationBellButton({
  unreadCount,
  smartCareEnabled,
  onPress,
  theme,
}: {
  unreadCount: number;
  smartCareEnabled: boolean;
  onPress: () => void;
  theme: AppTheme;
}) {
  const label = smartCareEnabled ? `알림 열기, 읽지 않음 ${unreadCount}개` : "알림 열기, 스마트 케어 꺼짐";
  const glassSurface = iosGlassSurface(theme, "control", { nativeBackdrop: true });
  return (
    <FeedbackPressable
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.bellButton, { backgroundColor: theme.cardStrong, borderColor: theme.border }, glassSurface, Platform.OS === "ios" && { backgroundColor: theme.card, borderWidth: 0, shadowOpacity: 0 }]}
    >
      {glassSurface && Platform.OS !== "ios" ? <IosGlassBackdrop theme={theme} role="control" style={styles.bellGlassBackdrop} /> : null}
      <Image source={ambientUiIcons.notifications} style={{ width: 26, height: 26, tintColor: theme.text }} />
      {unreadCount > 0 ? (
        <View style={[styles.bellBadge, { backgroundColor: theme.sky }]}>
          <Text style={[styles.bellBadgeText, { color: theme.onAccent }]}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
        </View>
      ) : null}
    </FeedbackPressable>
  );
}

function notificationHistoryUnreadCount(history: P0ScreenProps["notificationHistory"], readIds: string[]) {
  const observedIds = new Set(history.filter((item) => item.action === "received" || item.action === "open").map((item) => item.notificationId));
  const readFromHistory = new Set(history.filter((item) => item.action === "read").map((item) => item.notificationId));
  return [...observedIds].filter((id) => !readIds.includes(id) && !readFromHistory.has(id)).length;
}

function BellGlyph({ color }: { color: string }) {
  return (
    <View style={styles.iconFrame} accessibilityElementsHidden>
      <View style={[styles.bellDome, { borderColor: color }]} />
      <View style={[styles.bellRim, { backgroundColor: color }]} />
      <View style={[styles.bellClapper, { backgroundColor: color }]} />
    </View>
  );
}

function HomeValueTransition({ value, children, style, testID }: { value: string; children: React.ReactNode; style?: import("react-native").StyleProp<import("react-native").ViewStyle>; testID?: string }) {
  const reducedMotion = useReducedMotion();
  const progress = useRef(new Animated.Value(1)).current;
  const previousValue = useRef(value);
  useEffect(() => {
    const changed = previousValue.current !== value;
    previousValue.current = value;
    progress.stopAnimation();
    // A remount or an async accessibility result is not a content change.
    if (!changed || reducedMotion !== false) { progress.setValue(1); return; }
    progress.setValue(0);
    const animation = Animated.timing(progress, { toValue: 1, duration: ambientMotion.result, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [value, reducedMotion, progress]);

  return <Animated.View testID={testID} style={[style, { opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  homeWordmark: { fontSize: Platform.OS === "ios" ? 24 : 21, lineHeight: Platform.OS === "ios" ? 30 : 28, fontWeight: Platform.OS === "ios" ? "600" : "700", letterSpacing: -0.8 },
  homeLocationAction: { minHeight: Platform.OS === "android" ? 48 : 44, flexDirection: "row", alignItems: "center", gap: 6 },
  ambientDepartureRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  ambientDepartureInline: { flexShrink: 1, flexDirection: "row", alignItems: "center" },
  ambientDepartureChip: { minHeight: 44, justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderRadius: 24, alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 6 },
  ambientPreparationRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  ambientPreparationAction: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 },
  ambientForecastChip: { minHeight: 44, paddingHorizontal: 18, borderWidth: StyleSheet.hairlineWidth, borderRadius: 24, justifyContent: "center" },
  ambientDepartureValue: { flexShrink: 1, fontSize: Platform.OS === "ios" ? 18 : 20, lineHeight: 27, fontWeight: Platform.OS === "ios" ? "500" : "600", fontVariant: ["tabular-nums"] },
  ambientOutfit: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 16, paddingBottom: 12, gap: 8 },
  ambientOutfitHeading: { flexDirection: "row", alignItems: "center", gap: 6 },
  ambientOutfitTitle: { fontSize: 22, lineHeight: 30, fontWeight: "700" },
  ambientOutfitPhotos: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  iosLocationHeader: { flex: 1, gap: 2 },
  iosLocationName: { fontSize: 15, lineHeight: 22, fontWeight: "700" },
  iosSecondaryText: { fontSize: 12, lineHeight: 17 },
  iosWeatherHero: { gap: Platform.OS === "ios" ? 14 : 8, paddingHorizontal: 0 },
  iosWeatherMain: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 100 },
  iosWeatherCopy: { flex: 1, gap: 2 },
  iosTemperature: { fontWeight: "600", letterSpacing: -3, fontVariant: ["tabular-nums"] },
  iosCondition: { fontSize: 16, lineHeight: 22, fontWeight: "500" },
  iosWeatherIcon: { marginHorizontal: 12 },
  iosCompanion: { fontSize: 24, lineHeight: 33, fontWeight: "700" },
  iosDeparture: { minHeight: 64, paddingVertical: 10, gap: 4, borderTopWidth: StyleSheet.hairlineWidth },
  iosDepartureCompact: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  iosCompactDepartureTime: { maxWidth: "48%", fontSize: 27, lineHeight: 33, fontWeight: "600", fontVariant: ["tabular-nums"] },
  iosDepartureHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  iosDepartureTime: { fontSize: 32, lineHeight: 38, fontWeight: "600", fontVariant: ["tabular-nums"] },
  iosDepartureStatus: { fontSize: 24, lineHeight: 30, fontWeight: "700" },
  iosSupportingAction: { flex: 1, minWidth: 0, minHeight: 72, flexDirection: "row", alignItems: "center", paddingVertical: 8, gap: 6 },
  iosSupportingIconFrame: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: radius.md },
  iosSupportingIcon: { width: 24, height: 24 },
  iosSupportingCopy: { flex: 1, minWidth: 0, gap: 1 },
  iosSupportingLabel: { fontSize: 12, lineHeight: 16, fontWeight: "800" },
  iosSupportingTitle: { fontSize: 17, lineHeight: 22, fontWeight: "900" },
  iosSupportingHelper: { fontSize: 11, lineHeight: 15, fontWeight: "700" },
  screenWrap: {
    flex: 1,
  },
  homeScroll: {
    flex: 1,
  },
  homeContent: {
    // BottomNav는 스크롤 영역 밖 형제라 큰 하단 보정 없이도 마지막 카드가 가려지지 않는다.
    flexGrow: 1,
    paddingBottom: 0,
    width: "100%",
    alignSelf: "center",
  },
  topBar: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  decisionStack: {
    gap: spacing.xs,
    paddingTop: 0,
  },
  homePlanCard: {
    gap: spacing.md,
    borderRadius: 0,
    borderWidth: 0,
  },
  destinationSelectorCard: {
    gap: spacing.sm,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  destinationSelectorHeader: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  destinationSelectorIconFrame: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
  },
  destinationSelectorIcon: {
    width: 21,
    height: 21,
  },
  destinationSelectorCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  destinationSelectorLabel: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "900",
  },
  destinationSelectorMeta: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "700",
  },
  destinationSelectButton: {
    width: "100%",
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: "hidden",
  },
  destinationChipBackdrop: {
    borderRadius: radius.md,
  },
  destinationSelectIconFrame: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
  },
  destinationSelectIcon: {
    width: 19,
    height: 19,
  },
  destinationSelectCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  destinationChipTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "900",
  },
  destinationChipTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  destinationLabelPill: {
    minHeight: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
    borderRadius: radius.pill,
  },
  destinationLabelText: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "900",
  },
  destinationChipMeta: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
  },
  destinationSheetHeader: {
    gap: 4,
  },
  destinationSheetTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "900",
  },
  destinationSheetCaption: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
  },
  destinationSheetList: {
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: "hidden",
  },
  destinationSheetOption: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  destinationSheetIconFrame: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
  },
  destinationSheetIcon: {
    width: 20,
    height: 20,
  },
  destinationSheetOptionTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "900",
  },
  destinationSheetOptionMeta: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
  },
  destinationSheetCheck: {
    width: 20,
    height: 20,
  },
  destinationSheetAddButton: {
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    borderWidth: 1,
  },
  destinationSheetAddText: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "900",
  },
  destinationEmptySelector: {
    flexDirection: "row",
    minHeight: 60,
    alignItems: "center",
    gap: 10,
  },
  destinationEmptyTitle: { fontSize: 18, lineHeight: 24, fontWeight: "700" },
  destinationEmptyBody: { fontSize: 14, lineHeight: 20, fontWeight: "400" },
  visualDecisionGrid: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  visualDecisionGridCompact: {
    flexDirection: "column",
  },
  homeOutfitCard: {
    minHeight: 106,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.xl,
    borderWidth: 1,
  },
  specialAlertCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: radius.xl,
    borderWidth: 1,
  },
  specialAlertIconFrame: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
  },
  specialAlertWarningMark: {
    fontSize: 21,
    lineHeight: 24,
    fontWeight: "900",
  },
  specialAlertCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  specialAlertLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  specialAlertTitleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 6,
    alignItems: "baseline",
  },
  specialAlertTitleWithCount: {
    flexShrink: 1,
  },
  specialAlertCount: {
    fontSize: 12,
    fontWeight: "700",
  },
  specialAlertTitle: {
    fontWeight: "900",
  },
  specialAlertBody: {
    fontWeight: "700",
  },
  specialAlertChevron: {
    fontSize: 26,
    lineHeight: 28,
    fontWeight: "500",
  },
  homeOutfitCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  homeOutfitLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  homeOutfitTitle: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: "900",
  },
  homeOutfitBody: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "800",
  },
  homeOutfitImageFrame: {
    width: 62,
    height: 62,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.lg,
  },
  homeOutfitImage: {
    width: 56,
    height: 56,
  },
  homeOutfitIcon: {
    width: 34,
    height: 34,
  },
  cardStack: {
    gap: spacing.md,
    paddingTop: 4,
  },
  bellButton: {
    width: Platform.OS === "android" ? 48 : 44,
    height: Platform.OS === "android" ? 48 : 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: 1,
    overflow: "hidden",
  },
  bellGlassBackdrop: {
    borderRadius: radius.pill,
  },
  bellBadge: {
    position: "absolute",
    top: 5,
    right: 5,
    minWidth: 17,
    height: 17,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderRadius: radius.pill,
  },
  bellBadgeText: {
    fontSize: 9,
    lineHeight: 12,
    fontWeight: "900",
  },
  sidebarLayer: {
    ...StyleSheet.absoluteFill,
    zIndex: 40,
    elevation: 40,
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  sidebarScrim: {
    ...StyleSheet.absoluteFill,
  },
  sidebarScrimTouchable: {
    ...StyleSheet.absoluteFill,
  },
  sidebarPanel: {
    width: "86%",
    alignSelf: "stretch",
    gap: spacing.sm,
    paddingBottom: spacing.xl,
    borderLeftWidth: 1,
    borderTopLeftRadius: radius.xl,
    shadowOffset: { width: -10, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 16,
  },
  sidebarHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  sidebarTitleGroup: {
    flex: 1,
    minWidth: 0,
  },
  sidebarKicker: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "900",
  },
  sidebarTitle: {
    marginTop: 2,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "900",
  },
  sidebarMeta: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "800",
  },
  sidebarPermissionCard: {
    minHeight: 70,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  sidebarPermissionCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  sidebarPermissionTitle: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
  },
  sidebarPermissionBody: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "700",
  },
  markAllButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    borderWidth: 1,
  },
  markAllText: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
  },
  sidebarCenterButton: {
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  sidebarCenterText: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
  },
  sidebarCenterMeta: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "800",
  },
  sidebarScroll: {
    flex: 1,
  },
  sidebarList: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  sidebarGroup: {
    gap: spacing.xs,
  },
  sidebarGroupTitle: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
  },
  sidebarGroupMeta: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
  },
  sidebarItem: {
    minHeight: 92,
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  sidebarSwipeShell: {
    position: "relative",
    overflow: "hidden",
    borderRadius: radius.md,
  },
  sidebarDeleteBackground: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    width: 82,
    alignItems: "center",
    justifyContent: "center",
  },
  sidebarDeleteText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  sidebarItemMain: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  sidebarItemDot: {
    width: 8,
    height: 8,
    marginTop: 5,
    borderRadius: radius.pill,
  },
  sidebarItemCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  sidebarItemTitle: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "900",
  },
  sidebarItemBody: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "700",
  },
  sidebarItemTimestamp: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "800",
  },
  sidebarItemTarget: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "900",
  },
  sidebarOpenHint: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "900",
  },
  sidebarHistoryBox: {
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  sidebarHistoryRow: {
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  sidebarHistoryTitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  sidebarHistoryMeta: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "700",
  },
  sidebarSettingsButton: {
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    borderWidth: 1,
  },
  sidebarSettingsText: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
  },
  sidebarEmpty: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  sidebarEmptyTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "900",
  },
  sidebarEmptyBody: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "700",
  },
  iconFrame: {
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  bellDome: {
    width: 15,
    height: 12,
    borderWidth: 1.8,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderBottomWidth: 1.8,
  },
  bellRim: {
    width: 19,
    height: 2,
    marginTop: 1,
    borderRadius: 1,
  },
  bellClapper: {
    width: 3,
    height: 3,
    marginTop: 1.5,
    borderRadius: 1.5,
  },
});
