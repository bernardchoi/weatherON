import React, { useState } from "react";
import { Platform, ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "../localization/react-native";
import { uiIconAssets } from "../assets";
import { ambientScreenIconOverrides, ambientUiIcons } from "../ambientAssets";
import { ProviderBrandIcon } from "../components/provider-brand-icon";
import { AppScreen } from "../components/AppScreen";
import { FeedbackPressable } from "../components/FeedbackPressable";
import type { P0ScreenProps } from "../navigation/types";
import type { AccountProvider } from "../providers/accountAuth";
import { useAppTheme } from "../theme/AppThemeContext";
import { pageStyles } from "../theme/pageStyles";
import { useResponsiveLayout } from "../theme/responsiveLayout";
import { radius, spacing } from "../theme/tokens";
import { useReducedMotion } from "../hooks/useReducedMotion";

const screenIcons = Platform.OS === "ios" || Platform.OS === "android" ? { ...uiIconAssets, ...ambientScreenIconOverrides } : uiIconAssets;

export function AccountManagementScreen({
  accountLinked,
  accountProfile,
  accountAuthStatus,
  accountCleanupPending,
  accountAuthMessage,
  termsRequiredAccepted,
  onNavigate,
  onRequireAccount,
  onSignOutAccount,
  onDeleteAccount,
}: P0ScreenProps) {
  const theme = useAppTheme();
  const layout = useResponsiveLayout();
  const ambient = Platform.OS === "ios";
  const reducedMotion = useReducedMotion();
  const { fontScale } = useWindowDimensions();
  const [dangerConfirm, setDangerConfirm] = useState<"logout" | "delete" | null>(null);
  const accountReady = accountLinked && termsRequiredAccepted;
  const needsTerms = accountLinked && !termsRequiredAccepted;
  const provider = accountProfile?.provider ?? "apple";
  const profileTitle = accountCleanupPending ? "계정 정리 필요" : accountReady ? getProviderConnectedTitle(provider) : needsTerms ? "약관 동의가 필요해요" : "게스트 모드";
  const profileMeta = accountReady ? "이 기기의 계정 연결과 저장 상태를 관리해요" : needsTerms ? "필수 약관 확인 후 계정 연결을 완료해요" : "계정을 연결하면 저장 기능을 사용할 수 있어요";
  const statusLabel = accountCleanupPending ? "확인 필요" : accountAuthStatus === "offline" ? "오프라인" : accountReady ? "연결 완료" : needsTerms ? "확인 필요" : "게스트";
  const primaryLabel = needsTerms ? "약관 동의" : "계정 연결";
  const primaryAccessibilityLabel = needsTerms ? "필수 약관 동의 이어가기" : "계정 연결";
  const primaryTone = accountReady ? theme.success : needsTerms ? theme.gold : theme.sky;
  const showPrimaryAction = accountLinked && !accountReady && !accountCleanupPending;
  const ConfirmationContent = ambient ? ScrollView : React.Fragment;
  const isProcessing = accountAuthStatus === "signing-out" || accountAuthStatus === "signing-in";

  const requestConnect = () => onRequireAccount("account-connect", "A4");
  const handlePrimaryAccountAction = () => {
    requestConnect();
  };

  const confirmDangerAction = async () => {
    if (!dangerConfirm || isProcessing) return;
    if (dangerConfirm === "logout") await onSignOutAccount();
    else await onDeleteAccount();
  };

  return (
    <AppScreen
      title="계정 관리"
      titleStyle={ambient ? ambientVisual.title : undefined}
      subtitle="연결 상태와 계정 데이터를 관리해요"
      onBack={() => onNavigate("M1")}
      compactHeader
      stackedHeader={ambient && (layout.width < 360 || fontScale > 1.15)}
      contentGap={ambient ? 16 : layout.accountContentGap}
      contentPaddingTop={layout.weatherTopPadding}
    >
        <View
          style={[[
            styles.profileCard,
            pageStyles.card,
            {
              minHeight: layout.accountProfileMinHeight,
              paddingHorizontal: layout.accountPanelPadding,
              paddingVertical: layout.isShort ? 10 : 12,
              backgroundColor: theme.card,
              borderColor: accountReady ? theme.success : needsTerms ? theme.gold : theme.border,
            },
          ], Platform.OS === "ios" && ambientVisual.profileCard]}
        >
          <View style={[[styles.profileVisual, { backgroundColor: theme.cardStrong }], ambient && [ambientVisual.profileVisual, { backgroundColor: accountReady ? "transparent" : theme.card, borderColor: theme.border, borderWidth: accountReady ? 0 : StyleSheet.hairlineWidth }]]}>
            {ambient && accountReady ? (
              provider === "apple" ? <Image source={require("../../assets/providers/apple-logo-official.png")} accessible={false} accessibilityElementsHidden style={{ width: 54, height: 54 }} resizeMode="contain" />
                : <View style={{ alignItems: "center", justifyContent: "center", width: 54, height: 54, borderRadius: 16, backgroundColor: provider === "kakao" ? "#FEE500" : provider === "naver" ? "#03A94D" : "transparent" }}><ProviderBrandIcon provider={provider} size={provider === "kakao" ? 30 : 36} /></View>
            ) : <Image source={screenIcons.tabMy} style={[[styles.accountIcon, { tintColor: theme.sky }], ambient && ambientVisual.accountIcon]} resizeMode="contain" accessibilityElementsHidden importantForAccessibility="no" />}
            {!(ambient && accountReady) && <View style={[styles.statusDot, { backgroundColor: primaryTone }]} />}
          </View>
          <View style={[styles.profileCopy, Platform.OS === "ios" && ambientVisual.profileCopy]}>
            <View style={[styles.profileTitleRow, Platform.OS === "ios" && ambientVisual.profileTitleRow]}>
              <Text style={[[styles.profileTitle, pageStyles.sectionTitle, { color: theme.text }], Platform.OS === "ios" && ambientVisual.profileTitle]} numberOfLines={ambient ? undefined : 1}>{profileTitle}</Text>
              {!(ambient && accountReady && !accountCleanupPending && accountAuthStatus !== "offline") && <View style={[[styles.statusPill, { borderColor: primaryTone, backgroundColor: `${primaryTone}18` }], Platform.OS === "ios" && ambientVisual.statusPill]}>
                <Text style={[[styles.statusPillText, { color: primaryTone }], Platform.OS === "ios" && ambientVisual.statusPillText]}>{statusLabel}</Text>
              </View>}
            </View>
            <Text style={[[styles.profileMeta, pageStyles.caption, { color: theme.subtle }], Platform.OS === "ios" && ambientVisual.profileMeta]} numberOfLines={ambient ? undefined : 2}>{profileMeta}</Text>
            {accountAuthMessage ? <Text accessibilityLiveRegion="polite" selectable style={[[styles.profileMeta, pageStyles.caption, { color: accountAuthStatus === "error" ? theme.alert : theme.subtle }], Platform.OS === "ios" && ambientVisual.profileMeta]} numberOfLines={ambient ? undefined : 2}>{accountAuthMessage}</Text> : null}
          </View>
        </View>

        {showPrimaryAction ? (
          <Pressable
            accessibilityLabel={primaryAccessibilityLabel}
            accessibilityRole="button"
            onPress={handlePrimaryAccountAction}
            style={({ pressed }) => [[styles.primaryRow, pageStyles.card, { backgroundColor: theme.cardStrong, borderColor: theme.border, opacity: pressed ? 0.72 : 1 }], Platform.OS === "ios" && ambientVisual.primaryRow]}
          >
            <View style={[[styles.actionIcon, { backgroundColor: `${primaryTone}18` }], Platform.OS === "ios" && ambientVisual.actionIcon]}>
              <Image source={ambient ? ambientUiIcons.policyDocument : screenIcons.policyTerms} style={[styles.actionIconImage, { tintColor: primaryTone }, ambient && ambientVisual.policyIcon]} resizeMode="contain" accessible={false} />
            </View>
            <Text style={[[styles.primaryText, pageStyles.sectionTitle, { color: theme.text }], Platform.OS === "ios" && ambientVisual.primaryText]}>{primaryLabel}</Text>
            <ChevronRight color={theme.subtle} />
          </Pressable>
        ) : null}

        {accountLinked ? (
          <Pressable
            accessibilityLabel="정책 및 법적 고지 보기"
            accessibilityRole="button"
            onPress={() => onNavigate("R1")}
            style={({ pressed }) => [[styles.policyRow, { opacity: pressed ? 0.72 : 1 }], ambient && [ambientVisual.policyRow, { borderColor: theme.border }]]}
          >
            <Image source={ambient ? ambientUiIcons.policyDocument : screenIcons.myPolicy} style={[[styles.policyIcon, { tintColor: ambient ? theme.text : theme.sky }], Platform.OS === "ios" && ambientVisual.policyIcon]} resizeMode="contain" accessible={false} />
            {ambient ? <View style={{ flex: 1, gap: 4 }}>
              <Text style={[[styles.policyText, { color: ambient ? theme.text : theme.muted }], Platform.OS === "ios" && ambientVisual.policyText]}>정책 및 법적 고지</Text>
              <Text style={[ambientVisual.policySubtitle, { color: theme.muted }]}>개인정보 · 약관 · 오픈소스</Text>
            </View> : <Text style={[styles.policyText, { color: theme.muted }]}>정책 및 법적 고지</Text>}
            <ChevronRight color={theme.subtle} />
          </Pressable>
        ) : null}

        {accountLinked || accountCleanupPending ? (
          <View style={[styles.accountActions, ambient && ambientVisual.accountActions]}>
            {!accountCleanupPending ? <FeedbackPressable
              accessibilityLabel="로그아웃"
              accessibilityRole="button"
              hapticFeedback={ambient ? "none" : "automatic"}
              disabled={isProcessing}
              onPress={() => setDangerConfirm("logout")}
              style={({ pressed }) => [styles.logoutButton, { backgroundColor: theme.cardMuted, borderColor: theme.border, opacity: isProcessing ? 0.55 : ambient && pressed ? 0.72 : 1 }, ambient && [ambientVisual.logoutButton, { backgroundColor: theme.cardStrong }]]}
            >
              <Text style={[[styles.smallButtonText, { color: theme.text }], Platform.OS === "ios" && ambientVisual.smallButtonText]}>로그아웃</Text>
            </FeedbackPressable> : null}
            <Pressable
              accessibilityLabel={accountCleanupPending ? "계정 정리 다시 시도" : "회원 탈퇴"}
              accessibilityRole="button"
              disabled={isProcessing}
              onPress={() => setDangerConfirm("delete")}
              style={({ pressed }) => [styles.deleteButton, { opacity: isProcessing ? 0.55 : pressed ? 0.72 : 1 }, ambient && ambientVisual.deleteButton]}
            >
              <Text style={[[styles.deleteButtonText, { color: theme.alert }], Platform.OS === "ios" && ambientVisual.deleteButtonText]}>{accountCleanupPending ? "계정 정리 다시 시도" : "회원 탈퇴"}</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.bottomSpacer} />

        <Modal visible={dangerConfirm !== null} transparent animationType={ambient && reducedMotion !== false ? "none" : "fade"} onRequestClose={() => { if (!isProcessing) setDangerConfirm(null); }}>
          <View style={styles.modalBackdrop}>
            <View accessibilityViewIsModal style={[styles.confirmDialog, pageStyles.card, { backgroundColor: theme.cardStrong, borderColor: theme.border }, ambient && { maxHeight: "100%", padding: 0 }]}>
              <ConfirmationContent {...(ambient ? { style: { flexShrink: 1 }, contentContainerStyle: { padding: spacing.lg, gap: spacing.md } } : {})}>
                <Text style={[[styles.confirmTitle, { color: theme.text }], Platform.OS === "ios" && ambientVisual.confirmTitle]}>{dangerConfirm === "delete" ? "회원 탈퇴" : "로그아웃"}</Text>
                <Text selectable style={[[styles.confirmBody, { color: theme.muted }], Platform.OS === "ios" && ambientVisual.confirmBody]}>
                  {dangerConfirm === "delete"
                    ? "서버 계정 데이터와 이 기기의 저장 목적지·코디 상태·옷장 사진이 삭제돼요. 되돌릴 수 없어요."
                    : "이 기기의 목적지·코디 상태·옷장 사진은 삭제돼요. 계정은 유지돼요."}
                </Text>
                {accountAuthMessage ? (
                  <Text accessibilityLiveRegion="polite" selectable style={[[styles.confirmError, { color: theme.alert }], Platform.OS === "ios" && ambientVisual.confirmError]}>{accountAuthMessage}</Text>
                ) : null}
                <View style={[styles.confirmActions, ambient && fontScale > 1.15 && { flexDirection: "column" }]}>
                  <Pressable accessibilityRole="button" disabled={isProcessing} onPress={() => setDangerConfirm(null)} style={[styles.dialogButton, ambient && [ambientVisual.dialogButton, fontScale > 1.15 && { flexGrow: 0, flexShrink: 0 }], { borderColor: theme.border, opacity: isProcessing ? 0.5 : 1 }]}>
                    <Text style={[[styles.dialogButtonText, { color: theme.text }], Platform.OS === "ios" && ambientVisual.dialogButtonText]}>취소</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityState={{ busy: isProcessing, disabled: isProcessing }} disabled={isProcessing} onPress={() => void confirmDangerAction()} style={[styles.dialogButton, ambient && [ambientVisual.dialogButton, fontScale > 1.15 && { flexGrow: 0, flexShrink: 0 }], { backgroundColor: theme.alert, borderColor: theme.alert }]}>
                    {isProcessing ? <ActivityIndicator color={theme.onAlert} /> : <Text style={[styles.confirmButtonText, { color: theme.onAlert }, ambient && ambientVisual.dialogButtonText]}>{dangerConfirm === "delete" ? "탈퇴하기" : "로그아웃"}</Text>}
                  </Pressable>
                </View>
              </ConfirmationContent>
            </View>
          </View>
        </Modal>
    </AppScreen>
  );
}

function getProviderLabel(provider?: AccountProvider) {
  if (provider === "kakao") return "카카오";
  if (provider === "naver") return "네이버";
  if (provider === "line") return "LINE";
  if (provider === "google") return "Google";
  return "Apple";
}

function getProviderConnectedTitle(provider: AccountProvider) {
  if (provider === "line") return "LINE으로 연결했어요";
  return `${getProviderLabel(provider)}로 연결했어요`;
}

function ChevronRight({ color }: { color: string }) {
  return (
    <View style={[styles.chevronRight, Platform.OS === "ios" && ambientVisual.chevronRight]} accessibilityElementsHidden>
      <View style={[styles.chevronRightTop, { backgroundColor: color }]} />
      <View style={[styles.chevronRightBottom, { backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  profileVisual: {
    width: 54,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
  },
  statusDot: {
    position: "absolute",
    right: 5,
    bottom: 5,
    width: 9,
    height: 9,
    borderRadius: radius.pill,
  },
  profileCopy: {
    flex: 1,
    alignItems: "flex-start",
    gap: 3,
  },
  profileTitleRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  statusPill: {
    minHeight: 22,
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 8,
  },
  statusPillText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "900",
  },
  profileTitle: {
    flexShrink: 1,
    fontSize: 17,
    lineHeight: 21,
    fontWeight: "900",
  },
  profileMeta: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "700",
  },
  primaryRow: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: 16,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  actionIcon: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
  },
  actionIconImage: { width: 20, height: 20 },
  accountIcon: { width: 26, height: 26 },
  primaryText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 19,
    fontWeight: "900",
  },
  policyRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.sm },
  policyIcon: { width: 20, height: 20 },
  policyText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: "800" },
  accountActions: { alignItems: "center", gap: spacing.sm },
  logoutButton: {
    width: "100%",
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  smallButtonText: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "900",
  },
  deleteButton: { minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.md },
  deleteButtonText: { fontSize: 13, lineHeight: 18, fontWeight: "900" },
  bottomSpacer: {
    height: 10,
  },
  modalBackdrop: { flex: 1, justifyContent: "center", padding: spacing.xl, backgroundColor: "rgba(0,0,0,0.56)" },
  confirmDialog: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1 },
  confirmTitle: { fontSize: 20, lineHeight: 26, fontWeight: "900" },
  confirmBody: { fontSize: 14, lineHeight: 22, fontWeight: "600" },
  confirmError: { fontSize: 13, lineHeight: 19, fontWeight: "800" },
  confirmActions: { flexDirection: "row", gap: spacing.sm },
  dialogButton: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: radius.md, borderWidth: 1 },
  dialogButtonText: { fontSize: 14, lineHeight: 19, fontWeight: "900" },
  confirmButtonText: { color: "#FFFFFF", fontSize: 14, lineHeight: 19, fontWeight: "900" },
  chevronRight: {
    width: 16,
    height: 16,
    justifyContent: "center",
  },
  chevronRightTop: {
    position: "absolute",
    right: 4,
    width: 9,
    height: 2,
    borderRadius: 2,
    transform: [{ rotate: "45deg" }, { translateY: -3 }],
  },
  chevronRightBottom: {
    position: "absolute",
    right: 4,
    width: 9,
    height: 2,
    borderRadius: 2,
    transform: [{ rotate: "-45deg" }, { translateY: 3 }],
  },
});

