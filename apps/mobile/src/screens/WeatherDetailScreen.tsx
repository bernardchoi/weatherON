import { AdaptiveFactGrid } from "../components/AdaptiveFactGrid";
import { WeatherAttributionFooter } from "../components/ProviderAttribution";
import { forecastTime, snapshotReliable } from "../utils/homeOuting";
import { ambientScreenIconOverrides, ambientUiIcons, ambientWeatherIcon } from "../ambientAssets";
import React from "react";
import { AppState, Image, Platform, RawText, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "../localization/react-native";
import type { DailyWeather, HourlyWeather } from "@weatheron/shared";
import { uiIconAssets } from "../assets";
import { IosDailyForecastRow } from "../components/IosDailyForecastRow";
import { dailyTemperatureScale, dailyValueAvailable, getIosDailyForecast } from "../utils/iosDailyForecast";
import { BackButton } from "../components/BackButton";
import type { P0ScreenProps } from "../navigation/types";
import { useAppTheme } from "../theme/AppThemeContext";
import { useResponsiveLayout } from "../theme/responsiveLayout";
import { cardShadow, radius, spacing, type AppTheme, type ToneColor } from "../theme/tokens";
import { getDisplayLocationName } from "../utils/locationDisplay";
import { formatTemperature } from "../utils/units";
import {
  isNightAtForecastTime,
  isNightAtWeatherTime,
  resolveWeatherTimeZone,
  type WeatherDaylightContext,
} from "../utils/weatherDaylight";
import { getConditionColor, getConditionIcon, getConditionLabel } from "../utils/weatherPresentation";

export function WeatherDetailScreen({ state, temperatureUnit, placeSearchOrigin, onGoBack }: P0ScreenProps) {
  const theme = useAppTheme();
  const layout = useResponsiveLayout();
  const { width, fontScale } = useWindowDimensions();
  const expandedText = (Platform.OS === "ios" || Platform.OS === "android") && fontScale > 1.3;
  const compactFacts = width < 390 || fontScale > 1.35;
  const [currentTimeMs, setCurrentTimeMs] = React.useState(() => Date.now());
  const weather = state.destinationCare.originWeather;
  const current = weather.current;
  const ios = Platform.OS === "ios";
  const android = Platform.OS === "android";
  const present = (value: number | undefined, flag?: boolean) => weather.source !== "fallback" && !weather.locationUnverified && Number.isFinite(value) && flag !== false && (weather.source !== "weatherkit" || flag === true);
  const temperatureText = (value: number, flag?: boolean) => (ios || android) && !present(value, flag) ? "—" : formatTemperature(value, temperatureUnit);
  const androidWeatherUnavailable = android && (weather.source === "fallback" || weather.locationUnverified);
  const hourly = androidWeatherUnavailable ? [] : getHourlyForecast(weather);
  const daylightContext: WeatherDaylightContext = {
    coordinate: placeSearchOrigin?.coordinate,
    timeZone: resolveWeatherTimeZone(weather.countryCode, placeSearchOrigin?.timezone),
  };
  const currentIsNight = isNightAtWeatherTime(new Date(currentTimeMs).toISOString(), daylightContext);
  const nativeWeatherIcon = Platform.OS === "ios" || Platform.OS === "android"
    ? ambientWeatherIcon(current.condition, currentIsNight, theme, "hero") : undefined;
  const legacyDaily = androidWeatherUnavailable ? [] : getDailyForecast(weather.daily, weather.hourly);
  const daily = androidWeatherUnavailable ? []
    : ios || android ? getIosDailyForecast(weather.daily, weather.hourly, legacyDaily) : legacyDaily;
  const displayedDaily = daily.slice(0, 7);
  const temperatureScale = dailyTemperatureScale(displayedDaily);
  const rainyHour = (ios || android ? hourly.slice(0, 12) : hourly).find((item) => android
    ? (androidHourlyRainAvailable(item) && item.rainProbabilityPct >= 50) ||
      (item.available?.precipitation !== false && Number.isFinite(item.precipitationMm) && item.precipitationMm > 0)
    : item.rainProbabilityPct >= 50 || item.precipitationMm > 0);
  const uvIndex = Platform.OS === "android" ? null : getUvIndexSummary(current.uvIndex);
  const airQualityIndices = getAirQualityIndices(current, Platform.OS);
  const weeklyPeak = (ios || android ? displayedDaily : daily).reduce<DailyWeather | null>((peak, item) => {
    if ((ios || android) && !dailyValueAvailable(item, "rainProbability")) return peak;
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
    <WeatherFact key="rain" icon={screenIcons.drop} label="강수" value={((ios || android) && !present(current.rainProbabilityPct, current.rainProbabilityAvailable)) || (android && (current.rainProbabilityPct < 0 || current.rainProbabilityPct > 100)) ? "—" : `${current.rainProbabilityPct}%`} color={theme.sky} theme={theme} inline={inline} />,
    <WeatherFact key="wind" icon={screenIcons.wind} label="바람" value={((ios || android) && !present(current.windMs, current.windAvailable)) || (android && current.windMs < 0) ? "—" : `${current.windMs.toFixed(1)}m/s`} color={theme.clear} theme={theme} inline={inline} />,
    <WeatherFact key="humidity" icon={screenIcons.humidity} label="습도" value={!present(current.humidityPct, current.humidityAvailable) ? "—" : `${current.humidityPct}%`} color={theme.gold} theme={theme} inline={inline} />,
  ]);

  return (
    <View style={[styles.shell, { backgroundColor: Platform.OS === "ios" ? "transparent" : theme.background }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            maxWidth: layout.contentMaxWidth,
            gap: ios || android ? Math.min(layout.weatherContentGap, 8) : layout.weatherContentGap,
            paddingHorizontal: layout.screenHorizontalPadding,
            paddingTop: layout.weatherTopPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[[styles.atmosphere, { backgroundColor: theme.backgroundAlt, height: layout.weatherAtmosphereHeight }], (Platform.OS === "ios" || Platform.OS === "android") && ambientVisual.atmosphere]} />

        <View style={styles.header}>
          <BackButton onPress={onGoBack} />
          <View style={styles.headerCopy}>
            <Text style={[[styles.title, { color: theme.text }], (Platform.OS === "ios" || Platform.OS === "android") && ambientVisual.title]}>날씨 상세</Text>
            <RawText style={[styles.subtitle, { color: theme.subtle }]} numberOfLines={1}>{getDisplayLocationName(weather.locationName)}</RawText>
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
          ], (ios || android) && ambientVisual.heroCard, android && { elevation: 0 }]}
        >
          <View style={[styles.heroMain, expandedText && ambientVisual.heroMainExpanded]}>
            <View style={[[styles.weatherIconBox, { backgroundColor: theme.cardMuted, borderColor: theme.border }], (Platform.OS === "ios" || Platform.OS === "android") && ambientVisual.weatherIconBox]}>
              <Image
                source={nativeWeatherIcon?.source ?? getConditionIcon(current.condition, currentIsNight)}
                style={[styles.weatherIcon, { tintColor: Platform.OS === "android" && nativeWeatherIcon ? nativeWeatherIcon.tintColor : nativeWeatherIcon?.tintColor ?? getConditionColor(current.condition, theme, currentIsNight) }]}
                resizeMode="contain"
              />
            </View>
            <View style={[styles.heroCopy, expandedText && ambientVisual.heroCopyExpanded]}>
              <Text style={[[styles.heroTemp, { color: theme.text }], ios && ambientVisual.heroTemp]} numberOfLines={1} adjustsFontSizeToFit>{temperatureText(current.tempC, current.tempAvailable)}</Text>
              <Text style={[[styles.heroCondition, { color: theme.muted }], (Platform.OS === "ios" || Platform.OS === "android") && ambientVisual.heroCondition]} numberOfLines={ios || android ? undefined : 1}>
                {getConditionLabel(current.condition)} · 체감 {temperatureText(current.feelsLikeC, current.feelsLikeAvailable)}
              </Text>
            </View>
            {uvIndex ? <UvSummaryBadge item={uvIndex} theme={theme} /> : null}
          </View>
          {ios ? <Text style={{ color: theme.muted }}>{snapshotReliable(weather, currentTimeMs) ? "관측" : "최근 자료 · 최신 확인 필요"} · {forecastTime(Date.parse(weather.observedAt), weather)}</Text> : null}
          {ios || android ? (
            <AdaptiveFactGrid
              testID="weather-facts"
              estimatedWidth={Math.max(0, Math.min(layout.width, layout.contentMaxWidth) - 2 * layout.screenHorizontalPadding - (android ? 2 * layout.weatherPanelPadding : 0))}
              minimum={{ base: 18, text: 76 }}
            >{renderFacts}</AdaptiveFactGrid>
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
            <View style={styles.indexGrid}>
              {airQualityIndices.map((item) => (
                <LifestyleIndexCard key={item.id} item={item} theme={theme} />
              ))}
            </View>
          </ForecastPanel>
        ) : null}

        <ForecastPanel
          title="시간별 예보"
          meta={rainyHour ? `${ios ? rainyHour.time.slice(5, 10).replace("-", "/") + " " : ""}${formatTimeLabel(rainyHour.time)} ${android && !androidHourlyRainAvailable(rainyHour) ? "강수 예상" : `강수 ${rainyHour.rainProbabilityPct}%`}` : hourly.length ? hourly.slice(0, 12).some(h => (android ? !androidHourlyRainAvailable(h) : h.available?.rainProbability === false) || h.available?.precipitation === false) ? "표시 구간 일부 예보 미확인" : "표시 구간 강수 신호 낮음" : "시간별 예보 없음"}
          theme={theme}
        >
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hourlyList}>
            {hourly.slice(0, 12).map((item) => {
              const isNight = isNightAtForecastTime(item.time, daylightContext, weather.observedAt);
              return <HourlyCard key={item.time} item={item} current={Date.parse(item.time) <= currentTimeMs && currentTimeMs < Date.parse(item.time) + 3600000} isNight={isNight} temperatureUnit={temperatureUnit} theme={theme} />;
            })}
          </ScrollView>
        </ForecastPanel>

        <ForecastPanel
          title="주간 예보"
          meta={weeklyPeak ? `${formatDateLabel(weeklyPeak.date)} 강수 ${weeklyPeak.rainProbabilityPct}%` : (ios || android) && displayedDaily.length ? "강수 확률 확인 중" : "일별 데이터 확인 중"}
          theme={theme}
        >
          <View style={styles.dailyList}>
            {displayedDaily.map((item) => (
              Platform.OS === "ios" ? <IosDailyForecastRow key={item.date} item={item} scale={temperatureScale} dateLabel={formatDateLabel(item.date)} temperatureUnit={temperatureUnit} theme={theme} /> : <DailyRow key={item.date} item={item} temperatureUnit={temperatureUnit} theme={theme} />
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
  tone: ToneColor;
};

const PENDING_VALUE_PLACEHOLDER = "—";

function WeatherFact({ icon, label, value, color, theme, inline }: { icon: number; label: string; value: string; color: string; theme: AppTheme; inline: boolean }) {
  return (
    <View style={[[styles.factCard, { backgroundColor: theme.cardMuted, borderColor: theme.border }], (Platform.OS === "ios" || Platform.OS === "android") && ambientVisual.factCard, (Platform.OS === "ios" || Platform.OS === "android") && styles.factCardAdaptive, inline && styles.factCardInline]}>
      <Image source={icon} style={[styles.factIcon, { tintColor: color }]} resizeMode="contain" />
      <Text style={[[styles.factLabel, { color }], (Platform.OS === "ios" || Platform.OS === "android") && ambientVisual.factLabel, inline && styles.factInlineLabel]}>{label}</Text>
      <Text style={[styles.factValue, { color: theme.text }, inline && styles.factInlineValue]}>{value}</Text>
    </View>
  );
}

function UvSummaryBadge({ item, theme }: { item: LifestyleIndexItem; theme: AppTheme }) {
  const { fontScale } = useWindowDimensions();
  const color = getTone(theme, item.tone);
  return (
    <View
      style={[styles.uvBadge, { backgroundColor: theme.cardMuted, borderColor: theme.border }, Platform.OS === "ios" && fontScale > 1.3 && ambientVisual.uvBadgeExpanded]}
      accessibilityLabel={`자외선 지수 ${item.value}, ${item.grade}`}
    >
      <View style={styles.uvBadgeLabelRow}>
        <Image source={item.icon} style={[styles.uvBadgeIcon, { tintColor: color }]} resizeMode="contain" />
        <Text style={[styles.uvBadgeLabel, { color: theme.subtle }]}>자외선</Text>
      </View>
      <Text style={[styles.uvBadgeValue, { color: theme.text }]}>{item.value}</Text>
      <Text style={[styles.uvBadgeGrade, { color }]} numberOfLines={1}>{item.grade}</Text>
    </View>
  );
}

function LifestyleIndexCard({ item, theme }: { item: LifestyleIndexItem; theme: AppTheme }) {
  const color = getTone(theme, item.tone);
  return (
    <View style={[[styles.indexCard, { backgroundColor: theme.cardMuted, borderColor: theme.border }], (Platform.OS === "ios" || Platform.OS === "android") && ambientVisual.indexCard]}>
      <View style={styles.indexTopRow}>
        <Image source={item.icon} style={[styles.indexIcon, { tintColor: color }]} resizeMode="contain" />
        <Text style={[styles.indexGrade, { color }]} numberOfLines={1}>{item.grade}</Text>
      </View>
      <Text style={[styles.indexLabel, { color: theme.subtle }]} numberOfLines={1}>{item.label}</Text>
      <Text style={[styles.indexValue, { color: theme.text }]} numberOfLines={1}>{item.value}</Text>
      <Text style={[styles.indexDescription, { color: theme.muted }]} numberOfLines={2}>{item.description}</Text>
    </View>
  );
}

function ForecastPanel({ title, meta, theme, children }: { title: string; meta: string; theme: AppTheme; children: React.ReactNode }) {
  const layout = useResponsiveLayout();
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
      ], (Platform.OS === "ios" || Platform.OS === "android") && ambientVisual.panel, Platform.OS === "android" && { elevation: 0 }]}
    >
      <View style={[styles.panelHeader, (Platform.OS === "ios" || Platform.OS === "android") && ambientVisual.panelHeader]}>
        <Text style={[[styles.panelTitle, { color: theme.text }], (Platform.OS === "ios" || Platform.OS === "android") && ambientVisual.panelTitle]}>{title}</Text>
        <Text style={[[styles.panelMeta, { color: theme.subtle }], (Platform.OS === "ios" || Platform.OS === "android") && ambientVisual.panelMeta]}>{meta}</Text>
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

