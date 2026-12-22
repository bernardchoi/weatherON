import { ambientMotion } from "../theme/ambientMotion";
import { useReducedMotion } from "../hooks/useReducedMotion";
import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "../localization/react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTheme } from "../theme/AppThemeContext";
import { androidMaterialColor, androidMaterialSurface } from "../theme/androidMaterial";
import { iosGlassSurface } from "../theme/iosGlass";
import { radius, spacing } from "../theme/tokens";
import { IosSelectionSheet } from "./IosSelectionSheet";
import { IosGlassBackdrop } from "./IosGlassBackdrop";

type BottomSheetProps = {
  visible: boolean;
  onClose: () => void;
  accessibilityLabel: string;
  children: React.ReactNode;
};

export function BottomSheet(props: BottomSheetProps) {
  return Platform.OS === "ios" ? <IosSelectionSheet {...props} /> : <LegacyBottomSheet {...props} />;
}

function LegacyBottomSheet({ visible, onClose, accessibilityLabel, children }: BottomSheetProps) {
  const theme = useAppTheme();
  const reducedMotion = useReducedMotion();
  const generation = useRef(0);
  const previousVisible = useRef(visible);
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const android = Platform.OS === "android";
  const maxHeight = android ? Math.min(windowHeight * 0.9, windowHeight - insets.top - 12) : windowHeight * 0.82;
  const bottomClearance = android ? Math.max(16, insets.bottom) : 72;
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const content = useRef({ children, accessibilityLabel });
  if (visible) content.current = { children, accessibilityLabel };

  useEffect(() => {
    const token = ++generation.current;
    const changed = previousVisible.current !== visible;
    previousVisible.current = visible;
    progress.stopAnimation();
    if (visible) setMounted(true);
    if (reducedMotion !== false || !changed) {
      progress.setValue(visible ? 1 : 0);
      setMounted(visible);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? ambientMotion.androidSheetOpen : ambientMotion.androidSheetClose,
      easing: visible ? Easing.out(Easing.exp) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished && token === generation.current && !visible) setMounted(false);
    });
    return () => { generation.current++; animation.stop(); };
  }, [progress, visible, reducedMotion]);

  if (!mounted) return null;

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [android ? maxHeight : 360, 0] });
  const sheetGlassSurface = iosGlassSurface(theme, "sheet", { nativeBackdrop: true });
  const sheetHeaderGlassSurface = iosGlassSurface(theme, "sheetHeader", { nativeBackdrop: true });
  const grabberGlassSurface = iosGlassSurface(theme, "grabber");
  const chromeTranslateY = progress.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] });
  const chromeScale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] });

  return (
    <Modal animationType="none" transparent visible={mounted} onRequestClose={onClose}>
      <View style={[styles.layer, android && { paddingLeft: insets.left, paddingRight: insets.right }]}>
        <Animated.View style={[styles.scrim, { backgroundColor: androidMaterialColor(theme, "scrim"), opacity: progress }]}>
          <Pressable
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onPress={onClose}
            style={styles.scrimTouchable}
          />
        </Animated.View>
        <Animated.View
          accessibilityLabel={content.current.accessibilityLabel}
          accessibilityElementsHidden={!visible}
          importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
          pointerEvents={visible ? "auto" : "none"}
          collapsable={false}
          style={[
            styles.panel,
            { maxHeight },
            android && { alignSelf: "center", width: "100%", maxWidth: 560 },
            { backgroundColor: theme.cardStrong, borderColor: theme.border, shadowColor: theme.shadow },
            androidMaterialSurface(theme, "sheet"),
            sheetGlassSurface,
            { transform: [{ translateY }] },
          ]}
        >
          {sheetGlassSurface ? <IosGlassBackdrop theme={theme} role="sheet" style={styles.sheetBackdrop} /> : null}
          {sheetHeaderGlassSurface ? (
            <Animated.View pointerEvents="none" style={[styles.sheetChromeMotion, { opacity: progress, transform: [{ translateY: chromeTranslateY }, { scale: chromeScale }] }]}>
              <View
                style={[
                  styles.sheetChrome,
                  sheetHeaderGlassSurface,
                ]}
              >
                <IosGlassBackdrop theme={theme} role="sheetHeader" style={styles.sheetChromeBackdrop} />
                <View style={[styles.grabber, { backgroundColor: androidMaterialColor(theme, "outlineVariant") }, grabberGlassSurface]} />
              </View>
            </Animated.View>
          ) : (
            <View style={[styles.grabber, styles.grabberDefault, { backgroundColor: androidMaterialColor(theme, "outlineVariant") }]} />
          )}
          <ScrollView
            contentContainerStyle={[styles.scrollContent, { paddingBottom: spacing.xl + bottomClearance }]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
          >
            {content.current.children}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  layer: {
    flex: 1,
    justifyContent: "flex-end",
  },
  scrim: {
    ...StyleSheet.absoluteFill,
  },
  scrimTouchable: {
    flex: 1,
  },
  panel: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingTop: spacing.xs,
    paddingHorizontal: spacing.lg,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.24,
    shadowRadius: 20,
    elevation: 12,
  },
  sheetBackdrop: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
  },
  sheetChrome: {
    alignSelf: "center",
    minWidth: 96,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    overflow: "hidden",
  },
  sheetChromeMotion: {
    alignSelf: "center",
    marginBottom: spacing.xs,
  },
  sheetChromeBackdrop: {
    borderRadius: radius.pill,
  },
  grabber: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  grabberDefault: {
    marginBottom: spacing.xs,
  },
  scrollContent: {
    gap: spacing.md,
  },
});
