import React from "react";
import { Platform, Image, StyleSheet, Text, View } from "../localization/react-native";
import { uiIconAssets } from "../assets";
import { ambientScreenIconOverrides, ambientUiIcons } from "../ambientAssets";
import { AppScreen } from "../components/AppScreen";
import { OnboardingFooter } from "../components/OnboardingFooter";
import { OnboardingVisualStrip } from "../components/OnboardingVisualStrip";
import { OutfitGrid } from "../components/OutfitGrid";
import { StatusPill } from "../components/StatusPill";
import type { P0ScreenProps } from "../navigation/types";
import { useAppTheme } from "../theme/AppThemeContext";
import { useResponsiveLayout } from "../theme/responsiveLayout";
import { cardShadow, radius, spacing } from "../theme/tokens";
import { getOutfitVariantLabel } from "../utils/outfitLabels";

const screenIcons = Platform.OS === "ios" || Platform.OS === "android" ? { ...uiIconAssets, ...ambientScreenIconOverrides } : uiIconAssets;

export function OnboardingOutfitScreen({ state, locationReady, onboardingProgress, onNavigate, onRequestCurrentLocation, onCompleteOnboarding }: P0ScreenProps) {
  const theme = useAppTheme();
  const layout = useResponsiveLayout();
  const outfitItems = Object.values(state.outfit.items).filter(Boolean);
  const locationRequestHandled = onboardingProgress.locationHandled;
  const locationSetupComplete = locationReady || locationRequestHandled;
  const locationSkipped = locationRequestHandled && !locationReady;

  const { weather, outfitContext } = state;
  const preview = weather.source === "fallback" || weather.locationUnverified;
  const temperature = outfitContext ? outfitContext.temperature?.value : weather.current.feelsLikeAvailable === false ? undefined : weather.current.feelsLikeC;
  const rain = weather.current.rainProbabilityPct;
  return (
    <AppScreen
      title="오늘, 뭐 입을지 고민 끝"
      subtitle="체감온도와 비에 맞춰 차림을 골라드림"
      badge="2 / 4"
      showWordmark={false}
      footer={
        <OnboardingFooter
          primaryLabel={locationSetupComplete ? "다음" : "현재 위치 사용"}
          primaryAccessibilityLabel={locationSetupComplete ? "알림 안내 단계로 이동" : "현재 위치 권한 요청"}
          onPrimary={() => (locationSetupComplete ? onNavigate("O5") : void onRequestCurrentLocation())}
          secondaryLabel={locationSetupComplete ? "소개 마치고 홈으로" : "위치는 나중에"}
          secondaryAccessibilityLabel={
            locationSetupComplete
              ? "소개 마치고 홈으로"
              : "위치 권한을 나중에 설정하고 알림 안내 단계로 이동"
          }
          onSecondary={() => (locationSetupComplete ? onCompleteOnboarding("H1") : onNavigate("O5"))}
        />
      }
    >
      <View style={[styles.progressTrack, { backgroundColor: theme.cardMuted }]}>
        <View style={[styles.progressFill, { backgroundColor: theme.gold }]} />
      </View>

      <Text style={[styles.previewLabel, { color: theme.muted }]}>{weather.locationName}<Text> · </Text><Text>{preview ? "날씨 예시" : outfitContext && !outfitContext.reliable ? "최근 관측 기준" : "현재 날씨"}</Text></Text>
      <OnboardingVisualStrip
        items={[
          { label: outfitContext?.temperature?.basis === "air" ? "기온" : "체감", value: temperature != null && Number.isFinite(temperature) ? `${Math.round(temperature)}°` : "—", icon: screenIcons.clearNight, tone: "clear" },
          { label: "강수", value: weather.current.rainProbabilityAvailable !== false && Number.isFinite(rain) ? `${rain}%` : "—", icon: screenIcons.rain, tone: "sky" },
          { label: "추천", value: `${outfitItems.length}개`, icon: screenIcons.shirt, tone: "gold" },
        ]}
      />

      <View
        style={[[
          styles.outfitPreview,
          {
            backgroundColor: theme.card,
            borderColor: theme.border,
            padding: layout.onboardingPanelPadding,
          },
          cardShadow(theme),
        ], Platform.OS === "ios" && ambientVisual.outfitPreview]}
      >
        <View style={styles.previewHeader}>
          <View style={[[styles.iconFrame, { backgroundColor: `${theme.clear}18` }], Platform.OS === "ios" && ambientVisual.iconFrame]}>
            <Image source={screenIcons.shirt} style={[styles.heroIcon, { tintColor: theme.clear }]} resizeMode="contain" />
          </View>
          <View style={styles.copy}>
            <Text style={[[styles.previewLabel, { color: theme.clear }], Platform.OS === "ios" && ambientVisual.previewLabel]}>{preview ? "코디 예시" : outfitContext?.status ?? "제공된 예보 기준"}</Text>
            <Text style={[[styles.previewTitle, { color: theme.text }], Platform.OS === "ios" && ambientVisual.previewTitle]}>{state.outfit.decisionText}</Text>
          </View>
        </View>
        <OutfitGrid outfit={state.outfit} maxItems={2} compact dense={layout.isShort || layout.isNarrow} />
        <View style={styles.pillRow}>
          <StatusPill label={getOutfitVariantLabel(state.outfit.variant)} tone="clear" />
        </View>
      </View>

      <View
        style={[[
          styles.locationPrompt,
          {
            backgroundColor: theme.cardStrong,
            borderColor: locationReady ? theme.clear : theme.border,
            minHeight: layout.onboardingCompactRowMinHeight,
            padding: layout.isShort || layout.isNarrow ? spacing.xs : spacing.sm,
          },
          cardShadow(theme),
        ], Platform.OS === "ios" && ambientVisual.locationPrompt]}
      >
        <View style={[[styles.locationIconFrame, { backgroundColor: `${theme.sky}22` }], Platform.OS === "ios" && ambientVisual.locationIconFrame]}>
          <Image source={screenIcons.pin} style={[styles.locationIcon, { tintColor: theme.sky }]} resizeMode="contain" />
        </View>
        <View style={styles.copy}>
          <Text style={[[styles.locationTitle, { color: theme.text }], Platform.OS === "ios" && ambientVisual.locationTitle]}>{locationReady ? "지금 있는 곳에 맞춰 준비했어요" : locationSkipped ? "지역은 나중에 골라도 괜찮아요" : "지금 있는 곳을 알면 더 잘 챙겨드려요"}</Text>
          <Text style={[[styles.locationBody, { color: theme.muted }], Platform.OS === "ios" && ambientVisual.locationBody]}>{locationReady ? "기온과 비 변화까지 오늘 추천에 담았어요" : locationSkipped ? "홈에서 원하는 지역을 직접 고를 수 있어요" : "현재 날씨를 반영해 코디와 준비물을 골라드려요"}</Text>
        </View>
        <StatusPill label={locationReady ? "사용 중" : locationSkipped ? "보류" : "선택"} tone={locationReady ? "clear" : locationSkipped ? "gold" : "sky"} />
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  progressTrack: {
    height: 4,
    overflow: "hidden",
    borderRadius: radius.pill,
  },
  progressFill: {
    width: "50%",
    height: "100%",
  },
  outfitPreview: {
    gap: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  locationPrompt: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  locationIconFrame: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
  },
  locationIcon: {
    width: 23,
    height: 23,
  },
  locationTitle: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "900",
  },
  locationBody: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
  },
  previewHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  iconFrame: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
  },
  heroIcon: {
    width: 24,
    height: 24,
  },
  copy: {
    flex: 1,
    gap: 3,
  },
  previewLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "900",
  },
  previewTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "900",
  },
  pillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
});

// Approved iOS Ambient hierarchy; Android retains its existing presentation.
const ambientVisual = StyleSheet.create({
  "outfitPreview": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "elevation": 0,
    "paddingHorizontal": 0,
    "paddingVertical": 18,
    "gap": 16
  },
  "iconFrame": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "shadowOpacity": 0
  },
  "locationPrompt": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "elevation": 0,
    "paddingHorizontal": 0,
    "paddingVertical": 18,
    "gap": 16
  },
  "locationIconFrame": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "shadowOpacity": 0
  },
  "locationTitle": {
    "fontSize": 16,
    "lineHeight": 24,
    "fontWeight": "500"
  },
  "locationBody": {
    "fontSize": 14,
    "lineHeight": 21,
    "fontWeight": "400"
  },
  "previewTitle": {
    "fontSize": 21,
    "lineHeight": 28,
    "fontWeight": "700"
  },
  "previewLabel": {
    "fontSize": 16,
    "lineHeight": 24,
    "fontWeight": "500"
  }
});
