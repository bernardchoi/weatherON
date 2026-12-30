import { WeatherAttributionFooter, GoogleMapsAttribution } from "../components/ProviderAttribution";
import { AmbientReveal } from "../components/AmbientReveal";
import { LocalizationContext } from "../localization/LocalizationProvider";
import { translateText } from "../localization/localization";
import { ambientScreenIconOverrides, ambientUiIcons, ambientWeatherIcon } from "../ambientAssets";
import { buildHomePreparation, forecastAt, forecastTime, snapshotReliable } from "../utils/homeOuting";
import { pageStyles } from "../theme/pageStyles";
import React from "react";
import { Platform, Image, RawText, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "../localization/react-native";
import { recommendOutfit, type PlaceSearchResult, type UserPreferenceProfile, type WeatherSnapshot } from "@weatheron/shared";
import { triggerConfirmedSelectionHaptic } from "../utils/confirmedInteractionFeedback";
import { AmbientControlSurface } from "../components/AmbientControlSurface";
import { AppButton } from "../components/AppButton";
import { FeedbackPressable } from "../components/FeedbackPressable";
import { MaterialSnackbar } from "../components/MaterialSnackbar";
import { getOutfitImageSource, uiIconAssets } from "../assets";
import type { P0ScreenProps } from "../navigation/types";
import { getDestinationTiming } from "../state/appStateHelpers";
import { getDestinationLabelText, type DestinationLabel } from "../state/appStateTypes";
import { useAppTheme } from "../theme/AppThemeContext";
import { useResponsiveLayout } from "../theme/responsiveLayout";
import { cardShadow, radius, spacing, type AppTheme } from "../theme/tokens";
import { formatTemperature, formatTemperatureDelta } from "../utils/units";
import { formatRouteClock } from "../utils/travelEstimate";
import { getOutfitVariantLabel } from "../utils/outfitLabels";
import { toUserPreferenceProfile } from "../utils/preferenceProfile";

import { getConditionLabel } from "../utils/weatherPresentation";
import { useIsNightHour } from "../utils/useIsNightHour";
import { resolveWeatherTimeZone } from "../utils/weatherDaylight";

type DestinationCardModel = {
  weatherSource?: string;
  routeProvider?: string;
  nowArrivalDescription?: string;
  actionText?: string;
  weatherCondition: string | null;
  weatherNotice: string | null;
  weatherAvailable: boolean;
  id: string;
  title: string;
  area: string;
  icon: "company" | "school" | "place";
  originTemp: string;
  destinationTemp: string;
  tempDiff: string;
  rainPct: string;
  departureTime: string;
  arrivalTime: string;
  arrivalLabel: string;
  repeatLabel: string;
  warning: string;
  warningKind: "rain" | "wind" | "none";
  outfitTitle: string;
  outfitItems: Array<{ id: string; name: string; imageUrl?: string }>;
  tone: "warm" | "clear";
  place: PlaceSearchResult;
  saved: boolean;
  careEnabled: boolean;
  label: DestinationLabel | null;
  savedAtLabel: string;
  changeStatus: P0ScreenProps["savedDestinations"][number]["changeStatus"];
};

export function DestinationListScreen({
  state,
  savedDestinations,
  destinationLeavingNow,
  placeSearchOrigin,
  recentlyRemovedDestination,
  selectedDestinationPlace,
  accountGateResult,
  permissionGateResult,
  permissionReady,
  destinationLimitNotice,
  temperatureUnit,
  wardrobeItems,
  styleGender,
  ageBand,
  fitPreference,
  selectedStyles,
  smartCareScenario,
  onNavigate,
  onSelectDestinationPlace,
  onRestoreRemovedDestination,
  onDismissRemovedDestination,
  onDismissDestinationLimitNotice,
}: P0ScreenProps) {
  const theme = useAppTheme();
  const layout = useResponsiveLayout();
  const care = state.destinationCare;
  const preferenceProfile = toUserPreferenceProfile({ styleGender, ageBand, fitPreference, selectedStyles, smartCareScenario });
  const destinationCards = buildDestinationCards(savedDestinations, care, state.destinationWeatherById, temperatureUnit, wardrobeItems, preferenceProfile, Boolean(placeSearchOrigin), destinationLeavingNow);
  const alertCount = permissionReady ? destinationCards.filter((item) => item.careEnabled).length : 0;
  const hasDestinations = destinationCards.length > 0;
  const alertLabel = hasDestinations ? `알림 ${alertCount}/${destinationCards.length}` : "알림 0";
  const resultBanner = getDestinationResultBanner(accountGateResult, permissionGateResult, hasDestinations);
  const selectedCard = destinationCards.find((item) => item.place.id === selectedDestinationPlace.id) ?? destinationCards[0];
  const android = Platform.OS === "android";
  const ambient = Platform.OS === "ios" || android;
  const visibleCards = ambient && selectedCard ? [selectedCard, ...destinationCards.filter(item => item.id !== selectedCard.id)] : destinationCards;
  const pendingSelection = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (pendingSelection.current !== selectedDestinationPlace.id) return;
    pendingSelection.current = null;
    triggerConfirmedSelectionHaptic();
  }, [selectedDestinationPlace.id]);
  const openDestination = (place: PlaceSearchResult) => {
    if (Platform.OS === "ios" && place.id !== selectedDestinationPlace.id) pendingSelection.current = place.id;
    onSelectDestinationPlace(place);
    onNavigate("G2");
  };

  return (
    <View style={[styles.shell, { backgroundColor: ambient ? "transparent" : theme.background }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            width: "100%",
            maxWidth: layout.contentMaxWidth,
            gap: Platform.OS === "ios" ? 12 : android ? 8 : layout.destinationContentGap,
            paddingHorizontal: layout.screenHorizontalPadding,
            paddingTop: layout.weatherTopPadding,
            // The tab bar sits outside this scroller; don't reserve a second inset for it.
            paddingBottom: Platform.OS === "ios" ? 4 : android ? 8 : spacing.xl,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >

        <AmbientReveal order={0} testID="departure-header" style={styles.header}>
          <Text
            style={[
              styles.title,
              {
                color: theme.text,
                fontSize: layout.screenTitleFontSize,
                lineHeight: layout.screenTitleLineHeight,
              },
              pageStyles.title,
              ambient && pageStyles.tabTitle,
            ]}
          >
            출발
          </Text>
          {ambient && hasDestinations ? <Text style={[pageStyles.caption, { color: theme.muted }]}>저장된 목적지</Text> : null}
        </AmbientReveal>

        {!ambient && (
          <FeedbackPressable accessibilityRole="button" accessibilityLabel={selectedCard ? `${selectedCard.title} 출발 상세 보기` : "첫 목적지 추가"}
            onPress={() => { if (selectedCard) { openDestination(selectedCard.place); } else onNavigate("P1"); }}
            style={{ minHeight: 80, gap: 4, paddingVertical: 8 }}>
            <Text style={[pageStyles.compactCaption, { color: theme.subtle }]} numberOfLines={1}>{selectedCard ? `선택한 목적지 · ${selectedCard.title}` : "첫 출발 준비"}</Text>
            <Text style={[pageStyles.number, { color: theme.text }]}>{selectedCard ? selectedCard.departureTime.includes(":") ? `${selectedCard.departureTime} 출발` : selectedCard.departureTime : "어디로 가시나요?"}</Text>
            <Text style={[pageStyles.compactCaption, { color: theme.muted }]} numberOfLines={1}>{selectedCard ? `${selectedCard.arrivalTime} ${selectedCard.arrivalLabel} · ${alertLabel}` : "목적지를 추가하면 출발 날씨까지 챙겨드려요"}</Text>
          </FeedbackPressable>
        )}

        <AmbientReveal order={1} testID="departure-content" style={styles.destinationList}>
          {hasDestinations ? (
            visibleCards.map((item) => (
              <View key={item.id}>
              {ambient ? <AmbientDestinationSummary item={item} theme={theme} permissionReady={permissionReady} selected={selectedDestinationPlace.id === item.id} featured={selectedCard?.id === item.id} onOpen={() => openDestination(item.place)} /> : <DestinationCard
                item={item}
                paddingHorizontal={layout.destinationCardPaddingHorizontal}
                paddingVertical={layout.destinationCardPaddingVertical}
                theme={theme}
                permissionReady={permissionReady}
                selected={selectedDestinationPlace.id === item.place.id}
                onOpen={() => {
                  onSelectDestinationPlace(item.place);
                  onNavigate("G2");
                }}
              />}
              {!android ? <GoogleMapsAttribution provider={item.place.provider === "google" ? "google" : item.routeProvider} /> : null}
              </View>
            ))
          ) : (
            <EmptyDestinationState
              panelPadding={layout.destinationPanelPadding}
              theme={theme}
              onAdd={() => onNavigate("P1")}
            />
          )}
        </AmbientReveal>

        {hasDestinations ? (
          <View style={styles.secondaryActions}>
            {ambient && savedDestinations.length >= 3 ? (
              <View style={{ paddingVertical: 8, gap: 2, alignItems: "center" }}>
                <Text style={[pageStyles.caption, { color: theme.muted, textAlign: "center" }]}>목적지 {savedDestinations.length}/3 · 모두 등록했어요</Text>
                <Text style={[styles.limitHint, { color: theme.muted, textAlign: "center" }]}>기존 목적지를 삭제한 뒤 추가해 주세요.</Text>
              </View>
            ) : <>
            <FeedbackPressable
              accessibilityLabel="목록 하단 목적지 추가"
              accessibilityRole="button"
              onPress={() => onNavigate("P1")}
              style={[styles.addDestinationRail, { backgroundColor: theme.cardStrong, borderColor: theme.border }, ambient && ambientVisual.addDestinationRail]}
            >
              <Text style={[styles.addDestinationIcon, { color: theme.clear }]}>+</Text>
              <Text style={[styles.addDestinationText, { color: theme.clear }, ambient && { fontSize: 17, lineHeight: 24, fontWeight: "600", flexShrink: 1 }]}>목적지 추가</Text>
            </FeedbackPressable>
            {savedDestinations.length >= 3 ? <Text style={[styles.limitHint, { color: theme.muted }]}>목적지는 최대 3개까지 등록할 수 있어요. 기존 목적지를 삭제한 뒤 추가해 주세요.</Text> : null}
            </>}

          </View>
        ) : null}

        <WeatherAttributionFooter openMeteoTimezone={hasDestinations} appleModified
          appleSource={visibleCards.some(item => item.weatherSource === "weatherkit") ? "weatherkit" : undefined} />
      </ScrollView>
      {recentlyRemovedDestination ? (
        <MaterialSnackbar
          key={`removed-${recentlyRemovedDestination.place.id}`}
          message="목적지 삭제됨"
          supportingText={`${recentlyRemovedDestination.place.name}을 다시 복구할 수 있음`}
          actionLabel="복구"
          onAction={onRestoreRemovedDestination}
          onDismiss={onDismissRemovedDestination}
          duration={Platform.OS === "ios" ? 0 : 3800}
        />
      ) : destinationLimitNotice ? (
        <MaterialSnackbar
          message="목적지는 최대 3개까지 등록할 수 있어요."
          supportingText="기존 목적지를 삭제한 뒤 추가해 주세요."
          onDismiss={onDismissDestinationLimitNotice}
        />
      ) : resultBanner ? (
        <MaterialSnackbar
          key={`${resultBanner.title}-${resultBanner.body}`}
          message={resultBanner.title}
          supportingText={resultBanner.body}
        />
      ) : null}
    </View>
  );
}

function EmptyDestinationState({
  panelPadding,
  theme,
  onAdd,
}: {
  panelPadding: number;
  theme: AppTheme;
  onAdd: () => void;
}) {
  const ambient = Platform.OS === "ios" || Platform.OS === "android";
  return (
    <View
      style={[[
        styles.emptyCard,
        {
          padding: panelPadding,
          backgroundColor: theme.card,
          borderLeftColor: theme.clear,
          borderColor: theme.border,
        },
        cardShadow(theme),
        pageStyles.card,
        { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: theme.border, borderColor: theme.border },
      ], ambient && ambientVisual.emptyCard]}
    >
      <View style={styles.emptyHeader}>
        <View style={[styles.emptyIconBox, { backgroundColor: ambient ? theme.cardSoft : theme.cardStrong }]}>
          <PlaceGlyph type="place" color={theme.clear} />
        </View>
        <View style={styles.emptyCopy}>
          <Text style={[styles.emptyTitle, ambient && styles.routeTitle, { color: theme.text }]}>첫 목적지 추가</Text>
          <Text style={[styles.emptyBody, ambient && pageStyles.caption, { color: theme.subtle }]}>{ambient ? "목적지를 추가하면 출발 시간과 비 예보를 함께 확인할 수 있어요" : "날씨·출발 준비 자동 비교"}</Text>
        </View>
      </View>
      {!ambient && <View style={styles.emptyBenefitGrid}>
        <EmptyBenefit
          icon={screenIcons.clock}
          title="출발 시간"
          body="도착 시간 기준 계산"
          color={theme.clear}
          theme={theme}
          accessibilityLabel="목적지 추가하고 출발 시간 계산"
          onPress={onAdd}
        />
        <EmptyBenefit
          icon={screenIcons.rain}
          title="비 완화"
          body="강수 변화 먼저 확인"
          color={theme.clear}
          theme={theme}
          accessibilityLabel="목적지 추가하고 강수 변화 확인"
          onPress={onAdd}
        />
      </View>}
      <AppButton label="목적지 추가" accessibilityLabel="첫 목적지 추가하기" balancedLayout={ambient ? "stack" : undefined} onPress={onAdd} />
    </View>
  );
}

function EmptyBenefit({
  icon,
  title,
  body,
  color,
  theme,
  onPress,
  accessibilityLabel,
}: {
  icon: number;
  title: string;
  body: string;
  color: string;
  theme: AppTheme;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  return (
    <FeedbackPressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={[[styles.emptyBenefit, { backgroundColor: theme.cardStrong, borderColor: theme.border }], Platform.OS === "ios" && ambientVisual.emptyBenefit]}
    >
      <Image source={icon} style={[styles.emptyBenefitIcon, { tintColor: color }]} resizeMode="contain" />
      <View style={styles.emptyBenefitCopy}>
        <Text style={[styles.emptyBenefitTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.emptyBenefitBody, { color: theme.subtle }]}>{body}</Text>
      </View>
    </FeedbackPressable>
  );
}

function AmbientDestinationSummary({ item, theme, permissionReady, selected, featured, onOpen }: {
  item: DestinationCardModel; theme: AppTheme; permissionReady: boolean; selected: boolean; featured: boolean; onOpen: () => void;
}) {
  const { language } = React.use(LocalizationContext);
  const { width, screenHorizontalPadding } = useResponsiveLayout();
  const { fontScale } = useWindowDimensions();
  const stacked = width < 360 || fontScale > 1.2;
  const rowPadding = 16;
  // Keep HH:mm together even when a split pane and Dynamic Type coincide.
  const compactClock = width - 2 * (screenHorizontalPadding + rowPadding) < 90 * fontScale;
  const isNight = useIsNightHour({ coordinate: item.place.coordinate, timeZone: resolveWeatherTimeZone(item.place.countryCode, item.place.timezone) });
  const weatherIcon = item.weatherCondition ? ambientWeatherIcon(item.weatherCondition, isNight, theme) : undefined;
  const hasTime = item.departureTime.includes(":");
  const weatherLabel = item.weatherAvailable ? `현재 ${item.weatherCondition ? translateText(getConditionLabel(item.weatherCondition), language) : "날씨"}` : "날씨 확인 중";
  const arrivalLabel = `${item.arrivalTime} ${translateText(item.arrivalLabel, language)}`;
  const arrivalForecast = item.weatherNotice ?? (selected ? getDestinationActionText(item) : null);
  const warningIcon = item.weatherNotice ? undefined
    : item.warningKind === "rain" ? ambientUiIcons.umbrella
    : item.warningKind === "wind" ? ambientUiIcons.wind : undefined;
  const status = `${getAlertPillLabel(item.careEnabled, permissionReady)} · ${translateText(item.repeatLabel, language)}`;
  const spokenSummary = [
    hasTime ? `${item.departureTime} ${translateText("출발", language)}` : translateText(item.departureTime, language),
    arrivalLabel,
    item.nowArrivalDescription && translateText(item.nowArrivalDescription, language),
    translateText(weatherLabel, language),
    item.weatherAvailable && item.destinationTemp,
    arrivalForecast && translateText(arrivalForecast, language),
    selected && translateText(status, language),
  ].filter(Boolean).join(", ");

  const content = <FeedbackPressable
    accessibilityRole="button"
    accessibilityState={{ selected }}
    accessibilityLabel={`${item.title} 목적지 상세 보기`}
    accessibilityValue={{ text: spokenSummary }}
    hapticFeedback={Platform.OS === "android" ? "automatic" : "none"}
    onPress={onOpen}
    style={{ gap: featured ? 10 : 5, minHeight: Platform.OS === "android" ? 48 : 44 }}
  >
    <View style={styles.summaryHeading}>
      <View style={[styles.routeIcon, selected && { backgroundColor: theme.actionFill }]}>
        <Image source={selected ? ambientUiIcons.check : ambientUiIcons.location} accessible={false} style={{ width: selected ? 16 : 20, height: selected ? 16 : 20, tintColor: selected ? theme.onAccent : theme.muted }} />
      </View>
      <View style={[styles.routeName, stacked && styles.routeStacked]}>
        <RawText style={[styles.routeTitle, { color: theme.text }, featured && styles.featuredTitle]}>{item.title}</RawText>
        <RawText style={[pageStyles.caption, { color: theme.muted, flexShrink: 1 }]}>{item.area}{item.label ? ` · ${translateText(getDestinationLabelText(item.label), language)}` : ""}</RawText>
      </View>
      <Text accessible={false} style={{ fontSize: 22, color: theme.muted }}>›</Text>
    </View>
    <View style={[styles.routeSummary, stacked && styles.routeStacked]}>
      <View style={{ flex: stacked ? undefined : 1, minWidth: 0, maxWidth: "100%", gap: 2 }}>
        <View style={styles.routeClock}>
          <Text style={[
            hasTime ? [pageStyles.number, compactClock && pageStyles.sectionTitle] : styles.routeTitle,
            featured && hasTime && !stacked && styles.featuredTime,
            { maxWidth: "100%", color: selected && hasTime ? theme.clear : theme.text },
          ]}>{item.departureTime}</Text>
          {hasTime ? <Text style={[pageStyles.caption, { color: theme.muted }]}>출발</Text> : null}
        </View>
        <Text style={[pageStyles.caption, { color: theme.muted }]}>{arrivalLabel}</Text>
        {item.nowArrivalDescription ? <Text style={[pageStyles.caption, { color: theme.muted }]}>{item.nowArrivalDescription}</Text> : null}
      </View>
      <View style={[styles.currentWeather, stacked && styles.currentWeatherStacked]}>
        <View style={styles.temperatureRow}>
          <Image source={weatherIcon?.source ?? ambientUiIcons.temperature} accessible={false} style={{ width: featured ? 34 : 28, height: featured ? 34 : 28, ...(weatherIcon?.tintColor ? { tintColor: weatherIcon.tintColor } : !weatherIcon ? { tintColor: theme.muted } : {}) }} />
          <Text style={[styles.temperature, { color: theme.text }]}>{item.weatherAvailable ? item.destinationTemp : "—"}</Text>
        </View>
        <Text style={[pageStyles.caption, { color: theme.muted, textAlign: stacked ? "left" : "right" }]}>{weatherLabel}</Text>
      </View>
    </View>
    {item.weatherNotice && !selected ? <Text style={[pageStyles.caption, { color: theme.warm }]}>{item.weatherNotice}</Text> : null}
    {selected ? <View style={[styles.forecastFooter, { borderColor: theme.border }]}>
      <View style={styles.forecastLine}>
        {warningIcon ? <Image source={warningIcon} accessible={false} style={{ width: 20, height: 20, tintColor: item.warningKind === "rain" ? theme.sky : theme.warm }} /> : null}
        <Text style={[pageStyles.caption, { flex: 1, color: item.weatherNotice ? theme.warm : theme.text }]}>{arrivalForecast}</Text>
      </View>
      <Text style={[pageStyles.compactCaption, { color: getStatusColor(item.careEnabled, permissionReady, theme) }]}>{status}</Text>
    </View> : null}
  </FeedbackPressable>;
  // Keep Android attribution in the same surface as the Google content, outside the card button.
  const attribution = Platform.OS === "android"
    ? <GoogleMapsAttribution provider={item.place.provider === "google" ? "google" : item.routeProvider} />
    : null;
  return selected
    ? <AmbientControlSurface style={{ paddingHorizontal: rowPadding, paddingVertical: 16 }}>{content}{attribution}</AmbientControlSurface>
    : <View style={{ paddingHorizontal: rowPadding, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border }}>{content}{attribution}</View>;
}

function DestinationCard({
  item,
  paddingHorizontal,
  paddingVertical,
  theme,
  permissionReady,
  selected,
  onOpen,
}: {
  item: DestinationCardModel;
  paddingHorizontal: number;
  paddingVertical: number;
  theme: AppTheme;
  permissionReady: boolean;
  selected: boolean;
  onOpen: () => void;
}) {
  const accent = theme.clear;
  const selectedAccent = theme.clear;
  const statusColor = getStatusColor(item.careEnabled, permissionReady, theme);
  const warningColor = item.tone === "warm" ? theme.warm : theme.subtle;
  return (
    <View
      style={[[
        styles.destinationCard,
        {
          backgroundColor: theme.card,
          borderLeftColor: accent,
          borderColor: selected ? selectedAccent : "transparent",
          paddingHorizontal,
          paddingVertical,
        },
        cardShadow(theme),
        pageStyles.card,
        { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: selected ? selectedAccent : theme.border, borderColor: selected ? selectedAccent : theme.border },
      ], Platform.OS === "ios" && ambientVisual.destinationCard]}
    >
      <FeedbackPressable
        accessibilityLabel={`${item.title} 목적지 상세 보기`}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        onPress={onOpen}
        style={styles.destinationMainButton}
      >
        <View style={styles.destinationTop}>
          <View style={[[styles.destinationIconFrame, { backgroundColor: `${accent}18` }], Platform.OS === "ios" && ambientVisual.destinationIconFrame]}>
            <PlaceGlyph type={item.icon} color={accent} />
          </View>
          <View style={styles.destinationTitleColumn}>
            <View style={styles.destinationNameRow}>
              {selected ? <Image source={screenIcons.check} style={[styles.destinationSelectedCheck, { tintColor: selectedAccent }]} resizeMode="contain" /> : null}
              {item.label ? <DestinationLabelPill label={item.label} theme={theme} /> : null}
              <RawText style={[styles.destinationName, pageStyles.sectionTitle, { color: theme.text }]} numberOfLines={1}>{item.title}</RawText>
            </View>
            <RawText style={[[styles.destinationArea, pageStyles.compactCaption, { color: theme.subtle }], Platform.OS === "ios" && ambientVisual.destinationArea]} numberOfLines={1}>{item.area}</RawText>
          </View>
          <View style={[[styles.readyPill, { backgroundColor: theme.cardStrong }], Platform.OS === "ios" && ambientVisual.readyPill]}>
            <Text style={[[styles.readyText, { color: statusColor }], Platform.OS === "ios" && ambientVisual.readyText]}>{getAlertPillLabel(item.careEnabled, permissionReady)}</Text>
          </View>
          {Platform.OS !== "ios" ? <Text style={[styles.chevron, { color: theme.subtle }]}>›</Text> : null}
        </View>

        {<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
          <Text style={[pageStyles.number, { color: theme.text }]}>{item.departureTime}</Text>
          <Text style={[pageStyles.compactCaption, { color: theme.subtle }]} numberOfLines={1}>{item.departureTime.includes(":") ? "출발 · " : ""}{item.arrivalTime} {item.arrivalLabel}</Text>
          {item.nowArrivalDescription ? <Text style={[pageStyles.caption, { color: theme.muted }]}>{item.nowArrivalDescription}</Text> : null}
        </View>}
        <View style={styles.destinationSummaryRow}>
          <View style={styles.destinationWeatherLine}>
            <SunGlyph color={theme.clear} />
            <Text style={[[styles.signalText, { color: theme.text }], Platform.OS === "ios" && ambientVisual.signalText]} numberOfLines={1}>
              {item.originTemp} → {item.destinationTemp}
            </Text>
            <Text style={[styles.diffText, { color: warningColor }]} numberOfLines={1}>{item.tempDiff}</Text>
          </View>
          <View style={[[styles.rainPill, { backgroundColor: theme.cardStrong, borderColor: theme.border }], Platform.OS === "ios" && ambientVisual.rainPill]}>
            <Image source={screenIcons.rain} style={[styles.rainPillIcon, { tintColor: warningColor }]} resizeMode="contain" />
            <Text style={[styles.rainPillText, { color: warningColor }]} numberOfLines={1}>{item.rainPct}</Text>
          </View>
        </View>

        <View style={styles.destinationFooterRow}>
          <Text style={[styles.warningText, { color: warningColor }]} numberOfLines={1}>{getDestinationActionText(item)}</Text>
          <Text style={[[styles.repeatText, { color: theme.subtle }], Platform.OS === "ios" && ambientVisual.repeatText]} numberOfLines={1}>{item.repeatLabel}</Text>
        </View>
      </FeedbackPressable>

    </View>
  );
}

function getAlertPillLabel(careEnabled: boolean, permissionReady: boolean) {
  if (!permissionReady) return "권한 필요";
  return careEnabled ? "알림 켬" : "알림 꺼짐";
}

function DestinationLabelPill({ label, theme }: { label: DestinationLabel; theme: AppTheme }) {
  return (
    <View style={[styles.destinationLabelPill, { backgroundColor: `${theme.clear}18` }]}>
      <Text style={[styles.destinationLabelText, { color: theme.clear }]}>{getDestinationLabelText(label)}</Text>
    </View>
  );
}

function getStatusColor(careEnabled: boolean, permissionReady: boolean, theme: AppTheme) {
  if (!permissionReady) return theme.warm;
  if (careEnabled) return theme.clear;
  return theme.subtle;
}

function buildDestinationCards(
  savedDestinations: P0ScreenProps["savedDestinations"],
  care: P0ScreenProps["state"]["destinationCare"],
  destinationWeatherById: P0ScreenProps["state"]["destinationWeatherById"],
  temperatureUnit: P0ScreenProps["temperatureUnit"],
  wardrobeItems: P0ScreenProps["wardrobeItems"],
  preferenceProfile: UserPreferenceProfile,
  originAvailable: boolean,
  nowArrivals?: P0ScreenProps["destinationLeavingNow"],
): DestinationCardModel[] {
  if (!savedDestinations.length) return [];
  const originWeather = care.originWeather;
  const now = Date.now();
  const native = Platform.OS === "ios" || Platform.OS === "android";

  return savedDestinations.map((destination) => {
    const savedWeather = destinationWeatherById[destination.place.id];
    const matchingWeather = savedWeather?.locationId === destination.place.id ? savedWeather : undefined;
    const destinationWeather = matchingWeather ?? care.destinationWeather;
    const timing = originAvailable ? getDestinationTiming(destination.travelEstimate, destination.schedulePreference, destination.place.timezone, now, originWeather.countryCode, destination.place.countryCode, originWeather.locationId) : undefined;
    const arrivalAt = timing?.arrivalAt;
    const presentation = getDestinationWeatherPresentation(matchingWeather);
    // Compare only the hour containing arrival. Reject another destination's
    // fallback, past trips, and missing values even when adapters use a zero.
    const hour = native && matchingWeather && snapshotReliable(matchingWeather, now)
      && arrivalAt && Date.parse(arrivalAt) >= now ? forecastAt(destinationWeather, arrivalAt) : undefined;
    const available = hour && hour.available?.rainProbability !== false && hour.available?.wind !== false
      && (destinationWeather.source !== "weatherkit" || (hour.available?.rainProbability && hour.available.wind))
      && Number.isFinite(hour.rainProbabilityPct) && hour.rainProbabilityPct >= 0 && hour.rainProbabilityPct <= 100
      && Number.isFinite(hour.windMs) && hour.windMs >= 0;
    const destinationRain = native ? available ? hour.rainProbabilityPct : 0
      : Math.max(destinationWeather.current.rainProbabilityPct, ...destinationWeather.hourly.map(item => item.rainProbabilityPct));
    const destinationWind = native ? available ? hour.windMs : 0
      : Math.max(destinationWeather.current.windMs, ...destinationWeather.hourly.map(item => item.windMs));
    const preparation = available ? buildHomePreparation(destinationWeather, arrivalAt, true, now,
      value => formatTemperature(value, temperatureUnit, { suffix: true })) : undefined;
    const warning = buildDestinationWarning(destination.place.name, destinationRain, destinationWind, destination.alertCondition);
    const warningKind = destinationRain >= destination.alertCondition.rainThresholdPct
      ? "rain"
      : destinationWind >= destination.alertCondition.windThresholdMs ? "wind" : "none";
    const tone = destinationRain >= destination.alertCondition.rainThresholdPct || destinationWind >= destination.alertCondition.windThresholdMs ? "warm" : "clear";
    const schedule = getDestinationSchedule(destination, care, originAvailable);
    const outfit = recommendOutfit(destinationWeather, preferenceProfile, wardrobeItems);
    const outfitItems = Object.values(outfit.items).filter(Boolean);

    return {
      ...presentation,
      ...(native ? {
        weatherNotice: available ? null : presentation.weatherNotice ?? "도착 시각 예보 확인 필요",
        actionText: preparation && arrivalAt
          ? `${forecastTime(Date.parse(arrivalAt), destinationWeather)} 도착 무렵 · ${preparation.evidence || preparation.copy.replace(/\n/g, " ")}`
          : "도착 시각 예보 확인 필요",
      } : {}),
      weatherSource: destinationWeather.source,
      routeProvider: destination.travelEstimate.provider,
      id: destination.place.id,
      title: destination.place.name,
      area: getAreaLabel(destination.place),
      icon: "place",
      originTemp: formatTemperature(originWeather.current.tempC, temperatureUnit),
      destinationTemp: formatTemperature(destinationWeather.current.tempC, temperatureUnit),
      tempDiff: formatTemperatureDelta(destinationWeather.current.tempC - originWeather.current.tempC, temperatureUnit),
      rainPct: native && !available ? "—" : `${Math.round(destinationRain)}%`,
      departureTime: schedule.departureTime,
      arrivalTime: schedule.arrivalTime,
      arrivalLabel: nowArrivals?.[destination.place.id] ? "예정 도착" : schedule.arrivalLabel,
      nowArrivalDescription: nowArrivals?.[destination.place.id]?.nowArrivalDescription,
      repeatLabel: getRepeatLabel(destination.schedulePreference),
      warning,
      warningKind,
      outfitTitle: getOutfitVariantLabel(outfit.variant),
      outfitItems: outfitItems.slice(0, 3).map((item) => ({
        id: item?.id ?? "",
        name: item?.name ?? "",
        imageUrl: item?.imageUrl,
      })),
      tone,
      place: destination.place,
      saved: true,
      careEnabled: destination.careEnabled,
      label: destination.label,
      savedAtLabel: destination.savedAtLabel,
      changeStatus: destination.changeStatus,
    };
  });
}

// A fallback for a different place must never masquerade as this destination's weather.
function getDestinationWeatherPresentation(weather: WeatherSnapshot | undefined) {
  if (!weather || weather.locationUnverified || weather.source === "fallback" || weather.current.tempAvailable === false || !Number.isFinite(weather.current.tempC)) {
    return { weatherCondition: null, weatherAvailable: false, weatherNotice: "목적지 날씨 확인 중" };
  }
  const weatherNotice = weather.stale ? "이전 날씨 · 업데이트 필요"
    : !weather.hourly.some(hour => Date.parse(hour.time) > Date.now()) ? "시간대별 예보 확인 중" : null;
  return { weatherCondition: weather.current.condition, weatherAvailable: true, weatherNotice };
}

function buildDestinationWarning(
  destinationName: string,
  rainProbabilityPct: number,
  windMs: number,
  condition: P0ScreenProps["selectedDestinationAlertCondition"],
) {
  if (rainProbabilityPct >= condition.rainThresholdPct) return `${destinationName} 강수 ${Math.round(rainProbabilityPct)}%`;
  if (windMs >= condition.windThresholdMs) return `${destinationName} 바람 ${windMs.toFixed(1)}m/s`;
  return "날씨 차이 크지 않음";
}

function getDestinationResultBanner(
  accountGateResult: P0ScreenProps["accountGateResult"],
  permissionGateResult: P0ScreenProps["permissionGateResult"],
  hasDestinations: boolean,
): { title: string; body: string; tone: "clear" | "warm" } | null {
  if (permissionGateResult?.returnTo === "G1" && permissionGateResult.reason === "destination-care") {
    const skipped = permissionGateResult.outcome !== "allowed";
    return {
      title: skipped ? "목적지 저장 완료" : "목적지 알림 준비 완료",
      body: skipped ? "권한은 나중에 켜도 비교 가능" : "출발·강수 알림 자동 계산",
      tone: skipped ? "warm" : "clear",
    };
  }
  if (accountGateResult?.returnTo === "G1" && accountGateResult.pendingAction === "destination-care" && hasDestinations) {
    return {
      title: "목적지 저장 완료",
      body: "목적지를 눌러 준비 확인",
      tone: "clear",
    };
  }
  return null;
}

function getAreaLabel(place: PlaceSearchResult) {
  if (place.countryCode === "JP") {
    const city = getCountryCityLabel(place);
    return city ? `${city} · 일본` : "일본";
  }
  if (place.countryCode === "GLOBAL") return getGlobalAreaLabel(place);
  const parts = place.address.replace(/,/g, " ").split(" ").filter(Boolean);
  const province = parts[0] ?? "";
  const city = parts[1] ?? "";
  if (city && !isAdministrativeNoise(city)) return trimAdministrativeSuffix(city);
  if (province && !isAdministrativeNoise(province)) return trimAdministrativeSuffix(province);
  if (place.category === "sports") return "경기장";
  if (place.category === "beach") return "해변";
  if (place.category === "residential") return "주거지";
  if (place.category === "transit") return "교통";
  if (place.category === "medical") return "의료";
  if (place.category === "culture") return "문화";
  if (place.category === "religious") return "종교시설";
  if (place.category === "shopping") return "쇼핑";
  if (place.category === "leisure") return "여가";
  if (place.category === "dining") return "식음";
  return "목적지";
}

function getGlobalAreaLabel(place: PlaceSearchResult) {
  const parts = place.address.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length >= 2) return parts[parts.length - 1] ?? "해외";
  return "해외";
}

function getCountryCityLabel(place: PlaceSearchResult) {
  const parts = place.address.split(",").map((part) => part.trim()).filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 1] : null;
}

