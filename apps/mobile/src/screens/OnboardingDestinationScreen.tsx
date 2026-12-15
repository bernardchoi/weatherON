import { GoogleMapsAttribution } from "../components/ProviderAttribution";
import React from "react";
import { Platform, Image, RawText, StyleSheet, Text, View } from "../localization/react-native";
import { onboardingAssets, uiIconAssets } from "../assets";
import { filledV3Weather } from "../filledV3Assets";
import { ambientScreenIconOverrides, ambientUiIcons } from "../ambientAssets";
import { OnboardingAmbientScene } from "../components/OnboardingAmbientScene";
import { AppScreen } from "../components/AppScreen";
import { OnboardingFooter } from "../components/OnboardingFooter";
import { OnboardingVisualStrip } from "../components/OnboardingVisualStrip";
import { StatusPill } from "../components/StatusPill";
import { MaterialSnackbar } from "../components/MaterialSnackbar";
import type { P0ScreenProps } from "../navigation/types";
import { useAppTheme } from "../theme/AppThemeContext";
import { useResponsiveLayout } from "../theme/responsiveLayout";
import { cardShadow, radius, spacing } from "../theme/tokens";

const screenIcons = Platform.OS === "ios" || Platform.OS === "android" ? { ...uiIconAssets, ...ambientScreenIconOverrides } : uiIconAssets;

export function OnboardingDestinationScreen({
  selectedDestinationPlace,
  destinationSelectionReady,
  savedDestinations,
  destinationLimitNotice,
  onSaveDestination,
  onNavigate,
  onCompleteOnboarding,
  onDismissDestinationLimitNotice,
}: P0ScreenProps) {
  const theme = useAppTheme();
  const layout = useResponsiveLayout();
  const saved = savedDestinations.some((item) => item.place.id === selectedDestinationPlace.id);
  const canUseSelection = saved || destinationSelectionReady;
  const primaryLabel = saved ? "홈으로 시작" : canUseSelection ? "등록하고 시작" : "장소 찾기";
  const handlePrimary = () => {
    if (saved) {
      onCompleteOnboarding("H1");
      return;
    }
    if (canUseSelection) {
      onSaveDestination("H1");
      return;
    }
    onNavigate("P1");
  };

  return (
    <AppScreen
      title="가는 곳까지 미리 챙겨요"
      subtitle="출발지와 목적지 날씨를 한눈에 비교해드림"
      badge="4 / 4"
      contentGap={Platform.OS === "ios" ? 12 : undefined}
      showWordmark={false}
      footer={
        <OnboardingFooter
          primaryLabel={primaryLabel}
          primaryAccessibilityLabel={saved ? "온보딩을 완료하고 홈으로 이동" : canUseSelection ? "목적지를 등록하고 홈으로 이동" : "목적지 장소 검색"}
          onPrimary={handlePrimary}
          secondaryLabel="나중에"
          secondaryAccessibilityLabel="목적지 등록 없이 홈으로 이동"
          onSecondary={() => onCompleteOnboarding("H1")}
        />
      }
    >
      <View style={[styles.progressTrack, { backgroundColor: theme.cardMuted }]}>
        <View style={[styles.progressFill, { backgroundColor: theme.gold }]} />
      </View>

      {Platform.OS === "ios" ? <OnboardingAmbientScene destination /> : <Image
        source={onboardingAssets.destinationCare}
        style={[styles.destinationVisual, { height: layout.onboardingDestinationVisualHeight }]}
        resizeMode="cover"
        accessibilityLabel="목적지 날씨와 출발 시간 비교 예시"
      />}

      <OnboardingVisualStrip
        rows={Platform.OS === "ios"}
        items={Platform.OS === "ios" ? [
          { label: "날씨", value: "출발지와 목적지 날씨 비교", icon: filledV3Weather.compact[theme.name].cloud, tone: "sky" },
          { label: "출발", value: "나설 시간 안내", icon: screenIcons.depart, tone: "gold" },
          { label: "준비물", value: "우산 등 준비물 확인", icon: ambientUiIcons.umbrella, tone: "clear" },
        ] : [
          { label: "날씨", value: "양쪽을 한눈에", icon: screenIcons.rain, tone: "sky" },
          { label: "출발", value: "나설 시간 안내", icon: screenIcons.depart, tone: "gold" },
          { label: "준비물", value: "미리 챙기기", icon: screenIcons.umbrella, tone: "clear" },
        ]}
      />

      <View
        accessibilityLabel={canUseSelection ? "선택한 목적지" : "목적지 선택"}
        style={[[
          styles.destinationCard,
          {
            backgroundColor: theme.card,
            borderColor: theme.border,
            minHeight: layout.onboardingCompactRowMinHeight,
            padding: layout.onboardingPanelPadding,
          },
          cardShadow(theme),
        ], Platform.OS === "ios" && ambientVisual.destinationCard]}
      >
        <View style={styles.copy}>
          {canUseSelection ? <GoogleMapsAttribution provider={selectedDestinationPlace.provider} /> : null}
          {canUseSelection ? <RawText style={[[styles.title, { color: theme.text }], Platform.OS === "ios" && ambientVisual.title]}>{selectedDestinationPlace.name}</RawText> : <Text style={[[styles.title, { color: theme.text }], Platform.OS === "ios" && ambientVisual.title]}>장소 검색 후 선택</Text>}
          <Text style={[[styles.body, { color: theme.muted }], Platform.OS === "ios" && ambientVisual.body]} numberOfLines={Platform.OS === "ios" ? undefined : 1}>
            {canUseSelection ? selectedDestinationPlace.address : "자주 가는 곳 하나만 골라보세요"}
          </Text>
        </View>
        <StatusPill label={saved ? "저장됨" : canUseSelection ? "선택" : "대기"} tone={saved ? "clear" : canUseSelection ? "gold" : "sky"} />
      </View>
      {destinationLimitNotice ? <MaterialSnackbar message="목적지는 최대 3개까지 등록할 수 있어요." supportingText="기존 목적지를 삭제한 뒤 추가해 주세요." onDismiss={onDismissDestinationLimitNotice} /> : null}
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
    width: "100%",
    height: "100%",
  },
  destinationVisual: {
    width: "100%",
    borderRadius: radius.lg,
  },
  destinationCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  copy: {
    flex: 1,
    gap: 5,
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "900",
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
  },
});

// Approved iOS Ambient hierarchy; Android retains its existing presentation.
const ambientVisual = StyleSheet.create({
  "destinationCard": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "elevation": 0,
    "paddingHorizontal": 0,
    "paddingVertical": 18,
    "gap": 16
  },
  "title": {
    "fontSize": 21,
    "lineHeight": 28,
    "fontWeight": "700"
  },
  "body": {
    "fontSize": 16,
    "lineHeight": 24,
    "fontWeight": "500"
  }
});
