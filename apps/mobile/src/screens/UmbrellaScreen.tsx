import { AppleWeatherFooter } from "../components/ProviderAttribution";
import { ambientScreenIconOverrides } from "../ambientAssets";
import React, { useEffect } from "react";
import { Platform, Image, LocalizedView, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "../localization/react-native";
import { uiIconAssets } from "../assets";
import { BackButton } from "../components/BackButton";
import type { P0ScreenProps } from "../navigation/types";
import { useAppTheme } from "../theme/AppThemeContext";
import { useResponsiveLayout } from "../theme/responsiveLayout";
import { fitAdaptiveColumns } from "../theme/adaptiveColumns";
import { cardShadow, radius, semanticColor, spacing, type AppTheme } from "../theme/tokens";
import {
  buildUmbrellaRainSignals,
  formatUmbrellaRainAmount,
  getUmbrellaPeakIndex,
  getUmbrellaPeakRainProbability,
  getUmbrellaPeakWindSpeed,
  type UmbrellaRainSignal,
} from "../utils/umbrellaRainSignals";

const native = Platform.OS === "ios" || Platform.OS === "android";

export function UmbrellaScreen({ state, umbrellaReviewed, onReviewUmbrella, onGoBack, onOpenAlertSettings }: P0ScreenProps) {
  const theme = useAppTheme();
  const layout = useResponsiveLayout();
  const { fontScale } = useWindowDimensions();
  const stacked = native && (layout.width < 360 || fontScale > 1.3);
  const ios = Platform.OS === "ios";
  const contentWidth = Math.min(layout.width, layout.contentMaxWidth) - 2 * layout.screenHorizontalPadding;
  const iosOptionColumns = fitAdaptiveColumns(contentWidth, fontScale, { base: 16, text: 86 }, 8);
  const iosOptionWidth = iosOptionColumns === 3 ? "31.5%" : iosOptionColumns === 2 ? "48%" : "100%";
  const umbrella = state.umbrella;
  const unavailable = state.weather.source === "fallback" || state.weather.locationUnverified;
  const rainBars = buildUmbrellaRainSignals(state.weather);
  const peakWindow = getPeakRainWindow(rainBars);
  const peakRainProbability = getUmbrellaPeakRainProbability(rainBars);
  const windSpeed = getUmbrellaPeakWindSpeed(rainBars);
  const prioritizeShelter = umbrella.prioritizeShelter === true;
  const umbrellaOptions = prioritizeShelter ? [] : getUmbrellaOptions(umbrella.title);
  const recommendedOption = umbrellaOptions.find((item) => item.recommended);
  const unknownAdvice = unavailable || umbrella.title === "강수 정보 확인 중";
  const heroMeta = unknownAdvice ? "날씨를 다시 확인해 주세요" : prioritizeShelter
    ? (peakWindow === "—" ? "실외 이동 보류" : `${peakWindow} · 실외 이동 보류`)
    : recommendedOption ? (peakWindow === "—" ? recommendedOption.title : `${peakWindow} · ${recommendedOption.title}`) : "날씨를 다시 확인해 주세요";

  useEffect(() => {
    if (!umbrellaReviewed) onReviewUmbrella();
  }, [umbrellaReviewed, onReviewUmbrella]);

  return (
    <View style={[styles.shell, { backgroundColor: native ? "transparent" : theme.background }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            maxWidth: layout.contentMaxWidth,
            gap: ios ? Math.min(layout.weatherContentGap, spacing.sm) : layout.weatherContentGap,
            paddingHorizontal: layout.screenHorizontalPadding,
            paddingTop: layout.weatherTopPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[[styles.atmosphere, { backgroundColor: theme.backgroundAlt, height: layout.weatherAtmosphereHeight }], native && ambientVisual.atmosphere]} />

        <View style={styles.header}>
          <BackButton onPress={onGoBack} />
          <Text style={[[styles.title, { color: theme.text }], native && ambientVisual.title, ios && { flexShrink: 1, minWidth: 0 }]}>우산 추천</Text>
        </View>

        <View
          style={[[
            styles.heroCard,
            {
              minHeight: layout.isShort ? 96 : 104,
              padding: layout.weatherPanelPadding,
              backgroundColor: theme.card,
              borderColor: getUmbrellaTone(umbrella.level, theme),
            },
            cardShadow(theme),
          ], native && ambientVisual.heroCard, ios && styles.iosHeroCard, stacked && styles.stacked]}
        >
          <View style={[[styles.heroIconFrame, { backgroundColor: `${getUmbrellaTone(umbrella.level, theme)}18` }], native && ambientVisual.heroIconFrame, ios && styles.iosHeroIconFrame]}>
            <Image source={screenIcons.umbrella} style={[styles.umbrellaIcon, { tintColor: getUmbrellaTone(umbrella.level, theme) }]} resizeMode="contain" />
          </View>
          <View style={[styles.heroCopy, stacked && styles.fullWidth]}>
            <View style={[styles.heroTopRow, ios && styles.iosHeroTopRow, ios && stacked && styles.iosHeroTopRowStacked]}>
              {ios ? <Text style={[styles.heroTitle, { color: theme.text }, ambientVisual.heroTitle, styles.iosHeroTitle]}>{unavailable ? "강수 정보 확인 중" : umbrella.title}</Text> : <Text style={[styles.heroKicker, { color: getUmbrellaTone(umbrella.level, theme) }]}>{unknownAdvice ? "—" : getUmbrellaLevelLabel(umbrella.level)}</Text>}
              <Pressable
                accessibilityRole="button"
                onPress={() => onOpenAlertSettings("H4", "umbrella")}
                hitSlop={9}
                style={({ pressed }) => [
                  styles.alertLink,
                  ios && styles.iosAlertLink,
                  {
                    backgroundColor: semanticColor(theme, "surfacePassive"),
                    borderColor: theme.border,
                    opacity: pressed ? 0.74 : 1,
                  },
                ]}
              >
                <Text style={[styles.alertLinkText, { color: theme.muted }]}>알림 기준</Text>
              </Pressable>
            </View>
            {!ios && <Text style={[[styles.heroTitle, { color: theme.text }], native && ambientVisual.heroTitle]} numberOfLines={native ? undefined : 2}>{unavailable ? "강수 정보 확인 중" : umbrella.title}</Text>}
            {(!ios || unavailable) && <Text style={[[styles.heroMeta, { color: theme.muted }], native && ambientVisual.heroMeta]} numberOfLines={native ? undefined : 1}>{heroMeta}</Text>}
          </View>
        </View>

        {!unavailable ? (
          <>
            <View style={[styles.metricRow, stacked && styles.stacked]}>
              <MetricTile icon="clock" label="피크" value={peakWindow} theme={theme} tone={theme.sky} />
              <MetricTile icon="drop" label="확률" value={Number.isFinite(peakRainProbability) ? `${peakRainProbability}%` : "—"} theme={theme} tone={theme.sky} />
              <MetricTile icon="wind" label="최대 바람" value={Number.isFinite(windSpeed) ? `초속 ${windSpeed.toFixed(0)}m` : "—"} theme={theme} tone={getWindTone(windSpeed, theme)} />
            </View>

            <Panel title="비 신호" theme={theme}>
              <ScrollView horizontal contentContainerStyle={[styles.chartBars, ios && styles.iosChartBars]}>
                {rainBars.map((hour, index) => {
                  const amount = hour.available?.precipitation === false ? "" : formatUmbrellaRainAmount(hour.precipitationMm);
                  const probability = hour.available?.rainProbability === false || !Number.isFinite(hour.rainProbabilityPct)
                    ? "—" : `${hour.rainProbabilityPct}%`;
                  return (
                    <View key={`${hour.time}-${index}`} accessible accessibilityRole="text"
                      style={[styles.barColumn, { minWidth: Math.ceil(48 * Math.max(1, fontScale)) }]}>
                      <View style={[styles.barTrack, ios && styles.iosBarTrack, { backgroundColor: theme.cardStrong }]}>
                        <View style={[styles.barFill, {
                          height: `${Number.isFinite(hour.signalPercent) ? hour.signalPercent : 0}%`,
                          backgroundColor: theme.sky,
                        }]} />
                      </View>
                      <Text style={[styles.timeLabel, { color: theme.subtle }, native && ambientVisual.timeLabel]}>{formatHour(hour.time)}</Text>
                      <Text style={[styles.barValue, { color: theme.text }, native && ambientVisual.barValue]}>{probability}</Text>
                      {amount && Number.isFinite(hour.precipitationMm) ? (
                        <Text style={[styles.barValue, { color: theme.muted }, native && ambientVisual.barValue]}>{amount}</Text>
                      ) : null}
                    </View>
                  );
                })}
              </ScrollView>
            </Panel>

            {prioritizeShelter ? <Panel title="실외 이동 안내" theme={theme}><LocalizedView accessible testID="umbrella-shelter-priority" accessibilityLabel="우박 신호로 실외 이동 보류" style={[styles.shelterCard, { backgroundColor: `${theme.gold}12`, borderColor: `${theme.gold}55` }]}><Text style={[styles.shelterTitle, { color: theme.gold }]}>우산 종류 선택 보류</Text><Text style={[styles.shelterReason, { color: theme.text }]}>{umbrella.reason}</Text></LocalizedView></Panel> : <Panel title="우산 종류 비교" theme={theme}>
              <View style={styles.optionGrid}>
                {umbrellaOptions.map((item) => (
                  <View
                    key={item.title}
                    accessible accessibilityRole="text" accessibilityState={{ selected: item.recommended }}
                    style={[
                      styles.optionCard,
                      stacked && { width: fontScale > 1.6 ? "100%" : "48%" },
                      ios && [styles.iosOptionCard, { width: iosOptionWidth }],
                      {
                        backgroundColor: item.recommended ? theme.cardStrong : semanticColor(theme, "surfacePassive"),
                        borderColor: item.recommended ? theme.sky : theme.border,
                      },
                    ]}
                  >
                    <View style={styles.optionIcon}>
                      <Image
                        source={screenIcons.umbrella}
                        style={[styles.smallUmbrellaIcon, { tintColor: item.recommended ? theme.sky : theme.subtle }]}
                        resizeMode="contain"
                      />
                    </View>
                    <View style={styles.optionCopy}>
                      <View style={styles.optionTitleRow}>
                        <Text style={[[styles.optionTitle, { color: theme.text }], native && ambientVisual.optionTitle]}>{item.title}</Text>
                      </View>
                      <View style={[[styles.optionSignal, { backgroundColor: item.recommended ? theme.sky : theme.border }], native && ambientVisual.optionSignal]} />
                    </View>
                  </View>
                ))}
              </View>
            </Panel>}
          </>
        ) : null}
        <AppleWeatherFooter modified source={state.weather.source} />
      </ScrollView>
    </View>
  );
}

function Panel({ title, theme, children }: { title: string; theme: AppTheme; children: React.ReactNode }) {
  const layout = useResponsiveLayout();
  return (
    <View style={[[styles.panel, { backgroundColor: theme.card, padding: layout.weatherPanelPadding }, cardShadow(theme)], native && ambientVisual.panel, Platform.OS === "ios" && styles.iosPanel]}>
      <Text style={[[styles.panelTitle, { color: theme.muted }], native && ambientVisual.panelTitle]}>{title}</Text>
      {children}
    </View>
  );
}

function MetricTile({ icon, label, value, theme, tone }: { icon: "clock" | "drop" | "wind"; label: string; value: string; theme: AppTheme; tone: string }) {
  return (
    <View accessible accessibilityRole="text" style={[[styles.metricTile, { backgroundColor: theme.card, borderColor: theme.border }], native && ambientVisual.metricTile, Platform.OS === "ios" && styles.iosMetricTile]}>
      <ReasonGlyph type={icon} color={tone} />
      <Text style={[[styles.metricLabel, { color: theme.subtle }], native && ambientVisual.metricLabel]}>{label}</Text>
      <Text style={[styles.metricValue, { color: theme.text }]} numberOfLines={native ? undefined : 1}>{value}</Text>
    </View>
  );
}

function ReasonGlyph({ type, color }: { type: "clock" | "drop" | "wind"; color: string }) {
  if (type === "clock") {
    return (
      <View style={styles.clockGlyph} accessibilityElementsHidden>
        <View style={[styles.clockFace, { borderColor: color }]} />
        <View style={[styles.clockHandHour, { backgroundColor: color }]} />
        <View style={[styles.clockHandMinute, { backgroundColor: color }]} />
      </View>
    );
  }
  if (type === "drop") {
    return (
      <View style={styles.dropGlyph} accessibilityElementsHidden>
        <View style={[styles.dropShape, { borderColor: color }]} />
      </View>
    );
  }
  return (
    <View style={styles.windGlyph} accessibilityElementsHidden>
      <View style={[styles.windLine, styles.windLineA, { backgroundColor: color }]} />
      <View style={[styles.windLine, styles.windLineB, { backgroundColor: color }]} />
      <View style={[styles.windLine, styles.windLineC, { backgroundColor: color }]} />
    </View>
  );
}

function getUmbrellaLevelLabel(level: P0ScreenProps["state"]["umbrella"]["level"]) {
  if (level === "required") return "필수";
  if (level === "recommended") return "추천";
  if (level === "notice") return "가벼운 대비";
  return "불필요";
}

function getUmbrellaOptions(decisionTitle: string) {
  // A comparison highlight must reflect the actual decision on both platforms;
  // unknown measurements must not independently select a less safe option.
  const decisionKeys: Record<string, string> = {
    "우산 불필요": "none",
    "소형 우산 선택": "small",
    "3단 우산 추천": "compact",
    "큰 3단 우산 추천": "large-compact",
    "장우산 또는 우비 필요": "long",
    "우비 또는 방수 아우터 우선": "rainwear",
  };
  const recommendedKey = decisionKeys[decisionTitle];
  const options = [
    { title: "우산 없이 이동", meta: "강수 낮음", key: "none" },
    { title: "소형 우산", meta: "약한 비·휴대성", key: "small" },
    { title: "3단 우산", meta: "보통 비·일상 외출", key: "compact" },
    { title: "큰 3단 우산", meta: "긴 비·넓은 커버", key: "large-compact" },
    { title: "장우산", meta: "강한 비·장시간", key: "long" },
    { title: "우비/방수 아우터", meta: "바람 강함", key: "rainwear" },
  ];
  return options.map((item) => ({
    title: item.title,
    meta: item.key === recommendedKey ? `추천 · ${item.meta}` : item.meta,
    recommended: item.key === recommendedKey,
  }));
}

function getUmbrellaTone(level: P0ScreenProps["state"]["umbrella"]["level"], theme: AppTheme) {
  if (level === "required") return theme.gold;
  if (level === "recommended") return theme.sky;
  if (level === "notice") return theme.clear;
  return theme.subtle;
}

function getWindTone(windSpeed: number, theme: AppTheme) {
  if (!Number.isFinite(windSpeed)) return theme.subtle;
  if (windSpeed >= 8) return theme.gold;
  if (windSpeed >= 4) return theme.sky;
  return theme.clear;
}

function getPeakRainWindow(items: UmbrellaRainSignal[]) {
  const peakIndex = getUmbrellaPeakIndex(items);
  if (peakIndex < 0) return "—";
  const peak = items[peakIndex];
  const preceding = items[peakIndex - 1];
  const following = items[peakIndex + 1];
  const start = preceding && preceding.signalPercent > 0 ? preceding.time : peak.time;
  const end = following && following.signalPercent > 0 ? following.time : peak.time;
  if (!start || start === end) return formatHour(start);
  return `${formatHour(start)}~${formatHour(end)}`;
}

function formatHour(value: string) {
  const match = value.match(/T(\d{2}):\d{2}/);
  if (!value) return "현재";
  return match ? `${Number(match[1])}시` : `${Number(value.slice(0, 2))}시`;
}

const styles = StyleSheet.create({
  stacked: { flexDirection: "column", alignItems: "stretch" },
  fullWidth: { width: "100%", flex: 0 },
  shell: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingBottom: 16,
    minHeight: "100%",
    width: "100%",
    alignSelf: "center",
  },
  atmosphere: {
    position: "absolute",
    left: -32,
    right: -32,
    bottom: -110,
    height: 280,
    opacity: 0.72,
    borderTopLeftRadius: 160,
    borderTopRightRadius: 160,
  },
  header: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  title: {
    fontSize: 21,
    lineHeight: 27,
    fontWeight: "900",
    letterSpacing: 0,
  },
  heroCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderRadius: radius.lg,
    borderLeftWidth: 3,
  },
  iosHeroCard: { minHeight: 0, paddingVertical: 8, gap: spacing.sm },
  iosHeroIconFrame: { width: 44, height: 44 },
  iosHeroTopRow: { flexWrap: "nowrap", gap: spacing.sm },
  iosHeroTopRowStacked: { flexDirection: "column", alignItems: "stretch" },
  iosHeroTitle: { flexShrink: 1, minWidth: 0 },
  iosAlertLink: { flexShrink: 0, alignSelf: "flex-start" },
  iosMetricTile: { minHeight: 60, paddingVertical: 4 },
  iosPanel: { paddingVertical: 6, gap: spacing.sm },
  iosChartBars: { paddingBottom: 0 },
  iosBarTrack: { height: 34 },
  iosOptionCard: { minHeight: 64, padding: 6, gap: 4 },
  heroIconFrame: {
    width: 58,
    height: 58,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.lg,
  },
  umbrellaIcon: {
    width: 34,
    height: 34,
  },
  heroCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  heroTopRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  heroKicker: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
    letterSpacing: 0,
  },
  alertLink: {
    minHeight: native ? 44 : 26,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: radius.pill,
  },
  alertLinkText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "900",
    letterSpacing: 0,
  },
  heroTitle: {
    fontSize: 22,
    lineHeight: 27,
    fontWeight: "900",
    letterSpacing: 0,
  },
  heroMeta: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "800",
    letterSpacing: 0,
  },
  metricRow: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  metricTile: {
    flexGrow: 1,
    flexShrink: 1,
    minHeight: 70,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  metricLabel: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
    letterSpacing: 0,
  },
  metricValue: {
    maxWidth: "100%",
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
    letterSpacing: 0,
  },
  panel: {
    gap: 8,
    borderRadius: radius.lg,
  },
  panelTitle: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "900",
    letterSpacing: 0,
  },
  shelterCard: {
    width: "100%",
    gap: spacing.xs,
    padding: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  shelterTitle: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "900",
  },
  shelterReason: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "700",
  },
  clockGlyph: {
    width: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  clockFace: {
    position: "absolute",
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.6,
  },
  clockHandHour: {
    position: "absolute",
    width: 1.6,
    height: 4,
    top: 4,
    borderRadius: 2,
  },
  clockHandMinute: {
    position: "absolute",
    width: 4,
    height: 1.6,
    top: 7,
    left: 8,
    borderRadius: 2,
  },
  dropGlyph: {
    width: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  dropShape: {
    width: 11,
    height: 11,
    borderWidth: 1.6,
    borderRadius: 6,
    borderTopLeftRadius: 0,
    transform: [{ rotate: "45deg" }],
  },
  windGlyph: {
    width: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  windLine: {
    position: "absolute",
    height: 1.6,
    borderRadius: 2,
  },
  windLineA: {
    width: 13,
    top: 3,
  },
  windLineB: {
    width: 9,
    top: 7,
  },
  windLineC: {
    width: 11,
    top: 11,
  },
  chartBars: {
    flexDirection: "row",
    flexGrow: 1,
    alignItems: "flex-start",
    columnGap: spacing.xs,
    paddingBottom: 6,
  },
  barColumn: {
    flex: 1,
    alignItems: "center",
    gap: 4,
  },
  barTrack: {
    width: "100%",
    height: 42,
    justifyContent: "flex-end",
    overflow: "hidden",
    borderRadius: radius.xs,
  },
  barFill: {
    width: "100%",
    borderRadius: radius.xs,
  },
  barValue: {
    fontSize: 8,
    lineHeight: 10,
    fontWeight: "900",
    letterSpacing: 0,
  },
  timeLabel: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "800",
  },
  optionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 8,
  },
  optionCard: {
    width: "31.5%",
    minHeight: 74,
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    padding: 7,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  optionIcon: {
    width: 26,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  optionCopy: {
    alignItems: "center",
    gap: 5,
  },
  optionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  optionTitle: {
    textAlign: "center",
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
    letterSpacing: 0,
  },
  optionSignal: {
    width: 24,
    height: 4,
    borderRadius: radius.pill,
  },
  smallUmbrellaIcon: {
    width: 21,
    height: 21,
  },
});

const screenIcons = native ? { ...uiIconAssets, ...ambientScreenIconOverrides } : uiIconAssets;

// Native Ambient surfaces share the same reading hierarchy.
const ambientVisual = StyleSheet.create({
  "atmosphere": {
    "display": "none"
  },
  "heroCard": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "elevation": 0,
    "paddingHorizontal": 0,
    "paddingVertical": 18,
    "gap": 16
  },
  "heroIconFrame": {
    "backgroundColor": "transparent",
    "borderWidth": 0
  },
  "metricTile": {
    "backgroundColor": "transparent",
    "borderWidth": 0
  },
  "panel": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "elevation": 0,
    "paddingHorizontal": 0,
    "paddingVertical": 18,
    "gap": 16
  },
  "optionSignal": {
    "display": "none"
  },
  "title": {
    "fontSize": 21,
    "lineHeight": 28,
    "fontWeight": "700"
  },
  "heroTitle": {
    "fontSize": 24,
    "lineHeight": 32,
    "fontWeight": "700"
  },
  "heroMeta": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  },
  "metricLabel": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  },
  "panelTitle": {
    "fontSize": 19,
    "lineHeight": 26,
    "fontWeight": "600"
  },
  "optionTitle": {
    "fontSize": 16,
    "lineHeight": 23,
    "fontWeight": "500"
  },
  "timeLabel": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  },
  "barValue": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  }
});