function isAdministrativeNoise(value: string) {
  return value === "County" || value === "Province" || value === "State" || value === "도";
}

function trimAdministrativeSuffix(value: string) {
  return value.replace(/(특별자치시|특별자치도|광역시|특별시|시|군)$/u, "");
}

function getDestinationActionText(item: DestinationCardModel) {
  if (item.actionText) return item.actionText;
  if (item.warningKind === "rain") return `우산 준비 · ${item.rainPct}`;
  if (item.warningKind === "wind") return "바람막이 확인";
  if (!item.careEnabled) return "알림 켜기";
  if (item.changeStatus === "saved") return "출발·강수 기준 확인";
  if (item.changeStatus === "restored") return "복구 알림 확인";
  return "출발 시간 확인";
}

function getDestinationSchedule(
  destination: P0ScreenProps["savedDestinations"][number],
  care: P0ScreenProps["state"]["destinationCare"],
  originAvailable: boolean,
) {
  const timing = originAvailable ? getDestinationTiming(destination.travelEstimate, destination.schedulePreference, destination.place.timezone, Date.now(), care.originWeather.countryCode, destination.place.countryCode, care.originWeather.locationId) : undefined;
  return {
    arrivalTime: timing ? formatRouteClock(timing.arrivalAt, destination.place.timezone) : destination.schedulePreference.targetArrivalTime,
    arrivalLabel: timing ? "예상 도착" : "도착 목표",
    departureTime: timing ? formatRouteClock(timing.departureAt, destination.place.timezone) : "경로 확인 전",
  };
}

