import { AppleWeatherFooter } from "../components/ProviderAttribution";
import { ambientScreenIconOverrides, ambientUiIcons } from "../ambientAssets";
import React, { useEffect } from "react";
import { Platform, Image, LocalizedView, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "../localization/react-native";
import { uiIconAssets } from "../assets";
import { BackButton } from "../components/BackButton";
import type { P0ScreenProps } from "../navigation/types";
import { useAppTheme } from "../theme/AppThemeContext";
import { useResponsiveLayout } from "../theme/responsiveLayout";
import { radius, semanticColor, spacing, type AppTheme } from "../theme/tokens";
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
  const stacked = layout.width < 360 || fontScale > 1.3;
  const ios = Platform.OS === "ios";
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
  const heroIcon = unknownAdvice ? screenIcons.umbrella : prioritizeShelter ? screenIcons.tabHome : optionIcon(recommendedOption?.key);
  const heroTone = unknownAdvice ? theme.muted : prioritizeShelter ? theme.alert : getUmbrellaTone(umbrella.level, theme);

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
            gap: layout.isShort ? spacing.sm : spacing.md,
            paddingHorizontal: layout.screenHorizontalPadding,
            paddingTop: layout.weatherTopPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.header, stacked && styles.stackedHeader]}>
          <View style={[styles.heading, stacked && styles.fullWidth]}>
            <BackButton onPress={onGoBack} />
            <Text style={[styles.title, { color: theme.text }]}>우산 추천</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => onOpenAlertSettings("H4", "umbrella")}
            hitSlop={6}
            style={({ pressed }) => [styles.alertLink, stacked && styles.alertLinkStacked, { opacity: pressed ? 0.74 : 1 }]}
          >
            <Text style={[styles.alertLinkText, { color: theme.clear }]}>알림 기준</Text>
          </Pressable>
        </View>

        <View style={[styles.heroCard, { backgroundColor: theme.card }]}>
          <View style={[styles.headline, stacked && styles.stacked]}>
            <View style={[styles.heroIconFrame, { backgroundColor: semanticColor(theme, "infoTint") }]}>
              <Image source={heroIcon} style={[styles.umbrellaIcon, { tintColor: heroTone }]} resizeMode="contain" />
            </View>
            <View style={[styles.heroCopy, stacked && styles.fullWidth]}>
              {!ios && !unknownAdvice && (
                <Text style={[styles.heroKicker, { color: heroTone }]}>{getUmbrellaLevelLabel(umbrella.level)}</Text>
              )}
              <Text style={[styles.heroTitle, { color: theme.text }]}>{unavailable ? "강수 정보 확인 중" : umbrella.title}</Text>
              {unknownAdvice && <Text style={[styles.heroMeta, { color: theme.muted }]}>날씨를 다시 확인해 주세요</Text>}
              {!unknownAdvice && prioritizeShelter && (
                <Text style={[styles.heroMeta, { color: theme.alert }]}>{peakWindow === "—" ? "실외 이동 보류" : `${peakWindow} · 실외 이동 보류`}</Text>
              )}
            </View>
          </View>
          {!unavailable && (
            <View style={[styles.metricRow, { borderColor: theme.border }, stacked && styles.stacked]}>
              <MetricTile icon="clock" label="피크" value={peakWindow} theme={theme} tone={theme.sky} />
              <MetricTile icon="drop" label="확률" value={Number.isFinite(peakRainProbability) ? `${peakRainProbability}%` : "—"} theme={theme} tone={theme.sky} />
              <MetricTile icon="wind" label="최대 바람" value={Number.isFinite(windSpeed) ? `초속 ${windSpeed.toFixed(0)}m` : "—"} theme={theme} tone={getWindTone(windSpeed, theme)} />
            </View>
          )}
        </View>

        {!unavailable ? (
          <>
            <Panel title="비 신호" theme={theme}>
              <ScrollView horizontal contentContainerStyle={styles.chartBars}>
                {rainBars.map((hour, index) => {
                  const amount = hour.available?.precipitation === false ? "" : formatUmbrellaRainAmount(hour.precipitationMm);
                  const probability = hour.available?.rainProbability === false || !Number.isFinite(hour.rainProbabilityPct)
                    ? "—" : `${hour.rainProbabilityPct}%`;
                  return (
                    <View key={`${hour.time}-${index}`} accessible accessibilityRole="text"
                      style={[styles.barColumn, { minWidth: Math.ceil(48 * Math.max(1, fontScale)) }]}>
                      <View style={[styles.barTrack, { backgroundColor: semanticColor(theme, "infoTint") }]}>
                        <View style={[styles.barFill, {
                          height: `${Number.isFinite(hour.signalPercent) ? hour.signalPercent : 0}%`,
                          backgroundColor: theme.sky,
                        }]} />
                      </View>
                      <Text style={[styles.timeLabel, { color: theme.muted }]}>{formatHour(hour.time)}</Text>
                      <Text style={[styles.barValue, { color: theme.sky }]}>{probability}</Text>
                      {amount && Number.isFinite(hour.precipitationMm) ? (
                        <Text style={[styles.timeLabel, { color: theme.muted }]}>{amount}</Text>
                      ) : null}
                    </View>
                  );
                })}
              </ScrollView>
            </Panel>

            {prioritizeShelter ? (
              <Panel title="실외 이동 안내" theme={theme}>
                <LocalizedView accessible testID="umbrella-shelter-priority" accessibilityLabel="우박 신호로 실외 이동 보류"
                  style={[styles.shelterCard, { backgroundColor: theme.card, borderColor: theme.alert }]}>
                  <Text style={[styles.shelterTitle, { color: theme.alert }]}>우산 종류 선택 보류</Text>
                  <Text style={[styles.shelterReason, { color: theme.text }]}>{umbrella.reason}</Text>
                </LocalizedView>
              </Panel>
            ) : (
              <Panel title="우산 종류 비교" theme={theme}>
                <View style={[styles.comparison, { backgroundColor: theme.card }]}>
                  {umbrellaOptions.map(item => (
                    <View
                      key={item.key}
                      testID={`umbrella-option-${item.key}`}
                      accessible
                      accessibilityRole="text"
                      accessibilityState={{ selected: item.recommended }}
                      style={[styles.optionRow, item.recommended && { backgroundColor: semanticColor(theme, "infoTint") }]}
                    >
                      <Image
                        source={optionIcon(item.key)}
                        style={[styles.optionIcon, { tintColor: item.recommended ? theme.sky : theme.muted }]}
                        resizeMode="contain"
                      />
                      <View style={[styles.optionCopy, stacked && styles.optionCopyStacked]}>
                        <Text style={[
                          styles.optionTitle,
                          { color: item.recommended ? theme.sky : theme.text },
                          item.recommended && styles.recommended,
                        ]}>{item.title}</Text>
                        <View style={styles.optionMeta}>
                          {item.recommended && (
                            <Image source={screenIcons.check} style={[styles.check, { tintColor: theme.sky }]} resizeMode="contain" />
                          )}
                          <Text style={[
                            styles.metaText,
                            { color: item.recommended ? theme.sky : theme.muted },
                            item.recommended && styles.recommended,
                            stacked && styles.metaStacked,
                          ]}>{item.meta}</Text>
                        </View>
                      </View>
                    </View>
                  ))}
                </View>
              </Panel>
            )}
          </>
        ) : null}
        <AppleWeatherFooter modified source={state.weather.source} />
      </ScrollView>
    </View>
  );
}

