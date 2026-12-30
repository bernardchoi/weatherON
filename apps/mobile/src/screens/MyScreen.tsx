import { ProfileCharacterButton, ProfileCharacterPicker, useProfileCharacter } from "../components/ProfileCharacterPicker";
import { AmbientReveal } from "../components/AmbientReveal";
import { pageStyles } from "../theme/pageStyles";
import React from "react";
import { Image, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "../localization/react-native";
import { ambientUiIcons } from "../ambientAssets";
import { AmbientControlSurface } from "../components/AmbientControlSurface";
import { uiIconAssets } from "../assets";
import { AppListGroup, AppListRow } from "../components/AppListRow";
import { FeedbackPressable } from "../components/FeedbackPressable";
import type { P0ScreenProps } from "../navigation/types";
import type { AccountProvider } from "../providers/accountAuth";
import { useAppTheme } from "../theme/AppThemeContext";
import { useResponsiveLayout } from "../theme/responsiveLayout";
import { cardShadow, radius, spacing } from "../theme/tokens";
import { LocalizationContext } from "../localization/LocalizationProvider";
import { translateText } from "../localization/localization";
import type { AppLanguage } from "../localization/localePolicy";

type MenuTone = "clear" | "gold" | "sky" | "warm";

export function MyScreen({
  accountLinked,
  accountProfile,
  termsRequiredAccepted,
  locationReady,
  weatherLocationMode,
  permissionReady,
  permissionGateResult,
  smartCareEnabled,
  alertPreferences,
  temperatureUnit,
  distanceUnit,
  themeMode,
  onNavigate,
  onRequireAccount,
}: P0ScreenProps) {
  const theme = useAppTheme();
  const character = useProfileCharacter();
  const [characterPickerOpen, setCharacterPickerOpen] = React.useState(false);
  const ambient = Platform.OS === "ios" || Platform.OS === "android";
  const layout = useResponsiveLayout();
  const { fontScale } = useWindowDimensions();
  const { language } = React.use(LocalizationContext);
  const stackedProfile = fontScale > 1.2 || layout.width < (ambient ? 360 : 400);
  const compactProfile = ambient && !stackedProfile && layout.width < 380;
  const spaciousProfile = ambient && !stackedProfile && layout.height >= 830;
  const accountSize = compactProfile && fontScale <= 1 ? 128 : layout.height >= 900 ? 144 : 136;
  const profileTitleFontSize = fontScale > 1.5 || compactProfile ? 21 : 24;
  const isAccountReady = accountLinked && termsRequiredAccepted;
  const needsTerms = accountLinked && !termsRequiredAccepted;
  const profileTitle = isAccountReady ? "연결된 계정" : needsTerms ? "약관 동의 필요" : "게스트 모드";
  const profileBody = isAccountReady
    ? !accountProfile?.provider ? null : accountProfile.provider === "line" ? "LINE으로 연결했어요" : `${getProviderLabel(accountProfile?.provider)}로 연결했어요`
    : needsTerms ? "필수 약관 확인 필요" : "계정을 연결하면 저장할 수 있어요";
  const profileAction = isAccountReady ? "계정 관리" : needsTerms ? "약관 동의" : "계정 연결";
  const alertState = getAlertState(smartCareEnabled, permissionReady, permissionGateResult);
  const locationState = getLocationState(locationReady, weatherLocationMode);
  const permissionTone: MenuTone =
    locationState.tone === "warm" ? "warm" : locationState.tone === "clear" && alertState.tone === "clear" ? "clear" : "sky";
  const globalSettingsSummary = getGlobalSettingsSummary(temperatureUnit, distanceUnit, themeMode, ambient ? language : undefined);
  const recommendation = locationState.tone === "warm"
    ? { title: "날씨 위치 선택", body: "현재 위치를 허용하거나 수동 위치를 선택해요", action: "권한에서 설정", route: "M4" as const }
    : smartCareEnabled && !permissionReady
      ? { title: "알림 권한 켜기", body: "스마트 알림은 켜졌지만 기기 권한이 필요해요", action: "알림에서 설정", route: "M2" as const }
      : null;

  const openProfile = () => {
    if (!isAccountReady) {
      onRequireAccount("account-connect", "M1");
      return;
    }
    onNavigate("A4");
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
            gap: spaciousProfile ? 20 : layout.settingsContentGap,
            paddingHorizontal: layout.screenHorizontalPadding,
            paddingTop: layout.weatherTopPadding,
            ...(ambient ? { paddingBottom: 20 } : {}),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >

        <AmbientReveal order={0} testID="my-header" style={styles.header}>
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
            마이
          </Text>
        </AmbientReveal>

        {ambient ? <AmbientReveal order={1} testID="my-profile" style={[ambientVisual.account, stackedProfile && ambientVisual.accountStacked, compactProfile && { gap: 12 }]}>
          <ProfileCharacterButton id={character.id} size={accountSize} onPress={() => setCharacterPickerOpen(true)} />
          <View style={[ambientVisual.accountCopy, stackedProfile && ambientVisual.accountCopyStacked]}>
            <Text style={{ fontSize: profileTitleFontSize, lineHeight: profileTitleFontSize + 8, fontWeight: "700", color: theme.text, textAlign: stackedProfile ? "center" : "left" }}>{profileTitle}</Text>
            {profileBody ? <Text style={[pageStyles.caption, { color: theme.muted, textAlign: stackedProfile ? "center" : "left" }]}>{profileBody}</Text> : null}
            <FeedbackPressable
              accessibilityRole="button"
              accessibilityLabel={profileAction}
              onPress={openProfile}
              hapticFeedback={Platform.OS === "ios" ? "none" : "automatic"}
              style={[ambientVisual.accountAction, { backgroundColor: theme.cardStrong, borderColor: theme.border }]}
            >
              <Text style={[pageStyles.body, { color: theme.clear, fontWeight: "600", textAlign: "center" }]}>{profileAction}</Text>
            </FeedbackPressable>
          </View>
        </AmbientReveal> : <View
          style={[
            styles.profileCard,
            {
              minHeight: layout.myProfileMinHeight,
              gap: layout.isShort ? spacing.sm : spacing.md,
              padding: layout.settingsPanelPadding,
              backgroundColor: theme.card,
              borderColor: isAccountReady ? theme.success : theme.border,
              flexDirection: stackedProfile ? "column" : "row",
            },
            cardShadow(theme),
        pageStyles.card,
          ]}
        >
          <ProfileCharacterButton id={character.id} size={accountSize} onPress={() => setCharacterPickerOpen(true)} />
          <View style={[styles.profileCopy, stackedProfile && { flex: 0 }]}>
            <Text style={[styles.profileName, pageStyles.sectionTitle, { color: theme.text }]}>{profileTitle}</Text>
            {profileBody ? <Text style={[styles.profileEmail, pageStyles.caption, { color: theme.subtle }]}>{profileBody}</Text> : null}
            <FeedbackPressable accessibilityRole="button" accessibilityLabel={isAccountReady ? "계정 관리" : needsTerms ? "약관 동의 이어가기" : "계정 연결"} onPress={openProfile} style={[styles.profilePill, { minHeight: 48, paddingVertical: 10, backgroundColor: "transparent", borderColor: theme.border }]}>
              <Text style={[styles.profilePillText, pageStyles.caption, { color: theme.text, textAlign: "center" }]}>{profileAction}</Text>
            </FeedbackPressable>
          </View>
        </View>}

        {recommendation && !ambient ? (
          <FeedbackPressable
            accessibilityLabel={`${recommendation.title}, ${recommendation.action}`}
            accessibilityRole="button"
            onPress={() => onNavigate(recommendation.route)}
            style={[styles.recommendationCard, pageStyles.card, { minHeight: layout.myReadinessMinHeight, padding: layout.settingsPanelPadding, backgroundColor: theme.cardStrong, borderColor: theme.border }, cardShadow(theme)]}
          >
            <View style={styles.recommendationCopy}>
              <Text style={[styles.readinessTitle, pageStyles.sectionTitle, { color: theme.text }]}>{recommendation.title}</Text>
              <Text style={[styles.readinessMeta, pageStyles.compactCaption, { color: theme.subtle }]}>{recommendation.body}</Text>
            </View>
            <Text style={[styles.recommendationAction, { color: theme.sky }]}>{recommendation.action}</Text>
            <Chevron color={theme.subtle} />
          </FeedbackPressable>
        ) : null}

        {!ambient ? <Text style={[styles.groupLabel, { color: theme.subtle }]}>관리</Text> : null}
        <AmbientReveal order={2} testID="my-settings">
        <AmbientControlSurface style={{ padding: ambient ? 8 : 12, gap: 0 }}>
          {ambient && recommendation ? <FeedbackPressable accessibilityRole="button" accessibilityLabel={`${recommendation.title}, ${recommendation.action}`} onPress={() => onNavigate(recommendation.route)} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12, padding: 8, paddingHorizontal: 12, paddingBottom: 16 }}>
            {layout.width >= 260 && <Image source={recommendation.route === "M4" ? ambientUiIcons.location : ambientUiIcons.notifications} style={{ width: 28, height: 28, tintColor: theme.warm }} />}
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[pageStyles.body, { color: theme.text }]}>{recommendation.title}</Text>
              <Text style={[pageStyles.caption, { color: theme.muted }]}>{recommendation.body}</Text>
              <Text style={[pageStyles.caption, { color: theme.clear }]}>{recommendation.action}</Text>
            </View>
          </FeedbackPressable> : null}

        <AppListGroup>
          <AppListRow
            contained={ambient}
            ambientLayout="menu"
            icon={ambient ? ambientUiIcons.permissions : uiIconAssets.myPermissions}
            title="앱 권한 관리"
            subtitle={`위치 ${ambient ? translateText(locationState.status, language) : locationState.status} · 알림 ${ambient ? translateText(permissionReady ? "허용됨" : "확인 필요", language) : alertState.status}`}
            right={ambient ? <Chevron color={theme.subtle} /> : undefined}
            value={ambient ? undefined : permissionTone === "clear" ? "정상" : permissionTone === "warm" ? "확인" : "설정"}
            tone={permissionTone}
            onPress={() => onNavigate("M4")}
          />
          <AppListRow
            contained={ambient}
            ambientLayout="menu"
            icon={ambient ? ambientUiIcons.notifications : uiIconAssets.myAlerts}
            title="스마트 알림 설정"
            subtitle={ambient ? getAlertPreferenceSummary(smartCareEnabled, alertPreferences, language) : alertState.meta}
            right={ambient ? <Chevron color={theme.subtle} /> : undefined}
            value={ambient ? undefined : alertState.status}
            tone={alertState.tone}
            divider
            onPress={() => onNavigate("M2")}
          />
          <AppListRow
            contained={ambient}
            ambientLayout="menu"
            icon={ambient ? ambientUiIcons.settings : uiIconAssets.myDisplay}
            title="표시 설정"
            subtitle={globalSettingsSummary}
            right={ambient ? <Chevron color={theme.subtle} /> : undefined}
            value={ambient ? undefined : "관리"}
            tone="sky"
            divider
            onPress={() => onNavigate("M3")}
          />
        </AppListGroup>

        </AmbientControlSurface>
        </AmbientReveal>
        {!ambient ? <Text style={[styles.groupLabel, { color: theme.subtle }]}>정보</Text> : null}

        <View style={ambient && ambientVisual.policy}>
          <AppListGroup>
            <AppListRow
              ambientLayout="menu"
              icon={ambient ? ambientUiIcons.policyDocument : uiIconAssets.myPolicy}
              title="정책 및 법적 고지"
              subtitle="개인정보 · 약관 · 오픈소스"
              right={ambient ? <Chevron color={theme.subtle} /> : undefined}
              value={ambient ? undefined : "보기"}
              tone="sky"
              onPress={() => onNavigate("R1")}
            />
          </AppListGroup>
        </View>

        <Text style={[styles.appVersion, { color: theme.subtle }, ambient && ambientVisual.version]}>WeatherON v1.0.0</Text>

      </ScrollView>
      <ProfileCharacterPicker visible={characterPickerOpen} onClose={() => setCharacterPickerOpen(false)} state={character} />
    </View>
  );
}