const repeatDayLabels: Record<P0ScreenProps["selectedDestinationSchedulePreference"]["repeatDays"][number], string> = {
  mon: "월",
  tue: "화",
  wed: "수",
  thu: "목",
  fri: "금",
  sat: "토",
  sun: "일",
};

function getRepeatLabel(schedulePreference: P0ScreenProps["selectedDestinationSchedulePreference"]) {
  if (!schedulePreference.repeatEnabled || schedulePreference.repeatDays.length === 0) return "없음";
  if (schedulePreference.repeatDays.length >= 5) return "주중";
  return schedulePreference.repeatDays.map((day) => repeatDayLabels[day]).join("");
}

function SunGlyph({ color }: { color: string }) {
  if (Platform.OS === "ios") return <Image source={ambientUiIcons.temperature} style={{ width: 24, height: 24, tintColor: color }} resizeMode="contain" accessibilityElementsHidden />;
  return (
    <View style={styles.sunGlyph} accessibilityElementsHidden>
      <View style={[styles.sunCore, { borderColor: color }]} />
      <View style={[styles.sunRayVertical, { backgroundColor: color }]} />
      <View style={[styles.sunRayHorizontal, { backgroundColor: color }]} />
    </View>
  );
}

function PlaceGlyph({ type, color }: { type: DestinationCardModel["icon"]; color: string }) {
  const source = type === "place" ? screenIcons.pin : screenIcons.pin;
  return (
    <Image source={source} style={[styles.placeGlyph, { tintColor: color }]} resizeMode="contain" accessibilityElementsHidden />
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingBottom: spacing.xl,
    minHeight: "100%",
    alignSelf: "center",
  },
  header: {
    minHeight: 44,
    flexDirection: "row",
    flexWrap: "wrap",
    alignContent: "center",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: spacing.md,
    rowGap: 2,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "900",
    letterSpacing: 0,
  },
  destinationList: {
    gap: spacing.sm,
  },
  summaryHeading: { flexDirection: "row", alignItems: "center", gap: 8 },
  routeIcon: { width: 22, height: 22, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  routeName: { flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 8, rowGap: 2 },
  routeTitle: { fontSize: 18, lineHeight: 24, fontWeight: "600", flexShrink: 1 },
  featuredTitle: { fontSize: 21, lineHeight: 28, fontWeight: "700" },
  routeSummary: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  routeStacked: { flexDirection: "column", flexWrap: "nowrap", alignItems: "flex-start" },
  routeClock: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: 6 },
  featuredTime: { fontSize: 40, lineHeight: 46, fontWeight: "700" },
  currentWeather: { alignItems: "flex-end", gap: 2, maxWidth: "40%" },
  currentWeatherStacked: { alignItems: "flex-start", maxWidth: "100%" },
  temperatureRow: { flexDirection: "row", alignItems: "center", gap: 3 },
  temperature: { fontSize: 20, lineHeight: 26, fontWeight: "600", flexShrink: 1 },
  forecastFooter: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 4 },
  forecastLine: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  secondaryActions: {
    gap: spacing.sm,
  },
  limitHint: {
    fontSize: 13,
    lineHeight: 18,
  },
  addDestinationRail: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: "dashed",
  },
  addDestinationIcon: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "900",
  },
  addDestinationText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "900",
  },
  destinationCard: {
    gap: 8,
    borderRadius: radius.md,
    borderLeftWidth: 2,
    borderWidth: 1,
  },
  destinationMainButton: {
    gap: 7,
  },
  emptyCard: {
    gap: spacing.md,
    borderRadius: radius.lg,
    borderLeftWidth: 2,
    borderWidth: 1,
  },
  emptyHeader: {
    flexDirection: "row",
    gap: spacing.sm,
    alignItems: "flex-start",
  },
  emptyIconBox: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
  },
  emptyCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  emptyTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "900",
  },
  emptyBody: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
  },
  emptyBenefitGrid: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  emptyBenefit: {
    flex: 1,
    minHeight: 72,
    gap: 6,
    justifyContent: "center",
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  emptyBenefitIcon: {
    width: 20,
    height: 20,
  },
  emptyBenefitCopy: {
    gap: 2,
  },
  emptyBenefitTitle: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
  },
  emptyBenefitBody: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "800",
  },
  destinationTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.xs,
  },
  destinationIconFrame: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
    borderRadius: radius.pill,
  },
  destinationTitleColumn: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  destinationNameRow: {
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  destinationSelectedCheck: {
    width: 13,
    height: 13,
    flexShrink: 0,
  },
  destinationName: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "900",
  },
  destinationLabelPill: {
    minHeight: 20,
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
  destinationArea: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "800",
  },
  readyPill: {
    minWidth: 56,
    minHeight: 28,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
    marginTop: 5,
    borderRadius: radius.pill,
  },
  readyText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "900",
  },
  chevron: {
    marginTop: 5,
    fontSize: 17,
    lineHeight: 20,
    fontWeight: "700",
  },
  destinationSummaryRow: {
    minHeight: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  destinationWeatherLine: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  rainPill: {
    minWidth: 56,
    minHeight: 26,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  rainPillIcon: {
    width: 13,
    height: 13,
  },
  rainPillText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  signalText: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "900",
  },
  diffText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  repeatText: {
    flexShrink: 0,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "800",
  },
  destinationFooterRow: {
    minHeight: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  warningText: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: "100%",
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
  },
  sunGlyph: {
    width: 19,
    height: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  sunCore: {
    position: "absolute",
    width: 10,
    height: 10,
    borderWidth: 1.6,
    borderRadius: 6,
  },
  sunRayVertical: {
    position: "absolute",
    width: 1.6,
    height: 19,
    borderRadius: 2,
  },
  sunRayHorizontal: {
    position: "absolute",
    width: 19,
    height: 1.6,
    borderRadius: 2,
  },
  placeGlyph: {
    width: 19,
    height: 19,
    flexShrink: 0,
  },
});