function getAirQualityIndices(
  current: P0ScreenProps["state"]["destinationCare"]["originWeather"]["current"],
  platform: typeof Platform.OS,
): LifestyleIndexItem[] {
  if (platform !== "ios") {
    return [
      {
        id: "pm10",
        icon: screenIcons.wind,
        label: "미세먼지",
        value: typeof current.pm10 === "number" ? `${Math.round(current.pm10)}µg/m³` : PENDING_VALUE_PLACEHOLDER,
        ...getPm10Grade(current.pm10),
      },
      {
        id: "pm25",
        icon: screenIcons.drop,
        label: "초미세먼지",
        value: typeof current.pm25 === "number" ? `${Math.round(current.pm25)}µg/m³` : PENDING_VALUE_PLACEHOLDER,
        ...getPm25Grade(current.pm25),
      },
    ];
  }
  return [];
}

function getLifestyleIndexMeta(items: LifestyleIndexItem[]): string {
  const risky = items.find((item) => item.tone === "warm" || item.tone === "gold");
  return risky ? `${risky.label} ${risky.grade}` : "외출 부담 낮음";
}

function getUvIndexGrade(value?: number): Pick<LifestyleIndexItem, "grade" | "description" | "tone"> {
  if (typeof value !== "number") return { grade: "대기", description: "관측값 확인 중", tone: "sky" };
  if (value >= 8) return { grade: "매우 높음", description: "모자와 선크림 필요", tone: "warm" };
  if (value >= 6) return { grade: "높음", description: "햇빛 차단 준비", tone: "gold" };
  if (value >= 3) return { grade: "보통", description: "긴 외출은 차단 권장", tone: "sky" };
  return { grade: "낮음", description: "외출 부담 낮음", tone: "clear" };
}