function Panel({ title, theme, children }: { title: string; theme: AppTheme; children: React.ReactNode }) {
  return (
    <View style={styles.panel}>
      <Text style={[styles.panelTitle, { color: theme.text }]}>{title}</Text>
      {children}
    </View>
  );
}

function MetricTile({ icon, label, value, theme, tone }: { icon: "clock" | "drop" | "wind"; label: string; value: string; theme: AppTheme; tone: string }) {
  return (
    <View accessible accessibilityRole="text" style={styles.metricTile}>
      <View style={styles.metricLabelRow}>
        {icon === "clock" ? (
          <View style={[styles.clock, { borderColor: tone }]}>
            <View style={[styles.hands, { borderColor: tone }]} />
          </View>
        ) : <Image source={screenIcons[icon]} resizeMode="contain" style={[styles.metricIcon, { tintColor: tone }]} />}
        <Text style={[styles.metricLabel, { color: theme.muted }]}>{label}</Text>
      </View>
      <Text style={[styles.metricValue, { color: theme.text }]}>{value}</Text>
    </View>
  );
}

function optionIcon(key?: string) {
  if (key === "none") return native ? ambientUiIcons.wardrobeShoes : screenIcons.shoe;
  if (key === "rainwear") return native ? ambientUiIcons.wardrobeOuter : screenIcons.shirt;
  return screenIcons.umbrella;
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
    ...item,
    meta: item.key === recommendedKey ? `추천 · ${item.meta}` : item.meta,
    recommended: item.key === recommendedKey,
  }));
}