function getAlertPreferenceSummary(enabled: boolean, preferences: P0ScreenProps["alertPreferences"], language: AppLanguage) {
  if (!enabled) return "알림 꺼짐";
  const active = [
    (preferences.rainDetail || preferences.weatherAlerts) && "날씨",
    (preferences.routine || preferences.bedtime) && "일상 준비",
    preferences.destination && "출발",
  ].filter((label): label is string => Boolean(label));
  return active.length ? active.map((label) => translateText(label, language)).join(" · ") : "선택한 알림 없음";
}

function getAlertState(
  smartCareEnabled: boolean,
  permissionReady: boolean,
  permissionGateResult: P0ScreenProps["permissionGateResult"],
): { summary: string; meta: string; status: string; tone: MenuTone } {
  const skippedPermission =
    permissionGateResult?.reason === "notification" &&
    permissionGateResult.outcome !== "allowed";
  if (!smartCareEnabled) {
    return {
      summary: "알림 일시 중지",
      meta: "스마트 알림 꺼짐 · 앱 안 판단 유지",
      status: "중지",
      tone: "sky",
    };
  }
  if (permissionReady) {
    return {
      summary: "알림 허용됨",
      meta: "권한 정상 · 스마트 알림 관리",
      status: "허용됨",
      tone: "clear",
    };
  }
  return {
    summary: skippedPermission ? "알림 나중에 설정" : "알림 권한 필요",
    meta: skippedPermission ? "푸시는 대기 · 앱 안 판단 유지" : "권한 확인 필요 · 스마트 알림 관리",
    status: skippedPermission ? "대기" : "설정",
    tone: "sky",
  };
}

