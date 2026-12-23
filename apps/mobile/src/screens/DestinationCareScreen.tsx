import { WeatherAttributionFooter, GoogleMapsAttribution } from "../components/ProviderAttribution";
import { AmbientReveal } from "../components/AmbientReveal";
import { AmbientDisclosure } from "../components/AmbientDisclosure";
import { forecastTime } from "../utils/homeOuting";
import { translateText } from "../localization/localization";
import { formatRouteClock } from "../utils/travelEstimate";
import { ambientScreenIconOverrides, ambientUiIcons } from "../ambientAssets";
import { pageStyles } from "../theme/pageStyles";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "react-native";
import { AppState, Image, Linking, LocalizedView, Platform, Pressable, RawText, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "../localization/react-native";
import { recommendOutfit } from "@weatheron/shared";
import { uiIconAssets } from "../assets";
import { BackButton } from "../components/BackButton";
import { IosSelectionRow } from "../components/IosSelectionRow";
import { useConfirmedOptionFeedback } from "../hooks/useConfirmedOptionFeedback";
import { BottomSheet } from "../components/BottomSheet";
import { FeedbackPressable } from "../components/FeedbackPressable";
import { IosGlassBackdrop } from "../components/IosGlassBackdrop";
import { MaterialSnackbar } from "../components/MaterialSnackbar";
import { OutfitGrid } from "../components/OutfitGrid";
import type { P0ScreenProps } from "../navigation/types";
import { useAppTheme } from "../theme/AppThemeContext";
import { iosGlassSurface } from "../theme/iosGlass";
import { useResponsiveLayout } from "../theme/responsiveLayout";
import { cardShadow, colorWithAlpha, radius, semanticColor, spacing, type AppTheme } from "../theme/tokens";
import { openDestinationDirections } from "../utils/destinationDirections";
import { getDestinationImageAsset } from "../utils/destinationImage";
import { toUserPreferenceProfile } from "../utils/preferenceProfile";
import { formatTemperature } from "../utils/units";
import { getDestinationLabelText, type DestinationLabel } from "../state/appStateTypes";
import { getRouteArrivalTimeIso } from "../state/appStateHelpers";
import {
  departureLiveActivityAutoLeadMinutes,
  endDepartureLiveActivity,
  getDepartureLiveActivityStatus,
  type DepartureLiveActivityStatus,
} from "../providers/departureLiveActivity";

export function DestinationCareScreen({
  permissionReady,
  smartCareEnabled,
  alertPreferences,
  state,
  destinationCareEnabled,
  savedDestinations,
  selectedDestinationAlertCondition,
  selectedDestinationSchedulePreference,
  selectedDestinationTravelEstimate,
  selectedDestinationDepartureAt,
  selectedDestinationPlace,
  placeSearchOrigin,
  temperatureUnit,
  wardrobeItems,
  styleGender,
  ageBand,
  fitPreference,
  selectedStyles,
  smartCareScenario,
  destinationSaved,
  destinationLimitNotice,
  onNavigate,
  onOpenAlertSettings,
  onToggleDestinationCare,
  onSetDestinationLabel,
  onSetDestinationTargetArrivalTime,
  onSetDestinationTimeBasis,
  onSetDestinationTransportMode,
  onToggleDestinationRepeat,
  onToggleDestinationRepeatDay,
  onRemoveSavedDestination,
  onDismissDestinationLimitNotice,
}: P0ScreenProps) {
  const theme = useAppTheme();
  const layout = useResponsiveLayout();
  const { width, fontScale } = useWindowDimensions();
  const ios = Platform.OS === "ios";
  const android = Platform.OS === "android";
  const careInnerWidth = Math.max(0, Math.min(layout.width, layout.contentMaxWidth) - 2 * layout.screenHorizontalPadding);
  const careCardWidth = Math.max(0, careInnerWidth - 2 * layout.destinationPanelPadding);
  const androidCompact = android && androidCareUsesStackedLayout(careCardWidth, fontScale);
  const compactControls = ios ? careInnerWidth < 182 + 150 * Math.max(1, fontScale) : android ? androidCompact : width < 390 || fontScale > 1.15;
  const care = state.destinationCare;
  const destinationWeather = state.destinationWeatherById[selectedDestinationPlace.id] ?? care.destinationWeather;
  const preferenceProfile = useMemo(
    () => toUserPreferenceProfile({ styleGender, ageBand, fitPreference, selectedStyles, smartCareScenario }),
    [styleGender, ageBand, fitPreference, selectedStyles, smartCareScenario],
  );
  const destinationOutfit = useMemo(
    () => recommendOutfit(destinationWeather, preferenceProfile, wardrobeItems),
    [destinationWeather, preferenceProfile, wardrobeItems],
  );
  const destinationOutfitReason = destinationOutfit.reasons[0] ?? "목적지 날씨 기준으로 다시 고름";
  const headerTitle = selectedDestinationPlace?.name ?? care.name;
  const selectedSavedDestination = savedDestinations.find((destination) => destination.place.id === selectedDestinationPlace.id);
  const justSaved = selectedSavedDestination?.changeStatus === "saved";
  const selectedDestinationLabel = selectedSavedDestination?.label ?? null;
  const timeBasis = selectedDestinationSchedulePreference.timeBasis;
  const selectedTargetTime = selectedDestinationSchedulePreference.targetArrivalTime;
  const timeBasisFeedback = useConfirmedOptionFeedback(timeBasis);
  const timeFeedback = useConfirmedOptionFeedback(selectedTargetTime);
  const travelMinutes = care.departureAdvice?.travelMinutes;
  const routeTimingReady = typeof travelMinutes === "number";
  const targetTimeReady = selectedDestinationDepartureAt
    ? new Date(selectedDestinationDepartureAt).getTime() > Date.now()
    : !routeTimingReady && Date.parse(getRouteArrivalTimeIso(
        selectedTargetTime, selectedDestinationPlace.timezone, Date.now(),
        selectedDestinationSchedulePreference.repeatEnabled, selectedDestinationSchedulePreference.repeatDays,
      ) ?? "") > Date.now();
  const departureReady = targetTimeReady && (timeBasis === "departure" || routeTimingReady);
  const departureTime = timeBasis === "departure" ? selectedTargetTime : getRecommendedDepartureTime(care);
  const transportMode = care.departureAdvice?.transportMode ?? selectedDestinationSchedulePreference.transportMode;
  const transportFeedback = useConfirmedOptionFeedback(selectedDestinationSchedulePreference.transportMode);
  const [transportSelectorOpen, setTransportSelectorOpen] = useState(false);
  const [detailPanelOpen, setDetailPanelOpen] = useState(false);
  const [draftTime, setDraftTime] = useState(selectedTargetTime);
  const [draftBasis, setDraftBasis] = useState(timeBasis);
  const editorBasis = ios ? draftBasis : timeBasis;
  const [arrivalEditorOpen, setArrivalEditorOpen] = useState(false);
  const [directionsMessage, setDirectionsMessage] = useState<string | null>(null);
  const [departureActivityStatus, setDepartureActivityStatus] = useState<DepartureLiveActivityStatus>({
    // Do not invite Android users into Settings before the native permission check.
    supported: ios,
    enabled: false,
    active: false,
  });
  const alertTime = subtractMinutes(departureTime, selectedDestinationAlertCondition.leadTimeMinutes);
  const alertBlocker = !ios ? null : !destinationCareEnabled ? "알림 꺼짐" : !permissionReady ? "알림 권한 필요"
    : !smartCareEnabled ? "스마트 알림 꺼짐" : !alertPreferences.destination ? "출발 알림 꺼짐" : null;
  const alertTimingCopy = ios
    ? alertBlocker ?? (departureReady ? `조건 충족 시 ${alertTime} 알림` : "출발 시간 설정 필요")
    : departureReady ? `${alertTime} 알림 · ${departureTime} 출발` : "출발 시간을 정하면 계산함";
  const showDestinationOutfit = !android || (destinationWeather.locationId === selectedDestinationPlace.id
    && !destinationWeather.locationUnverified && destinationWeather.source !== "fallback"
    && destinationWeather.current.tempAvailable !== false && Number.isFinite(destinationWeather.current.tempC));
  const ctaLabel = getCareCtaLabel(permissionReady, destinationCareEnabled);
  const transportLabel = getTransportModeLabel(transportMode);
  const walkUnavailable = selectedDestinationTravelEstimate.transportMode === "walk" && isWalkUnavailable(selectedDestinationTravelEstimate.distanceMeters);
  const destinationName = selectedDestinationPlace?.name ?? destinationWeather.locationName;
  const usesKakaoMap = selectedDestinationPlace.countryCode === "KR";
  const directionsLabel = usesKakaoMap ? "카카오맵 길찾기" : "Google 지도 길찾기";
  const destinationImage = getDestinationImageAsset(selectedDestinationPlace);
  const departureActivityMatchesDestination =
    (departureActivityStatus.active || departureActivityStatus.scheduled) &&
    departureActivityStatus.destinationId === selectedDestinationPlace.id;
  const departureActivityMatchesCurrentPlan = departureActivityMatchesDestination && Boolean(
    departureActivityStatus.departureAt &&
    selectedDestinationDepartureAt &&
    Math.abs(new Date(departureActivityStatus.departureAt).getTime() - new Date(selectedDestinationDepartureAt).getTime()) < 1000,
  );
  // A preview or deferred time change must not claim that the accepted native
  // countdown already represents the newly edited plan.
  const departureActivityPreservedForOtherPlan =
    (departureActivityStatus.active || departureActivityStatus.scheduled) &&
    Boolean(departureActivityStatus.destinationId) &&
    !departureActivityMatchesCurrentPlan;
  const movementTimeLabel = routeTimingReady
    ? `약 ${travelMinutes}분`
    : selectedDestinationTravelEstimate.status === "loading" ? "확인 중" : "경로 확인 전";
  const showTransitTimingBasis = departureReady
    && selectedDestinationTravelEstimate.status === "ready"
    && selectedDestinationTravelEstimate.provider === "kakao-transit"
    && selectedDestinationTravelEstimate.timingBasis === "route"
    && (travelMinutes ?? 0) > 0;
  const showTransitTimingDetails = () => Alert.alert(
    translateText("시간 계산 기준"),
    translateText("조회된 경로 중 가장 짧은 소요시간으로 계산해요. 선택한 시간대의 배차나 환승 대기는 반영하지 않아요. 출발 전 지도에서 확인해 주세요."),
    [{ text: translateText("확인") }],
  );
  const departureDecision = targetTimeReady ? "경로 확인 전" : `${timeBasis === "departure" ? "출발" : "도착"} 시간 변경 필요`;
  // iOS already shows the route state in the journey and the specific infeasibility warning below it.
  const showDepartureDecision = !departureReady && (!ios || (!targetTimeReady && selectedDestinationTravelEstimate.arrivalFeasible !== false));
  const liveActivityMeta = departureActivityMatchesCurrentPlan
    ? departureActivityStatus.automaticEndScheduled === false
      ? "종료 연결 재시도 중"
      : departureActivityStatus.scheduled
        ? `출발 ${departureLiveActivityAutoLeadMinutes}분 전 시작 예약됨`
        : `${departureTime}까지 표시 중`
    : departureActivityPreservedForOtherPlan
      ? departureActivityStatus.scheduled
        ? "기존 카운트다운이 예약된 상태예요 · 이 프리뷰는 아직 적용 안 됨"
        : "기존 카운트다운이 진행 중이에요 · 이 프리뷰는 아직 적용 안 됨"
    : destinationCareEnabled && departureActivityStatus.supported && !departureActivityStatus.enabled
      ? "설정에서 허용 필요"
      : destinationCareEnabled && departureReady
        ? departureActivityStatus.automaticStartSupported
          ? `출발 ${departureLiveActivityAutoLeadMinutes}분 전 자동 시작`
          : `앱 실행 중 ${departureLiveActivityAutoLeadMinutes}분 전 시작`
        : destinationCareEnabled ? "시간 계산 후 자동" : "케어 꺼짐";
  const liveActivityNeedsPermission = destinationCareEnabled && departureActivityStatus.supported && !departureActivityStatus.enabled;
  const openCountdownSettings = android && liveActivityNeedsPermission
    ? () => Linking.openSettings().catch(() => onOpenAlertSettings("G2", "destination"))
    : undefined;
  const CountdownRow = openCountdownSettings ? FeedbackPressable : LocalizedView;

  const openDirections = async () => {
    setDirectionsMessage(null);
    try {
      const result = await openDestinationDirections({
        origin: placeSearchOrigin?.coordinate,
        originName: placeSearchOrigin?.locationName,
        destination: selectedDestinationPlace.coordinate,
        destinationAddress: selectedDestinationPlace.address,
        destinationName: selectedDestinationPlace.name,
        destinationCountryCode: selectedDestinationPlace.countryCode,
        transportMode,
      });
      if (result === "copied") setDirectionsMessage("지도를 열지 못해 목적지 주소를 복사했음");
    } catch {
      setDirectionsMessage("지도와 주소 복사를 열지 못했음");
    }
  };


  useEffect(() => {
    if (Platform.OS !== "ios" && Platform.OS !== "android") return;
    let active = true;
    const refresh = () => {
      if (AppState.currentState !== "active") return;
      void getDepartureLiveActivityStatus().then((status) => {
        if (active) setDepartureActivityStatus(status);
      });
    };
    refresh();
    const timer = setInterval(refresh, 10_000);
    const subscription = AppState.addEventListener("change", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      subscription.remove();
    };
  }, [selectedDestinationDepartureAt, selectedDestinationPlace.id]);

  useEffect(() => {
    if (!departureActivityMatchesCurrentPlan || !departureActivityStatus.departureAt) return;
    const remainingMs = new Date(departureActivityStatus.departureAt).getTime() - Date.now();
    if (remainingMs <= 0) {
      void getDepartureLiveActivityStatus().then(setDepartureActivityStatus);
      return;
    }
    const timer = setTimeout(() => {
      void getDepartureLiveActivityStatus().then(setDepartureActivityStatus);
    }, Math.min(remainingMs + 500, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [departureActivityMatchesCurrentPlan, departureActivityStatus.departureAt]);

  const summaryStackedText = careInnerWidth < 300 || fontScale > 1.3;
  const renderSummaryChips = (inline: boolean) => ([
    <SummaryChip key="origin"
      inline={inline}
      stackedText={summaryStackedText}
      icon={screenIcons.pin}
      label="출발지"
      value={placeSearchOrigin?.locationName ?? "선택 필요"}
      color={theme.clear}
      theme={theme}
      accessibilityLabel={`${placeSearchOrigin?.locationName ?? "출발지 미설정"}, 출발지 변경`}
      onPress={() => onNavigate("H2")}
      minHeight={layout.destinationCareSummaryMinHeight}
    />,
    <SummaryChip key="time"
      inline={inline}
      stackedText={summaryStackedText}
      icon={screenIcons.clock}
      label={timeBasis === "departure" ? "출발 시간" : "도착 목표"}
      value={selectedTargetTime}
      color={theme.sky}
      theme={theme}
      accessibilityLabel={`${timeBasis === "departure" ? "출발" : "도착"} 희망 시각 ${selectedTargetTime}, 시간 변경 시트 열기`}
      onPress={() => {
        setDraftTime(selectedTargetTime);
        setDraftBasis(timeBasis);
        setArrivalEditorOpen(true);
      }}
      minHeight={layout.destinationCareSummaryMinHeight}
    />,
    <SummaryChip key="mode"
      inline={inline}
      stackedText={summaryStackedText}
      icon={screenIcons.depart}
      label="이동수단"
      value={transportLabel}
      color={theme.gold}
      theme={theme}
      accessibilityLabel={`이동수단 ${transportLabel}, 선택 시트 열기`}
      onPress={() => setTransportSelectorOpen(true)}
      minHeight={layout.destinationCareSummaryMinHeight}
    />,
  ]);

  return (
    <View style={[styles.shell, { backgroundColor: ios || android ? "transparent" : theme.background }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            width: "100%",
            maxWidth: layout.contentMaxWidth,
            gap: ios ? 12 : android ? 10 : layout.isShort ? spacing.md : spacing.lg,
            paddingHorizontal: layout.screenHorizontalPadding,
            paddingTop: layout.weatherTopPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >

        <AmbientReveal order={0} testID="care-header" style={[styles.header, { minHeight: 44, paddingTop: 0, justifyContent: "center" }]}>
          <BackButton onPress={() => onNavigate("G1")} />
          <View style={styles.headerCopy}>
            <View style={styles.headerTitleRow}>
              <Image source={screenIcons.pin} style={[styles.headerIcon, { tintColor: theme.text }]} resizeMode="contain" />
              <RawText style={[styles.title, pageStyles.title, { color: theme.text }, android && styles.androidFlexibleTitle]} numberOfLines={android ? undefined : 1}>{headerTitle}</RawText>
            </View>
          </View>
        </AmbientReveal>

        <LocalizedView accessibilityLabel={`${headerTitle} 생성형 분위기 이미지`} style={[[styles.placeImageFrame, { borderColor: theme.border }], Platform.OS === "ios" && ambientVisual.placeImageFrame]}>
          <Image source={destinationImage} style={styles.decisionImage} resizeMode="cover" />
        </LocalizedView>

        {justSaved ? (
          <View style={[styles.savedBanner, { backgroundColor: theme.cardStrong, borderColor: theme.success }, cardShadow(theme), pageStyles.card]}>
            <Text style={[styles.savedBannerTitle, { color: theme.success }]}>목적지 저장 완료</Text>
            <Text style={[styles.savedBannerBody, { color: theme.muted }]}>아래 출발 시간과 날씨 비교가 이 목적지 기준으로 계산됨</Text>
          </View>
        ) : null}

        {destinationSaved ? (
          <View style={[[styles.labelPanel, { backgroundColor: theme.card, borderColor: theme.border }, cardShadow(theme), pageStyles.card], (ios || android) && ambientVisual.labelPanel, android && { elevation: 0 }]}>
            <View style={styles.labelOptions}>
              <DestinationLabelOption label={null} selected={selectedDestinationLabel === null} onPress={onSetDestinationLabel} theme={theme} />
              <DestinationLabelOption label="home" selected={selectedDestinationLabel === "home"} onPress={onSetDestinationLabel} theme={theme} />
              <DestinationLabelOption label="work" selected={selectedDestinationLabel === "work"} onPress={onSetDestinationLabel} theme={theme} />
            </View>
          </View>
        ) : null}

        <AmbientReveal order={1} testID="care-summary"
          style={[[
            styles.carePanel,
            { padding: layout.destinationPanelPadding, backgroundColor: theme.card, borderColor: theme.border },
            cardShadow(theme),
            pageStyles.card,
          ], (ios || android) && ambientVisual.carePanel, android && { elevation: 0 }]}
        >
        <View style={[styles.decisionPanel, pageStyles.unboxed]}>
          <View style={[styles.decisionHeader, compactControls && styles.decisionHeaderCompact]}>
            <View style={styles.decisionCopy}>
              <Text style={[styles.decisionEyebrow, pageStyles.caption, { color: theme.gold }]}>이동 일정</Text>
              {showDepartureDecision ? <Text style={[styles.decisionBody, { color: theme.warm }]}>{departureDecision}</Text> : null}
            </View>
            {!ios && <FeedbackPressable accessibilityRole="switch" accessibilityLabel={ctaLabel} accessibilityState={{ checked: destinationCareEnabled }} onPress={onToggleDestinationCare} style={[styles.careStatePill, { backgroundColor: destinationCareEnabled ? semanticColor(theme, "successTint") : theme.cardStrong, borderColor: destinationCareEnabled ? theme.clear : theme.border }]}>
              <Text style={[styles.careStateText, pageStyles.caption, { color: destinationCareEnabled ? theme.clear : theme.subtle }]}>
                {destinationCareEnabled ? "케어 ON" : "케어 OFF"}
              </Text>
            </FeedbackPressable>}
          </View>
          <View style={[styles.journey, { borderColor: theme.border }, (android ? androidCompact : fontScale > 1.15) && styles.journeyStacked]}>
            <View style={[styles.journeyStop, (ios || androidCompact) && styles.journeyStopCentered, androidCompact && styles.androidNaturalHeight]}>
              <Text style={[styles.journeyLabel, { color: theme.subtle }]}>{timeBasis === "departure" ? "출발" : care.departureAdvice?.travelStatus === "ready" ? "추천 출발" : "출발 예상"}</Text>
              <Text style={[styles.journeyTime, { color: theme.gold }]}>{departureReady ? departureTime : "—"}</Text>
            </View>
            <View style={[styles.journeyLeg, ios && styles.journeyLegCompact, androidCompact && styles.androidNaturalHeight]}>
              <Text style={[styles.journeyLabel, { color: theme.muted }]}>{movementTimeLabel}</Text>
              <View style={styles.journeyTrack}>
                <View style={[styles.journeyDot, { backgroundColor: theme.gold }]} />
                <View style={[styles.journeyLine, { backgroundColor: theme.border }]} />
                <Text style={{ color: theme.sky }}>›</Text>
              </View>
            </View>
            <View style={[styles.journeyStop, (ios || androidCompact) && styles.journeyStopCentered, androidCompact && styles.androidNaturalHeight]}>
              <Text style={[styles.journeyLabel, { color: theme.subtle }]}>{timeBasis === "arrival" ? "목표 도착" : departureReady && care.departureAdvice?.arrivalAt ? `${forecastTime(Date.parse(care.departureAdvice.arrivalAt), destinationWeather).split(" ")[0]} 도착 예상` : "도착 예상"}</Text>
              <Text style={[styles.journeyTime, { color: theme.text }]}>{timeBasis === "arrival" ? selectedTargetTime : departureReady && care.departureAdvice?.arrivalAt ? formatRouteClock(care.departureAdvice.arrivalAt, selectedDestinationPlace.timezone) : "—"}</Text>
            </View>
          </View>
          <View style={styles.routeStatus}>
            <GoogleMapsAttribution provider={selectedDestinationPlace.provider === "google" ? "google" : selectedDestinationTravelEstimate.provider} />
            {selectedDestinationTravelEstimate.cacheStatus === "stale" ? <Text style={[styles.routeNotice, { color: theme.warm }]}>이전 조회 결과</Text> : null}
            {showTransitTimingBasis ? (
              <FeedbackPressable
                testID="care-transit-timing-basis"
                accessibilityRole="button"
                accessibilityLabel="조회 경로 중 최단 기준"
                accessibilityHint="시간 계산 기준 보기"
                onPress={showTransitTimingDetails}
                style={styles.routeBasisButton}
              >
                <Text style={[styles.routeNotice, { color: theme.muted }]}>조회 경로 중 최단 기준</Text>
                <RawText accessible={false} style={[styles.routeNotice, { color: theme.sky }]}>ⓘ</RawText>
              </FeedbackPressable>
            ) : selectedDestinationTravelEstimate.message.includes("미반영") ? (
              <Text style={[styles.routeNotice, { color: theme.muted }]}>교통·배차 미반영 · 출발 전 지도에서 확인</Text>
            ) : <Text style={[styles.routeNotice, { color: theme.muted }]}>{selectedDestinationTravelEstimate.message}</Text>}
            {selectedDestinationTravelEstimate.updatedAt ? <Text style={[styles.journeyLabel, { color: theme.subtle }]}>{`조회 ${formatRouteClock(selectedDestinationTravelEstimate.updatedAt, selectedDestinationPlace.timezone)}`}</Text> : null}
          </View>
          {care.departureAdvice?.nowArrivalDescription ? <Text style={[styles.routeNotice, { color: theme.muted }]}>{care.departureAdvice.nowArrivalDescription}</Text> : null}
          {selectedDestinationTravelEstimate.arrivalFeasible === false ? <Text style={[styles.routeNotice, { color: theme.warm }]}>출발 예상시각 지남 · 시간 변경 필요</Text> : null}
          {ios ? (
            <View testID="destination-summary-controls" style={styles.iosSummaryList}>
              {renderSummaryChips(false).map((row, index) => (
                <React.Fragment key={row.key}>
                  {index > 0 ? <View accessible={false} style={[styles.iosSummarySeparator, { backgroundColor: theme.border }]} /> : null}
                  {row}
                </React.Fragment>
              ))}
            </View>
          ) : (
            <View style={[styles.routeSummaryStrip, { backgroundColor: theme.cardMuted, borderColor: "transparent" }, compactControls && styles.routeSummaryStripCompact]}>
              {renderSummaryChips(androidCompact)}
            </View>
          )}
          {(ios || android) && selectedDestinationPlace.countryCode !== "KR" ? (
            <Text style={[styles.decisionBody, pageStyles.caption, { color: theme.muted }]}>시간은 목적지 현지 시각 기준이에요.</Text>
          ) : null}
          <RepeatSchedulePanel
            key={selectedDestinationPlace.id}
            preference={selectedDestinationSchedulePreference}
            onToggleRepeat={onToggleDestinationRepeat}
            onToggleRepeatDay={onToggleDestinationRepeatDay}
            theme={theme}
          />
        </View>

        <View style={[[styles.detailPanel, pageStyles.unboxed, styles.embeddedSection, { borderColor: theme.border }], (ios || android) && ambientVisual.detailPanel]}>
          {ios && <FeedbackPressable accessibilityRole="switch" accessibilityLabel="목적지 케어"
              accessibilityHint="출발 알림 · 남은 시간 안내"
              accessibilityValue={{ text: translateText(alertTimingCopy) }} accessibilityState={{ checked: destinationCareEnabled }} onPress={onToggleDestinationCare}
              style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <View style={styles.conditionCopy}>
                <Text style={[pageStyles.sectionTitle, { color: theme.text }]}>목적지 케어</Text>
                <Text style={[styles.conditionSummary, { color: theme.muted }]}>출발 알림 · 남은 시간 안내</Text>
              </View>
              <View style={{ width: 48, flexShrink: 0, borderRadius: 15, padding: 3, backgroundColor: destinationCareEnabled ? theme.gold : theme.muted }}>
                <View style={{ height: 22, width: 22, borderRadius: 11, backgroundColor: theme.onAccent, alignSelf: destinationCareEnabled ? "flex-end" : "flex-start" }} />
              </View>
            </FeedbackPressable>}
          {ios && destinationCareEnabled && alertBlocker && <FeedbackPressable accessibilityRole="button"
            onPress={() => onOpenAlertSettings("G2", "destination")} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={{ color: theme.clear }}>스마트 알림 설정 ›</Text>
          </FeedbackPressable>}
          <FeedbackPressable
            accessibilityLabel={detailPanelOpen ? "알림 일정 닫기" : "알림 일정 열기"}
            accessibilityRole="button"
            accessibilityState={{ expanded: detailPanelOpen }}
            onPress={() => setDetailPanelOpen((current) => !current)}
            style={styles.detailPanelHeader}
          >
            <View style={styles.conditionCopy}>
              <Text style={[styles.sectionTitle, pageStyles.sectionTitle, { color: theme.text }]}>알림 일정</Text>
              {alertTimingCopy ? <Text style={[styles.conditionSummary, { color: ios ? theme.muted : theme.text }]}>{alertTimingCopy}</Text> : null}
            </View>
            <Text style={[styles.settingsChevron, { color: theme.gold }]}>{detailPanelOpen ? "닫기" : "열기"}</Text>
          </FeedbackPressable>

          <DropdownMotion visible={detailPanelOpen}>
            <>
              {ios && !departureReady ? <Text style={[styles.routeNotice, { color: theme.muted }]}>출발 시간을 정하면 계산함</Text> : null}
              <View style={[styles.conditionHeader, androidCompact && styles.androidConditionStacked]}>
                <View style={[styles.conditionCopy, androidCompact && styles.androidNaturalHeight]}>
                  <Text style={[styles.sectionTitle, { color: theme.muted }]}>알림 기준</Text>
                  <Text style={[styles.conditionSummary, { color: theme.text }]}>강수 {selectedDestinationAlertCondition.rainThresholdPct}% 이상 · 출발 {selectedDestinationAlertCondition.leadTimeMinutes}분 전</Text>
                </View>
                <FeedbackPressable
                  accessibilityLabel="목적지 알림 고급 설정으로 이동"
                  accessibilityRole="button"
                  onPress={() => onOpenAlertSettings("G2", "destination")}
                  style={[styles.detailButton, { backgroundColor: theme.cardStrong, borderColor: theme.border }]}
                >
                  <Text style={[styles.detailButtonText, { color: theme.text }]}>알림 설정</Text>
                </FeedbackPressable>
              </View>

              {!permissionReady ? (
                <Text style={[styles.routeNotice, { color: theme.warm }]}>알림을 받으려면 권한을 허용해 주세요.</Text>
              ) : null}

            </>
          </DropdownMotion>
        </View>

        <View style={styles.quickActions}>
          <View style={[[styles.quickActionRow, { borderColor: theme.border }], compactControls && styles.quickActionRowCompact, Platform.OS === "ios" && ambientVisual.quickActionRow]}>
            <FeedbackPressable
              accessibilityLabel={`${destinationName} ${directionsLabel}, ${transportMode === "auto" ? "외부 지도에서 이동수단 선택" : `${transportLabel}으로 전달`}`}
              accessibilityRole="button"
              onPress={() => void openDirections()}
              style={[[styles.quickAction, !ios && !android && styles.directionsQuickAction, androidCompact && styles.androidNaturalHeight, { backgroundColor: theme.cardMuted }], Platform.OS === "ios" && [ambientVisual.quickAction, { borderBottomColor: theme.border }]]}
            >
              <View style={[[styles.quickActionIconFrame, { backgroundColor: `${theme.clear}18` }], Platform.OS === "ios" && ambientVisual.quickActionIconFrame]}>
                <Image source={screenIcons.depart} style={[[styles.quickActionIcon, { tintColor: theme.clear }], Platform.OS === "ios" && ambientVisual.quickActionIcon]} resizeMode="contain" />
              </View>
              <View style={styles.quickActionCopy}>
                <Text style={[[styles.quickActionTitle, { color: theme.text }], Platform.OS === "ios" && ambientVisual.quickActionTitle]} numberOfLines={Platform.OS === "ios" || Platform.OS === "android" ? undefined : 1}>{directionsLabel}</Text>
                {(!ios || transportMode === "auto") ? <Text style={[[styles.quickActionMeta, { color: theme.subtle }], Platform.OS === "ios" && ambientVisual.quickActionMeta]} numberOfLines={ios || android ? undefined : 1}>{transportMode === "auto" ? "수단 선택" : transportLabel}</Text> : null}
              </View>
              <Text style={[styles.quickActionChevron, { color: theme.clear }]}>›</Text>
            </FeedbackPressable>

            {Platform.OS === "ios" || Platform.OS === "android" ? (
              <CountdownRow
                accessible
                accessibilityLabel={`자동 카운트다운, ${liveActivityMeta}`}
                accessibilityHint={openCountdownSettings ? "기기 알림 설정 열기" : undefined}
                accessibilityRole={openCountdownSettings ? "button" : undefined}
                onPress={openCountdownSettings}
                style={[[styles.quickAction, androidCompact && styles.androidNaturalHeight, { backgroundColor: theme.cardMuted }], Platform.OS === "ios" && [ambientVisual.quickAction, { borderBottomColor: theme.border }]]}
              >
                <View style={[[styles.quickActionIconFrame, { backgroundColor: `${theme.gold}18` }], Platform.OS === "ios" && ambientVisual.quickActionIconFrame]}>
                  <Image source={screenIcons.clock} style={[[styles.quickActionIcon, { tintColor: theme.gold }], Platform.OS === "ios" && ambientVisual.quickActionIcon]} resizeMode="contain" />
                </View>
                <View style={styles.quickActionCopy}>
                  <Text style={[[styles.quickActionTitle, { color: theme.text }], Platform.OS === "ios" && ambientVisual.quickActionTitle]} numberOfLines={Platform.OS === "ios" || Platform.OS === "android" ? undefined : 1}>자동 카운트다운</Text>
                  <Text style={[[styles.quickActionMeta, { color: liveActivityNeedsPermission ? theme.warm : theme.subtle }], Platform.OS === "ios" && ambientVisual.quickActionMeta]} numberOfLines={Platform.OS === "ios" || Platform.OS === "android" ? undefined : 1}>{liveActivityMeta}</Text>
                </View>
                {openCountdownSettings ? <Text style={[styles.quickActionChevron, { color: theme.clear }]}>›</Text> : null}
              </CountdownRow>
            ) : null}
          </View>
          {usesKakaoMap ? (
            <Text allowFontScaling style={[styles.directionsTimeNotice, { color: theme.muted }]}>
              카카오맵에는 출발시각이 자동 반영되지 않아요.
            </Text>
          ) : null}
        </View>
        </AmbientReveal>

        <AmbientReveal order={2} testID="care-outfit" style={[[styles.outfitPanel, { backgroundColor: theme.card, borderColor: theme.border }, cardShadow(theme), pageStyles.card], (ios || android) && ambientVisual.outfitPanel, android && { elevation: 0 }]}>
          {!showDestinationOutfit ? (
            <Text accessibilityLiveRegion="polite" style={[pageStyles.body, { color: theme.muted }]}>목적지 날씨 확인 중</Text>
          ) : <>
          {android && destinationWeather.stale ? <Text style={[pageStyles.caption, { color: theme.warm }]}>이전 날씨 · 업데이트 필요</Text> : null}
          <View style={styles.outfitHeader}>
            <View style={styles.outfitCopy}>
              <Text style={[styles.sectionTitle, pageStyles.sectionTitle, { color: theme.text }]}>목적지 코디</Text>
              <Text style={[[styles.outfitTitle, { color: theme.text }], Platform.OS === "ios" && ambientVisual.outfitTitle]} numberOfLines={Platform.OS === "ios" || Platform.OS === "android" ? undefined : 1}>{destinationOutfit.decisionText}</Text>
              {!ios && (!android || destinationOutfitReason !== destinationOutfit.decisionText) ? <Text style={[styles.outfitReason, { color: theme.muted }]}>{destinationOutfitReason}</Text> : null}
            </View>
            <View style={[styles.outfitMatchPill, { backgroundColor: theme.cardStrong }]}>
              <Text style={[styles.outfitMatchText, { color: theme.clear }]}>보유 {destinationOutfit.preparation.ownedItemCount}/{destinationOutfit.preparation.totalItemCount}</Text>
            </View>
          </View>
          <OutfitGrid outfit={destinationOutfit} maxItems={4} compact singleRow={!compactControls && fontScale <= 1.3} />
          {destinationOutfit.preparation.needsWaterproofOuterwear ? <Text style={[[styles.outfitReason, { color: theme.warm }], Platform.OS === "ios" && ambientVisual.outfitReason]}>방수 겉옷을 따로 확인해요</Text> : null}
          {destinationOutfit.preparation.missingItemNames.length > 0 ? <Text style={[[styles.outfitReason, { color: theme.warm }], Platform.OS === "ios" && ambientVisual.outfitReason]}>추가 준비: {destinationOutfit.preparation.missingItemNames.join(", ")}</Text> : null}
          </>}
        </AmbientReveal>

        {destinationSaved ? (
          <FeedbackPressable
            accessibilityLabel={`${destinationName} 목적지 삭제`}
            accessibilityHint={translateText("삭제 후 출발 목록에서 되돌릴 수 있어요.")}
            accessibilityRole="button"
            testID="care-delete-destination"
            onPress={() => {
              if (!selectedDestinationPlace) return;
              if (departureActivityMatchesDestination) void endDepartureLiveActivity();
              onRemoveSavedDestination(selectedDestinationPlace.id);
              onNavigate("G1");
            }}
            style={[
              styles.deleteDestinationButton,
              { backgroundColor: theme.card, borderColor: colorWithAlpha(theme.alert, 0.42) },
            ]}
          >
            <View
              accessible={false}
              style={[styles.deleteDestinationIconFrame, { backgroundColor: colorWithAlpha(theme.alert, 0.12) }]}
            >
              <Image
                accessible={false}
                source={screenIcons.trash}
                resizeMode="contain"
                style={[styles.deleteDestinationIcon, { tintColor: theme.alert }]}
              />
            </View>
            <View style={styles.deleteDestinationCopy}>
              <Text style={[styles.deleteDestinationTitle, { color: theme.alert }]}>목적지 삭제</Text>
              <Text style={[styles.deleteDestinationBody, { color: theme.muted }]}>삭제 후 출발 목록에서 되돌릴 수 있어요.</Text>
            </View>
          </FeedbackPressable>
        ) : null}

        <WeatherAttributionFooter openMeteoTimezone appleModified appleSource={destinationWeather.source} />
      </ScrollView>

      {directionsMessage ? (
        <MaterialSnackbar key={directionsMessage} message={directionsMessage} onDismiss={() => setDirectionsMessage(null)} />
      ) : destinationLimitNotice ? (
        <MaterialSnackbar message="목적지는 최대 3개까지 등록할 수 있어요." supportingText="기존 목적지를 삭제한 뒤 추가해 주세요." onDismiss={onDismissDestinationLimitNotice} />
      ) : null}

      <BottomSheet
        visible={arrivalEditorOpen}
        onClose={() => { timeBasisFeedback.cancel(); timeFeedback.cancel(); setArrivalEditorOpen(false); }}
        accessibilityLabel="출발 또는 도착 시각 선택 시트"
      >
        <Text style={[styles.sheetTitle, { color: theme.text }]}>시간 기준과 시각</Text>
        <View style={[styles.timeBasisSelector, androidCompact && styles.androidTimeBasisStacked]}>
          {(["arrival", "departure"] as const).map((basis) => {
            const selected = editorBasis === basis;
            const label = basis === "arrival" ? "도착 시간" : "출발 시간";
            return (
              <FeedbackPressable
                key={basis}
                accessibilityLabel={`${label} 기준 선택${selected ? ", 현재 선택됨" : ""}`}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                hapticFeedback={Platform.OS === "ios" ? "none" : "automatic"}
                onPress={() => {
                  if (ios) return setDraftBasis(basis);
                  timeBasisFeedback.request(basis);
                  onSetDestinationTimeBasis(basis);
                }}
                style={[styles.timeBasisOption, android && styles.androidTimeBasisOption, androidCompact && styles.androidNaturalHeight, { backgroundColor: selected ? `${theme.gold}18` : theme.cardMuted, borderColor: selected ? theme.gold : theme.border }]}
              >
                <Text style={[styles.timeBasisOptionText, { color: selected ? theme.gold : theme.text }]}>{label}</Text>
              </FeedbackPressable>
            );
          })}
        </View>
        <ArrivalInputControl
          label={ios ? [translateText(editorBasis === "arrival" ? "도착 희망" : "출발 희망"), draftTime].join(" ")
            : timeBasis === "arrival" ? "도착 희망" : "출발 희망"}
          value={ios ? draftTime : selectedTargetTime}
          caption={editorBasis === "arrival" ? "5분 단위 스크롤 선택" : "이동 시간 기준 도착 예정 시간 계산"}
          onSelectTime={(time) => {
            if (ios) return setDraftTime(time);
            timeFeedback.request(time);
            onSetDestinationTargetArrivalTime(time);
          }}
          theme={theme}
        />
        <FeedbackPressable
          accessibilityLabel={`${editorBasis === "arrival" ? "도착" : "출발"} 희망 시각 확인`}
          accessibilityRole="button"
          onPress={() => {
            if (ios && (draftBasis !== timeBasis || draftTime !== selectedTargetTime)) {
              if (draftBasis !== timeBasis) timeBasisFeedback.request(draftBasis);
              if (draftTime !== selectedTargetTime) timeFeedback.request(draftTime);
              onSetDestinationTargetArrivalTime(draftTime, draftBasis);
            }
            setArrivalEditorOpen(false);
          }}
          style={[styles.sheetConfirmButton, { backgroundColor: theme.gold }]}
        >
          <Text style={[styles.sheetConfirmText, { color: theme.onAccent }]}>확인</Text>
        </FeedbackPressable>
      </BottomSheet>

      <BottomSheet
        visible={transportSelectorOpen}
        onClose={() => { transportFeedback.cancel(); setTransportSelectorOpen(false); }}
        accessibilityLabel="이동수단 선택 시트"
      >
        <Text style={[styles.sheetTitle, { color: theme.text }]}>이동수단 선택</Text>
        <TransportDropdown
          transportMode={transportMode}
          walkUnavailable={walkUnavailable}
          routeTimingReady={routeTimingReady}
          onSetTransportMode={(mode) => {
            transportFeedback.request(mode);
            setTransportSelectorOpen(false);
            onSetDestinationTransportMode(mode);
          }}
          theme={theme}
        />
      </BottomSheet>
    </View>
  );
}

function DestinationLabelOption({
  label,
  selected,
  onPress,
  theme,
}: {
  label: DestinationLabel | null;
  selected: boolean;
  onPress: (label: DestinationLabel | null) => void;
  theme: AppTheme;
}) {
  const text = label ? getDestinationLabelText(label) : "라벨 없음";
  return (
    <FeedbackPressable
      accessibilityLabel={text}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={() => onPress(label)}
      style={[styles.labelOption, { backgroundColor: selected ? `${theme.clear}18` : theme.cardMuted, borderColor: selected ? theme.clear : theme.border }]}
    >
      <Text style={[styles.labelOptionText, { color: selected ? theme.clear : theme.text }]}>{text}</Text>
    </FeedbackPressable>
  );
}

const repeatDayOptions: Array<{ day: P0ScreenProps["selectedDestinationSchedulePreference"]["repeatDays"][number]; label: string; shortLabel: string }> = [
  { day: "mon", label: "월요일", shortLabel: "월" },
  { day: "tue", label: "화요일", shortLabel: "화" },
  { day: "wed", label: "수요일", shortLabel: "수" },
  { day: "thu", label: "목요일", shortLabel: "목" },
  { day: "fri", label: "금요일", shortLabel: "금" },
  { day: "sat", label: "토요일", shortLabel: "토" },
  { day: "sun", label: "일요일", shortLabel: "일" },
];

function androidCareUsesStackedLayout(cardWidth: number, fontScale: number) {
  // Keep ample room for translated route labels, time values and tactile targets.
  return cardWidth < 310 + 156 * (Math.max(1, fontScale) - 1);
}

function SummaryChip({
  icon,
  label,
  value,
  color,
  theme,
  accessibilityLabel,
  onPress,
  minHeight,
  inline,
  stackedText,
}: {
  icon: number;
  label: string;
  value: string;
  color: string;
  theme: AppTheme;
  accessibilityLabel: string;
  onPress: () => void;
  minHeight: number;
  inline: boolean;
  stackedText: boolean;
}) {
  if (Platform.OS === "ios") {
    return (
      <FeedbackPressable accessibilityLabel={accessibilityLabel} accessibilityRole="button" onPress={onPress} style={styles.iosSummaryRow}>
        <Image accessible={false} source={icon} style={[styles.iosSummaryIcon, { tintColor: color }]} resizeMode="contain" />
        <View style={[styles.iosSummaryText, stackedText && styles.iosSummaryTextStacked]}>
          <Text style={[styles.iosSummaryLabel, !stackedText && styles.iosSummaryLabelInline, { color: theme.subtle }]}>{label}</Text>
          <Text style={[styles.iosSummaryValue, !stackedText && styles.iosSummaryValueInline, { color: theme.text }]}>{value}</Text>
        </View>
        <Text accessibilityElementsHidden importantForAccessibility="no" style={[styles.iosSummaryChevron, { color: theme.subtle }]}>›</Text>
      </FeedbackPressable>
    );
  }
  const glassSurface = iosGlassSurface(theme, "chip", { nativeBackdrop: true });
  return (
    <FeedbackPressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={[[
        styles.summaryChip,
        { minHeight: inline ? 48 : minHeight },
        Platform.OS === "android" && inline && [styles.summaryChipInline, styles.androidNaturalHeight],
        glassSurface ? [styles.summaryChipGlass, glassSurface] : null,
      ]]}
    >
      {glassSurface ? <IosGlassBackdrop theme={theme} role="chip" style={styles.summaryChipBackdrop} /> : null}
      <View style={[styles.summaryIconFrame, { backgroundColor: `${color}18` }]}>
        <Image source={icon} style={[styles.summaryIcon, { tintColor: color }]} resizeMode="contain" />
      </View>
      <View style={inline ? styles.summaryChipCopy : styles.summaryChipLabels}>
        <Text numberOfLines={Platform.OS === "android" ? undefined : 1} style={[styles.summaryLabel, pageStyles.compactCaption, { color: theme.subtle }]}>{label}</Text>
        <Text numberOfLines={Platform.OS === "android" ? undefined : 1} style={[styles.summaryValue, pageStyles.body, { color: theme.text }]}>{value}</Text>
      </View>
      <Text accessibilityElementsHidden importantForAccessibility="no" style={{ color: theme.subtle }}>›</Text>
    </FeedbackPressable>
  );
}

function ArrivalInputControl({
  label,
  value,
  caption,
  onSelectTime,
  theme,
}: {
  label: string;
  value: string;
  caption: string;
  onSelectTime: (value: string) => void;
  theme: AppTheme;
}) {
  const android = Platform.OS === "android";
  const { hour, minute } = getTimeParts(value);
  const setHour = (nextHour: string) => onSelectTime(`${nextHour}:${minute}`);
  const setMinute = (nextMinute: string) => onSelectTime(`${hour}:${nextMinute}`);
  return (
    <View style={[styles.arrivalControl, { backgroundColor: theme.cardMuted, borderColor: "transparent" }]}>
      <View style={styles.arrivalControlCopy}>
        <Text style={[styles.arrivalControlLabel, pageStyles.compactCaption, { color: theme.subtle }]}>{label}</Text>
        <View style={styles.arrivalWheelRow}>
          <TimeWheel
            accessibilityLabel={`${label} 시 입력`}
            options={hourOptions}
            selectedValue={hour}
            suffix="시"
            theme={theme}
            onSelect={setHour}
          />
          <Text style={[styles.arrivalTimeColon, { color: theme.subtle }, android && styles.androidArrivalTimeColon]}>:</Text>
          <TimeWheel
            accessibilityLabel={`${label} 분 입력`}
            options={minuteOptions}
            selectedValue={minute}
            suffix="분"
            theme={theme}
            onSelect={setMinute}
          />
        </View>
      </View>
      <Text numberOfLines={android ? undefined : 1} style={[styles.arrivalControlCaption, pageStyles.compactCaption, { color: theme.gold }]}>{caption}</Text>
    </View>
  );
}

const TIME_WHEEL_ROW_HEIGHT = 48;
const TIME_WHEEL_VIEWPORT = 148;

function TimeWheel({
  accessibilityLabel,
  options,
  selectedValue,
  suffix,
  theme,
  onSelect,
}: {
  accessibilityLabel: string;
  options: string[];
  selectedValue: string;
  suffix: string;
  theme: AppTheme;
  onSelect: (value: string) => void;
}) {
  const scrollRef = useRef<ScrollView>(null);
  const selectedIndex = Math.max(0, options.indexOf(selectedValue));
  const { fontScale } = useWindowDimensions();
  const android = Platform.OS === "android";
  const ios = Platform.OS === "ios";
  const rowHeight = android || ios ? Math.max(TIME_WHEEL_ROW_HEIGHT, Math.ceil(20 * fontScale) + 16) : TIME_WHEEL_ROW_HEIGHT;
  const wheelPadding = (TIME_WHEEL_VIEWPORT - rowHeight) / 2;

  // 선택된 값이 뷰포트 중앙에 오도록 스크롤 위치를 맞춘다.
  const centerOffset = android || ios ? selectedIndex * rowHeight : Math.max(0, selectedIndex * rowHeight - wheelPadding);
  const settleWheel = (offset: number) => {
    const index = Math.max(0, Math.min(options.length - 1, Math.round(offset / rowHeight)));
    if (options[index] !== selectedValue) onSelect(options[index]);
  };
  const centerOffsetRef = useRef(centerOffset);
  centerOffsetRef.current = centerOffset;

  // 이 휠은 시트의 실제 네이티브 레이아웃이 확정된 뒤에 정렬해야 한다.
  // requestAnimationFrame 한 프레임 뒤에 scrollTo를 호출하면 웹에서는 통하지만, 실기기에서는
  // 네이티브 레이아웃이 그 시점에 아직 잡히지 않아 스크롤이 씹히는 경우가 있었다(첫 프레임에
  // 목록 맨 위 00/01/02가 보이던 버그). onLayout은 플랫폼 관계없이 실제 레이아웃이 끝난 뒤에만
  // 불리므로, 그 시점에 맞춰 스크롤해야 두 플랫폼 모두에서 안정적으로 동작한다.
  const handleLayout = () => {
    scrollRef.current?.scrollTo({ y: centerOffsetRef.current, animated: false });
  };

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: centerOffset, animated: false });
  }, [centerOffset]);

  return (
    <ScrollView
      ref={scrollRef}
      accessibilityLabel={accessibilityLabel}
      accessible={ios ? true : undefined}
      accessibilityRole={ios ? "adjustable" : undefined}
      accessibilityValue={ios ? { text: selectedValue + suffix } : undefined}
      accessibilityActions={ios ? [{ name: "increment" }, { name: "decrement" }] : undefined}
      onAccessibilityAction={ios ? ({ nativeEvent }) => {
        const step = nativeEvent.actionName === "increment" ? 1 : -1;
        const next = options[selectedIndex + step];
        if (next) onSelect(next);
      } : undefined}
      style={[styles.timeWheel, { borderColor: theme.border }, android && styles.androidTimeWheel]}
      contentContainerStyle={[styles.timeWheelContent, (ios || android) && { paddingVertical: Math.max(0, wheelPadding) }]}
      snapToInterval={ios ? rowHeight : undefined}
      decelerationRate={ios ? "fast" : "normal"}
      onScrollEndDrag={ios ? ({ nativeEvent }) => settleWheel(nativeEvent.targetContentOffset?.y ?? nativeEvent.contentOffset.y) : undefined}
      onMomentumScrollEnd={ios ? ({ nativeEvent }) => settleWheel(nativeEvent.contentOffset.y) : undefined}
      contentOffset={{ x: 0, y: centerOffset }}
      onLayout={handleLayout}
      onContentSizeChange={handleLayout}
      showsVerticalScrollIndicator={false}
      nestedScrollEnabled
    >
      {options.map((option) => {
        const selected = selectedValue === option;
        return (
          <FeedbackPressable
            key={`${suffix}-${option}`}
            accessibilityLabel={`${option}${suffix} 선택`}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            hapticFeedback={Platform.OS === "ios" ? "none" : "automatic"}
            onPress={() => onSelect(option)}
            style={[styles.timeWheelOption, (android || ios) && { minHeight: rowHeight }, { backgroundColor: selected ? `${theme.gold}18` : "transparent" }]}
          >
            <Text style={[styles.timeWheelOptionText, { color: selected ? theme.gold : theme.subtle }]}>{option}</Text>
          </FeedbackPressable>
        );
      })}
    </ScrollView>
  );
}

const transportOptions: Array<{ mode: P0ScreenProps["selectedDestinationSchedulePreference"]["transportMode"]; label: string; caption: string }> = [
  { mode: "auto", label: "자동", caption: "기본 경로 · 선택 시 재계산" },
  { mode: "walk", label: "도보", caption: "걷는 시간 · 선택 시 재계산" },
  { mode: "drive", label: "자차", caption: "도로 기준 · 선택 시 재계산" },
  { mode: "transit", label: "대중교통", caption: "배차/환승 변동 가능 · 선택 시 재계산" },
];

const hourOptions = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, "0"));
const minuteOptions = Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, "0"));

