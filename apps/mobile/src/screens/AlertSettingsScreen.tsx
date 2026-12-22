import { LocalizationContext } from "../localization/LocalizationProvider";
import { translateText } from "../localization/localization";
import { getAlertGroupState } from "../state/alertPreferenceGroups";
import { ambientUiIcons } from "../ambientAssets";
import { pageStyles } from "../theme/pageStyles";
import React from "react";
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "../localization/react-native";
import { BackButton } from "../components/BackButton";
import { isNotificationQaBuild } from "../config/buildVariant";
import type { P0RouteId } from "../navigation/routes";
import type { P0ScreenProps } from "../navigation/types";
import { useAppTheme } from "../theme/AppThemeContext";
import { useResponsiveLayout } from "../theme/responsiveLayout";
import { cardShadow, getToneColor, radius, semanticColor, spacing, type AppTheme } from "../theme/tokens";

type AlertTone = "clear" | "gold" | "sky" | "warm";
const testRouteTargets: Array<{ route: P0RouteId; label: string; tone: AlertTone }> = [
  { route: "H7", label: "내일 브리핑", tone: "warm" },
  { route: "H3", label: "알림함", tone: "sky" },
  { route: "H5", label: "강수", tone: "clear" },
  { route: "G2", label: "목적지", tone: "gold" },
];

