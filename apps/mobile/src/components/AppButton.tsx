import React, { useEffect, useRef } from "react";
import { Animated, Easing, Image, type ImageSourcePropType, Platform, Pressable, StyleSheet, Text } from "../localization/react-native";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { uiIconAssets } from "../assets";
import { useAppTheme } from "../theme/AppThemeContext";
import { androidMaterialColor, androidMaterialRipple, androidMaterialSurface } from "../theme/androidMaterial";
import { pageStyles } from "../theme/pageStyles";
import { radius, spacing } from "../theme/tokens";
import { triggerImportantActionHaptic } from "../utils/interactionFeedback";

type AppButtonProps = {
  label: string;
  onPress: () => void;
  tone?: "primary" | "secondary" | "warning";
  variant?: "filled" | "tonal" | "outlined" | "text";
  size?: "md" | "sm";
  accessibilityLabel?: string;
  disabled?: boolean;
  hapticFeedback?: "automatic" | "none";
  appearance?: "account";
  /** Opt-in equal-width row or full-width stack for grouped actions. */
  balancedLayout?: "row" | "stack";
};

export function AppButton({
  label,
  onPress,
  tone = "primary",
  variant,
  size = "md",
  accessibilityLabel,
  disabled = false,
  hapticFeedback = "automatic",
  appearance,
  balancedLayout,
}: AppButtonProps) {
  const theme = useAppTheme();
  const accountAppearance = Platform.OS === "ios" && appearance === "account";
  const scale = useRef(new Animated.Value(1)).current;
  const reducedMotion = useReducedMotion();
  useEffect(() => { scale.stopAnimation(); scale.setValue(1); return () => scale.stopAnimation(); }, [reducedMotion, scale]);
  const resolvedVariant = variant ?? (tone === "secondary" ? "tonal" : "filled");
  const filledColor = tone === "warning" ? theme.gold : theme.actionFill;
  const foregroundColor = tone === "warning" ? theme.gold : tone === "primary" ? theme.clear : theme.text;
  const backgroundColor = resolvedVariant === "filled"
    ? filledColor
    : resolvedVariant === "tonal"
      ? androidMaterialColor(theme, "secondaryContainer")
      : "transparent";
  const borderColor = resolvedVariant === "filled"
    ? filledColor
    : resolvedVariant === "outlined"
      ? androidMaterialColor(theme, "outlineVariant")
      : "transparent";
  const color = resolvedVariant === "filled"
    ? theme.onAccent
    : resolvedVariant === "tonal"
      ? androidMaterialColor(theme, "onSecondaryContainer")
      : foregroundColor;
  const icon = getButtonIcon(label);
  // CTA는 글래스 장식보다 명확한 대비가 우선. Liquid Glass는 하단 내비게이션처럼
  // 그룹화된 보조 chrome에만 쓰고 버튼은 불투명 색상을 유지한다.

  const animateTo = (toValue: number) => {
    scale.stopAnimation();
    if (reducedMotion !== false) return scale.setValue(1);
    Animated.timing(scale, {
      toValue,
      duration: 110,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      android_ripple={androidMaterialRipple(theme, resolvedVariant === "filled" ? "primary" : "surface")}
      disabled={disabled}
      hitSlop={size === "sm" && !balancedLayout ? 5 : undefined}
      onPress={() => {
        if (hapticFeedback === "automatic") triggerImportantActionHaptic(accessibilityLabel ?? label);
        onPress();
      }}
      onPressIn={() => animateTo(0.97)}
      onPressOut={() => animateTo(1)}
      style={[styles.pressable, Platform.OS === "android" ? styles.pressableAndroid : null, accountAppearance && styles.accountShape, balancedLayout && styles.balancedPressable, balancedLayout === "row" && styles.equalAction]}
    >
      <Animated.View
        style={[
          styles.button,
          size === "sm" ? styles.buttonSm : null,
          Platform.OS === "android" ? styles.buttonAndroid : null,
          Platform.OS === "android" && size === "sm" ? styles.buttonSmAndroid : null,
          resolvedVariant === "tonal" ? androidMaterialSurface(theme, "secondaryContainer") : null,
          { backgroundColor, borderColor, opacity: disabled ? 0.48 : 1, transform: [{ scale }] },
          accountAppearance && styles.accountShape,
          balancedLayout && styles.balancedButton,
        ]}
      >
        {resolvedVariant !== "text" && !accountAppearance ? (
          <Image source={icon} style={[styles.icon, size === "sm" ? styles.iconSm : null, { tintColor: color }]} resizeMode="contain" />
        ) : null}
        <Text style={[styles.label, size === "sm" ? styles.labelSm : null, size === "sm" ? pageStyles.caption : null, { color }, accountAppearance && (size === "sm" ? styles.accountLabelSmall : styles.accountLabel), balancedLayout && styles.balancedLabel]}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

function getButtonIcon(label: string): ImageSourcePropType {
  if (/(삭제|해제|제거)/u.test(label)) return uiIconAssets.trash;
  if (/(우산|비|날씨|제보)/u.test(label)) return uiIconAssets.umbrella;
  if (/(코디|옷|아이템)/u.test(label)) return uiIconAssets.shirt;
  if (/(목적지|장소|위치|도시|핀)/u.test(label)) return uiIconAssets.pin;
  if (/알림/u.test(label)) return uiIconAssets.myAlerts;
  if (/(출발|계속|다음|돌아가기|복귀|홈으로|닫기)/u.test(label)) return uiIconAssets.depart;
  if (/(설정|수정|정책|관리|동의)/u.test(label)) return uiIconAssets.settings;
  return uiIconAssets.check;
}

const styles = StyleSheet.create({
  accountShape: { borderRadius: radius.pill },
  accountLabel: { fontSize: 18, lineHeight: 25, fontWeight: "600" },
  accountLabelSmall: { fontSize: 16, lineHeight: 23, fontWeight: "500" },
  pressable: {
    borderRadius: radius.md,
  },
  balancedPressable: { alignSelf: "stretch", minWidth: 0 },
  equalAction: { flex: 1, flexBasis: 0 },
  balancedButton: { flexGrow: 1, minWidth: 0, paddingVertical: 6 },
  balancedLabel: { flexShrink: 1, minWidth: 0, textAlign: "center" },
  pressableAndroid: {
    borderRadius: radius.pill,
    overflow: "hidden",
  },
  button: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: "hidden",
  },
  buttonAndroid: {
    minHeight: 48,
    borderRadius: radius.pill,
  },
  icon: {
    width: 17,
    height: 17,
  },
  iconSm: {
    width: 14,
    height: 14,
  },
  buttonSm: {
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
  },
  buttonSmAndroid: {
    minHeight: 48,
    borderRadius: radius.pill,
  },
  label: {
    fontSize: 14,
    fontWeight: "900",
  },
  labelSm: {
    fontSize: 12,
  },
});