function TransportDropdown({
  transportMode,
  walkUnavailable,
  routeTimingReady,
  onSetTransportMode,
  theme,
}: {
  transportMode: P0ScreenProps["selectedDestinationSchedulePreference"]["transportMode"];
  walkUnavailable: boolean;
  routeTimingReady: boolean;
  onSetTransportMode: (mode: P0ScreenProps["selectedDestinationSchedulePreference"]["transportMode"]) => void;
  theme: AppTheme;
}) {
  return (
    <View style={[styles.transportDropdownPanel, { backgroundColor: theme.cardMuted, borderColor: theme.border }, Platform.OS === "ios" && { backgroundColor: "transparent", borderWidth: 0, borderRadius: 0, padding: 0, gap: 0 }]}>
      {transportOptions.map((option, index) => {
        const selected = transportMode === option.mode;
        const disabled = option.mode === "walk" && walkUnavailable;
        const caption = disabled
          ? "장거리 목적지는 도보 제외"
          : !routeTimingReady
            ? option.mode === "auto"
              ? "경로 API 확인 전 기본값 · 직접 선택하면 바로 반영됨"
              : "선택해도 Google 지도 등 외부 경로 확인 필요"
            : option.caption;
        if (Platform.OS === "ios") return <IosSelectionRow key={option.mode} label={option.label} description={caption} icon={option.mode === "walk" ? uiIconAssets.shoe : option.mode === "transit" ? uiIconAssets.placeTransit : ambientUiIcons.tabDepart} selected={selected} disabled={disabled} last={index === transportOptions.length - 1} onPress={() => onSetTransportMode(option.mode)} />;
        return (
          <FeedbackPressable
            key={option.mode}
            accessibilityLabel={`${option.label} 이동수단 선택${selected ? ", 현재 선택됨" : ""}${disabled ? ", 장거리 목적지에서 비활성" : ""}`}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onSetTransportMode(option.mode)}
            style={[
              styles.transportDropdownRow,
              {
                backgroundColor: selected ? `${theme.gold}14` : "transparent",
                borderColor: selected ? theme.gold : theme.border,
                opacity: disabled ? 0.5 : 1,
              },
            ]}
          >
            <View style={styles.transportDropdownCopy}>
              <Text style={[styles.transportDropdownLabel, { color: selected ? theme.gold : theme.text }]}>{option.label}</Text>
              <Text style={[styles.transportDropdownCaption, { color: disabled ? theme.warm : theme.subtle }]}>{caption}</Text>
            </View>
            {selected ? <Text style={[styles.transportSelectedText, { color: theme.gold }]}>선택됨</Text> : null}
          </FeedbackPressable>
        );
      })}
    </View>
  );
}

