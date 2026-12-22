import { AppleWeatherFooter } from "../components/ProviderAttribution";
import React from "react";
import { Image, Platform, StyleSheet, Text, View, useWindowDimensions } from "../localization/react-native";
import { ambientUiIcons } from "../ambientAssets";
import { AmbientControlSurface } from "../components/AmbientControlSurface";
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
      <AppScreen title="코디" titleStyle={ambient ? { fontSize: 28, lineHeight: 36, fontWeight: "700" } : undefined} subtitle={!forecastBased && state.outfitContext?.temperature?.basis === "air" ? `${ambient ? translateText(weatherLine, language) : weatherLine} · 현재 기온 기준` : weatherLine} showWordmark={false} compactHeader contentGap={ambient ? 12 : layout.destinationContentGap} contentPaddingTop={layout.weatherTopPadding + (44 - pageStyles.title.lineHeight) / 2} contentPaddingBottom={ambient ? 4 : 8}
        scrollFooter={<AppleWeatherFooter modified source={(state.outfitContext?.weather ?? state.weather).source} />}
      >
        <View style={{ gap: ambient ? 10 : 12 }}>
          {ambient ? <View style={{ gap: 4 }}>
            {primaryAdvice ? <Text testID="outfit-summary" style={[pageStyles.body, { color: theme.text, fontSize: 18, lineHeight: 25, fontWeight: "700" }]}>{primaryAdvice}</Text> : null}
            {secondaryAdvice ? <Text style={[pageStyles.compactCaption, { color: theme.text }]}>{secondaryAdvice}</Text> : null}
            <OutfitPrecipitationRow testID="outfit-precipitation" forecast={preview.precipitation} theme={theme} />
            {overview.coverageNotice ? <Text testID="outfit-coverage-notice" style={[pageStyles.compactCaption, { color: theme.muted }]}>{overview.coverageNotice}</Text> : null}
          </View> : <>
            {state.outfitContext ? <Text style={[pageStyles.compactCaption, { color: theme.muted }]}>{state.outfitContext.status}{state.outfitContext.observedLabel ? <Text>{` · 관측 ${state.outfitContext.observedLabel}`}</Text> : null}</Text> : null}
            <Text style={[pageStyles.body, { color: theme.text }]}>{fullSummary}</Text>
          </>}
          {ambient && state.outfitContext && (!state.outfitContext.reliable || !state.outfitContext.currentAvailable) ? <AppButton label="날씨 다시 확인" onPress={onRefreshWeather} tone="secondary" size="sm" /> : null}
          <OutfitGrid outfit={state.outfit} maxItems={4} mainVisual={ambient} dense singleRow={!ambient && layout.isShort} onItemPress={openDetail} />
          {!ambient || state.outfitContext?.currentAvailable !== false ? <Text style={[pageStyles.compactCaption, { color: theme.muted }]}>{wardrobeCaption}</Text> : null}
          {state.outfit.timeAdvice.slice(0, 1).map((item) => (
            <FeedbackPressable key={item.time} accessibilityRole="button" accessibilityLabel="시간별 코디 조언 상세 보기" onPress={openDetail} style={[styles.advicePreview, { minHeight: android ? 48 : 44, backgroundColor: ambient ? "transparent" : theme.card }]}>
              <View style={[styles.advicePreviewRow, ambient && fontScale > 1.3 && { flexWrap: "wrap" }, android && (fontScale > 1.3 || layout.width < 350) && { flexDirection: "column", alignItems: "stretch" }]}>
                {ambient ? <Image source={ambientUiIcons.time} style={{ width: 24, height: 24, tintColor: theme.muted }} /> : null}
                <Text style={[pageStyles.compactCaption, { color: theme.clear }]}>{formatAdviceTime(item.time)}</Text>
                <Text style={[pageStyles.compactCaption, { color: theme.text, flex: 1, minWidth: 0 }]} numberOfLines={Platform.OS !== "ios" || fontScale > 1.3 ? undefined : 2}>{ambient ? buildOutfitPreview(summarizeHomeOutfit(item.text, forecastNow, state.weather.timezone)).advice.map(clause => translateText(clause, language)).join("\n") : item.text}</Text>
              </View>
            </FeedbackPressable>
          ))}
          <AmbientControlSurface style={ambient ? { paddingHorizontal: 14, paddingVertical: 4 } : undefined}>
          <View style={[styles.actions, ambient && { alignItems: "center", ...(fontScale > 1.3 || layout.width < 360 ? { flexDirection: "column", flexWrap: "nowrap", alignItems: "stretch" } : {}), justifyContent: "space-between", paddingTop: 4, gap: 12 }]}>
            {ambient ? <>
              <FeedbackPressable accessibilityRole="button" accessibilityLabel="코디 자세히 보기" onPress={openDetail} style={styles.readingAction}>
                <Image source={ambientUiIcons.tabOutfit} style={{ width: 26, height: 26, tintColor: theme.clear }} />
                <Text style={[pageStyles.body, { color: theme.clear, fontWeight: "700", flexShrink: 1, minWidth: 0 }]}>코디 자세히 보기</Text>
              </FeedbackPressable>
              <FeedbackPressable accessibilityRole="button" accessibilityLabel="우산 추천" onPress={() => onNavigate("H4")} style={styles.readingAction}>
                <Image source={ambientUiIcons.umbrella} style={{ width: 24, height: 24, tintColor: theme.muted }} />
                <Text style={[pageStyles.body, { color: theme.text, flexShrink: 1, minWidth: 0 }]}>우산 추천</Text>
              </FeedbackPressable>
            </> : <>
              <AppButton label="코디 자세히 보기" onPress={openDetail} size="sm" />
              <AppButton label="우산 추천" onPress={() => onNavigate("H4")} tone="secondary" size="sm" />
            </>}
          </View>
          </AmbientControlSurface>
        </View>
        <View style={[styles.criteriaStats, { gap: 8 }, ambient && fontScale > 1.3 && { flexDirection: "column" }]}>
          <FeedbackPressable accessibilityRole="button" accessibilityLabel={`내 옷장 ${ownedItemCount}개 보기`} onPress={() => onNavigate("C2")} style={[styles.criteriaStat, { backgroundColor: ambient ? "transparent" : theme.card, minHeight: 60, ...(ambient ? { borderRadius: 0 } : {}), ...(ambient && fontScale > 1.3 ? { flexGrow: 0, flexShrink: 0, flexBasis: "auto" } : {}), borderTopWidth: 0, borderColor: theme.border }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>{ambient ? <Image source={ambientUiIcons.wardrobe} style={{ width: 26, height: 26, tintColor: theme.muted }} /> : null}<Text style={[pageStyles.body, { color: theme.text }, Platform.OS === "ios" && { flexShrink: 1 }]}>{Platform.OS === "ios" ? "내 옷장 보기 ›" : "내 옷장"}</Text></View>
            <Text style={[pageStyles.compactCaption, { color: theme.muted }]}>{ownedItemCount}개 보유</Text>
          </FeedbackPressable>
          <FeedbackPressable accessibilityRole="button" accessibilityLabel="코디 스타일 기준 수정" onPress={() => onNavigate("O4")} style={[styles.criteriaStat, { backgroundColor: ambient ? "transparent" : theme.card, minHeight: 60, ...(ambient ? { borderRadius: 0 } : {}), ...(ambient && fontScale > 1.3 ? { flexGrow: 0, flexShrink: 0, flexBasis: "auto" } : {}), borderTopWidth: 0, borderColor: theme.border }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>{ambient ? <StyleCriteriaIcon color={theme.muted} size={26} /> : null}<Text style={[pageStyles.body, { color: theme.text }, Platform.OS === "ios" && { flexShrink: 1 }]}>{Platform.OS === "ios" ? "기준 수정 ›" : "스타일 기준"}</Text></View>
            <Text style={[pageStyles.compactCaption, { color: theme.muted }]}>{styleProfileSaved ? selectedStyles[0] ?? "수정하기" : "나에게 맞게 설정"}</Text>
          </FeedbackPressable>
        </View>
      </AppScreen>
    );
}

function getWeatherLine(feelsLikeC: number, condition: string, language?: AppLanguage) {
  return `${Math.round(feelsLikeC)}도 · ${language ? translateText(getConditionLabel(condition), language) : getConditionLabel(condition)} · 오늘 몸이 느낄 날씨 기준`;
}

function formatAdviceTime(value: string) {
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return `${String(parsed.getHours()).padStart(2, "0")}:00`;
  }
  const match = value.match(/T(\d{2})/);
  return match ? `${match[1]}:00` : value;
}

const styles = StyleSheet.create({
  readingAction: { minHeight: Platform.OS === "android" ? 48 : 44, minWidth: 0, maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 2, paddingVertical: 8, flexShrink: 1 },
  criteriaStats: {
    flexDirection: "row",
    gap: 7,
  },
  criteriaStat: {
    flex: 1,
    minHeight: 44,
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  advicePreview: {
    minHeight: 44,
    justifyContent: "center",
    gap: 2,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radius.md,
  },
  advicePreviewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
});
