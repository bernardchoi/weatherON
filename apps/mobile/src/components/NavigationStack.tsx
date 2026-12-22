import React, { useEffect, useRef, useState } from "react";
import { AppState, Platform, StyleSheet, View } from "../localization/react-native";
import { ScreenStack, ScreenStackItem } from "react-native-screens";
import type { AppRouteId } from "../navigation/routes";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { ScreenTransition } from "./ScreenTransition";
import { HomeViewportContext } from "./HomeViewportContext";
import { AmbientMotionContext } from "./AmbientReveal";
import { OutfitMotionContext, useOutfitTransitionHost } from "./OutfitMotion";

export function reconcileScreenStack(stack: AppRouteId[], route: AppRouteId, backRoute?: AppRouteId): AppRouteId[] {
  if (stack.at(-1) === route) return stack;
  const existing = stack.indexOf(route);
  if (existing >= 0) return stack.slice(0, existing + 1);
  if (!backRoute || backRoute === route) return [route];
  const parent = stack.indexOf(backRoute);
  return [...(parent >= 0 ? stack.slice(0, parent + 1) : [backRoute]), route];
}

type Props = {
  route: AppRouteId;
  backRoute?: AppRouteId;
  onGoBack: () => void;
  variant: "tab" | "detail";
  renderScreen: (route: AppRouteId) => React.ReactNode;
};

export function NavigationStack(props: Props) {
  if (Platform.OS === "ios" || Platform.OS === "android") return <NativeStack {...props} />;
  return <ScreenTransition key={props.route} canGoBack={Boolean(props.backRoute)} onGoBack={props.onGoBack} variant={props.variant}>
    {props.renderScreen(props.route)}
  </ScreenTransition>;
}

function NativeStack({ route, backRoute, onGoBack, renderScreen }: Props) {
  const [viewportHeight, setViewportHeight] = useState(0);
  const reducedMotion = useReducedMotion();
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => setForeground(state === "active"));
    return () => subscription.remove();
  }, []);
  const android = Platform.OS === "android";
  const [stack, setStack] = useState<AppRouteId[]>(() => backRoute && backRoute !== route ? [backRoute, route] : [route]);
  const entrance = useRef({ route, visit: 0, animate: false });
  if (entrance.current.route !== route) {
    // A retained screen is already visible during UIKit's interactive pop.
    entrance.current = { route, visit: entrance.current.visit + 1, animate: !stack.includes(route) };
  }
  const next = reconcileScreenStack(stack, route, backRoute);
  if (next !== stack) setStack(next);
  const routeRef = useRef(route);
  routeRef.current = route;
  const outfitMotion = useOutfitTransitionHost(route, foreground && reducedMotion === false);
  // Android owns system Back and mounts only the current page. Keep the measured
  // viewport, motion preference and image transition host alive across visits.
  const motionAllowed = foreground && reducedMotion === false;
  const motionFor = (id: AppRouteId) => ({
    scene: id, active: id === route, motionAllowed,
    enabled: motionAllowed && entrance.current.animate && outfitMotion.pendingRoute !== id,
    visit: entrance.current.visit,
  });
  return <View ref={outfitMotion.root} style={styles.fill} onLayout={event => { setViewportHeight(event.nativeEvent.layout.height); outfitMotion.onLayout(event); }}>
    <HomeViewportContext.Provider value={viewportHeight}>
    <OutfitMotionContext.Provider value={outfitMotion.context}>
    {android ? (
      <AmbientMotionContext.Provider key={route} value={motionFor(route)}>
        {renderScreen(route)}
      </AmbientMotionContext.Provider>
    ) : (
    <ScreenStack key={next[0]} style={StyleSheet.absoluteFill}>
      {next.map((id, index) => <ScreenStackItem
        // Native stack controllers must not regress from active (2) to
        // transitioning (1) while a new detail screen is pushed. Keep each
        // retained controller active and let UIKit own the complete pop swipe.
        key={id} screenId={id} activityState={2}
        style={StyleSheet.absoluteFill} contentStyle={{ backgroundColor: "transparent" }}
        headerConfig={{ hidden: true, disableTopInsetApplication: true, disableBottomInsetApplication: true }}
        stackAnimation={reducedMotion !== false || !backRoute || outfitMotion.pendingRoute === id ? "none" : "default"}
        gestureEnabled={index > 0}
        fullScreenSwipeEnabled={index > 0}
        onDismissed={() => { if (routeRef.current === id) onGoBack(); }}>
        <View style={styles.fill} pointerEvents={id === route ? "auto" : "none"} accessibilityElementsHidden={id !== route} importantForAccessibility={id === route ? "auto" : "no-hide-descendants"}>
          <AmbientMotionContext.Provider value={motionFor(id)}>
          {renderScreen(id)}
          </AmbientMotionContext.Provider>
        </View>
      </ScreenStackItem>)}
    </ScreenStack>
    )}
    {outfitMotion.overlay}
    </OutfitMotionContext.Provider>
    </HomeViewportContext.Provider>
  </View>;
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
