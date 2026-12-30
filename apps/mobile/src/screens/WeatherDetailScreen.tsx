import { getWeatherObservationTime } from "@weatheron/shared";
import { AdaptiveFactGrid } from "../components/AdaptiveFactGrid";
import { WeatherAttributionFooter } from "../components/ProviderAttribution";
import { forecastTime, snapshotReliable } from "../utils/homeOuting";
import { ambientScreenIconOverrides, ambientWeatherIcon } from "../ambientAssets";
import React from "react";
import { AppState, Image, LocalizedView, Platform, RawText, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "../localization/react-native";
import type { DailyWeather, HourlyWeather } from "@weatheron/shared";
import { uiIconAssets } from "../assets";
import { IosDailyForecastRow } from "../components/IosDailyForecastRow";
import { dailyTemperatureScale, dailyValueAvailable, getIosDailyForecast } from "../utils/iosDailyForecast";
import { BackButton } from "../components/BackButton";
import type { P0ScreenProps } from "../navigation/types";
import { useAppTheme } from "../theme/AppThemeContext";
import { useResponsiveLayout } from "../theme/responsiveLayout";
import { cardShadow, radius, spacing, type AppTheme } from "../theme/tokens";
import { getDisplayLocationName } from "../utils/locationDisplay";
import { parseDateTimeInZone } from "../utils/zonedDateTime";
import { formatTemperature } from "../utils/units";
import {
  isNightAtForecastTime,
  isNightAtWeatherTime,
  resolveWeatherTimeZone,
  type WeatherDaylightContext,
} from "../utils/weatherDaylight";
import { getConditionColor, getConditionIcon, getConditionLabel } from "../utils/weatherPresentation";

const native = Platform.OS === "ios" || Platform.OS === "android";
const heroIconWidth = 62;
const uvBadgeWidth = 76;

export function WeatherDetailScreen({ state, temperatureUnit, placeSearchOrigin, onGoBack }: P0ScreenProps) {
  const theme = useAppTheme();
  const layout = useResponsiveLayout();
  const { fontScale } = useWindowDimensions();
  const expandedText = native && fontScale > 1.3;
  const compactFacts = layout.width < 390 || fontScale > 1.35;
  const contentWidth = Math.min(layout.width, layout.contentMaxWidth) - 2 * layout.screenHorizontalPadding;
  // Show whole hours at rest, including on split screens and with larger system text.
  const minimumHourWidth = 12 + Math.ceil(46 * Math.max(1, fontScale));
  const visibleHours = Math.max(1, Math.floor((contentWidth + spacing.xs) / (minimumHourWidth + spacing.xs)));
  const hourWidth = native
    ? Math.max(minimumHourWidth, Math.floor((contentWidth + spacing.xs) / visibleHours) - spacing.xs)
    : layout.isShort ? 64 : layout.isRegular ? 74 : 70;
  const [currentTimeMs, setCurrentTimeMs] = React.useState(() => Date.now());
  const weather = state.destinationCare.originWeather;
  const current = weather.current;
  const android = Platform.OS === "android";
  const present = (value: number | undefined, flag?: boolean) => weather.source !== "fallback" && !weather.locationUnverified && Number.isFinite(value) && flag !== false && (weather.source !== "weatherkit" || flag === true);
  const temperatureText = (value: number, flag?: boolean) => native && !present(value, flag) ? "—" : formatTemperature(value, temperatureUnit);
  const weatherUnavailable = native && (weather.source === "fallback" || weather.locationUnverified);
  const currentUnavailable = weatherUnavailable || (weather.source === "kma" && current.tempAvailable === false
    && current.atmosphere?.conditionAvailable === false && current.rainProbabilityAvailable === false
    && current.windAvailable === false && current.humidityAvailable === false);
  const hourly = weatherUnavailable ? [] : getHourlyForecast(weather);
  const displayedHourly = hourly.slice(0, 12);
  const condition = weatherUnavailable || current.atmosphere?.conditionAvailable === false ? "unknown" : current.condition;
  const daylightContext: WeatherDaylightContext = {
    coordinate: placeSearchOrigin?.coordinate,
    timeZone: resolveWeatherTimeZone(weather.countryCode, placeSearchOrigin?.timezone ?? weather.timezone),
  };
  const currentIsNight = isNightAtWeatherTime(new Date(currentTimeMs).toISOString(), daylightContext);
  const nativeWeatherIcon = native
    ? ambientWeatherIcon(condition, currentIsNight, theme, "hero") : undefined;
  const legacyDaily = weatherUnavailable ? [] : getDailyForecast(weather.daily, weather.hourly);
  const daily = weatherUnavailable ? []
    : native ? getIosDailyForecast(weather.daily, weather.hourly, legacyDaily) : legacyDaily;
  const displayedDaily = daily.slice(0, 7);
  const temperatureScale = dailyTemperatureScale(displayedDaily);
  const observationLabel = snapshotReliable(weather, currentTimeMs)
    ? weather.source === "kma" ? "예보" : "관측"
    : "최근 자료 · 최신 확인 필요";
  const uv = weatherUnavailable ? undefined : validIndex(current.uvIndex);
  const uvIndex = android && uv === undefined ? null : getUvIndexSummary(uv);
  const temperature = temperatureText(current.tempC, current.tempAvailable);
  // Give the observation a readable line before reserving space for the badge or icon.
  const minimumCopyWidth = Math.ceil(112 * Math.max(1, fontScale));
  const widthBesideIcon = contentWidth - heroIconWidth - spacing.md;
  const stackHero = native && widthBesideIcon < minimumCopyWidth;
  const stackUv = native && (expandedText || widthBesideIcon - uvBadgeWidth - spacing.md < minimumCopyWidth);
  const heroCopyWidth = stackHero ? contentWidth : widthBesideIcon - (uvIndex && !stackUv ? uvBadgeWidth + spacing.md : 0);
  // Leave room for a sign or a three-digit Fahrenheit value at large text sizes.
  const temperatureSize = Math.min(64, Math.max(24, heroCopyWidth / (0.64 * temperature.length * fontScale)));
  const airQualityIndices = weatherUnavailable ? [] : getAirQualityIndices(current, Platform.OS);
  const weeklyPeak = (native ? displayedDaily : daily).reduce<DailyWeather | null>((peak, item) => {
    if (native && !dailyValueAvailable(item, "rainProbability")) return peak;
    if (!peak) return item;
    return item.rainProbabilityPct > peak.rainProbabilityPct ? item : peak;
  }, null);

  React.useEffect(() => {
    const timer = setInterval(() => setCurrentTimeMs(Date.now()), 5 * 60 * 1000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setCurrentTimeMs(Date.now());
    });
    return () => { clearInterval(timer); subscription.remove(); };
  }, []);

  const renderFacts = (inline: boolean) => ([
    <WeatherFact key="rain" icon={screenIcons.drop} label="강수" value={(native && !present(current.rainProbabilityPct, current.rainProbabilityAvailable)) || (android && (current.rainProbabilityPct < 0 || current.rainProbabilityPct > 100)) ? "—" : `${current.rainProbabilityPct}%`} color={theme.sky} valueColor={theme.sky} theme={theme} inline={inline} />,
    <WeatherFact key="wind" icon={screenIcons.wind} label="바람" value={(native && !present(current.windMs, current.windAvailable)) || (android && current.windMs < 0) ? "—" : `${current.windMs.toFixed(1)}m/s`} color={theme.success} theme={theme} inline={inline} />,
    <WeatherFact key="humidity" icon={screenIcons.humidity} label="습도" value={!present(current.humidityPct, current.humidityAvailable) ? "—" : `${current.humidityPct}%`} color={theme.muted} theme={theme} inline={inline} />,
  ]);

  return (
    <View style={[styles.shell, { backgroundColor: native ? "transparent" : theme.background }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            maxWidth: layout.contentMaxWidth,
            gap: native ? Math.min(layout.weatherContentGap, 8) : layout.weatherContentGap,
            paddingHorizontal: layout.screenHorizontalPadding,
            paddingTop: layout.weatherTopPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[[styles.atmosphere, { backgroundColor: theme.backgroundAlt, height: layout.weatherAtmosphereHeight }], native && ambientVisual.atmosphere]} />

        <View style={[styles.header, stackHero && ambientVisual.headerStacked]}>
          <BackButton onPress={onGoBack} />
          <View style={stackHero ? ambientVisual.fullWidth : styles.headerCopy}>
            <Text accessibilityRole="header" style={[[styles.title, { color: theme.text }], native && ambientVisual.title]}>날씨 상세</Text>
            <RawText style={[styles.subtitle, { color: theme.subtle }]} numberOfLines={native ? undefined : 1}>{getDisplayLocationName(weather.locationName)}</RawText>
          </View>
        </View>

        <View
          style={[[
            styles.heroCard,
            {
              padding: layout.weatherPanelPadding,
              backgroundColor: theme.card,
              borderColor: theme.border,
            },
            cardShadow(theme),
          ], native && ambientVisual.heroCard, android && { elevation: 0 }]}
        >
          <View style={[styles.heroMain, stackHero ? ambientVisual.heroStacked : stackUv && ambientVisual.heroMainExpanded]}>
            <View style={[[styles.weatherIconBox, { backgroundColor: theme.cardMuted, borderColor: theme.border }], native && ambientVisual.weatherIconBox]}>
              <Image
                source={nativeWeatherIcon?.source ?? getConditionIcon(condition, currentIsNight)}
                style={[styles.weatherIcon, native && ambientVisual.weatherIcon, { tintColor: nativeWeatherIcon ? nativeWeatherIcon.tintColor : getConditionColor(condition, theme, currentIsNight) }]}
                resizeMode="contain"
              />
            </View>
            <View style={stackHero ? ambientVisual.fullWidth : styles.heroCopy}>
              <Text
                style={[styles.heroTemp, { color: theme.text }, native && { fontSize: temperatureSize, lineHeight: Math.ceil(temperatureSize * 1.15), fontWeight: "500" }, stackHero && ambientVisual.centered]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >{temperature}</Text>
              <Text style={[[styles.heroCondition, { color: theme.muted }], native && ambientVisual.heroCondition, stackHero && ambientVisual.centered]} numberOfLines={native ? undefined : 1}>
                {getConditionLabel(condition)} · 체감 {temperatureText(current.feelsLikeC, current.feelsLikeAvailable)}
              </Text>
              {native ? (
                <Text testID="weather-observation-time" style={[ambientVisual.observation, { color: theme.muted }, stackHero && ambientVisual.centered]}>
                  {currentUnavailable ? "날씨 확인 중" : observationLabel}
                  {currentUnavailable ? null : ` · ${forecastTime(getWeatherObservationTime(weather), weather)}`}
                </Text>
              ) : null}
            </View>
            {uvIndex ? <UvSummaryBadge item={uvIndex} theme={theme} expanded={stackUv} /> : null}
          </View>
          {native ? (
            <View style={[ambientVisual.factStrip, { backgroundColor: theme.card, paddingHorizontal: layout.weatherPanelPadding }]}>
              <AdaptiveFactGrid
                testID="weather-facts"
                estimatedWidth={Math.max(0, contentWidth - 2 * layout.weatherPanelPadding)}
                minimum={{ base: 12, text: 70 }}
              >{renderFacts}</AdaptiveFactGrid>
            </View>
          ) : (
            <View style={[styles.factGrid, compactFacts && styles.factGridCompact]}>{renderFacts(false)}</View>
          )}
        </View>

        {airQualityIndices.length > 0 ? (
          <ForecastPanel
            title="대기질"
            meta={getLifestyleIndexMeta(airQualityIndices)}
            theme={theme}
          >
            <View style={[styles.indexGrid, expandedText && { flexDirection: "column" }]}>
              {airQualityIndices.map((item) => (
                <LifestyleIndexCard key={item.id} item={item} theme={theme} />
              ))}
            </View>
          </ForecastPanel>
        ) : null}

        <ForecastPanel
          title="시간별 예보"
          meta={hourlySummary(displayedHourly)}
          theme={theme}
        >
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hourlyList}>
            {displayedHourly.map((item) => {
              const isNight = isNightAtForecastTime(item.time, daylightContext, weather.observedAt);
              const at = parseDateTimeInZone(item.time, daylightContext.timeZone ?? "UTC").getTime();
              return (
                <HourlyCard
                  key={item.time}
                  item={item}
                  width={hourWidth}
                  current={at <= currentTimeMs && currentTimeMs < at + 3_600_000}
                  isNight={isNight}
                  temperatureUnit={temperatureUnit}
                  theme={theme}
                />
              );
            })}
          </ScrollView>
        </ForecastPanel>

        <ForecastPanel
          title="주간 예보"
          meta={weeklyPeak ? `${formatDateLabel(weeklyPeak.date)} 강수 ${weeklyPeak.rainProbabilityPct}%` : native && displayedDaily.length ? "강수 확률 확인 중" : "일별 데이터 확인 중"}
          theme={theme}
        >
          <View style={styles.dailyList}>
            {displayedDaily.map((item) => (
              native ? <IosDailyForecastRow key={item.date} item={item} scale={temperatureScale} contentWidth={contentWidth} dateLabel={formatDateLabel(item.date)} temperatureUnit={temperatureUnit} theme={theme} /> : <DailyRow key={item.date} item={item} temperatureUnit={temperatureUnit} theme={theme} />
            ))}
          </View>
        </ForecastPanel>

        <View style={styles.bottomSpacer} />
        <WeatherAttributionFooter openMeteoTimezone appleSource={weather.source} />
      </ScrollView>
    </View>
  );
}

type LifestyleIndexItem = {
  id: string;
  icon: number;
  label: string;
  value: string;
  grade: string;
  description: string;
  severity: "pending" | "low" | "moderate" | "high" | "veryHigh";
};

const PENDING_VALUE_PLACEHOLDER = "—";

function WeatherFact({ icon, label, value, color, valueColor, theme, inline }: {
  icon: number;
  label: string;
  value: string;
  color: string;
  valueColor?: string;
  theme: AppTheme;
  inline: boolean;
}) {
  return (
    <View accessible accessibilityRole="text" style={[[styles.factCard, { backgroundColor: theme.cardMuted, borderColor: theme.border }], native && [ambientVisual.factCard, styles.factCardAdaptive], inline && styles.factCardInline]}>
      <View style={[styles.factHeading, native && ambientVisual.factHeading, inline && styles.factInlineLabel]}>
        <Image source={icon} style={[styles.factIcon, { tintColor: color }]} resizeMode="contain" />
        <Text style={[styles.factLabel, { color: native ? theme.muted : color }, native && ambientVisual.factLabel]}>{label}</Text>
      </View>
      <Text style={[styles.factValue, { color: valueColor ?? theme.text }, native && ambientVisual.factValue, inline && styles.factInlineValue]}>{value}</Text>
    </View>
  );
}

function UvSummaryBadge({ item, theme, expanded }: { item: LifestyleIndexItem; theme: AppTheme; expanded: boolean }) {
  const color = getIndexColor(theme, item.severity);
  return (
    <LocalizedView
      accessible accessibilityRole="text" testID="weather-uv-index"
      style={[styles.uvBadge, { backgroundColor: theme.card }, expanded && ambientVisual.uvBadgeExpanded]}
      accessibilityLabel={`자외선 지수 ${item.value}, ${item.grade}`}
    >
      <View style={styles.uvBadgeLabelRow}>
        <Image source={item.icon} style={[styles.uvBadgeIcon, { tintColor: color }]} resizeMode="contain" />
        <Text style={[styles.uvBadgeLabel, { color: theme.subtle }]}>자외선</Text>
      </View>
      <Text style={[styles.uvBadgeValue, { color: theme.text }]}>{item.value}</Text>
      <Text style={[styles.uvBadgeGrade, { color }]}>{item.grade}</Text>
    </LocalizedView>
  );
}

function LifestyleIndexCard({ item, theme }: { item: LifestyleIndexItem; theme: AppTheme }) {
  const color = getIndexColor(theme, item.severity);
  return (
    <View accessible accessibilityRole="text" style={[[styles.indexCard, { backgroundColor: theme.cardMuted, borderColor: theme.border }], native && ambientVisual.indexCard]}>
      <View style={styles.indexTopRow}>
        <Image source={item.icon} style={[styles.indexIcon, { tintColor: color }]} resizeMode="contain" />
        <Text style={[styles.indexGrade, { color }]}>{item.grade}</Text>
      </View>
      <Text style={[styles.indexLabel, { color: theme.subtle }]}>{item.label}</Text>
      <Text style={[styles.indexValue, { color: theme.text }]}>{item.value}</Text>
      <Text style={[styles.indexDescription, { color: theme.muted }]}>{item.description}</Text>
    </View>
  );
}

function ForecastPanel({ title, meta, theme, children }: { title: string; meta: string; theme: AppTheme; children: React.ReactNode }) {
  const layout = useResponsiveLayout();
  const { fontScale } = useWindowDimensions();
  const stacked = native && (fontScale > 1.3 || layout.width < 340);
  return (
    <View
      style={[[
        styles.panel,
        {
          padding: layout.weatherPanelPadding,
          backgroundColor: theme.card,
          borderColor: theme.border,
        },
        cardShadow(theme),
      ], native && ambientVisual.panel, Platform.OS === "android" && { elevation: 0 }]}
    >
      <View style={[styles.panelHeader, native && ambientVisual.panelHeader, stacked && ambientVisual.panelStacked]}>
        <Text accessibilityRole="header" style={[[styles.panelTitle, { color: theme.text }], native && ambientVisual.panelTitle]}>{title}</Text>
        <Text style={[styles.panelMeta, { color: theme.subtle }, native && ambientVisual.panelMeta, stacked && ambientVisual.panelMetaStacked]}>{meta}</Text>
      </View>
      {children}
    </View>
  );
}

function getUvIndexSummary(value?: number): LifestyleIndexItem {
  return {
    id: "uv",
    icon: screenIcons.uv,
    label: "자외선",
    value: typeof value === "number" ? `${Math.round(value)}` : PENDING_VALUE_PLACEHOLDER,
    ...getUvIndexGrade(value),
  };
}

function validIndex(value?: number) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function getAirQualityIndices(
  current: P0ScreenProps["state"]["destinationCare"]["originWeather"]["current"],
  platform: typeof Platform.OS,
): LifestyleIndexItem[] {
  if (platform === "ios") return [];
  const pm10 = validIndex(current.pm10);
  const pm25 = validIndex(current.pm25);
  if (platform === "android" && pm10 === undefined && pm25 === undefined) return [];
  return [
    {
      id: "pm10",
      icon: screenIcons.wind,
      label: "미세먼지",
      value: pm10 === undefined ? PENDING_VALUE_PLACEHOLDER : `${Math.round(pm10)}µg/m³`,
      ...getPm10Grade(pm10),
    },
    {
      id: "pm25",
      icon: screenIcons.drop,
      label: "초미세먼지",
      value: pm25 === undefined ? PENDING_VALUE_PLACEHOLDER : `${Math.round(pm25)}µg/m³`,
      ...getPm25Grade(pm25),
    },
  ];
}

function getLifestyleIndexMeta(items: LifestyleIndexItem[]): string {
  const risky = items.find(item => item.severity === "veryHigh") ?? items.find(item => item.severity === "high");
  if (risky) return `${risky.label} ${risky.grade}`;
  return items.some(item => item.value === PENDING_VALUE_PLACEHOLDER) ? "관측값 확인 중" : "외출 부담 낮음";
}

function getUvIndexGrade(value?: number): Pick<LifestyleIndexItem, "grade" | "description" | "severity"> {
  if (typeof value !== "number") return { grade: "대기", description: "관측값 확인 중", severity: "pending" };
  if (value >= 8) return { grade: "매우 높음", description: "모자와 선크림 필요", severity: "veryHigh" };
  if (value >= 6) return { grade: "높음", description: "햇빛 차단 준비", severity: "high" };
  if (value >= 3) return { grade: "보통", description: "긴 외출은 차단 권장", severity: "moderate" };
  return { grade: "낮음", description: "외출 부담 낮음", severity: "low" };
}

function getPm10Grade(value?: number): Pick<LifestyleIndexItem, "grade" | "description" | "severity"> {
  if (typeof value !== "number") return { grade: "대기", description: "관측값 확인 중", severity: "pending" };
  if (value > 150) return { grade: "매우 나쁨", description: "마스크 권장", severity: "veryHigh" };
  if (value > 80) return { grade: "나쁨", description: "민감하면 마스크", severity: "high" };
  if (value > 30) return { grade: "보통", description: "장시간 외출만 주의", severity: "moderate" };
  return { grade: "좋음", description: "외출 부담 낮음", severity: "low" };
}

function getPm25Grade(value?: number): Pick<LifestyleIndexItem, "grade" | "description" | "severity"> {
  if (typeof value !== "number") return { grade: "대기", description: "관측값 확인 중", severity: "pending" };
  if (value > 75) return { grade: "매우 나쁨", description: "마스크 권장", severity: "veryHigh" };
  if (value > 35) return { grade: "나쁨", description: "민감하면 마스크", severity: "high" };
  if (value > 15) return { grade: "보통", description: "장시간 외출만 주의", severity: "moderate" };
  return { grade: "좋음", description: "외출 부담 낮음", severity: "low" };
}

function getIndexColor(theme: AppTheme, severity: LifestyleIndexItem["severity"]): string {
  switch (severity) {
    case "pending": return theme.muted;
    case "low": return theme.success;
    case "moderate": return theme.sky;
    case "high": return theme.warm;
    case "veryHigh": return theme.alert;
  }
}

function hourlyRainAvailable(item: HourlyWeather) {
  return item.available?.rainProbability !== false && Number.isFinite(item.rainProbabilityPct) &&
    item.rainProbabilityPct >= 0 && item.rainProbabilityPct <= 100;
}

function hourlySummary(hours: HourlyWeather[]) {
  if (!hours.length) return "시간별 예보 없음";
  const amountAvailable = (item: HourlyWeather) =>
    item.available?.precipitation !== false && Number.isFinite(item.precipitationMm) && item.precipitationMm >= 0;
  const rain = hours.find(item => (hourlyRainAvailable(item) && item.rainProbabilityPct >= 50) ||
    (amountAvailable(item) && item.precipitationMm > 0));
  if (rain) {
    const date = native && rain.time.includes("T") ? rain.time.slice(5, 10).replace("-", "/") + " " : "";
    return `${date}${formatTimeLabel(rain.time)} ${hourlyRainAvailable(rain) ? `강수 ${rain.rainProbabilityPct}%` : "강수 예상"}`;
  }
  return hours.some(item => !hourlyRainAvailable(item) || !amountAvailable(item))
    ? "표시 구간 일부 예보 미확인" : "표시 구간 강수 신호 낮음";
}

function HourlyCard({ item, width, current, isNight, temperatureUnit, theme }: {
  item: HourlyWeather;
  width: number;
  current: boolean;
  isNight: boolean;
  temperatureUnit: P0ScreenProps["temperatureUnit"];
  theme: AppTheme;
}) {
  const condition = item.available?.condition === false ? "unknown" : item.condition;
  const icon = native ? ambientWeatherIcon(condition, isNight, theme) : undefined;
  const temperature = native && (item.available?.temp === false || !Number.isFinite(item.tempC)) ? "—" : formatTemperature(item.tempC, temperatureUnit);
  const probability = native && !hourlyRainAvailable(item) ? "—" : `${item.rainProbabilityPct}%`;
  const layout = useResponsiveLayout();
  return (
    <LocalizedView
      accessible accessibilityRole="text" accessibilityState={{ selected: current }}
      accessibilityLabel={`${formatTimeLabel(item.time)}, ${getConditionLabel(condition)}, ${temperature}, 강수 확률 ${probability}`}
      style={[[
        styles.hourlyCard,
        {
          width,
          minHeight: layout.isShort ? 102 : layout.isRegular ? 118 : 112,
          backgroundColor: theme.cardMuted,
          borderColor: theme.border,
        },
      ], native && ambientVisual.hourlyCard, native && current && { backgroundColor: theme.card }]}
    >
      {native && current ? <View accessible={false} style={[ambientVisual.currentIndicator, { backgroundColor: theme.sky }]} /> : null}
      <Text style={[styles.hourlyTime, { color: theme.subtle }, native && ambientVisual.hourlyTime, native && current && { color: theme.text, fontWeight: "700" }]}>{formatTimeLabel(item.time)}</Text>
      <Image source={icon?.source ?? getConditionIcon(condition, isNight)} style={[styles.hourlyIcon, { tintColor: icon ? icon.tintColor : getConditionColor(condition, theme, isNight) }]} resizeMode="contain" />
      <Text style={[styles.hourlyTemp, { color: theme.text }]}>{temperature}</Text>
      <Text style={[styles.hourlyRain, { color: theme.sky }, native && ambientVisual.hourlyRain]}>{probability}</Text>
    </LocalizedView>
  );
}

// The web preview keeps its existing text-only range.
function DailyRow({ item, temperatureUnit, theme }: { item: DailyWeather; temperatureUnit: P0ScreenProps["temperatureUnit"]; theme: AppTheme }) {
  const color = getConditionColor(item.condition, theme);
  return (
    <View style={[styles.dailyRow, { borderColor: theme.border }]}>
      <View style={styles.dailyDay}>
        <Image source={getConditionIcon(item.condition)} style={[styles.dailyIcon, { tintColor: color }]} resizeMode="contain" />
        <Text style={[styles.dailyDate, { color: theme.text }]}>{formatDateLabel(item.date)}</Text>
      </View>
      <Text style={[styles.dailyCondition, { color: theme.muted }]}>{getConditionLabel(item.condition)}</Text>
      <Text style={[styles.dailyTemp, { color: theme.text }]}>
        {formatTemperature(item.minTempC, temperatureUnit)} / {formatTemperature(item.maxTempC, temperatureUnit)}
      </Text>
      <Text style={[styles.dailyRain, { color: theme.sky }]}>{item.rainProbabilityPct}%</Text>
    </View>
  );
}

function getHourlyForecast(weather: P0ScreenProps["state"]["destinationCare"]["originWeather"]): HourlyWeather[] {
  if (weather.hourly.length > 0) return weather.hourly;
  if (Platform.OS === "ios" || Platform.OS === "android") return [];
  return [{
    time: weather.observedAt,
    tempC: weather.current.tempC,
    rainProbabilityPct: weather.current.rainProbabilityPct,
    precipitationMm: weather.current.precipitationMm,
    windMs: weather.current.windMs,
    condition: weather.current.condition,
  }];
}

function getDailyForecast(daily: DailyWeather[] | undefined, hourly: HourlyWeather[]): DailyWeather[] {
  if (daily && daily.length > 0) return daily;
  const grouped = hourly.reduce<Record<string, HourlyWeather[]>>((acc, item) => {
    const date = item.time.includes("T") ? item.time.slice(0, 10) : "__today__";
    acc[date] = acc[date] ?? [];
    acc[date].push(item);
    return acc;
  }, {});
  return Object.entries(grouped).map(([date, items]) => ({
    date,
    minTempC: Math.min(...items.map((item) => item.tempC)),
    maxTempC: Math.max(...items.map((item) => item.tempC)),
    rainProbabilityPct: Math.max(...items.map((item) => item.rainProbabilityPct)),
    precipitationMm: Number(items.reduce((sum, item) => sum + item.precipitationMm, 0).toFixed(1)),
    windMs: Math.max(...items.map((item) => item.windMs)),
    condition: selectCondition(items),
  }));
}

function selectCondition(items: HourlyWeather[]) {
  const priority = ["storm-hail", "storm", "hail", "sleet", "mixed", "snow", "rain", "dust", "cloud", "clear", "unknown"];
  return priority.find((condition) => items.some((item) => item.condition === condition)) ?? items[0]?.condition ?? "cloud";
}

function formatTimeLabel(value: string) {
  const match = value.match(/T?(\d{2}):(\d{2})/);
  if (match) return `${match[1]}:${match[2]}`;
  return "현재";
}

function formatDateLabel(value: string) {
  if (value === "__today__") return "오늘";
  const match = value.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return value;
  return `${Number(match[2])}/${Number(match[3])}`;
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    minHeight: "100%",
    paddingBottom: spacing.xl,
    width: "100%",
    alignSelf: "center",
  },
  atmosphere: {
    position: "absolute",
    left: -32,
    right: -32,
    top: 0,
    opacity: 0.54,
  },
  header: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 19,
    lineHeight: 25,
    fontWeight: "900",
    letterSpacing: 0,
  },
  subtitle: {
    marginTop: 2,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
  },
  heroCard: {
    gap: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  heroMain: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  weatherIconBox: {
    width: heroIconWidth,
    height: heroIconWidth,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  weatherIcon: {
    width: 38,
    height: 38,
  },
  heroCopy: {
    flex: 1,
    minWidth: 0,
  },
  uvBadge: {
    width: uvBadgeWidth,
    minHeight: 80,
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
    paddingHorizontal: spacing.xs,
    paddingVertical: 9,
    borderRadius: radius.md,
  },
  uvBadgeLabelRow: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  uvBadgeIcon: {
    width: 13,
    height: 13,
  },
  uvBadgeLabel: {
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "500",
  },
  uvBadgeValue: {
    fontSize: 23,
    lineHeight: 28,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  uvBadgeGrade: {
    maxWidth: "100%",
    textAlign: "center",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  heroTemp: {
    fontSize: 42,
    lineHeight: 48,
    fontWeight: "900",
    letterSpacing: 0,
  },
  heroCondition: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "800",
  },
  factGrid: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  factGridCompact: { flexDirection: "column" },
  factCard: {
    flex: 1,
    minHeight: 66,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  factHeading: { alignItems: "center", gap: 4 },
  factCardAdaptive: { flex: 0, flexBasis: "auto" },
  factCardInline: { flexDirection: "row", flexWrap: "wrap", minHeight: 44, paddingVertical: 5, gap: 8 },
  factInlineLabel: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  factInlineValue: { flexShrink: 1 },
  factIcon: {
    width: 16,
    height: 16,
  },
  factLabel: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
  },
  factValue: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
  },
  indexGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  indexCard: {
    flexGrow: 1,
    flexBasis: 96,
    minHeight: 104,
    justifyContent: "space-between",
    gap: 4,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  indexTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  indexIcon: {
    width: 17,
    height: 17,
  },
  indexGrade: {
    flex: 1,
    minWidth: 0,
    textAlign: "right",
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "600",
  },
  indexLabel: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "600",
  },
  indexValue: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: "600",
  },
  indexDescription: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "400",
  },
  panel: {
    gap: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  panelHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  panelTitle: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: "900",
  },
  panelMeta: {
    flex: 1,
    minWidth: 0,
    textAlign: "right",
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "800",
  },
  hourlyList: {
    gap: spacing.xs,
    paddingRight: spacing.sm,
  },
  hourlyCard: {
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  hourlyTime: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "900",
  },
  hourlyIcon: {
    width: 28,
    height: 28,
  },
  hourlyTemp: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "600",
  },
  hourlyRain: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "900",
  },
  dailyList: {
    gap: 0,
  },
  dailyRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    borderTopWidth: 1,
  },
  dailyDay: {
    width: 72,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  dailyIcon: {
    width: 18,
    height: 18,
  },
  dailyDate: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
  },
  dailyCondition: {
    width: 42,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "800",
  },
  dailyTemp: {
    flex: 1,
    minWidth: 0,
    textAlign: "right",
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  dailyRain: {
    width: 38,
    textAlign: "right",
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  bottomSpacer: {
    height: 10,
  },
});