function getUmbrellaTone(level: P0ScreenProps["state"]["umbrella"]["level"], theme: AppTheme) {
  if (level === "required" || level === "recommended") return theme.sky;
  if (level === "notice") return theme.clear;
  return theme.subtle;
}

function getWindTone(windSpeed: number, theme: AppTheme) {
  if (!Number.isFinite(windSpeed)) return theme.subtle;
  if (windSpeed >= 8) return theme.warm;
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
  if (!start || !end || start === end) return formatHour(start);
  return `${hourNumber(start)}시~${hourNumber(end)}시`;
}

function hourNumber(value: string) {
  const match = value.match(/T(\d{2}):\d{2}/);
  return Number(match?.[1] ?? value.slice(0, 2));
}

function formatHour(value: string) {
  return value ? `${hourNumber(value)}시` : "현재";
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
    paddingBottom: spacing.xs,
    minHeight: "100%",
    width: "100%",
    alignSelf: "center",
  },
  header: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  stackedHeader: { flexDirection: "column", alignItems: "flex-start", gap: 0 },
  heading: { flexDirection: "row", alignItems: "center", gap: spacing.md, flex: 1, minWidth: 0 },
  title: {
    flex: 1,
    minWidth: 0,
    fontSize: 21,
    lineHeight: 28,
    fontWeight: "700",
  },
  alertLink: {
    minHeight: Platform.OS === "android" ? 48 : 44,
    maxWidth: "40%",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
  },
  alertLinkStacked: { maxWidth: "100%", alignSelf: "flex-end" },
  alertLinkText: { fontSize: 14, lineHeight: 20, fontWeight: "600", maxWidth: "100%" },
  heroCard: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radius.lg,
  },
  headline: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  heroIconFrame: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
  },
  umbrellaIcon: { width: 32, height: 32 },
  heroCopy: { flex: 1, minWidth: 0, gap: 3 },
  heroKicker: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  heroTitle: { fontSize: 23, lineHeight: 31, fontWeight: "700" },
  heroMeta: { fontSize: 14, lineHeight: 20, fontWeight: "400" },
  metricRow: {
    flexDirection: "row",
    gap: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  metricTile: { flexGrow: 1, flexShrink: 1, minWidth: 0, alignItems: "center", gap: 2 },
  metricLabelRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  metricIcon: { width: 16, height: 16 },
  clock: { width: 14, height: 14, borderWidth: 1.5, borderRadius: 7 },
  hands: { width: 4, height: 5, marginLeft: 4.5, marginTop: 2, borderLeftWidth: 1.5, borderBottomWidth: 1.5 },
  metricLabel: { flexShrink: 1, fontSize: 13, lineHeight: 18, fontWeight: "500" },
  metricValue: { maxWidth: "100%", fontSize: 17, lineHeight: 23, fontWeight: "700", textAlign: "center" },
  panel: { gap: spacing.xs },
  panelTitle: { fontSize: 18, lineHeight: 25, fontWeight: "700" },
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
  chartBars: {
    flexDirection: "row",
    flexGrow: 1,
    alignItems: "flex-start",
    columnGap: spacing.xs,
  },
  barColumn: { flex: 1, alignItems: "center", gap: 2 },
  barTrack: {
    width: "100%",
    height: 44,
    justifyContent: "flex-end",
    overflow: "hidden",
    borderRadius: spacing.xs,
    marginBottom: 2,
  },
  barFill: { width: "100%", borderRadius: radius.xs },
  barValue: { fontSize: 15, lineHeight: 20, fontWeight: "700" },
  timeLabel: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
  comparison: { borderRadius: radius.lg, overflow: "hidden" },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  optionIcon: { width: 21, height: 21 },
  optionCopy: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  optionCopyStacked: { flexDirection: "column", alignItems: "flex-start", gap: 2 },
  optionTitle: { flexShrink: 1, fontSize: 15, lineHeight: 21, fontWeight: "500" },
  optionMeta: { flexDirection: "row", alignItems: "center", flexShrink: 1, gap: 4 },
  check: { width: 17, height: 17 },
  metaText: { flexShrink: 1, textAlign: "right", fontSize: 13, lineHeight: 18, fontWeight: "400" },
  metaStacked: { textAlign: "left" },
  recommended: { fontWeight: "700" },
});

const screenIcons = native ? { ...uiIconAssets, ...ambientScreenIconOverrides } : uiIconAssets;