function getPm10Grade(value?: number): Pick<LifestyleIndexItem, "grade" | "description" | "tone"> {
  if (typeof value !== "number") return { grade: "대기", description: "관측값 확인 중", tone: "sky" };
  if (value > 150) return { grade: "매우 나쁨", description: "마스크 권장", tone: "warm" };
  if (value > 80) return { grade: "나쁨", description: "민감하면 마스크", tone: "gold" };
  if (value > 30) return { grade: "보통", description: "장시간 외출만 주의", tone: "sky" };
  return { grade: "좋음", description: "외출 부담 낮음", tone: "clear" };
}

function getPm25Grade(value?: number): Pick<LifestyleIndexItem, "grade" | "description" | "tone"> {
  if (typeof value !== "number") return { grade: "대기", description: "관측값 확인 중", tone: "sky" };
  if (value > 75) return { grade: "매우 나쁨", description: "마스크 권장", tone: "warm" };
  if (value > 35) return { grade: "나쁨", description: "민감하면 마스크", tone: "gold" };
  if (value > 15) return { grade: "보통", description: "장시간 외출만 주의", tone: "sky" };
  return { grade: "좋음", description: "외출 부담 낮음", tone: "clear" };
}

function getTone(theme: AppTheme, tone: ToneColor): string {
  if (tone === "gold") return theme.gold;
  if (tone === "sky") return theme.sky;
  if (tone === "warm") return theme.warm;
  return theme.clear;
}