export function AlertSettingsScreen({
  smartCareEnabled,
  permissionReady,
  permissionGateResult,
  savedDestinations,
  notificationHistory,
  alertPreferences,
  notificationDeliveryStatus,
  alertSettingsRouteState,
  onToggleSmartCare,
  onToggleAlertPreference,
  onToggleAlertPreferenceGroup,
  onSendTestNotification,
  onRequestPermissionGate,
  onReturnFromAlertSettings,
  onNavigate,
}: P0ScreenProps) {
  const theme = useAppTheme();
  const layout = useResponsiveLayout();
  const ios = Platform.OS === "ios";
  const focusMeta = getAlertFocusMeta(alertSettingsRouteState?.focus ?? "general", alertSettingsRouteState?.returnTo);
  const destinationReady = savedDestinations.length > 0;
  const deliveryReady = smartCareEnabled && permissionReady;
  const notificationResult = getNotificationPermissionResult(permissionGateResult);
  const latestTestNotification = notificationHistory.find((item) => item.notificationId === "local-test");
  const testNotificationReceived = notificationHistory.some((item) => item.notificationId === "local-test" && item.action === "received");
  const testNotificationOpened = notificationHistory.some((item) => item.notificationId === "local-test" && item.action === "open");
  const testNotificationVerified = testNotificationReceived || testNotificationOpened;
  const alertReadiness = getAlertReadinessCopy(
    smartCareEnabled,
    permissionReady,
    notificationResult === "skipped",
    testNotificationVerified,
    testNotificationOpened,
    isNotificationQaBuild,
  );
  const deliveryStatus = getNotificationDeliveryCopy(notificationDeliveryStatus, smartCareEnabled, permissionReady);
  const deliveryStatusLabel = deliveryReady ? (testNotificationOpened ? "탭 확인" : testNotificationReceived ? "수신 확인" : "수신 확인 전") : "푸시 대기";
  const testNotificationBody = getTestNotificationBody(permissionReady, notificationDeliveryStatus, testNotificationReceived, testNotificationOpened);
  const testNotificationActionLabel = permissionReady ? (latestTestNotification ? "테스트 다시 보내기" : "테스트 알림 보내기") : "권한 켜기";
  const notificationDenied = permissionGateResult?.denied && (ios
    ? !permissionReady && permissionGateResult.reason !== "location"
    : permissionGateResult.returnTo === "M2" && permissionGateResult.reason === "notification");
  const openNotificationPermission = () => {
    if (notificationDenied && Platform.OS !== "web") {
      void Linking.openSettings();
      return;
    }
    onRequestPermissionGate("notification", "M2", "general");
  };

  const goBack = () => {
    if (alertSettingsRouteState) onReturnFromAlertSettings();
    else onNavigate("M1");
  };

  return (
    <View style={[styles.shell, { backgroundColor: Platform.OS === "web" ? theme.background : "transparent" }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            width: "100%",
            maxWidth: layout.contentMaxWidth,
            gap: layout.settingsContentGap,
            paddingHorizontal: layout.screenHorizontalPadding,
            paddingTop: layout.weatherTopPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >

        <View style={[styles.header, { minHeight: layout.settingsHeaderMinHeight }, pageStyles.header]}>
          <BackButton onPress={goBack} />
          <View style={styles.headerCopy}>
            <Text
              style={[[
                styles.title,
                {
                  color: theme.text,
                  fontSize: layout.screenTitleFontSize,
                  lineHeight: layout.screenTitleLineHeight,
                },
                pageStyles.title,
              ], Platform.OS === "ios" && ambientVisual.title]}
              numberOfLines={Platform.OS === "web" ? 1 : undefined}
            >
              스마트 알림 설정
            </Text>
            <Text style={[styles.subtitle, pageStyles.compactCaption, { color: theme.subtle }]} numberOfLines={Platform.OS === "web" ? 1 : undefined}>필요한 순간만 알아서 챙겨드려요</Text>
          </View>
        </View>

        {alertSettingsRouteState ? (
          <View style={[styles.contextStrip, { backgroundColor: theme.cardStrong, borderColor: theme.border }, cardShadow(theme), pageStyles.card]}>
            <View style={styles.contextCopy}>
              <Text style={[styles.contextKicker, { color: getToneColor(theme, focusMeta.tone) }]}>{focusMeta.caption}</Text>
              <Text style={[styles.contextTitle, { color: theme.text }]}>{focusMeta.title}</Text>
            </View>
            <View style={[styles.statusPill, { backgroundColor: `${getToneColor(theme, focusMeta.tone)}22` }]}>
              <Text style={[styles.statusPillText, { color: getToneColor(theme, focusMeta.tone) }]}>{withDirectionParticle(focusMeta.returnLabel)}</Text>
            </View>
          </View>
        ) : null}


        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: theme.cardStrong,
              borderColor: smartCareEnabled ? semanticColor(theme, "accentBorder") : theme.border,
            },
            cardShadow(theme),
            pageStyles.card,
          ]}
        >
          <Pressable
            accessibilityLabel={smartCareEnabled ? "스마트 알림 끄기" : "스마트 알림 켜기"}
            accessibilityRole="switch"
            accessibilityState={{ checked: smartCareEnabled }}
            onPress={onToggleSmartCare}
            style={[styles.heroToggleRow, { padding: layout.settingsPanelPadding }]}
          >
            <View style={[[styles.heroIcon, { borderColor: `${theme.gold}55`, backgroundColor: theme.cardMuted }], Platform.OS === "ios" && ambientVisual.heroIcon]}>
              <BellGlyph color={theme.gold} />
            </View>
            <View style={styles.heroCopy}>
              <Text style={[styles.heroKicker, { color: theme.gold }]}>내 일상에 맞춰</Text>
              <Text style={[[styles.heroTitle, { color: theme.text }], Platform.OS === "ios" && ambientVisual.heroTitle]} numberOfLines={Platform.OS === "web" ? 1 : undefined}>{ios && !permissionReady ? "스마트 알림" : alertReadiness.title}</Text>
              <Text style={[[styles.heroBody, pageStyles.compactCaption, { color: theme.muted }], Platform.OS === "ios" && ambientVisual.heroBody]} numberOfLines={Platform.OS === "web" ? 1 : undefined}>{ios && !permissionReady ? "알림을 받을 수 없어요" : alertReadiness.body}</Text>
            </View>
            <View style={[styles.switchTrack, { backgroundColor: smartCareEnabled ? theme.gold : theme.cardMuted }]}>
              <View style={[styles.switchKnob, { backgroundColor: smartCareEnabled ? theme.onAccent : theme.text }, smartCareEnabled ? styles.switchKnobOn : null]} />
            </View>
          </Pressable>
          {(!ios || permissionReady) ? <View style={[styles.heroStatus, { borderTopColor: theme.border }]}>
            <DeliveryLine label="권한" value={permissionReady ? "알림 받을 준비 완료" : "권한 켜기 필요"} tone={permissionReady ? "clear" : "warm"} theme={theme} />
            <DeliveryLine label="예약" value={`${deliveryStatus.statusLabel} · ${deliveryStatus.countLabel}`} tone={notificationDeliveryStatus.status === "scheduled" && notificationDeliveryStatus.scheduledCount > 0 ? "clear" : "gold"} theme={theme} />
          </View> : <Pressable accessibilityRole="button" onPress={openNotificationPermission}
            style={[styles.permissionNoticeButton, { minHeight: 44, backgroundColor: theme.cardMuted }]}>
            <Text style={[styles.permissionNoticeButtonText, { color: theme.clear }]}>{notificationDenied ? "기기 설정 열기" : "알림 권한 허용"}</Text>
          </Pressable>}
        </View>

        {permissionGateResult?.returnTo === "M2" ? (
          <View style={[styles.resultStrip, { backgroundColor: theme.cardStrong, borderColor: theme.clear }, cardShadow(theme), pageStyles.card]}>
            <Text style={[styles.resultTitle, { color: theme.text }]}>{permissionGateResult.message}</Text>
          </View>
        ) : null}

        <View style={[[styles.settingsCard, { backgroundColor: theme.cardStrong, borderColor: theme.border }, cardShadow(theme), pageStyles.card], Platform.OS === "ios" && ambientVisual.settingsCard]}>
          <Text style={[[styles.groupLabel, { color: theme.subtle }], Platform.OS === "ios" && ambientVisual.groupLabel]}>어떤 순간을 챙길까요?</Text>
          {!ios && !permissionReady ? (
            <View style={[styles.permissionNotice, { backgroundColor: `${theme.warm}16`, borderColor: `${theme.warm}55` }]}>
              <View style={styles.permissionNoticeCopy}>
                <Text style={[styles.permissionNoticeTitle, { color: theme.text }]}>기기 알림 권한이 필요해요</Text>
                <Text style={[styles.permissionNoticeBody, { color: theme.subtle }]}>기기 설정에서 알림을 허용해 주세요</Text>
              </View>
              <Pressable accessibilityLabel={notificationDenied ? "기기 알림 설정 열기" : "알림 권한 허용"} accessibilityRole="button" onPress={openNotificationPermission} style={[styles.permissionNoticeButton, { backgroundColor: `${theme.warm}22` }]}>
                <Text style={[styles.permissionNoticeButtonText, { color: theme.warm }]}>{notificationDenied ? "기기 설정 열기" : "알림 허용"}</Text>
              </Pressable>
            </View>
          ) : null}
          <View style={styles.advancedPanel}>
            {ios ? <>
              <AdvancedToggleRow title="강수 예보 알림" body="비 소식을 알려드려요"
                enabled={alertPreferences.rainDetail} disabled={!deliveryReady}
                onToggle={() => onToggleAlertPreference("rainDetail")} theme={theme} />
              <AdvancedToggleRow title="위험 날씨 알림" body="위험한 날씨를 알려드려요"
                enabled={alertPreferences.weatherAlerts} disabled={!deliveryReady}
                onToggle={() => onToggleAlertPreference("weatherAlerts")} theme={theme} />
            </> : <AdvancedToggleRow title="날씨 알림" body="비와 위험한 날씨를 알려드려요"
              enabled={getAlertGroupState(alertPreferences, "weather")} disabled={!deliveryReady}
              onToggle={() => onToggleAlertPreferenceGroup("weather")} theme={theme} />}
            <AdvancedToggleRow title="하루 준비" body="아침과 자기 전에 날씨를 챙겨요"
              enabled={getAlertGroupState(alertPreferences, "daily")} disabled={!deliveryReady}
              onToggle={() => onToggleAlertPreferenceGroup("daily")} theme={theme} />
            <AdvancedToggleRow title="출발 알림" body={destinationReady ? "목적지에 맞춰 출발을 챙겨요" : "목적지를 추가하면 알려드려요"}
              enabled={getAlertGroupState(alertPreferences, "departure")} disabled={!deliveryReady}
              onToggle={() => onToggleAlertPreferenceGroup("departure")} theme={theme} />
            {!destinationReady ? <Pressable accessibilityRole="button" onPress={() => onNavigate("P1")} style={styles.deliveryAction}>
              <Text style={[styles.deliveryActionText, { color: theme.gold }]}>목적지 추가</Text>
            </Pressable> : null}
            <Text style={[styles.advancedLineBody, { color: theme.subtle, paddingVertical: 12 }]}>
              {alertPreferences.quietHours ? "밤 10시~아침 7시는 쉬고, 중요한 알림을 우선해요" : "기존 설정대로 방해 줄이기를 끈 상태예요"}
            </Text>
            {!alertPreferences.quietHours ? <Pressable accessibilityRole="button" onPress={() => onToggleAlertPreference("quietHours")} style={styles.deliveryAction}>
              <Text style={[styles.deliveryActionText, { color: theme.gold }]}>방해 줄이기 적용</Text>
            </Pressable> : null}
            {isNotificationQaBuild ? <NotificationQaPanel enabled={permissionReady} testBody={testNotificationBody}
              testStatusLabel={deliveryStatusLabel} actionLabel={testNotificationActionLabel} onSend={onSendTestNotification}
              onRequestPermission={openNotificationPermission} theme={theme} /> : null}
          </View>
        </View>

        <View style={styles.bottomSpacer} />
      </ScrollView>
    </View>
  );
}

