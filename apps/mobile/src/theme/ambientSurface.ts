import { Platform } from "../localization/react-native";
import { brandPalettes } from "./brandPalette";
import type { AppTheme } from "./tokens";

// Keep the wordmark distinct from the filled action color.
export function ambientPalette(theme: AppTheme) {
  if (Platform.OS === "ios" || Platform.OS === "android") {
    const p = brandPalettes[theme.name];
    return { background: p.background, surface: p.surface, text: p.text, muted: p.muted,
      border: p.border, accent: p.action, accentLabel: p.actionLabel,
      selected: p.selected, wordmarkOn: p.wordmarkOn };
  }
  return theme.name === "dark" ? {
    background: "#0C2035", surface: "#142D46", text: "#F6F8FF", muted: "#B9CDEF",
    border: "#324B67", accent: "#FFB52E", accentLabel: "#FFB52E", selected: "#433A27", wordmarkOn: "#E6B98D",
  } : {
    background: "#EFF9FF", surface: "#E4F2FC", text: "#111738", muted: "#626A91",
    border: "#CDDFEE", accent: "#E53C24", accentLabel: "#B63121", selected: "#FFE5DE", wordmarkOn: "#9E6449",
  };
}

// Scoped to migrated screens; later screens keep their existing provider and presentation.
export function ambientHomeTheme(theme: AppTheme, iosReadingSurface = false): AppTheme {
  if (Platform.OS === "ios") return theme;
  const p = ambientPalette(theme);
  if (Platform.OS === "android") {
    const brand = brandPalettes[theme.name];
    const { sky, skyLite, success, warm } = brand;
    return { ...theme, background: brand.background, backgroundAlt: brand.backgroundAlt,
      card: brand.surface, cardSoft: brand.elevated, cardMuted: brand.elevated, cardStrong: brand.surface,
      sky, skyLite, success, warm,
      text: brand.text, muted: brand.muted, subtle: brand.muted, border: brand.border,
      clear: theme.name === "dark" ? brand.action : brand.actionLabel, gold: brand.actionLabel,
      actionFill: brand.action, onAccent: theme.name === "dark" ? brand.background : "#FFFFFF",
      materialTint: brand.materialTint, wordmarkOn: brand.wordmarkOn };
  }
  return { ...theme, success: p.accent, actionFill: p.accent, wordmarkOn: p.wordmarkOn, materialTint: theme.skyLite, background: p.background, card: p.surface, cardStrong: p.surface,
    cardSoft: p.surface, text: p.text, muted: iosReadingSurface && theme.name === "light" ? "#475477" : p.muted, subtle: iosReadingSurface && theme.name === "light" ? "#475477" : p.muted, border: p.border,
    clear: iosReadingSurface && theme.name === "light" ? "#DA3622" : p.accent, gold: iosReadingSurface ? theme.name === "light" ? "#AA2C1F" : "#FFD17A" : p.accentLabel, onAccent: theme.name === "dark" ? p.background : "#FFFFFF" };
}

// Approved reading routes share these tokens; Home retains its existing material.
export function ambientReadingTheme(theme: AppTheme): AppTheme {
  if (Platform.OS === "ios") return theme;
  const base = ambientHomeTheme(theme, true);
  if (Platform.OS === "android") return base;
  return { ...base, cardMuted: base.card, sky: base.muted, skyLite: base.muted,
    warm: base.gold, clear: base.gold, success: base.gold, actionFill: base.gold, materialTint: base.muted };
}

export const ambientReadingRouteIds: readonly string[] = ["C1", "C2", "C3", "C4", "M1", "G1", "P1", "G2", "H2", "H3", "H4", "H5", "H6", "H7", "M2", "M3", "M4", "A1", "A2", "A3", "A4", "R1", "R2", "O1", "O2", "O3", "O4", "O5", "O6", "O7"];

// Approved Home base: shared color temperature, independent of weather/interaction layers.
export function ambientBaseGradient(theme: AppTheme) {
  if (Platform.OS === "ios" || Platform.OS === "android") return theme.name === "dark"
    ? "radial-gradient(ellipse at 92% 0%, #193F57 0%, #122F43 45%, #0A2031 100%)"
    : "radial-gradient(ellipse at 90% 0%, #D7EEFC 0%, #E4F5FF 38%, #EDF7FB 68%, #F0F7F9 100%)";
  return theme.name === "dark"
    ? "radial-gradient(ellipse at 70% 44%, #153053 0%, #0F2948 44%, #0C223D 100%)"
    : "radial-gradient(ellipse at 86% 8%, #C6DDF5 0%, #CCE1F6 24%, #D8EAFB 52%, #DDEFFC 75%, #EAF6FF 100%)";
}

// Give only the top of Home a weather wash. The reading column and lower
// content stay pale enough for text even when the native sky is moving.
export function homeSkyGradient(theme: AppTheme, kind: string, phase?: import("../utils/weatherDaylight").AmbientDaylight["phase"]) {
  const dark = theme.name === "dark";
  const sky = kind === "none" ? null
    : phase === "twilight" ? (dark ? "#513554" : "#FFC7A6")
    : phase === "night" ? (dark ? "#293A69" : "#CFCFFF")
    : kind === "clear" && phase === "day" ? (dark ? "#104757" : "#88D8FF")
    : kind === "snow" ? (dark ? "#284563" : "#B1DBFF")
    : kind === "rain" || kind === "storm" || kind === "thunder" ? (dark ? "#193F68" : "#9CC3FA")
    : kind === "cloud" || kind === "partly-cloudy" || kind === "fog" ? (dark ? "#30465A" : "#C3D9EA")
    : null;
  if (!sky) return ambientBaseGradient(theme);
  const middle = phase === "twilight" ? (dark ? "#302C49" : "#F4E3F9")
    : dark ? "#123343" : "#DAF2FF";
  return `radial-gradient(ellipse 116% 64% at 86% 12%, ${sky} 0%, ${middle} 60%, ${dark ? "#0C2435" : "#ECF6FA"} 100%)`;
}