function getLocationState(
  locationReady: boolean,
  weatherLocationMode: P0ScreenProps["weatherLocationMode"],
): { summary: string; meta: string; status: string; tone: MenuTone } {
  if (locationReady && weatherLocationMode === "auto") {
    return { summary: "위치 허용됨", meta: "현재 위치 기준 날씨 사용", status: "허용됨", tone: "clear" };
  }
  if (weatherLocationMode === "manual") {
    return { summary: "수동 위치", meta: "직접 선택한 위치 기준", status: "수동", tone: "sky" };
  }
  return { summary: "확인 필요", meta: "현재 위치 또는 수동 위치 설정", status: "확인", tone: "warm" };
}

function getGlobalSettingsSummary(
  temperatureUnit: P0ScreenProps["temperatureUnit"],
  distanceUnit: P0ScreenProps["distanceUnit"],
  themeMode: P0ScreenProps["themeMode"],
  language?: AppLanguage,
) {
  const temperatureLabel = temperatureUnit === "celsius" ? "°C" : "°F";
  const distanceLabel = distanceUnit === "meter" ? "m" : "mi";
  const themeLabel = getThemeModeLabel(themeMode);
  return `${temperatureLabel} · ${distanceLabel} · ${language ? translateText(themeLabel, language) : themeLabel}`;
}

