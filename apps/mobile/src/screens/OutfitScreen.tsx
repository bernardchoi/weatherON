import { AppleWeatherFooter } from "../components/ProviderAttribution";
import React from "react";
import { Image, Platform, StyleSheet, Text, View, useWindowDimensions } from "../localization/react-native";
import { ambientUiIcons } from "../ambientAssets";
import { AppButton } from "../components/AppButton";
import { AppScreen } from "../components/AppScreen";
import { FeedbackPressable } from "../components/FeedbackPressable";
import { OutfitGrid } from "../components/OutfitGrid";
import { StyleCriteriaIcon } from "../components/StyleCriteriaIcon";
import type { P0ScreenProps } from "../navigation/types";
import { useAppTheme } from "../theme/AppThemeContext";
import { useResponsiveLayout } from "../theme/responsiveLayout";
import { pageStyles } from "../theme/pageStyles";
import { radius, spacing } from "../theme/tokens";
import { LocalizationContext } from "../localization/LocalizationProvider";
import { translateText } from "../localization/localization";
import type { AppLanguage } from "../localization/localePolicy";
import { getConditionLabel } from "../utils/weatherPresentation";
import { OutfitPrecipitationRow } from "../components/OutfitPrecipitationRow";
import { buildOutfitPreview, getOutfitOverviewGuidance, summarizeHomeOutfit } from "../utils/homeOutfitSummary";
import { useForecastNow } from "../hooks/useForecastNow";

