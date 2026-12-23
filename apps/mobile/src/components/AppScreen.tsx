import { pageStyles } from "../theme/pageStyles";
import React from "react";
import { ScrollView, Platform, StyleSheet, Text, View, type StyleProp, type TextStyle, useWindowDimensions } from "../localization/react-native";
import { useAmbientReadingSurface } from "./AmbientReadingSurface";
import { BackButton } from "./BackButton";
import { IosGlassBackdrop } from "./IosGlassBackdrop";
import { StatusPill } from "./StatusPill";
import { useAppTheme } from "../theme/AppThemeContext";
import { iosGlassSurface } from "../theme/iosGlass";
import { useResponsiveLayout } from "../theme/responsiveLayout";
import { spacing } from "../theme/tokens";
import { AmbientReveal } from "./AmbientReveal";

// AppNavigator에서 BottomNav는 스크롤 영역과 겹치지 않는 별도 레이아웃(flex:1 형제)이라
// 탭바를 가릴 걱정 없이 스크롤 끝의 시각적 여유만 담당하면 된다.
// (과거 이 값을 탭바 높이+마진만큼(112)으로 키운 적이 있는데, 콘텐츠가 짧은 화면(예: 코디)에서
// 불필요한 스크롤을 만드는 부작용이 있어 다시 최소 여백으로 되돌림.)
const navClearancePadding = spacing.xl;

type AppScreenProps = {
  title: string;
  titleStyle?: StyleProp<TextStyle>;
  subtitle?: string;
  badge?: string;
  heroAction?: React.ReactNode;
  onBack?: () => void;
  showWordmark?: boolean;
  compactHeader?: boolean;
  stackedHeader?: boolean;
  // 스크롤 밖에 고정하는 하단 영역. 저장/취소처럼 화면 어디서든 바로 눌러야 하는 주요 액션을 담는다 —
  // children으로 넣으면 콘텐츠가 많은 화면에서 스크롤 맨 끝까지 가야만 보이는 문제가 생긴다.
  footer?: React.ReactNode;
  // 출처 표기처럼 본문 뒤에 배치하되, 고정 버튼 영역은 사용하지 않는 콘텐츠.
  scrollFooter?: React.ReactNode;
  contentGap?: number;
  contentPaddingTop?: number;
  contentPaddingBottom?: number;
  headerBottomSpacing?: number;
  headerGap?: number;
  children: React.ReactNode;
};

export function AppScreen({
  title,
  titleStyle,
  subtitle,
  badge,
  heroAction,
  onBack,
  footer,
  scrollFooter,
  contentGap,
  contentPaddingTop,
  contentPaddingBottom,
  headerBottomSpacing,
  headerGap,
  compactHeader = false,
  stackedHeader = false,
  children,
}: AppScreenProps) {
  const theme = useAppTheme();
  const ambient = useAmbientReadingSurface();
  const layout = useResponsiveLayout();
  const barGlass = ambient ? undefined : iosGlassSurface(theme, "bar", { nativeBackdrop: true });
  const inlineHeader = compactHeader && Boolean(onBack);
  const android = Platform.OS === "android";
  const { fontScale } = useWindowDimensions();
  const stackHeader = stackedHeader || (android && Boolean(badge || heroAction) && (layout.width < 360 || fontScale > 1.2));
  const sectionGap = contentGap ?? (android ? Math.min(layout.screenContentGap, 12) : layout.screenContentGap);
  return (
    <View style={styles.shell}>
      <ScrollView
        style={[styles.scroll, { backgroundColor: ambient ? "transparent" : theme.background }]}
        contentContainerStyle={[
          styles.content,
          {
            maxWidth: layout.contentMaxWidth,
            paddingHorizontal: layout.screenHorizontalPadding,
            paddingBottom: contentPaddingBottom ?? (android ? spacing.sm : navClearancePadding),
            paddingTop: contentPaddingTop ?? (inlineHeader ? 0 : spacing.sm),
            gap: sectionGap,
          },
        ]}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >

        <AmbientReveal testID="ambient-screen-header"
          style={[
            styles.hero,
            compactHeader ? styles.compactHero : null,
            inlineHeader ? styles.inlineHero : null,
            pageStyles.header,
            stackHeader && { flexDirection: "column", alignItems: "stretch" },
            {
              gap: headerGap ?? (inlineHeader ? spacing.xs : compactHeader ? spacing.sm : layout.screenHeaderGap),
              marginBottom: headerBottomSpacing,
            },
          ]}
        >
          {onBack ? (
            <View style={[compactHeader ? styles.compactBackButtonSlot : styles.backButtonSlot, stackHeader && { alignSelf: "flex-start" }]}>
              <BackButton onPress={onBack} />
            </View>
          ) : null}
          <View style={[styles.heroText, stackHeader && { flexGrow: 0, flexShrink: 0, flexBasis: "auto" }]}>
            <Text
              style={[
                styles.title,
                {
                  color: theme.text,
                  fontSize: layout.screenTitleFontSize,
                  lineHeight: layout.screenTitleLineHeight,
                },
                pageStyles.title,
                titleStyle,
              ]}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text style={[styles.subtitle, pageStyles.caption, compactHeader ? styles.compactSubtitle : null, { color: theme.muted }]} numberOfLines={ambient ? undefined : compactHeader ? 1 : undefined}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {badge || heroAction ? (
            <View style={styles.heroMeta}>
              {badge ? <StatusPill label={badge} tone="gold" /> : null}
              {heroAction}
            </View>
          ) : null}
        </AmbientReveal>
        <AmbientReveal testID="ambient-screen-content" order={1} style={{ gap: sectionGap }}>{children}</AmbientReveal>
        {scrollFooter}
      </ScrollView>
      {footer ? (
        <View
          style={[
            styles.footer,
            {
              backgroundColor: ambient ? "transparent" : theme.background,
              borderTopColor: theme.border,
              paddingTop: layout.footerPaddingTop,
              paddingBottom: layout.footerPaddingBottom,
            },
            barGlass,
          ]}
        >
          {barGlass ? <IosGlassBackdrop theme={theme} role="bar" /> : null}
          <View
            style={[
              styles.footerContent,
              {
                maxWidth: layout.contentMaxWidth,
                paddingHorizontal: layout.screenHorizontalPadding,
              },
            ]}
          >
            {footer}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  footer: {
    borderTopWidth: 1,
    overflow: "hidden",
  },
  footerContent: {
    width: "100%",
    alignSelf: "center",
  },
  content: {
    paddingTop: spacing.sm,
    flexGrow: 1,
    width: "100%",
    alignSelf: "center",
  },
  atmosphere: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 420,
    opacity: 0.42,
  },
  hero: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    paddingTop: spacing.md,
  },
  compactHero: {
    minHeight: 44,
    alignItems: "center",
    gap: spacing.sm,
    paddingTop: 0,
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  inlineHero: {
    minHeight: 44,
  },
  heroPlatformSurface: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "transparent",
    overflow: "hidden",
  },
  heroGlassBackdrop: {
    borderRadius: 22,
  },
  backButtonSlot: {
    alignSelf: "flex-start",
    marginTop: spacing.sm,
  },
  compactBackButtonSlot: {
    alignSelf: "center",
  },
  heroText: {
    flex: 1,
    minWidth: 0,
  },
  heroMeta: {
    alignItems: "flex-end",
    gap: spacing.xs,
  },
  wordmark: {
    width: 118,
    height: 24,
    marginBottom: spacing.xs,
  },
  title: {
    fontWeight: "900",
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: spacing.sm,
  },
  compactSubtitle: {
    marginTop: 1,
  },
});