const screenIcons = Platform.OS === "ios" || Platform.OS === "android" ? { ...uiIconAssets, ...ambientScreenIconOverrides } : uiIconAssets;

// Native departure screens share the same reading hierarchy.
const ambientVisual = StyleSheet.create({
  "destinationCard": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "paddingHorizontal": 0,
    "borderBottomWidth": 0.5,
    "paddingVertical": 18
  },
  "addDestinationRail": {
    borderStyle: "solid",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  "emptyCard": {
    "borderWidth": 0,
    "borderLeftWidth": 0,
    "borderRadius": 24,
    "shadowOpacity": 0,
    "paddingHorizontal": 20,
    "paddingVertical": 20,
    "gap": 20
  },
  "emptyBenefit": {
    "backgroundColor": "transparent",
    "borderWidth": 0
  },
  "destinationIconFrame": {
    "backgroundColor": "transparent",
    "borderWidth": 0
  },
  "readyPill": {
    "backgroundColor": "transparent",
    "borderWidth": 0
  },
  "rainPill": {
    "backgroundColor": "transparent",
    "borderWidth": 0
  },
  "signalText": {
    "fontSize": 16,
    "lineHeight": 23,
    "fontWeight": "500"
  },
  "repeatText": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  },
  "destinationArea": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  },
  "readyText": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  }
});