function androidHourlyRainAvailable(item: HourlyWeather) {
  return item.available?.rainProbability !== false && Number.isFinite(item.rainProbabilityPct) &&
    item.rainProbabilityPct >= 0 && item.rainProbabilityPct <= 100;
}

function HourlyCard({ item, current, isNight, temperatureUnit, theme }: { item: HourlyWeather; current: boolean; isNight: boolean; temperatureUnit: P0ScreenProps["temperatureUnit"]; theme: AppTheme }) {
  const color = getConditionColor(item.condition, theme, isNight);
  const icon = Platform.OS === "ios" || Platform.OS === "android" ? ambientWeatherIcon(item.condition, isNight, theme) : undefined;
  const layout = useResponsiveLayout();
  const { fontScale } = useWindowDimensions();
  const naturalWidth = layout.isShort ? 64 : layout.isRegular ? 74 : 70;
  return (
    <View
      style={[[
        styles.hourlyCard,
        {
          width: Platform.OS === "ios" ? Math.max(naturalWidth, 12 + Math.ceil(52 * fontScale)) : naturalWidth,
          minHeight: layout.isShort ? 102 : layout.isRegular ? 118 : 112,
          backgroundColor: theme.cardMuted,
          borderColor: theme.border,
        },
      ], (Platform.OS === "ios" || Platform.OS === "android") && ambientVisual.hourlyCard, Platform.OS === "ios" && current && { borderWidth: 1, borderRadius: 12, borderColor: theme.border, backgroundColor: theme.cardMuted }]}
    >
      {Platform.OS === "ios" && current ? <View accessible={false} style={{ position: "absolute", bottom: 3, alignSelf: "center", width: 16, height: 2, borderRadius: 1, backgroundColor: theme.muted }} /> : null}
      <Text style={[[styles.hourlyTime, { color: theme.subtle }], (Platform.OS === "ios" || Platform.OS === "android") && ambientVisual.hourlyTime]}>{formatTimeLabel(item.time)}</Text>
      <Image source={icon?.source ?? getConditionIcon(item.condition, isNight)} style={[styles.hourlyIcon, { tintColor: Platform.OS === "android" && icon ? icon.tintColor : icon?.tintColor ?? color }]} resizeMode="contain" />
      <Text style={[styles.hourlyTemp, { color: theme.text }]}>{(Platform.OS === "ios" || Platform.OS === "android") && (item.available?.temp === false || !Number.isFinite(item.tempC)) ? "—" : formatTemperature(item.tempC, temperatureUnit)}</Text>
      <Text style={[[styles.hourlyRain, { color }], (Platform.OS === "ios" || Platform.OS === "android") && ambientVisual.hourlyRain]}>{(Platform.OS === "ios" && (item.available?.rainProbability === false || !Number.isFinite(item.rainProbabilityPct))) || (Platform.OS === "android" && !androidHourlyRainAvailable(item)) ? "—" : `${item.rainProbabilityPct}%`}</Text>
    </View>
  );
}