export function OutfitScreen({
  state,
  styleProfileSaved,
  selectedStyles,
  wardrobeItems,
  onNavigate,
  onRefreshWeather,
}: P0ScreenProps) {
  const theme = useAppTheme();
  const openDetail = () => onNavigate("C4");
  const android = Platform.OS === "android";
  const ambient = Platform.OS === "ios" || android;
  const layout = useResponsiveLayout();
  const { language } = React.use(LocalizationContext);
  const outfitWeather = state.outfitContext?.weather ?? state.weather;
  const forecastBased = state.outfitContext?.currentBasis === "forecast";
  const condition = getConditionLabel(outfitWeather.current.condition);
  const conditionLabel = ambient || forecastBased ? translateText(condition, language) : condition;
  const { fontScale } = useWindowDimensions();
  const forecastNow = useForecastNow();
  const compactOverview = ambient && layout.height <= 760 && fontScale <= 1.3;
  const spaciousOverview = ambient && layout.height >= 830 && fontScale <= 1.15;
  const stackedActions = fontScale > 1.3 || layout.width < 360;
  const hasTimeAdvice = state.outfit.timeAdvice.some(item => item.text.trim().length > 0);
  const fullSummary = summarizeHomeOutfit(state.outfit.decisionText, forecastNow, state.weather.timezone);
  const preview = buildOutfitPreview(fullSummary, state.outfitContext?.status);
  const overview = getOutfitOverviewGuidance(preview, state.outfitContext);
  const [primaryAdvice, secondaryAdvice] = overview.advice;
  const ownedItemCount = wardrobeItems.filter((item) => item.owned).length;
  const recommendedItems = Object.values(state.outfit.items).filter(Boolean);
  const ownedRecommendedCount = recommendedItems.filter((item) => item?.owned).length;
  const wardrobeCaption =
    state.outfitContext && !state.outfitContext.currentAvailable ? "온도를 확인한 뒤 옷차림을 추천해요"
      : ownedItemCount > 0
      ? `내 옷장 ${ownedItemCount}개 반영 · 오늘 추천 중 ${ownedRecommendedCount}/${recommendedItems.length}개 보유`
      : "기본 옷장으로 먼저 골랐어요 · 내 옷을 더하면 추천이 더 나다워져요";
  const weatherLine = !state.outfitContext ? getWeatherLine(state.weather.current.feelsLikeC, state.weather.current.condition, ambient ? language : undefined)
    : !state.outfitContext.currentAvailable ? `온도 확인 필요 · ${conditionLabel}`
    : forecastBased ? [
      translateText(state.outfitContext.reliable ? "예보" : "최근 예보", language),
      translateText(`${Math.round(state.outfitContext.temperature!.value)}도`, language),
      conditionLabel,
    ].join(" · ")
    : state.outfitContext.reliable ? `현재 · ${Math.round(state.outfitContext.temperature!.value)}도 · ${conditionLabel}`
    : `최근 관측 · ${Math.round(state.outfitContext.temperature!.value)}도 · ${conditionLabel}`;
  return (
      <AppScreen
        title="코디"
        titleStyle={ambient ? pageStyles.tabTitle : undefined}
        subtitle={!forecastBased && state.outfitContext?.temperature?.basis === "air" ? `${ambient ? translateText(weatherLine, language) : weatherLine} · 현재 기온 기준` : weatherLine}
        showWordmark={false}
        compactHeader
        contentGap={ambient ? compactOverview ? 8 : spaciousOverview ? 18 : 12 : layout.destinationContentGap}
        contentPaddingTop={ambient ? layout.weatherTopPadding : layout.weatherTopPadding + (44 - pageStyles.title.lineHeight) / 2}
        contentPaddingBottom={ambient ? 4 : 8}
        scrollFooter={<AppleWeatherFooter modified source={(state.outfitContext?.weather ?? state.weather).source} />}
      >
        <View style={{ gap: ambient ? compactOverview ? 6 : spaciousOverview ? 14 : 10 : 12 }}>
          {ambient ? <View style={{ gap: 4 }}>
            {primaryAdvice ? <Text testID="outfit-summary" style={[pageStyles.body, { color: theme.text, fontSize: 20, lineHeight: 27, fontWeight: "700" }]}>{primaryAdvice}</Text> : null}
            {secondaryAdvice ? <Text style={[pageStyles.caption, { color: theme.muted }]}>{secondaryAdvice}</Text> : null}
            <OutfitPrecipitationRow testID="outfit-precipitation" forecast={preview.precipitation} theme={theme} />
            {overview.coverageNotice ? <Text testID="outfit-coverage-notice" style={[pageStyles.compactCaption, { color: theme.muted }]}>{overview.coverageNotice}</Text> : null}
          </View> : <>
            {state.outfitContext ? <Text style={[pageStyles.compactCaption, { color: theme.muted }]}>{state.outfitContext.status}{state.outfitContext.observedLabel ? <Text>{` · 관측 ${state.outfitContext.observedLabel}`}</Text> : null}</Text> : null}
            <Text style={[pageStyles.body, { color: theme.text }]}>{fullSummary}</Text>
          </>}
          {ambient && state.outfitContext && (!state.outfitContext.reliable || !state.outfitContext.currentAvailable) ? <AppButton label="날씨 다시 확인" onPress={onRefreshWeather} tone="secondary" size="sm" /> : null}
          <OutfitGrid outfit={state.outfit} maxItems={ambient ? 5 : 4} mainVisual={ambient} compact={compactOverview} dense singleRow={!ambient && layout.isShort} onItemPress={openDetail} />
          {!ambient || state.outfitContext?.currentAvailable !== false ? <Text style={[pageStyles.compactCaption, { color: theme.muted, textAlign: "center" }]}>{wardrobeCaption}</Text> : null}
          {/* Hourly outfit advice is on C4. Never add a conditional row above the main actions. */}
          <View style={[styles.actions, stackedActions && styles.stacked]}>
            {ambient ? <>
              <FeedbackPressable
                accessibilityRole="button"
                accessibilityLabel="코디 자세히 보기"
                accessibilityHint={hasTimeAdvice ? "시간별 코디 조언 상세 보기" : undefined}
                onPress={openDetail}
                style={[styles.readingAction, styles.detailAction, { backgroundColor: theme.actionFill }]}
              >
                <Image source={ambientUiIcons.tabOutfit} style={[styles.actionIcon, { tintColor: theme.onAccent }]} />
                <Text style={[pageStyles.body, styles.actionCopy, { color: theme.onAccent, fontWeight: "700" }]}>코디 자세히 보기</Text>
              </FeedbackPressable>
              <FeedbackPressable
                accessibilityRole="button"
                accessibilityLabel="우산 추천"
                onPress={() => onNavigate("H4")}
                style={[styles.readingAction, styles.rainAction]}
              >
                <Image source={ambientUiIcons.umbrella} style={[styles.actionIcon, { tintColor: theme.sky }]} />
                <Text style={[pageStyles.body, styles.actionCopy, { color: theme.sky, fontWeight: "600" }]}>우산 추천</Text>
              </FeedbackPressable>
            </> : <>
              <AppButton label="코디 자세히 보기" onPress={openDetail} size="sm" />
              <AppButton label="우산 추천" onPress={() => onNavigate("H4")} tone="secondary" size="sm" />
            </>}
          </View>
        </View>
        <View style={[styles.criteriaStats, { borderColor: theme.border }, stackedActions && styles.stacked]}>
          <FeedbackPressable
            accessibilityRole="button"
            accessibilityLabel={`내 옷장 ${ownedItemCount}개 보기`}
            onPress={() => onNavigate("C2")}
            style={styles.criteriaStat}
          >
            <Image source={ambientUiIcons.wardrobe} style={[styles.settingsIcon, { tintColor: theme.muted }]} />
            <View style={styles.settingsCopy}>
              <Text style={[pageStyles.caption, { color: theme.text, fontWeight: "600" }]}>{Platform.OS === "ios" ? "내 옷장 보기 ›" : "내 옷장"}</Text>
              <Text style={[pageStyles.compactCaption, { color: theme.muted }]}>{ownedItemCount}개 보유</Text>
            </View>
          </FeedbackPressable>
          <FeedbackPressable
            accessibilityRole="button"
            accessibilityLabel="코디 스타일 기준 수정"
            onPress={() => onNavigate("O4")}
            style={styles.criteriaStat}
          >
            <StyleCriteriaIcon color={theme.muted} size={26} />
            <View style={styles.settingsCopy}>
              <Text style={[pageStyles.caption, { color: theme.text, fontWeight: "600" }]}>{Platform.OS === "ios" ? "기준 수정 ›" : "스타일 기준"}</Text>
              <Text style={[pageStyles.compactCaption, { color: theme.muted }]}>{styleProfileSaved ? selectedStyles[0] ?? "수정하기" : "나에게 맞게 설정"}</Text>
            </View>
          </FeedbackPressable>
        </View>
      </AppScreen>
    );
}

function getWeatherLine(feelsLikeC: number, condition: string, language?: AppLanguage) {
  return `${Math.round(feelsLikeC)}도 · ${language ? translateText(getConditionLabel(condition), language) : getConditionLabel(condition)} · 오늘 몸이 느낄 날씨 기준`;
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", gap: spacing.sm },
  readingAction: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    minHeight: 48,
    minWidth: 0,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    flexShrink: 1,
  },
  detailAction: { flexGrow: 2 },
  rainAction: { flexGrow: 1 },
  actionIcon: { width: 22, height: 22 },
  actionCopy: { flexShrink: 1, minWidth: 0, textAlign: "center" },
  criteriaStats: {
    flexDirection: "row",
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.xs,
  },
  criteriaStat: {
    flexDirection: "row",
    flexGrow: 1,
    flexShrink: 1,
    minHeight: 48,
    minWidth: 0,
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  settingsIcon: { width: 26, height: 26 },
  settingsCopy: { flex: 1, minWidth: 0, gap: 2 },
  stacked: { flexDirection: "column" },
});