function RepeatSchedulePanel({
  preference,
  onToggleRepeat,
  onToggleRepeatDay,
  theme,
}: {
  preference: P0ScreenProps["selectedDestinationSchedulePreference"];
  onToggleRepeat: P0ScreenProps["onToggleDestinationRepeat"];
  onToggleRepeatDay: P0ScreenProps["onToggleDestinationRepeatDay"];
  theme: AppTheme;
}) {
  const [{ repeatEnabled, repeatDays }, showSelection] = React.useOptimistic(preference);
  const repeatSummary = getRepeatSummary(repeatEnabled, repeatDays);
  return (
    <View style={[[styles.settingsPanel, { backgroundColor: theme.cardMuted, borderColor: theme.border }], Platform.OS === "ios" && ambientVisual.settingsPanel]}>
      <View style={[styles.settingsRow, Platform.OS === "ios" && ambientVisual.settingsRow]}>
        <View style={styles.settingsRowMain}>
          <View style={[[styles.settingsIconFrame, { backgroundColor: repeatEnabled ? `${theme.clear}18` : theme.cardMuted }], Platform.OS === "ios" && ambientVisual.settingsIconFrame]}>
            <Image source={screenIcons.clock} style={[styles.settingsIcon, { tintColor: repeatEnabled ? theme.clear : theme.subtle }]} resizeMode="contain" />
          </View>
          <View style={styles.settingsCopy}>
            <Text style={[[styles.settingsLabel, { color: repeatEnabled ? theme.clear : theme.subtle }], Platform.OS === "ios" && ambientVisual.settingsLabel]}>반복 요일</Text>
            <Text style={[[styles.settingsValue, { color: theme.text }], Platform.OS === "ios" && ambientVisual.settingsValue]} numberOfLines={Platform.OS === "android" ? undefined : 1}>{repeatSummary}</Text>
          </View>
        </View>
        <FeedbackPressable
          accessibilityLabel={repeatEnabled ? "반복 알림 끄기" : "반복 알림 켜기"}
          accessibilityRole="switch"
          accessibilityState={{ checked: repeatEnabled }}
          onPress={() => React.startTransition(() => showSelection(onToggleRepeat()))}
          style={[styles.repeatSwitch, { backgroundColor: repeatEnabled ? theme.clear : theme.cardMuted, borderColor: repeatEnabled ? theme.clear : theme.border }]}
        >
          <Text style={[styles.repeatSwitchText, { color: repeatEnabled ? theme.background : theme.subtle }]}>{repeatEnabled ? "ON" : "OFF"}</Text>
        </FeedbackPressable>
      </View>

      <View style={styles.repeatDayRow}>
        {repeatDayOptions.map((option) => {
          const selected = repeatDays.includes(option.day);
          return (
            <Pressable
              key={option.day}
              accessibilityLabel={`${option.label} 반복 알림 ${selected ? "선택됨" : "선택 안 됨"}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => React.startTransition(() => showSelection(onToggleRepeatDay(option.day)))}
              style={({ pressed }) => [
                styles.repeatDayChip,
                {
                  backgroundColor: selected ? `${theme.clear}22` : theme.cardStrong,
                  borderColor: selected ? theme.clear : theme.border,
                },
                pressed && { backgroundColor: selected ? `${theme.clear}38` : theme.border },
              ]}
            >
              <Text style={[styles.repeatDayText, { color: selected ? theme.clear : theme.subtle }]}>{option.shortLabel}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function DropdownMotion({ visible, children }: { visible: boolean; children: React.ReactNode }) {
  return <AmbientDisclosure visible={visible}>{children}</AmbientDisclosure>;
}

function getRecommendedDepartureTime(care: P0ScreenProps["state"]["destinationCare"]) {
  const targetArrivalTime = care.departureAdvice?.targetArrivalTime;
  const travelMinutes = care.departureAdvice?.travelMinutes;
  if (!targetArrivalTime || !travelMinutes) return care.departureAdvice?.recommendedDepartureTime ?? "확인 전";
  return care.departureAdvice?.recommendedDepartureTime ?? subtractMinutes(targetArrivalTime, travelMinutes);
}

function getTransportModeLabel(mode: P0ScreenProps["selectedDestinationSchedulePreference"]["transportMode"]) {
  if (mode === "walk") return "도보";
  if (mode === "drive") return "자차";
  if (mode === "transit") return "대중교통";
  return "자동";
}

function isWalkUnavailable(distanceMeters: number) {
  return distanceMeters > 25_000;
}

function getTransportOptionCaption(
  mode: P0ScreenProps["selectedDestinationSchedulePreference"]["transportMode"],
  routeTimingReady: boolean,
) {
  if (!routeTimingReady) {
    return mode === "auto" ? "경로 확인 전 · 직접 선택 가능" : "선택해도 외부 경로 확인 필요";
  }
  return transportOptions.find((option) => option.mode === mode)?.caption ?? "기본 경로";
}

function getRepeatSummary(enabled: boolean, days: P0ScreenProps["selectedDestinationSchedulePreference"]["repeatDays"]) {
  if (!enabled || days.length === 0) return "반복 없음";
  return days.map((day) => repeatDayOptions.find((option) => option.day === day)?.shortLabel ?? "").filter(Boolean).join(" · ");
}

function getTimeParts(value: string) {
  const [rawHour = "10", rawMinute = "00"] = value.split(":");
  const hour = Number(rawHour);
  const minute = Math.round(Number(rawMinute) / 5) * 5;
  return {
    hour: Number.isFinite(hour) ? String(Math.max(0, Math.min(23, hour))).padStart(2, "0") : "10",
    minute: Number.isFinite(minute) ? String(Math.max(0, Math.min(55, minute))).padStart(2, "0") : "00",
  };
}

function subtractMinutes(time: string, minutes: number) {
  const [hourText, minuteText] = time.split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return time;
  const dayMinutes = 24 * 60;
  const total = ((hour * 60 + minute - minutes) % dayMinutes + dayMinutes) % dayMinutes;
  const nextHour = Math.floor(total / 60);
  const nextMinute = total % 60;
  return `${String(nextHour).padStart(2, "0")}:${String(nextMinute).padStart(2, "0")}`;
}

function getCareCtaLabel(permissionReady: boolean, destinationCareEnabled: boolean) {
  if (destinationCareEnabled) return "목적지 케어 끄기";
  if (!permissionReady) return "알림 권한 켜고 케어 시작";
  return "목적지 케어 켜기";
}

const styles = StyleSheet.create({
  androidFlexibleTitle: { flexShrink: 1, minWidth: 0 },
  journeyStacked: { flexDirection: "column", alignItems: "stretch" },
  androidConditionStacked: { flexDirection: "column", alignItems: "stretch" },
  androidNaturalHeight: { flexGrow: 0, flexShrink: 0, flexBasis: "auto" },
  androidTimeBasisStacked: { flexDirection: "column" },
  androidTimeBasisOption: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  androidArrivalTimeColon: { width: "auto", minWidth: 8 },
  androidTimeWheel: { flexShrink: 1, minWidth: 0 },
  shell: {
    flex: 1,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: "900",
  },
  timeBasisSelector: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  timeBasisOption: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    borderWidth: 1,
  },
  timeBasisOptionText: {
    fontSize: 14,
    fontWeight: "900",
  },
  sheetConfirmButton: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
  },
  sheetConfirmText: {
    fontSize: 15,
    fontWeight: "900",
  },
  scroll: {
    flex: 1,
  },
  labelPanel: {
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  labelOptions: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  labelOption: {
    minHeight: 44,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
    borderWidth: 1,
    borderRadius: radius.pill,
  },
  labelOptionText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "800",
  },
  content: {
    paddingBottom: spacing.lg,
    minHeight: "100%",
    alignSelf: "center",
  },
  atmosphere: {
    position: "absolute",
    left: -32,
    right: -32,
    bottom: -110,
    height: 300,
    opacity: 0.72,
    borderTopLeftRadius: 160,
    borderTopRightRadius: 160,
  },
  header: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  headerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  headerIcon: {
    width: 17,
    height: 17,
  },
  title: {
    fontSize: 18,
    lineHeight: 23,
    fontWeight: "900",
    letterSpacing: 0,
  },
  savedBanner: {
    gap: 3,
    padding: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderLeftWidth: 2,
  },
  savedBannerTitle: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
  },
  savedBannerBody: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "700",
  },
  journey: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  journeyStop: { flex: 1, minWidth: 0, gap: 6 },
  journeyStopCentered: { alignItems: "center" },
  journeyLegCompact: { flex: 0.7 },
  journeyLeg: { flex: 0.8, minWidth: 0, gap: 6, alignItems: "center" },
  journeyLabel: { fontSize: 14, lineHeight: 20, textAlign: "center" },
  journeyTime: { fontSize: 28, lineHeight: 36, fontWeight: "600", fontVariant: ["tabular-nums"] },
  journeyTrack: { flexDirection: "row", alignItems: "center", width: "100%", gap: 4 },
  journeyDot: { width: 6, height: 6, borderRadius: 3 },
  journeyLine: { flex: 1, height: 1 },
  routeStatus: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: spacing.sm },
  decisionPanel: {
    gap: spacing.sm,
    borderRadius: radius.lg,
  },
  carePanel: {
    gap: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  decisionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  decisionHeaderCompact: { flexWrap: "wrap" },
  decisionTop: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: spacing.md,
  },
  decisionCopy: {
    flex: 1,
    gap: spacing.sm,
    minWidth: 0,
  },
  placeImageFrame: {
    height: 112,
    overflow: "hidden",
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  decisionImage: {
    width: "100%",
    height: "100%",
  },
  decisionEyebrow: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "900",
  },
  decisionBody: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "800",
  },
  careStatePill: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  careStateText: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
  },
  decisionSummary: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "800",
  },
  summaryGrid: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  routeSummaryStrip: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: spacing.xs,
    padding: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 0,
  },
  routeSummaryStripCompact: { flexDirection: "column" },
  quickActions: {
    gap: 6,
  },
  directionsTimeNotice: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "400",
  },
  quickActionRow: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  quickActionRowCompact: { flexDirection: "column" },
  quickAction: {
    flex: 1,
    minWidth: 0,
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
  },
  directionsQuickAction: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: "62%",
  },
  quickActionIconFrame: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
  },
  quickActionIcon: {
    width: 16,
    height: 16,
  },
  quickActionCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  quickActionTitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  quickActionMeta: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "800",
  },
  quickActionChevron: {
    fontSize: 20,
    lineHeight: 22,
    fontWeight: "800",
  },
  summaryChip: {
    flex: 1,
    minHeight: 66,
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: 0,
  },
  summaryChipInline: { flexDirection: "row", alignItems: "center", gap: 8 },
  iosSummaryList: { flexDirection: "column" },
  iosSummarySeparator: { height: StyleSheet.hairlineWidth, marginLeft: 30 },
  iosSummaryRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  iosSummaryIcon: { width: 22, height: 22 },
  iosSummaryText: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "baseline", columnGap: 8 },
  iosSummaryTextStacked: { flexDirection: "column", alignItems: "stretch", rowGap: 2 },
  iosSummaryLabel: { fontSize: 14, lineHeight: 19 },
  iosSummaryLabelInline: { flexBasis: 76, minWidth: 0 },
  iosSummaryValue: { fontSize: 15, lineHeight: 21, fontWeight: "600" },
  iosSummaryValueInline: { flex: 1, minWidth: 0 },
  iosSummaryChevron: { fontSize: 17, lineHeight: 21 },
  summaryChipCopy: { flex: 1, minWidth: 0, gap: 3 },
  summaryChipLabels: { gap: 3 },
  summaryChipGlass: {
    borderWidth: 1,
    overflow: "hidden",
  },
  summaryChipBackdrop: {
    borderRadius: radius.sm,
  },
  summaryIconFrame: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
  },
  summaryIcon: {
    width: 13,
    height: 13,
  },
  summaryLabel: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
  },
  summaryValue: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "900",
  },
  decisionStats: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  arrivalControls: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  arrivalControl: {
    flex: 1,
    minHeight: 72,
    justifyContent: "space-between",
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 9,
    borderRadius: radius.sm,
    borderWidth: 0,
  },
  arrivalControlCopy: {
    gap: 2,
  },
  arrivalControlLabel: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
  },
  arrivalControlValue: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "900",
  },
  arrivalTimeRow: {
    minHeight: 26,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  arrivalTimeInput: {
    width: 32,
    minHeight: 28,
    paddingHorizontal: 4,
    paddingVertical: 0,
    borderBottomWidth: 1,
    textAlign: "center",
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "900",
  },
  arrivalTimeColon: {
    width: 7,
    textAlign: "center",
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "900",
  },
  arrivalWheelRow: {
    minHeight: 120,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  timeWheel: {
    width: 76,
    height: 148,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  timeWheelContent: {
    paddingVertical: 4,
  },
  timeWheelOption: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.xs,
    marginHorizontal: 4,
  },
  timeWheelOptionText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "900",
  },
  arrivalControlCaption: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
  },
  decisionStat: {
    flex: 1,
    minHeight: 78,
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  decisionStatTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  decisionStatIcon: {
    width: 13,
    height: 13,
  },
  decisionStatLabel: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
  },
  decisionStatValue: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "900",
  },
  decisionStatMeta: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "800",
  },
  outfitPanel: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  outfitHeader: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  outfitCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  outfitTitle: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: "900",
  },
  outfitReason: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "800",
  },
  outfitMatchPill: {
    minWidth: 54,
    minHeight: 30,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
  },
  outfitMatchText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  sectionTitle: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "900",
    letterSpacing: 0,
  },
  departurePanel: {
    gap: spacing.sm,
    padding: 16,
    borderRadius: radius.lg,
    borderLeftWidth: 2,
  },
  departureMeta: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "800",
  },
  departureWarning: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  departureSource: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "800",
  },
  departureFormula: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "700",
  },
  departureTime: {
    marginTop: 2,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: "900",
  },
  departureSuffix: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "900",
  },
  settingsPanel: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  settingsRow: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  settingsRowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  settingsIconFrame: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
  },
  settingsIcon: {
    width: 20,
    height: 20,
  },
  settingsCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  settingsLabel: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
  },
  settingsValue: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "900",
  },
  settingsTrailing: {
    maxWidth: 138,
    alignItems: "flex-end",
    gap: 2,
  },
  settingsMeta: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
    textAlign: "right",
  },
  settingsChevron: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "900",
  },
  transportDropdownPanel: {
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  dropdownMotion: {
    overflow: "hidden",
  },
  transportDropdownRow: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  transportDropdownCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  transportDropdownLabel: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "900",
  },
  transportDropdownCaption: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "800",
  },
  transportSelectedText: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
  },
  repeatSwitch: {
    minWidth: 58,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  repeatSwitchText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "900",
  },
  repeatDayRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 4,
  },
  repeatDayChip: {
    flex: 1,
    minWidth: 44,
    maxWidth: 48,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  repeatDayText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  flowPanel: {
    gap: spacing.sm,
    padding: 16,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  conditionPanel: {
    gap: spacing.sm,
    padding: 16,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  detailPanel: {
    gap: spacing.sm,
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  embeddedSection: {
    paddingHorizontal: 0,
    paddingBottom: 0,
    paddingTop: spacing.md,
    borderRadius: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  detailPanelHeader: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  conditionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  conditionCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  conditionSummary: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500",
  },
  routeBasisButton: { minHeight: 44, minWidth: 44, maxWidth: "100%", flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: spacing.xs },
  routeNotice: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "400",
  },
  detailButton: {
    minWidth: 54,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  detailButtonText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  deleteDestinationButton: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  deleteDestinationIconFrame: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  deleteDestinationIcon: {
    width: 18,
    height: 18,
  },
  deleteDestinationCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  deleteDestinationTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "800",
  },
  deleteDestinationBody: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500",
  },
});

const screenIcons = Platform.OS === "ios" || Platform.OS === "android" ? { ...uiIconAssets, ...ambientScreenIconOverrides } : uiIconAssets;

// Approved Ambient reading hierarchy; Android retains its original styles.
const ambientVisual = StyleSheet.create({
  "carePanel": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "padding": 0,
    "gap": 12
  },
  "labelPanel": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "paddingHorizontal": 0,
    "paddingVertical": 8,
    "gap": 8
  },
  "outfitPanel": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "paddingHorizontal": 0,
    "paddingVertical": 12,
    "gap": 12
  },
  "detailPanel": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "paddingHorizontal": 0,
    "paddingVertical": 8,
    "gap": 12
  },
  "placeImageFrame": {
    "height": 88,
    "borderRadius": 18
  },
  "quickActionRow": {
    "flexDirection": "column",
    "gap": 0
  },
  "quickAction": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "paddingHorizontal": 0,
    "borderBottomWidth": 0.5,
    "paddingVertical": 10,
    "flex": 0,
    "minHeight": 56
  },
  "quickActionIconFrame": {
    "backgroundColor": "transparent",
    "borderWidth": 0
  },
  "quickActionIcon": {
    "width": 26,
    "height": 26
  },
  "quickActionTitle": {
    "fontSize": 16,
    "lineHeight": 23,
    "fontWeight": "500"
  },
  "quickActionMeta": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  },
  "settingsPanel": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "paddingHorizontal": 0,
    "paddingVertical": 8
  },
  "settingsRow": { "minHeight": 48 },
  "settingsIconFrame": {
    "backgroundColor": "transparent",
    "borderWidth": 0
  },
  "settingsLabel": {
    "fontSize": 16,
    "lineHeight": 23,
    "fontWeight": "500"
  },
  "settingsValue": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  },
  "outfitTitle": {
    "fontSize": 16,
    "lineHeight": 23,
    "fontWeight": "500"
  },
  "outfitReason": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  }
});