function DailyRow({ item, temperatureUnit, theme }: { item: DailyWeather; temperatureUnit: P0ScreenProps["temperatureUnit"]; theme: AppTheme }) {
  const color = getConditionColor(item.condition, theme);
  const icon = Platform.OS === "ios" || Platform.OS === "android" ? ambientWeatherIcon(item.condition, false, theme) : undefined;
  return (
    <View style={[styles.dailyRow, { borderColor: theme.border }]}>
      <View style={styles.dailyDay}>
        <Image source={icon?.source ?? getConditionIcon(item.condition)} style={[styles.dailyIcon, { tintColor: Platform.OS === "android" && icon ? icon.tintColor : icon?.tintColor ?? color }]} resizeMode="contain" />
        <Text style={[styles.dailyDate, { color: theme.text }]}>{formatDateLabel(item.date)}</Text>
      </View>
      <Text style={[[styles.dailyCondition, { color: theme.muted }], (Platform.OS === "ios" || Platform.OS === "android") && ambientVisual.dailyCondition]}>{getConditionLabel(item.condition)}</Text>
      <Text style={[styles.dailyTemp, { color: theme.text }]}>
        {Platform.OS === "android" && !dailyValueAvailable(item, "minTemp") ? "—" : formatTemperature(item.minTempC, temperatureUnit)} / {Platform.OS === "android" && !dailyValueAvailable(item, "maxTemp") ? "—" : formatTemperature(item.maxTempC, temperatureUnit)}
      </Text>
      <Text style={[styles.dailyRain, { color }]}>{Platform.OS === "android" && !dailyValueAvailable(item, "rainProbability") ? "—" : `${item.rainProbabilityPct}%`}</Text>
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
    marginTop: 1,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "800",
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
    width: 62,
    height: 62,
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
    width: 70,
    minHeight: 72,
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
    paddingHorizontal: spacing.xs,
    paddingVertical: 7,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  uvBadgeLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  uvBadgeIcon: {
    width: 13,
    height: 13,
  },
  uvBadgeLabel: {
    fontSize: 9,
    lineHeight: 12,
    fontWeight: "900",
  },
  uvBadgeValue: {
    fontSize: 19,
    lineHeight: 22,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  uvBadgeGrade: {
    maxWidth: "100%",
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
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
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
  },
  indexLabel: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
  },
  indexValue: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: "900",
  },
  indexDescription: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "800",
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
    width: 24,
    height: 24,
  },
  hourlyTemp: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: "900",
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

const screenIcons = Platform.OS === "ios" || Platform.OS === "android" ? { ...uiIconAssets, ...ambientScreenIconOverrides } : uiIconAssets;

// Approved Ambient reading hierarchy; responsive sizes still follow the platform.
const ambientVisual = StyleSheet.create({
  heroMainExpanded: { flexWrap: "wrap", alignItems: "flex-start" },
  heroCopyExpanded: { flexBasis: "100%", flexGrow: 0, flexShrink: 0 },
  uvBadgeExpanded: { width: "auto", minWidth: 110, paddingHorizontal: 12 },
  panelHeader: { flexWrap: "wrap", alignItems: "center", rowGap: 4 },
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
    "borderWidth": 0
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
    "borderRadius": 0,
    "paddingVertical": 8
  },
  "indexCard": {
    "backgroundColor": "transparent",
    "borderWidth": 0
  },
  "heroTemp": {
    "fontSize": 64,
    "lineHeight": 74,
    "fontWeight": "500"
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
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  },
  "panelTitle": {
    "fontSize": 19,
    "lineHeight": 26,
    "fontWeight": "600"
  },
  "panelMeta": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  },
  "dailyCondition": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  },
  "hourlyTime": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  },
  "hourlyRain": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  }
});