function NotificationQaPanel({
  enabled,
  testBody,
  testStatusLabel,
  actionLabel,
  onSend,
  onRequestPermission,
  theme,
}: {
  enabled: boolean;
  testBody: string;
  testStatusLabel: string;
  actionLabel: string;
  onSend: (route: P0RouteId) => void;
  onRequestPermission: () => void;
  theme: AppTheme;
}) {
  return (
    <View style={[styles.routeTestPanel, { backgroundColor: theme.cardStrong, borderColor: theme.border }, cardShadow(theme), pageStyles.card]}>
      <View style={styles.routeTestHeader}>
        <Text style={[styles.routeTestTitle, { color: theme.text }]}>개발용 알림 QA</Text>
        <Text style={[styles.routeTestMeta, { color: enabled ? theme.sky : theme.warm }]}>{enabled ? "발송 가능" : "권한 필요"}</Text>
      </View>
      <Text style={[styles.deliveryBody, { color: theme.subtle }]}>{`${testStatusLabel} · ${testBody}`}</Text>
      <Pressable accessibilityLabel={actionLabel} accessibilityRole="button" onPress={enabled ? () => onSend("M2") : onRequestPermission} style={[styles.deliveryAction, { backgroundColor: enabled ? `${theme.sky}22` : `${theme.warm}22` }]}>
        <Text style={[styles.deliveryActionText, { color: enabled ? theme.sky : theme.warm }]}>{actionLabel}</Text>
      </Pressable>
      <View style={styles.routeTestGrid}>
        {testRouteTargets.map((item) => {
          const color = getToneColor(theme, item.tone);
          return (
            <Pressable
              accessibilityLabel={`${item.label} 확인 알림 보내기`}
              accessibilityRole="button"
              key={item.route}
              onPress={enabled ? () => onSend(item.route) : onRequestPermission}
              style={[styles.routeTestButton, { backgroundColor: `${color}1f`, borderColor: `${color}55` }]}
            >
              <Text style={[styles.routeTestButtonText, { color }]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function DeliveryLine({ label, value, tone, theme }: { label: string; value: string; tone: AlertTone; theme: AppTheme }) {
  const color = getToneColor(theme, tone);
  return (
    <View style={styles.deliveryLine}>
      <Text style={[styles.deliveryLineLabel, { color: theme.subtle }]}>{label}</Text>
      <Text style={[styles.deliveryLineValue, { color: theme.text }]} numberOfLines={Platform.OS === "web" ? 1 : undefined}>{value}</Text>
      <View style={[styles.deliveryDot, { backgroundColor: color }]} />
    </View>
  );
}

function AlertSummaryRow({
  icon,
  onPress,
  title,
  body,
  status,
  tone,
  theme,
}: {
  icon: "rain" | "sun" | "route";
  onPress?: () => void;
  title: string;
  body: string;
  status: string;
  tone: AlertTone;
  theme: AppTheme;
}) {
  const color = getToneColor(theme, tone);
  const Container = onPress ? Pressable : View;
  return (
    <Container
      accessible
      accessibilityLabel={`${title}, ${status}, ${body}`}
      accessibilityRole={onPress ? "button" : undefined}
      onPress={onPress}
      style={[styles.alertSummaryRow, { borderBottomColor: theme.border }]}
    >
      <View style={[[styles.alertSummaryIcon, { backgroundColor: `${color}16` }], Platform.OS === "ios" && ambientVisual.alertSummaryIcon]}>
        <AlertIcon type={icon} color={color} />
      </View>
      <View style={styles.alertSummaryCopy}>
        <Text style={[[styles.alertSummaryTitle, { color: theme.text }], Platform.OS === "ios" && ambientVisual.alertSummaryTitle]}>{title}</Text>
        <Text style={[[styles.alertSummaryBody, { color: theme.subtle }], Platform.OS === "ios" && ambientVisual.alertSummaryBody]} numberOfLines={Platform.OS === "web" ? 1 : undefined}>{body}</Text>
      </View>
      <View style={[[styles.alertSummaryStatus, { backgroundColor: `${color}20` }], Platform.OS === "ios" && ambientVisual.alertSummaryStatus]}>
        <Text style={[styles.statusPillText, { color }]}>{status}</Text>
      </View>
    </Container>
  );
}

function AdvancedToggleRow({
  title,
  body,
  enabled,
  disabled,
  disabledReason,
  onToggle,
  theme,
}: {
  title: string;
  body: string;
  enabled: boolean | "mixed";
  disabled: boolean;
  disabledReason?: string;
  onToggle: () => void;
  theme: AppTheme;
}) {
  const { language } = React.use(LocalizationContext);
  const checked = enabled;
  const mixed = enabled === "mixed";
  return (
    <Pressable
      accessibilityLabel={[title, disabled ? disabledReason ?? "사용 불가" : mixed ? "일부 켜짐" : checked ? "켜짐" : "꺼짐"].map((part) => translateText(part, language)).join(", ")}
      accessibilityRole={mixed ? "checkbox" : "switch"}
      accessibilityHint={mixed ? "기존 선택을 유지하고 있어요. 누르면 모두 꺼져요" : undefined}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onToggle}
      style={[styles.advancedLine, { borderBottomColor: theme.border, opacity: disabled ? 0.5 : 1 }]}
    >
      <View style={styles.advancedCopy}>
        <Text style={[styles.advancedLineTitle, { color: theme.text }]}>{title}{mixed ? <Text style={{ fontSize: 13, color: theme.subtle }}> · 일부 켜짐</Text> : null}{disabledReason && Platform.OS !== "web" ? <Text style={{ fontSize: 12, fontWeight: "400", color: theme.muted }}>{` · ${disabledReason}`}</Text> : null}</Text>
        <Text style={[[styles.advancedLineBody, pageStyles.compactCaption, { color: theme.subtle }], Platform.OS === "ios" && ambientVisual.advancedLineBody]} numberOfLines={Platform.OS === "web" ? 1 : undefined}>{body}</Text>
      </View>
      <View style={[styles.smallSwitchTrack, { backgroundColor: checked ? theme.gold : theme.cardMuted }]}>
        <View style={[styles.smallSwitchKnob, { backgroundColor: checked ? theme.onAccent : theme.text }, mixed ? { alignSelf: "center" } : checked ? styles.smallSwitchKnobOn : null]} />
      </View>
    </Pressable>
  );
}

function AlertIcon({ type, color }: { type: "bell" | "rain" | "sun" | "route"; color: string }) {
  if (Platform.OS !== "web") return <Image source={type === "rain" ? ambientUiIcons.umbrella : type === "sun" ? ambientUiIcons.tabOutfit : type === "route" ? ambientUiIcons.tabDepart : ambientUiIcons.notifications} style={{ width: 28, height: 28, tintColor: color }} resizeMode="contain" accessibilityElementsHidden />;
  if (type === "rain") return <RainGlyph color={color} />;
  if (type === "sun") return <SunGlyph color={color} />;
  if (type === "route") return <RouteGlyph color={color} />;
  return <BellGlyph color={color} />;
}

function BellGlyph({ color }: { color: string }) {
  return (
    <View style={styles.iconFrame} accessibilityElementsHidden>
      <View style={[styles.bellCup, { borderColor: color }]} />
      <View style={[styles.bellBase, { backgroundColor: color }]} />
    </View>
  );
}

function RainGlyph({ color }: { color: string }) {
  return (
    <View style={styles.iconFrame} accessibilityElementsHidden>
      <View style={[styles.cloud, { borderColor: color }]} />
      <View style={[styles.rainDrop, styles.rainDropA, { backgroundColor: color }]} />
      <View style={[styles.rainDrop, styles.rainDropB, { backgroundColor: color }]} />
    </View>
  );
}

function SunGlyph({ color }: { color: string }) {
  return (
    <View style={styles.iconFrame} accessibilityElementsHidden>
      <View style={[styles.sunCore, { borderColor: color }]} />
      <View style={[styles.sunRay, styles.sunRayA, { backgroundColor: color }]} />
      <View style={[styles.sunRay, styles.sunRayB, { backgroundColor: color }]} />
      <View style={[styles.sunRay, styles.sunRayC, { backgroundColor: color }]} />
      <View style={[styles.sunRay, styles.sunRayD, { backgroundColor: color }]} />
    </View>
  );
}

function RouteGlyph({ color }: { color: string }) {
  return (
    <View style={styles.iconFrame} accessibilityElementsHidden>
      <View style={[styles.routeDot, styles.routeDotA, { borderColor: color }]} />
      <View style={[styles.routeLine, { borderColor: color }]} />
      <View style={[styles.routeDot, styles.routeDotB, { borderColor: color }]} />
    </View>
  );
}

function ChevronDown({ color, open }: { color: string; open: boolean }) {
  return (
    <View style={[styles.chevronDown, open ? styles.chevronDownOpen : null]} accessibilityElementsHidden>
      <View style={[styles.chevronDownLeft, { backgroundColor: color }]} />
      <View style={[styles.chevronDownRight, { backgroundColor: color }]} />
    </View>
  );
}

function getNotificationPermissionResult(permissionGateResult: P0ScreenProps["permissionGateResult"]) {
  if (permissionGateResult?.returnTo !== "M2" || permissionGateResult.reason !== "notification") return "none";
  return permissionGateResult.outcome === "allowed" ? "allowed" : "skipped";
}

function getNotificationDeliveryCopy(
  deliveryStatus: P0ScreenProps["notificationDeliveryStatus"],
  smartCareEnabled: boolean,
  permissionReady: boolean,
) {
  if (deliveryStatus.status === "cancelled") {
    return { statusLabel: "중지", countLabel: "예약 0건" };
  }
  if (!smartCareEnabled) {
    return deliveryStatus.status === "verification-failed"
      ? { statusLabel: "중지 확인 실패", countLabel: `남은 예약 ${deliveryStatus.scheduledCount}건` }
      : { statusLabel: "중지 확인 중", countLabel: "기기 예약 확인 중" };
  }
  if (!permissionReady || deliveryStatus.status === "permission-required") {
    return { statusLabel: "권한 대기", countLabel: "예약 0건" };
  }
  if (deliveryStatus.status === "scheduled") {
    if (deliveryStatus.scheduledCount === 0) return { statusLabel: "조건 대기", countLabel: "예약 0건" };
    return { statusLabel: "예약 완료", countLabel: `예약 ${deliveryStatus.scheduledCount}건` };
  }
  if (deliveryStatus.status === "verification-failed") {
    return { statusLabel: "확인 실패", countLabel: `예약 확인 ${deliveryStatus.scheduledCount}건` };
  }
  return { statusLabel: "기기 확인 필요", countLabel: "기기 확인 전" };
}

function getTestNotificationBody(permissionReady: boolean, deliveryStatus: P0ScreenProps["notificationDeliveryStatus"], received?: boolean, opened?: boolean) {
  if (!permissionReady) return "권한 켜고 수신 확인";
  if (opened) return "수신·탭 확인됨";
  if (received) return "수신 확인됨";
  if (deliveryStatus.status === "verification-failed") return "예약 확인 실패 · 기기 확인 필요";
  if (deliveryStatus.status === "scheduled" && deliveryStatus.scheduledCount > 0) return "발송 예약됨 · 잠시 뒤 도착";
  return "5초 뒤 확인 알림 발송";
}

function getAlertReadinessCopy(
  smartCareEnabled: boolean,
  permissionReady: boolean,
  skippedPermission: boolean,
  testNotificationVerified: boolean,
  testNotificationOpened: boolean,
  notificationQaEnabled: boolean,
) {
  if (!smartCareEnabled) {
    return {
      title: "알림이 잠시 쉬고 있어요",
      body: "다시 켜면 필요한 순간부터 챙겨드려요",
      resultBody: "스마트 알림을 켜면 필요한 날씨와 일정을 다시 알려드려요",
      gateTitle: "알림 쉬는 중",
      gateBody: "언제든 다시 켤 수 있어요",
    };
  }
  if (permissionReady) {
    if (!notificationQaEnabled) {
      return {
        title: "알림 준비 끝",
        body: "필요한 때만 가볍게 알려드려요",
        resultBody: "날씨와 일정에 맞춰 필요한 순간만 알려드려요",
        gateTitle: "알림 준비 완료",
        gateBody: "필요한 순간을 챙겨드려요",
      };
    }
    if (testNotificationVerified) {
      return {
        title: "알림이 잘 도착하고 있어요",
        body: testNotificationOpened ? "수신과 화면 이동까지 확인했어요" : "알림 수신을 확인했어요",
        resultBody: testNotificationOpened ? "알림 수신과 설정 화면 이동까지 확인했어요" : "알림이 정상적으로 도착했어요",
        gateTitle: "알림 준비 완료",
        gateBody: "정상적으로 도착하고 있어요",
      };
    }
    return {
      title: "알림 도착을 확인해볼까요?",
      body: "확인 알림으로 한 번 점검해요",
      resultBody: "권한은 준비됐어요. 확인 알림으로 실제 도착을 점검해요",
      gateTitle: "알림 준비 완료",
      gateBody: "확인 알림으로 점검해요",
    };
  }
  return {
    title: "스마트 알림 켜짐 · 권한 필요",
    body: skippedPermission ? "앱 설정은 유지되지만 푸시는 받을 수 없어요" : "기기 권한을 켜야 알림을 받을 수 있어요",
    resultBody: skippedPermission ? "푸시 없이도 홈과 출발 판단은 계속 이용할 수 있어요" : "권한을 켜면 설정 화면으로 돌아와요",
    gateTitle: skippedPermission ? "알림은 나중에" : "알림 권한이 필요해요",
    gateBody: skippedPermission ? "앱 기능은 계속 이용할 수 있어요" : "권한을 켜면 바로 시작해요",
  };
}

function getAlertFocusMeta(focus: NonNullable<P0ScreenProps["alertSettingsRouteState"]>["focus"], returnTo?: P0RouteId) {
  const returnLabel = getRouteLabel(returnTo);
  if (focus === "umbrella") return { title: "우산 알림 맞추기", caption: "우산 추천에서 왔어요", returnLabel, tone: "sky" as const, editBody: "우산이 필요한 순간을 놓치지 않게 챙겨드려요" };
  if (focus === "rain") return { title: "비 알림 맞추기", caption: "강수 화면에서 왔어요", returnLabel, tone: "clear" as const, editBody: "앱에서 확인한 강수 예보로 알림을 예약해요" };
  if (focus === "destination") return { title: "출발 알림 맞추기", caption: "목적지 케어에서 왔어요", returnLabel, tone: "gold" as const, editBody: "늦지 않도록 날씨와 이동 시간을 함께 챙겨드려요" };
  return { title: "알림 맞추기", caption: "홈 알림에서 왔어요", returnLabel, tone: "warm" as const, editBody: "원하는 알림만 편하게 골라보세요" };
}

function getRouteLabel(route?: P0RouteId) {
  if (route === "H4") return "우산";
  if (route === "H5") return "강수";
  if (route === "H7") return "내일 브리핑";
  if (route === "G2") return "목적지";
  if (route === "H3") return "알림";
  if (route === "M1") return "MY";
  if (route === "M3") return "표시";
  if (route === "M4") return "권한";
  return "홈";
}

function withDirectionParticle(label: string) {
  const lastChar = label.charCodeAt(label.length - 1);
  if (lastChar < 0xac00 || lastChar > 0xd7a3) return `${label}로`;
  return (lastChar - 0xac00) % 28 === 0 ? `${label}로` : `${label}으로`;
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
    alignSelf: "center",
  },
  atmosphere: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 250,
    height: 500,
    opacity: 0.34,
    borderRadius: 78,
  },
  header: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  headerCopy: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: "900",
    letterSpacing: 0,
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
  },
  contextStrip: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  contextCopy: {
    flex: 1,
    gap: 3,
  },
  contextKicker: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
  },
  contextTitle: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
  },
  heroCard: {
    borderRadius: radius.xl,
    borderWidth: 1,
    overflow: "hidden",
  },
  heroToggleRow: {
    minHeight: 92,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  heroStatus: {
    gap: 4,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  heroIcon: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    borderWidth: 1,
  },
  heroCopy: {
    flex: 1,
    minWidth: 170,
    gap: 4,
  },
  heroKicker: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "900",
  },
  heroTitle: {
    fontSize: 18,
    lineHeight: 23,
    fontWeight: "900",
  },
  heroBody: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "700",
  },
  switchTrack: {
    width: 50,
    height: 30,
    justifyContent: "center",
    padding: 3,
    borderRadius: radius.pill,
  },
  switchKnob: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
  },
  switchKnobOn: {
    alignSelf: "flex-end",
  },
  resultStrip: {
    gap: 4,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  editNotice: {
    gap: 4,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderLeftWidth: 3,
  },
  editNoticeTitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  editNoticeBody: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "700",
  },
  resultTitle: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
  },
  resultBody: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
  },
  deliveryBody: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
  },
  deliveryLine: {
    minHeight: 28,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  deliveryLineLabel: {
    width: 50,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "900",
  },
  deliveryLineValue: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "800",
  },
  deliveryDot: {
    width: 7,
    height: 7,
    borderRadius: radius.pill,
  },
  deliveryAction: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
  },
  deliveryActionText: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
  },
  routeTestPanel: {
    gap: spacing.sm,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  routeTestHeader: {
    minHeight: 24,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  routeTestTitle: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
  },
  routeTestMeta: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "900",
  },
  routeTestGrid: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  routeTestButton: {
    minHeight: 42,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  routeTestButtonText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
    textAlign: "center",
  },
  alertSummaryIcon: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
  },
  alertSummaryCopy: {
    flex: 1,
    gap: 2,
  },
  alertSummaryTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "900",
  },
  alertSummaryBody: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
  },
  groupLabel: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "900",
  },
  settingsCard: {
    borderRadius: radius.xl,
    borderWidth: 1,
    overflow: "hidden",
  },
  permissionNotice: {
    gap: spacing.sm,
    marginHorizontal: 12,
    marginBottom: 12,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  permissionNoticeCopy: { gap: 3 },
  permissionNoticeTitle: { fontSize: 14, lineHeight: 19, fontWeight: "900" },
  permissionNoticeBody: { fontSize: 12, lineHeight: 18, fontWeight: "600" },
  permissionNoticeButton: { minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.md },
  permissionNoticeButtonText: { fontSize: 13, lineHeight: 17, fontWeight: "900" },
  alertList: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  alertSummaryRow: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: 16,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  alertSummaryStatus: {
    minHeight: 24,
    justifyContent: "center",
    borderRadius: radius.pill,
    paddingHorizontal: 8,
  },
  statusPill: {
    minHeight: 28,
    justifyContent: "center",
    borderRadius: radius.pill,
    paddingHorizontal: 10,
  },
  statusPillText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "900",
  },
  advancedButton: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  advancedTitle: {
    flex: 1,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "900",
  },
  advancedCount: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "900",
  },
  advancedPanel: {
    paddingHorizontal: 16,
  },
  advancedLine: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  advancedCopy: {
    flex: 1,
    gap: 4,
  },
  advancedLineTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "900",
  },
  advancedLineBody: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
  },
  smallSwitchTrack: {
    width: 42,
    height: 26,
    justifyContent: "center",
    padding: 3,
    borderRadius: radius.pill,
  },
  smallSwitchKnob: {
    width: 20,
    height: 20,
    borderRadius: radius.pill,
  },
  smallSwitchKnobOn: {
    alignSelf: "flex-end",
  },
  historyLine: {
    gap: 4,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  fatigueCard: {
    gap: 6,
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderLeftWidth: 2,
  },
  fatigueKicker: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
  fatigueText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "800",
  },
  bottomSpacer: {
    height: 12,
  },
  iconFrame: {
    width: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  bellCup: {
    width: 13,
    height: 12,
    borderWidth: 1.7,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderBottomWidth: 0,
  },
  bellBase: {
    width: 12,
    height: 2,
    borderRadius: 2,
    marginTop: 1,
  },
  cloud: {
    width: 17,
    height: 11,
    borderWidth: 1.7,
    borderRadius: 9,
    borderBottomWidth: 1.2,
  },
  rainDrop: {
    position: "absolute",
    bottom: 0,
    width: 2,
    height: 5,
    borderRadius: 2,
  },
  rainDropA: {
    left: 6,
  },
  rainDropB: {
    right: 6,
  },
  sunCore: {
    width: 10,
    height: 10,
    borderWidth: 1.7,
    borderRadius: radius.pill,
  },
  sunRay: {
    position: "absolute",
    width: 2,
    height: 4,
    borderRadius: 2,
  },
  sunRayA: {
    top: 0,
  },
  sunRayB: {
    bottom: 0,
  },
  sunRayC: {
    left: 1,
    transform: [{ rotate: "90deg" }],
  },
  sunRayD: {
    right: 1,
    transform: [{ rotate: "90deg" }],
  },
  routeDot: {
    position: "absolute",
    width: 6,
    height: 6,
    borderWidth: 1.6,
    borderRadius: radius.pill,
  },
  routeDotA: {
    left: 2,
    top: 3,
  },
  routeDotB: {
    right: 2,
    bottom: 3,
  },
  routeLine: {
    width: 12,
    height: 12,
    borderLeftWidth: 1.6,
    borderBottomWidth: 1.6,
    borderRadius: 6,
    transform: [{ rotate: "-18deg" }],
  },
  chevronDown: {
    width: 18,
    height: 18,
    justifyContent: "center",
  },
  chevronDownOpen: {
    transform: [{ rotate: "90deg" }],
  },
  chevronDownLeft: {
    position: "absolute",
    right: 4,
    width: 8,
    height: 2,
    borderRadius: 2,
    transform: [{ rotate: "45deg" }, { translateY: -3 }],
  },
  chevronDownRight: {
    position: "absolute",
    right: 4,
    width: 8,
    height: 2,
    borderRadius: 2,
    transform: [{ rotate: "-45deg" }, { translateY: 3 }],
  },
});

// Approved Ambient reading hierarchy; Android retains its original styles.
const ambientVisual = StyleSheet.create({
  "settingsCard": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "paddingHorizontal": 0,
    "paddingVertical": 18,
    "gap": 16
  },
  "heroIcon": {
    "backgroundColor": "transparent",
    "borderWidth": 0
  },
  "alertSummaryIcon": {
    "backgroundColor": "transparent",
    "borderWidth": 0
  },
  "alertSummaryStatus": {
    "backgroundColor": "transparent",
    "borderWidth": 0
  },
  "alertSummaryTitle": {
    "fontSize": 16,
    "lineHeight": 23,
    "fontWeight": "500"
  },
  "alertSummaryBody": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  },
  "title": {
    "fontSize": 21,
    "lineHeight": 28,
    "fontWeight": "700"
  },
  "heroTitle": {
    "fontSize": 21,
    "lineHeight": 28,
    "fontWeight": "700"
  },
  "heroBody": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  },
  "advancedLineBody": {
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": "400"
  },
  "groupLabel": {
    "fontSize": 18,
    "lineHeight": 25,
    "fontWeight": "600"
  }
});