function getThemeModeLabel(mode: P0ScreenProps["themeMode"]) {
  if (mode === "light") return "라이트";
  if (mode === "dark") return "다크";
  return "시스템";
}

function getProviderLabel(provider?: AccountProvider) {
  if (provider === "kakao") return "카카오";
  if (provider === "naver") return "네이버";
  if (provider === "line") return "LINE";
  if (provider === "google") return "Google";
  if (provider === "apple") return "Apple";
  return "계정";
}

function Chevron({ color }: { color: string }) {
  return (
    <View style={styles.chevron} accessibilityElementsHidden>
      <View style={[styles.chevronTop, { backgroundColor: color }]} />
      <View style={[styles.chevronBottom, { backgroundColor: color }]} />
    </View>
  );
}

const ambientVisual = StyleSheet.create({
  account: { flexDirection: "row", alignItems: "center", gap: 18, paddingVertical: 8 },
  accountStacked: { flexDirection: "column", gap: 10 },
  accountCopy: { flex: 1, minWidth: 0, gap: 4, alignItems: "flex-start" },
  accountCopyStacked: { flex: 0, alignSelf: "stretch", alignItems: "center" },
  accountAction: {
    marginTop: 6, minHeight: 48, maxWidth: "100%",
    justifyContent: "center", alignItems: "center",
    paddingHorizontal: 18, paddingVertical: 8,
    borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth,
  },
  policy: { paddingHorizontal: 20 },
  version: { fontSize: 14, lineHeight: 20, fontWeight: "400", marginTop: "auto" },
});

const styles = StyleSheet.create({
  shell: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingBottom: spacing.xl,
    alignSelf: "center",
  },
  atmosphere: {
    position: "absolute",
    left: -32,
    right: -32,
    top: 180,
    height: 480,
    opacity: 0.34,
    borderRadius: 78,
  },
  header: {
    minHeight: 44,
    justifyContent: "center",
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "900",
    letterSpacing: 0,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
  },
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  profilePill: {
    minHeight: 28,
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  profilePillText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  groupLabel: {
    marginBottom: -6,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  profileCopy: {
    flex: 1,
    alignSelf: "stretch",
    gap: 4,
  },
  profileName: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "900",
  },
  profileEmail: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "700",
  },
  recommendationCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  recommendationCopy: {
    flex: 1,
    gap: 4,
  },
  readinessTitle: {
    fontSize: 18,
    lineHeight: 23,
    fontWeight: "900",
  },
  readinessMeta: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
  },
  recommendationAction: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  appVersion: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
    textAlign: "center",
  },
  chevron: {
    width: 14,
    height: 18,
  },
  chevronTop: {
    position: "absolute",
    right: 2,
    top: 5,
    width: 8,
    height: 1.6,
    borderRadius: 2,
    transform: [{ rotate: "45deg" }],
  },
  chevronBottom: {
    position: "absolute",
    right: 2,
    top: 10,
    width: 8,
    height: 1.6,
    borderRadius: 2,
    transform: [{ rotate: "-45deg" }],
  },
});
