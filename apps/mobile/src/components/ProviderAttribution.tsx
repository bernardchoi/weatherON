import React, { useContext } from "react";
import { Image, Linking, Platform, Pressable, Text, View, type LayoutChangeEvent } from "react-native";
import { LocalizationContext } from "../localization/LocalizationProvider";
import { useAppTheme } from "../theme/AppThemeContext";
import { isGoogleProvider } from "../utils/googleMapsContent";

const googleMarks = {
  light: require("../../assets/providers/google-maps-light.png"),
  dark: require("../../assets/providers/google-maps-dark.png"),
};
const appleMarks = {
  light: require("../../assets/providers/apple-weather-light.png"),
  dark: require("../../assets/providers/apple-weather-dark.png"),
};
const modificationNotice = {
  ko: "Apple 날씨 데이터를 가공한 추천입니다.",
  ja: "Appleの気象データを加工したおすすめです。",
  en: "Recommendations use modified Apple Weather data.",
};

export function GoogleMapsAttribution({ provider }: { provider?: string }) {
  const theme = useAppTheme();
  if (!isGoogleProvider(provider)) return null;
  return (
    <View style={{ alignSelf: "flex-start", padding: 6 }}>
      <Image accessible accessibilityLabel="Google Maps" resizeMode="contain"
        source={googleMarks[theme.name]} style={{ width: 98, height: 18 }} />
    </View>
  );
}

export function AppleWeatherAttribution({ source, modified = false, inline = false, compact = false }: { source?: string; modified?: boolean; inline?: boolean; compact?: boolean }) {
  const theme = useAppTheme();
  const { language } = useContext(LocalizationContext);
  if (source !== "weatherkit") return null;
  return (
    <View style={inline ? { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 6 } : { alignSelf: "flex-start" }}>
      <Pressable accessibilityRole="link" accessibilityLabel="Apple Weather"
        onPress={() => { void Linking.openURL("https://developer.apple.com/weatherkit/data-source-attribution/"); }}
        style={{ alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: 4 }}>
        <Image resizeMode="contain" source={appleMarks[theme.name]} style={compact ? { width: 77, height: 14 } : { width: 88, height: 16 }} />
      </Pressable>
      {modified && <Text style={{ color: theme.muted, fontSize: compact ? 11 : 12, flexShrink: 1 }}>
        {modificationNotice[language === "ko" || language === "ja" ? language : "en"]}
      </Text>}
    </View>
  );
}

// Inset the source links with the rest of the screen, after content, not in the fixed action bar.
export function WeatherAttributionFooter({ appleSource, appleModified, openMeteoTimezone, onLayout }: {
  appleSource?: string;
  appleModified?: boolean;
  openMeteoTimezone?: boolean;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const showApple = appleSource === "weatherkit";
  if (!showApple && !openMeteoTimezone) return null;
  const compact = Platform.OS === "ios";
  if (compact && showApple && openMeteoTimezone) {
    return <CombinedIosAttributionFooter modified={appleModified} onLayout={onLayout} />;
  }
  return (
    <View testID="weather-attribution-footer" onLayout={onLayout} style={{ marginTop: compact ? 4 : "auto" }}>
      {openMeteoTimezone ? <OpenMeteoTimezoneAttribution compact={compact} linkFontSize={compact ? 12 : 13} /> : null}
      {showApple ? <AppleWeatherAttribution source={appleSource} modified={appleModified} inline={compact} compact={compact} /> : null}
    </View>
  );
}

export function AppleWeatherFooter({ source, modified }: { source?: string; modified?: boolean }) {
  return <WeatherAttributionFooter appleSource={source} appleModified={modified} />;
}

const timezoneCredit = {
  ko: "현지 시각 계산에 필요한 시간대 보완 자료",
  en: "Supplemental time zone data for local times",
  ja: "現地時刻の計算に使うタイムゾーンの補完データ",
};

const shortTimezoneCredit = { ko: "시간대 보완 자료", en: "Time zone data", ja: "タイムゾーン補完データ" };

function CombinedIosAttributionFooter({ modified, onLayout }: {
  modified?: boolean;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const theme = useAppTheme();
  const { language } = useContext(LocalizationContext);
  const locale = language === "ko" || language === "ja" ? language : "en";
  return (
    <View testID="weather-attribution-footer" onLayout={onLayout} style={{ marginTop: 4 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8 }}>
        <OpenMeteoTimezoneAttribution compact linksOnly linkFontSize={12} />
        <AppleWeatherAttribution source="weatherkit" compact />
      </View>
      <Text style={{ color: theme.muted, fontSize: 11 }}>
        {shortTimezoneCredit[locale]}{" · Open-Meteo"}
        {modified ? ` · ${modificationNotice[locale]}` : ""}
      </Text>
    </View>
  );
}

function OpenMeteoTimezoneAttribution({ compact = false, linksOnly = false, linkFontSize = 13 }: {
  compact?: boolean;
  linksOnly?: boolean;
  linkFontSize?: number;
} = {}) {
  const theme = useAppTheme();
  const { language } = useContext(LocalizationContext);
  const label = (compact ? shortTimezoneCredit : timezoneCredit)[language === "ko" || language === "ja" ? language : "en"];
  const linkStyle = { color: theme.text, textDecorationLine: "underline" as const, fontSize: linkFontSize };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 8, ...(compact ? { maxWidth: "100%", flexShrink: 1 } : {}) }}>
      {!linksOnly ? <Text style={{ color: theme.muted, fontSize: 12 }}>{label}</Text> : null}
      <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL("https://open-meteo.com/"); }}
        style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={linkStyle}>Open-Meteo</Text>
      </Pressable>
      <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL("https://creativecommons.org/licenses/by/4.0/"); }}
        style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={linkStyle}>CC BY 4.0</Text>
      </Pressable>
    </View>
  );
}