const screenIcons = native ? { ...uiIconAssets, ...ambientScreenIconOverrides } : uiIconAssets;

// Approved Ambient reading hierarchy; responsive sizes still follow the platform.
const ambientVisual = StyleSheet.create({
  fullWidth: { width: "100%" },
  centered: { textAlign: "center" },
  headerStacked: { flexDirection: "column", alignItems: "flex-start", gap: spacing.xs },
  heroStacked: { flexDirection: "column", gap: spacing.xs },
  heroMainExpanded: { flexWrap: "wrap" },
  uvBadgeExpanded: { width: "100%", flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, paddingHorizontal: 12, minHeight: 0 },
  panelHeader: { flexWrap: "wrap", alignItems: "center", rowGap: 4 },
  panelStacked: { flexDirection: "column", alignItems: "flex-start" },
  panelMetaStacked: { flex: 0, textAlign: "left" },
  weatherIcon: { width: heroIconWidth, height: heroIconWidth },
  observation: { fontSize: 13, lineHeight: 19, marginTop: 3 },
  factStrip: { borderRadius: radius.lg, paddingVertical: spacing.sm },
  factHeading: { flexDirection: "row", maxWidth: "100%" },
  factValue: { fontSize: 17, lineHeight: 23, fontWeight: "600", fontVariant: ["tabular-nums"] },
  currentIndicator: { position: "absolute", bottom: 4, alignSelf: "center", width: 16, height: 3, borderRadius: 2 },
  "atmosphere": {
    "display": "none"
  },
  "heroCard": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "paddingHorizontal": 0,
    "paddingVertical": 10,
    "gap": 12
  },
  "weatherIconBox": {
    "backgroundColor": "transparent",
    "borderWidth": 0
  },
  "factCard": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "minHeight": 54,
    "paddingHorizontal": 0
  },
  "panel": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "paddingHorizontal": 0,
    "paddingVertical": 10,
    "gap": 12
  },
  "hourlyCard": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "paddingVertical": 12
  },
  "indexCard": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "flexBasis": "auto",
    "minWidth": "45%"
  },
  "title": {
    "fontSize": 21,
    "lineHeight": 28,
    "fontWeight": "700"
  },
  "heroCondition": {
    "fontSize": 16,
    "lineHeight": 23,
    "fontWeight": "500"
  },
  "factLabel": {
    "fontSize": 13,
    "lineHeight": 18,
    "fontWeight": "500",
    "flexShrink": 1
  },
  "panelTitle": {
    "fontSize": 19,
    "lineHeight": 26,
    "fontWeight": "600"
  },
  "panelMeta": {
    "fontSize": 13,
    "lineHeight": 19,
    "fontWeight": "400"
  },
  "hourlyTime": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  },
  "hourlyRain": {
    "fontSize": 13,
    "lineHeight": 18,
    "fontWeight": "500"
  }
});