// Approved iOS Ambient hierarchy; Android retains its existing presentation.
const ambientVisual = StyleSheet.create({
  title: { fontSize: 26, lineHeight: 34, fontWeight: "700" },
  policySubtitle: { fontSize: 14, lineHeight: 21, fontWeight: "400" },
  accountActions: { gap: 18 },
  logoutButton: { minHeight: 52, paddingVertical: 12, borderRadius: radius.pill, backgroundColor: "transparent" },
  deleteButton: { minHeight: 48, paddingVertical: 10, alignSelf: "stretch" },
  dialogButton: { flexBasis: "auto", paddingVertical: 10, paddingHorizontal: 10 },
  "profileCard": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "elevation": 0,
    "paddingHorizontal": 0,
    "paddingVertical": 16,
    "gap": 10,
    "flexDirection": "column",
    "alignItems": "center"
  },
  "profileVisual": {
    "borderWidth": StyleSheet.hairlineWidth,
    "shadowOpacity": 0,
    "width": 80,
    "height": 80
  },
  "accountIcon": {
    "width": 48,
    "height": 48
  },
  "profileTitleRow": {
    "flexDirection": "column",
    "alignItems": "center",
    "gap": 8
  },
  "profileTitle": {
    "fontSize": 22,
    "lineHeight": 30,
    "textAlign": "center",
    "fontWeight": "700"
  },
  "profileMeta": {
    "fontSize": 14,
    "lineHeight": 21,
    "textAlign": "center",
    "fontWeight": "400"
  },
  "profileCopy": {
    "flex": 0,
    "alignSelf": "stretch",
    "alignItems": "center",
    "gap": 8
  },
  "statusPill": {
    "borderWidth": StyleSheet.hairlineWidth,
    "minHeight": 28,
    "paddingVertical": 3,
    "shadowOpacity": 0
  },
  "statusPillText": {
    "fontSize": 14,
    "lineHeight": 21,
    "fontWeight": "400"
  },
  "policyRow": {
    "paddingVertical": 20,
    "paddingHorizontal": 0,
    "borderTopWidth": StyleSheet.hairlineWidth,
    "borderBottomWidth": StyleSheet.hairlineWidth,
    "minHeight": 76,
    "gap": 12
  },
  "policyIcon": {
    "width": 32,
    "height": 32
  },
  "policyText": {
    "flex": 0,
    "fontSize": 17,
    "lineHeight": 24,
    "fontWeight": "600"
  },
  "primaryRow": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "borderRadius": 0,
    "shadowOpacity": 0,
    "elevation": 0,
    "paddingHorizontal": 0,
    "paddingVertical": 18,
    "gap": 16
  },
  "primaryText": {
    "fontSize": 16,
    "lineHeight": 24,
    "fontWeight": "500"
  },
  "actionIcon": {
    "backgroundColor": "transparent",
    "borderWidth": 0,
    "shadowOpacity": 0
  },
  "smallButtonText": {
    "fontSize": 16,
    "lineHeight": 24,
    "fontWeight": "500"
  },
  "deleteButtonText": {
    "fontSize": 16,
    "lineHeight": 24,
    "fontWeight": "500"
  },
  "chevronRight": {
    "display": "none"
  },
  "confirmTitle": {
    "fontSize": 21,
    "lineHeight": 28,
    "fontWeight": "700"
  },
  "confirmBody": {
    "fontSize": 16,
    "lineHeight": 24,
    "fontWeight": "500"
  },
  "confirmError": {
    "fontSize": 14,
    "lineHeight": 21,
    "fontWeight": "400"
  },
  "dialogButtonText": {
    "fontSize": 16,
    "lineHeight": 24,
    "fontWeight": "500"
  }
});
