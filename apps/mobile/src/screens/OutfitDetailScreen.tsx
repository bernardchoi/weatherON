import { fitAdaptiveColumns } from "../theme/adaptiveColumns";
import { AppleWeatherFooter } from "../components/ProviderAttribution";
import React from "react";
import { Image, Platform, Pressable, StyleSheet, Text, RawText, View, useWindowDimensions } from "../localization/react-native";
import { ambientUiIcons } from "../ambientAssets";
import { AmbientControlSurface } from "../components/AmbientControlSurface";
import { triggerConfirmedSelectionHaptic } from "../utils/confirmedInteractionFeedback";
import { AppButton } from "../components/AppButton";
import { OutfitPrecipitationRow } from "../components/OutfitPrecipitationRow";
import { buildOutfitPreview, getOutfitOverviewGuidance, summarizeHomeOutfit } from "../utils/homeOutfitSummary";
import { useForecastNow } from "../hooks/useForecastNow";
import { OutfitMotionImage } from "../components/OutfitMotion";
import { AppScreen } from "../components/AppScreen";
import { CompletionStatus } from "../components/CompletionStatus";
import { Section } from "../components/Section";
import { SavedOutfitPreview } from "../components/SavedOutfitPreview";
import { getOutfitImageSource, uiIconAssets } from "../assets";
import type { P0ScreenProps } from "../navigation/types";
import { useAppTheme } from "../theme/AppThemeContext";
import { pageStyles } from "../theme/pageStyles";
import { useResponsiveLayout } from "../theme/responsiveLayout";
import { radius, semanticColor, spacing } from "../theme/tokens";
import { getOutfitSlotLabel, getOutfitVariantLabel } from "../utils/outfitLabels";
import { outfitSaveCompletionDurationMs, shouldShowOutfitSaveCompletion } from "../utils/outfitSaveCompletion";
import { LocalizationContext } from "../localization/LocalizationProvider";
import { translateText } from "../localization/localization";
import { formatDisplayClockTime } from "../localization/localization";
import { outfitPurposeLabel, type OutfitVisitPurpose } from "../utils/tripOutfit";

const AI_RECOMPOSE_VISIBLE = false;

export function OutfitDetailScreen({
  state,
  accountLinked,
  accountAuthStatus,
  termsRequiredAccepted,
  outfitSaved,
  savedOutfitSnapshot,
  outfitSavePending,
  outfitSaveMessage,
  wardrobeItems,
  accountGateResult,
  onNavigate,
  onOpenWardrobeAdd,
  onSetOutfitVisitPurpose,
  onRequireAccount,
  onDismissAccountGateResult,
  onGoBack,
}: P0ScreenProps) {
  const theme = useAppTheme();
  const [showReasons, setShowReasons] = React.useState(false);
  const [purposePanelKey, setPurposePanelKey] = React.useState<string | null>(null);
  const ambient = Platform.OS === "ios";
  const android = Platform.OS === "android";
  const forecastNow = useForecastNow();
  const outfitWeather = state.outfitContext?.weather ?? state.weather;
  const fullGuidance = android ? summarizeHomeOutfit(state.outfit.decisionText, forecastNow, outfitWeather.timezone) : "";
  const preview = android ? buildOutfitPreview(fullGuidance, state.outfitContext?.status) : undefined;
  const guidance = preview ? getOutfitOverviewGuidance(preview, state.outfitContext) : undefined;
  const { language } = React.use(LocalizationContext);
  const localize = (copy: string) => ambient || android ? translateText(copy, language) : copy;
  const { fontScale } = useWindowDimensions();
  const layout = useResponsiveLayout();
  const items = Object.entries(state.outfit.items).filter((entry) => Boolean(entry[1]));
  const androidLargeCopy = android && (layout.width < 350 || fontScale > 1.3);
  const usesWrappedItemGrid = items.length > 3;
  // The approved detail board compares the complete set in one rail. Keep
  // wrapping when width or text scale needs more room for unchanged labels.
  const outfitInnerWidth = Math.max(0, Math.min(layout.contentMaxWidth, layout.width) - 2 * layout.screenHorizontalPadding);
  const itemColumns = fitAdaptiveColumns(outfitInnerWidth, fontScale, { base: 30, text: 106 }, 12, 2);
  const comparisonRail = ambient && itemColumns === 2 && fontScale <= 1.15 && items.length <= 2;
  const comparisonImageHeight = layout.width >= 430 ? 116 : 104;
  const weatherReasons = buildWeatherReasons(state, theme, android).filter(reason => !android || !preview?.precipitation || reason.kind !== "umbrella");
  const ownedItemCount = wardrobeItems.filter((item) => item.owned).length;
  const native = ambient || android;
  const visibleTimeAdvice = state.outfit.timeAdvice.filter(item => item.text.trim().length > 0).slice(0, 3);
  const canSaveDirectly = accountLinked && termsRequiredAccepted;
  const needsTerms = accountLinked && !termsRequiredAccepted;
  const saveLabel = accountAuthStatus === "restoring" ? "계정 확인 중" : outfitSavePending ? "저장 중" : outfitSaved ? "저장 완료" : canSaveDirectly ? "코디 저장" : needsTerms ? "약관 동의 후 저장" : "계정 연결 후 저장";
  const wardrobeLabel = "내 옷장 보기";
  const journey = state.outfitContext?.journey;
  const choiceEnabled = Boolean(journey?.canChoosePurpose && onSetOutfitVisitPurpose);
  const purposePanelOpen = choiceEnabled && purposePanelKey === journey?.key;
  const purposeChoices: Array<OutfitVisitPurpose | null> = [null, "commute", "school", "travel", "outdoor", "formal", "daily"];
  // The pair shares the available card width. Longer localized labels and
  // large Dynamic Type get full-width actions instead of squeezed text.
  const actionTextWidth = Math.max(90, ...[saveLabel, wardrobeLabel].map(label => estimateActionTextWidth(localize(label))));
  const actionInnerWidth = Math.max(0, outfitInnerWidth - (ambient ? 24 : 48));
  const sideBySideActions = native && fontScale <= 1.3 && fitAdaptiveColumns(actionInnerWidth, fontScale, { base: 44, text: actionTextWidth }, 8, 2) === 2;
  const balancedLayout = native ? sideBySideActions ? "row" : "stack" : undefined;
  const [extraAdviceVisible, setExtraAdviceVisible] = React.useState(false);
  const extraAdvice = guidance ? [...new Set(fullGuidance.split(" · "))].filter(copy =>
    copy && copy !== preview?.precipitation && !guidance.advice.includes(copy) &&
    !(guidance.coverageNotice && copy === "일부 예보는 더 확인해 주세요")
  ) : [];
  const [saveCompletionVisible, setSaveCompletionVisible] = React.useState(false);
  const wasSavedRef = React.useRef(outfitSaved);
  const saveRequestedRef = React.useRef(false);
  const handledSaveResult = React.useRef<typeof accountGateResult>(null);

  React.useEffect(() => {
    const returnedFromSaveFlow =
      accountGateResult?.pendingAction === "save-outfit"
      && accountGateResult.returnTo === "C4";
    if (shouldShowOutfitSaveCompletion(wasSavedRef.current, outfitSaved, accountGateResult)) {
      setSaveCompletionVisible(true);
      if (ambient && outfitSaved && ((saveRequestedRef.current && !wasSavedRef.current) || (returnedFromSaveFlow && handledSaveResult.current !== accountGateResult))) {
        saveRequestedRef.current = false;
        handledSaveResult.current = accountGateResult;
        triggerConfirmedSelectionHaptic();
      }
    }
    wasSavedRef.current = outfitSaved;
    if (returnedFromSaveFlow) onDismissAccountGateResult();
  }, [accountGateResult, onDismissAccountGateResult, outfitSaved]);

  React.useEffect(() => {
    if (!saveCompletionVisible) return undefined;
    const timer = setTimeout(() => setSaveCompletionVisible(false), outfitSaveCompletionDurationMs);
    return () => clearTimeout(timer);
  }, [saveCompletionVisible]);

  const ownershipSummary = <>
          <View style={styles.recommendationHeader}>
            <View style={[styles.recommendationIconWrap, { backgroundColor: theme.cardStrong }, ambient && { backgroundColor: "transparent", borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border, borderRadius: 20, width: 36, height: 36 }]}>
              <Image source={ambient ? ambientUiIcons.check : uiIconAssets.check} style={[styles.recommendationIcon, { tintColor: theme.clear }, ambient && { width: 26, height: 26 }]} resizeMode="contain" />
            </View>
            <View style={styles.recommendationCopy}>
              <Text style={[styles.recommendationTitle, { color: theme.text }, ambient && pageStyles.body]}>추천 품목 {state.outfit.preparation.totalItemCount}개 중 {state.outfit.preparation.ownedItemCount}개 보유</Text>
              {!ambient ? <Text style={[styles.recommendationCaption, pageStyles.compactCaption, { color: theme.muted }]}>{`${localize(getOutfitVariantLabel(state.outfit.variant))} 중심의 규칙 기반 추천이에요. 보유 수는 날씨 적합도 점수가 아니에요.`}</Text> : null}
            </View>
          </View>
          {state.outfit.preparation.missingItemNames.length > 0 ? (
            <Text style={[pageStyles.compactCaption, { color: theme.warm }]}>추가 준비: {state.outfit.preparation.missingItemNames.map(name => Object.values(state.outfit.items).some(item => item?.name === name && item.source === "photo") ? name : localize(name)).join(", ")}</Text>
          ) : null}
          {state.outfit.preparation.rainProtectionGaps.length > 0 ? (
            <Text style={[pageStyles.compactCaption, { color: theme.warm }]}>온열 조건에 맞는 비 대응 품목이 부족해요: {state.outfit.preparation.rainProtectionGaps.map(slot => localize(slot === "outer" && state.outfit.preparation.needsWaterproofOuterwear ? "방수 겉옷" : getOutfitSlotLabel(slot))).join(", ")}. 별도 비 대비가 필요해요.</Text>
          ) : null}
  </>;

  const saveButton = <AppButton
    label={saveLabel}
    hapticFeedback={ambient ? "none" : "automatic"}
    onPress={() => { saveRequestedRef.current = true; onRequireAccount("save-outfit", "C4"); }}
    tone={outfitSaved ? "secondary" : "warning"}
    disabled={accountAuthStatus === "restoring" || outfitSaved || outfitSavePending}
    size="sm" balancedLayout={balancedLayout}
  />;
  const wardrobeButton = <AppButton label={wardrobeLabel} onPress={() => onNavigate("C2")} tone="secondary" variant="outlined" size="sm" balancedLayout={balancedLayout} />;

  return (
    <AppScreen
      title="코디 상세"
      titleStyle={ambient ? { fontSize: 26, lineHeight: 34, fontWeight: "700" } : undefined}
      stackedHeader={(ambient && (layout.width < 360 || fontScale > 1.3)) || androidLargeCopy}
      badge={android ? undefined : "추천 코디"}
      onBack={onGoBack}
      showWordmark={false}
      compactHeader
      contentPaddingTop={layout.weatherTopPadding}
      contentGap={android ? Math.min(layout.destinationContentGap, 10) : ambient ? Math.min(layout.destinationContentGap, 12) : layout.destinationContentGap}
      contentPaddingBottom={ambient ? 8 : 0}
      scrollFooter={<AppleWeatherFooter modified source={(state.outfitContext?.weather ?? state.weather).source} />}
    >
      {!android && state.outfitContext ? <Text style={[pageStyles.compactCaption, { color: theme.muted }]}>{state.outfitContext.status}{state.outfitContext.observedLabel ? <Text>{` · 관측 ${state.outfitContext.observedLabel}`}</Text> : null}</Text> : null}
      {journey ? <View testID="outfit-journey-context" style={{ gap: spacing.xs }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", columnGap: 8 }}>
          <Text style={[pageStyles.compactCaption, { color: theme.muted, flexShrink: 1 }]}>{journey.label}{journey.referenceApplied ? <Text>{ " · 최근 코디 참고" }</Text> : null}</Text>
          {choiceEnabled ? <Pressable testID="outfit-visit-purpose-toggle" accessibilityRole="button" accessibilityState={{ expanded: purposePanelOpen }} onPress={() => setPurposePanelKey(purposePanelOpen ? null : journey.key)} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 4 }}>
            <Text style={{ color: theme.clear }}>{purposePanelOpen ? "닫기" : "방문 목적 선택"}</Text>
          </Pressable> : null}
        </View>
        {purposePanelOpen ? <View testID="outfit-visit-purpose-options" style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {purposeChoices.map(value => {
            const selected = (journey.manualPurpose ?? null) === value;
            const label = value === "outdoor" ? "운동·야외활동" : value === "daily" ? "일상·관람" : value ? outfitPurposeLabel(value) : "자동";
            return <Pressable key={value ?? "auto"} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => { onSetOutfitVisitPurpose?.(value); setPurposePanelKey(null); }}
              style={{ minHeight: 44, minWidth: 0, flexBasis: fontScale > 1.3 || layout.width < 360 ? "100%" : "48%", flexGrow: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 8, paddingVertical: 6, borderRadius: radius.sm, borderWidth: 1, borderColor: selected ? theme.clear : theme.border, backgroundColor: selected ? theme.cardStrong : "transparent" }}>
              <Text style={[pageStyles.compactCaption, { color: selected ? theme.clear : theme.text, textAlign: "center" }]}>{label}</Text>
            </Pressable>;
          })}
        </View> : null}
      </View> : null}
      {savedOutfitSnapshot ? <SavedOutfitPreview snapshot={savedOutfitSnapshot} /> : null}
      <Section compact={android} contentGap={android ? 10 : undefined} title={ambient ? state.outfit.decisionText : "오늘 입기 좋은 세트"} caption={ambient || android ? undefined : state.outfit.decisionText} titleStyle={ambient ? { fontSize: 23, lineHeight: 32, fontWeight: "700" } : undefined} accent="clear">
        {guidance ? <View testID="android-outfit-detail-guidance" style={{ gap: spacing.xs }}>
          {guidance.advice.map((copy, index) => (
            <Text key={copy} style={[index === 0 ? pageStyles.body : pageStyles.compactCaption, { color: theme.text }, index === 0 && { fontWeight: "700" }]}>{copy}</Text>
          ))}
          <OutfitPrecipitationRow testID="android-outfit-detail-precipitation" forecast={preview?.precipitation} theme={theme} />
          {guidance.coverageNotice ? <Text style={[pageStyles.compactCaption, { color: theme.muted }]}>{guidance.coverageNotice}</Text> : null}
        </View> : null}
        <View style={[styles.outfitRail, android && { columnGap: 12, rowGap: 8 }, ambient && { columnGap: 12, rowGap: 18, alignItems: "flex-start" }, comparisonRail && { flexWrap: "nowrap", columnGap: 10 }]}>
          {items.map(([slot, item]) => {
            const imageSource = getOutfitImageSource(item?.imageUrl);
            return item ? (
              <View
                key={slot}
                accessible
                accessibilityLabel={`${getOutfitSlotLabel(slot)} ${item.name} · ${item.owned ? "보유" : ambient ? "미보유" : "추가 준비"}`}
                style={[
                  styles.outfitMiniTile,
                  usesWrappedItemGrid
                    ? styles.outfitMiniTileGrid
                    : styles.outfitMiniTileFlexible,
                  {
                    minHeight: ambient || android ? 0 : layout.outfitDetailCardMinHeight,
                    backgroundColor: theme.cardMuted,
                    borderColor: theme.border,
                  },
                  android && { paddingVertical: 6, paddingHorizontal: 6, borderWidth: StyleSheet.hairlineWidth },
                  ambient && { backgroundColor: "transparent", borderWidth: 0, padding: 0, justifyContent: "flex-start", width: itemColumns === 1 ? "100%" : "47%", flexGrow: 0, flexShrink: 0, flexBasis: itemColumns === 1 ? "100%" : "47%" },
                  android && { width: itemColumns === 1 ? "100%" : "47%", flexGrow: 0, flexShrink: 0, flexBasis: itemColumns === 1 ? "100%" : "47%" },
                  comparisonRail && { width: undefined, flexBasis: 0, flexGrow: 1 },
                ]}
              >
                <View
                  style={[
                    styles.outfitImageFrame,
                    { height: ambient ? (comparisonRail ? comparisonImageHeight : layout.height >= 900 ? 168 : 150) : layout.outfitDetailImageHeight, backgroundColor: semanticColor(theme, "outfitImageSurface"), borderRadius: radius.md },
                  ]}
                >
                  {imageSource ? (
                    <OutfitMotionImage outfitItemId={item.id} imageKey={item.imageUrl}
                      source={imageSource}
                      style={[styles.outfitImage, { height: ambient ? (comparisonRail ? comparisonImageHeight * (slot === "shoes" ? 0.70 : slot === "accessory" ? 0.65 : 0.96) : slot === "shoes" ? 108 : slot === "accessory" ? 100 : layout.height >= 900 ? 164 : 146) : Math.max(40, layout.outfitDetailImageHeight - 4) }]}
                      resizeMode="contain"
                    />
                  ) : (
                    <Image source={uiIconAssets.shirt} style={[styles.outfitFallbackIcon, { tintColor: theme.clear }]} resizeMode="contain" />
                  )}
                </View>
                <Text style={[styles.itemSlot, pageStyles.compactCaption, { color: theme.clear }]} numberOfLines={ambient || android ? undefined : 1}>{getOutfitSlotLabel(slot)}</Text>
                {(ambient || android) && item.source === "photo" ? <RawText style={[pageStyles.compactCaption, { color: theme.text, textAlign: "center" }]}>{item.name}</RawText> : <Text style={[pageStyles.compactCaption, { color: theme.text, textAlign: ambient ? "center" : undefined }]}>{item.name}</Text>}
                <View style={ambient ? { flexDirection: "row", alignItems: "center", flexWrap: "wrap", justifyContent: "center", gap: 5, borderRadius: 14, backgroundColor: theme.cardMuted, paddingHorizontal: 10, paddingVertical: 5 } : undefined}>
                  {ambient && item.owned ? <Image source={ambientUiIcons.check} style={{ width: 16, height: 16, tintColor: item.owned ? theme.muted : theme.warm }} /> : null}
                  <Text style={[pageStyles.compactCaption, { color: item.owned ? theme.muted : theme.warm }]}>{item.owned ? "보유" : ambient ? "미보유" : "추가 준비"}</Text>
                </View>
              </View>
            ) : null;
          })}
        </View>
        <View testID="outfit-detail-lower" style={{ gap: ambient ? 10 : android ? 10 : spacing.md }}>
        {ambient ? <View style={{ gap: 8, paddingTop: 12, paddingBottom: 2, borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.border }}>
          {ownershipSummary}
          <AppButton label="아이템 추가" onPress={onOpenWardrobeAdd} tone="secondary" variant="outlined" size="sm" />
        </View> : null}
        {visibleTimeAdvice.length > 0 ? <View testID="outfit-detail-time-advice" style={{ gap: ambient ? 4 : spacing.sm }}>
        <View style={styles.detailHeading}>
          <Text style={[styles.detailTitle, { color: theme.text }, ambient && pageStyles.sectionTitle]}>이 시간엔 이렇게 입어요</Text>
          <Text style={[styles.detailCaption, pageStyles.compactCaption, { color: theme.muted }]}>앞으로 3시간</Text>
        </View>
        <View style={[styles.timeAdviceRow, androidLargeCopy && { flexDirection: "column", flexWrap: "nowrap", alignItems: "stretch" }, ambient && { flexDirection: "column", flexWrap: "nowrap", alignItems: "stretch", width: "100%", gap: 0 }]}>
          {visibleTimeAdvice.map((item) => {
            const weatherHour = (android ? outfitWeather : state.weather).hourly.find((hour) => hour.time === item.time);
            const androidRainKnown = weatherHour?.available?.rainProbability !== false && Number.isFinite(weatherHour?.rainProbabilityPct);
            const presentation = getTimeAdvicePresentation(android && !androidRainKnown ? 0 : weatherHour?.rainProbabilityPct ?? 0, weatherHour?.tempC ?? state.weather.current.tempC, theme);
            const androidAdvice = android
              ? buildOutfitPreview(summarizeHomeOutfit(item.text, forecastNow, outfitWeather.timezone)).advice.slice(0, 2)
              : [];
            const timeAdvice = android
              ? androidAdvice.length ? androidAdvice.join("\n") : "코디 예보 확인 필요"
              : presentation.copy;
            return (
              <View
                key={item.time}
                accessible
                accessibilityLabel={`${formatAdviceTime(item.time)} ${ambient ? item.text : timeAdvice}`}
                style={[styles.timeAdviceCard, { backgroundColor: theme.cardMuted, borderColor: theme.border }, androidLargeCopy && { flex: 0, minWidth: 0, minHeight: 0 }, ambient && { flexGrow: 0, flexShrink: 0, flexBasis: "auto", width: "100%", backgroundColor: "transparent", borderWidth: 0, borderTopWidth: StyleSheet.hairlineWidth, borderRadius: 0, minHeight: 0, paddingHorizontal: 0, paddingVertical: 10, gap: 6 }]}
              >
                {ambient ? <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
                  <Image source={presentation.icon === uiIconAssets.rain ? ambientUiIcons.umbrella : presentation.icon === uiIconAssets.shirt ? ambientUiIcons.tabOutfit : ambientUiIcons.check} style={{ width: 28, height: 28, tintColor: presentation.color }} resizeMode="contain" />
                  <Text style={[pageStyles.body, { color: theme.text, flex: 1, minWidth: 0 }]}>{item.text}</Text>
                  <Text style={[pageStyles.body, { color: theme.muted, ...(fontScale > 1.3 || layout.width < 360 ? { width: "100%" as const, paddingLeft: 40 } : {}) }]}>{formatAdviceTime(item.time)}</Text>
                </View> : <>
                <View style={styles.timeAdviceHeader}>
                  <Image source={presentation.icon} style={[styles.timeAdviceIcon, ambient && { width: 26, height: 26 }, { tintColor: presentation.color }]} resizeMode="contain" />
                  <Text style={[styles.timeAdviceTime, ambient ? pageStyles.body : pageStyles.compactCaption, { color: theme.gold }]}>{formatAdviceTime(item.time)}</Text>
                </View>
                <Text style={[pageStyles.compactCaption, styles.timeAdviceCopy, ambient && { ...pageStyles.body, minHeight: 0 }, { color: theme.text }]}>{timeAdvice}</Text>
                </>}
              </View>
            );
          })}
        </View>
        </View> : null}

        {android && extraAdvice.length ? <View style={{ gap: spacing.xs }}>
          <AppButton label={extraAdviceVisible ? "추가 코디 조언 접기" : "추가 코디 조언 보기"} onPress={() => setExtraAdviceVisible(value => !value)} tone="secondary" size="sm" />
          {extraAdviceVisible ? extraAdvice.map(copy => <Text key={copy} style={[pageStyles.compactCaption, { color: theme.muted }]}>{copy}</Text>) : null}
        </View> : null}
        <View style={[styles.recommendationPanel, { backgroundColor: theme.cardMuted, borderColor: theme.border }, ambient && { backgroundColor: "transparent", borderWidth: 0, padding: 0, gap: 6 }]}>
          {!ambient ? <>
          {ownershipSummary}
          </> : <Pressable testID="outfit-weather-reasons-toggle" accessibilityRole="button" accessibilityState={{ expanded: showReasons }} onPress={() => setShowReasons(value => !value)}
            style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={[pageStyles.sectionTitle, { color: theme.text }]}>날씨 근거</Text>
            <Text style={{ color: theme.clear }}>{showReasons ? "닫기" : "열기"}</Text>
          </Pressable>}
          {(!ambient || showReasons) && <View style={[styles.reasonGrid, androidLargeCopy && { flexDirection: "column", flexWrap: "nowrap", alignItems: "stretch" }, ambient && { flexDirection: "column", flexWrap: "nowrap", alignItems: "stretch", width: "100%", gap: 0 }]}>
            {weatherReasons.map((reason) => (
              <View key={reason.label} style={[styles.reasonTile, { backgroundColor: theme.card, borderColor: theme.border }, androidLargeCopy && { flex: 0, minWidth: 0 }, ambient && { flexGrow: 0, flexShrink: 0, flexBasis: "auto", width: "100%", backgroundColor: "transparent", borderWidth: 0, borderTopWidth: StyleSheet.hairlineWidth, borderRadius: 0, minHeight: 0, paddingVertical: 10, paddingHorizontal: 0, gap: 6 }]}>
                {ambient ? <>
                  <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                    <Image source={ambientUiIcons[reason.kind]} style={{ width: 26, height: 26, tintColor: theme.muted }} resizeMode="contain" />
                    <Text style={[pageStyles.body, { color: theme.muted, flexGrow: 1 }]}>{reason.label}</Text>
                    <Text style={{ color: theme.text, fontSize: 23, lineHeight: 30, fontWeight: "600" }}>{reason.value}</Text>
                  </View>
                  {(state.outfitContext || reason.kind !== "wind") ? <Text style={[pageStyles.body, { color: theme.muted, paddingLeft: 38 }]}>{reason.detail}</Text> : null}
                </> : <>
                <View style={styles.reasonLabelRow}>
                  <Image source={android ? ambientUiIcons[reason.kind] : reason.icon} style={[styles.reasonIcon, { tintColor: reason.color }]} resizeMode="contain" />
                  <Text numberOfLines={android ? undefined : 1} style={[styles.reasonLabel, pageStyles.compactCaption, { color: theme.subtle }]}>{reason.label}</Text>
                </View>
                <Text style={[styles.reasonValue, { color: theme.text }, ambient && { fontSize: 23, lineHeight: 30, fontWeight: "600" }]} numberOfLines={android ? undefined : 1}>{reason.value}</Text>
                <Text style={[pageStyles.compactCaption, styles.reasonDetail, { color: theme.muted }]}>{reason.detail}</Text>
                </>}
              </View>
            ))}
          </View>}
        </View>
        </View>
      </Section>

      {AI_RECOMPOSE_VISIBLE ? (
        <Section title="AI 추천 변경" caption="대화형 재구성 기능 준비 영역" accent="sky">
          <View style={[styles.resultBox, { backgroundColor: theme.cardMuted, borderColor: theme.border }]}>
            <Text style={[styles.resultTitle, { color: theme.clear }]}>원하는 방향을 말하면 추천 구성을 다시 제안</Text>
            <Text style={[styles.resultCopy, { color: theme.muted }]}>출시 전 검증까지 숨김 처리</Text>
          </View>
        </Section>
      ) : null}

      <AmbientControlSurface style={ambient ? styles.compactSaveSurface : undefined}>
      <Section title="저장 및 내 옷장" caption={native ? `보유 ${ownedItemCount}개 · 추천 반영` : `보유 ${ownedItemCount}개 · 추천에 반영됨`} accent="clear" compact contentGap={spacing.xs}>
        <Text style={[pageStyles.compactCaption, { color: theme.muted }]}>{native ? "최근 코디 1개만 이 기기에 저장해요." : "가장 최근 코디 1개를 이 기기에 보관해요. 다시 저장하면 이전 코디를 대체해요."}</Text>
        <CompletionStatus
          visible={saveCompletionVisible}
          compact
          title="코디 저장 완료"
          message="저장 시점의 코디를 이 기기에 보관했어요"
        />
        {native ? <>
          <View testID="outfit-detail-save-actions" style={[styles.balancedActionGroup, { flexDirection: sideBySideActions ? "row" : "column" }]}>
            {saveButton}
            {wardrobeButton}
          </View>
          {android ? <AppButton label="아이템 추가" onPress={onOpenWardrobeAdd} tone="secondary" variant="outlined" size="sm" balancedLayout="stack" /> : null}
        </> : <>
          {saveButton}
          <View style={styles.actions}>
            {wardrobeButton}
            <AppButton label="아이템 추가" onPress={onOpenWardrobeAdd} tone="secondary" variant="outlined" size="sm" />
          </View>
        </>}
        {outfitSaveMessage ? <Text accessibilityRole="alert" style={[pageStyles.compactCaption, { color: theme.warm }]}>{localize(outfitSaveMessage)}</Text> : null}
      </Section>
      </AmbientControlSurface>
    </AppScreen>
  );
}

// Caption-sized labels: conservative width estimate; wrapping remains enabled.
function estimateActionTextWidth(label: string): number {
  if (typeof label !== "string") return 90;
  return [...label].reduce((width, character) => width + (/[^\x00-\x7F]/u.test(character) ? 14 : character === " " ? 4 : 8), 0);
}

const styles = StyleSheet.create({
  compactSaveSurface: { paddingVertical: 10 },
  balancedActionGroup: { alignItems: "stretch", gap: 8 },
  detailHeading: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  detailTitle: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "900",
  },
  detailCaption: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "800",
  },
  timeAdviceRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  timeAdviceCard: {
    minWidth: 88,
    minHeight: 74,
    flex: 1,
    justifyContent: "center",
    gap: 7,
    padding: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  timeAdviceHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  timeAdviceIcon: {
    width: 15,
    height: 15,
  },
  timeAdviceTime: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "900",
  },
  timeAdviceCopy: {
    minHeight: 34,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "800",
  },
  outfitRail: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: spacing.xs,
    rowGap: spacing.xs,
  },
  outfitMiniTile: {
    minWidth: 0,
    minHeight: 86,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    padding: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  outfitMiniTileFlexible: {
    flex: 1,
  },
  outfitMiniTileGrid: {
    width: "23.5%",
  },
  outfitImageFrame: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
    overflow: "hidden",
  },
  outfitImage: {
    width: "92%",
  },
  outfitFallbackIcon: {
    width: 24,
    height: 24,
  },
  itemSlot: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
  },
  recommendationPanel: {
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  recommendationHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  recommendationIconWrap: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
  },
  recommendationIcon: {
    width: 19,
    height: 19,
  },
  recommendationCopy: {
    minWidth: 0,
    flex: 1,
    gap: 2,
  },
  recommendationTitle: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "900",
  },
  recommendationCaption: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "800",
  },
  reasonGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  reasonTile: {
    minWidth: 88,
    minHeight: 82,
    flex: 1,
    gap: 3,
    padding: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  reasonLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  reasonIcon: {
    width: 14,
    height: 14,
  },
  reasonLabel: {
    minWidth: 0,
    flex: 1,
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "900",
  },
  reasonValue: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "900",
  },
  reasonDetail: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "700",
  },
  resultBox: {
    gap: 4,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  resultTitle: {
    fontSize: 14,
    fontWeight: "900",
  },
  resultCopy: {
    fontSize: 12,
    lineHeight: 18,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.xs,
    flexWrap: "wrap",
  },
});

function buildWeatherReasons(state: P0ScreenProps["state"], theme: ReturnType<typeof useAppTheme>, android = false) {
  const weather = state.outfitContext?.weather ?? state.weather;
  const androidWeatherKnown = weather.source !== "fallback" && !weather.locationUnverified;
  const validChance = (value: number) => Number.isFinite(value) && value >= 0 && value <= 100;
  const observedRain = [
    ...(weather.current.rainProbabilityAvailable !== false ? [weather.current.rainProbabilityPct] : []),
    ...weather.hourly.filter(hour => hour.available?.rainProbability !== false).map(hour => hour.rainProbabilityPct),
  ].filter(validChance);
  const rainProbability = android ? Math.max(0, ...observedRain) : getRainSignalPct(state);
  const androidRainUnknown = android && (!androidWeatherKnown || !observedRain.length ||
    (rainProbability === 0 && (weather.current.rainProbabilityAvailable === false || !validChance(weather.current.rainProbabilityPct) ||
      weather.hourly.some(hour => hour.available?.rainProbability === false || !validChance(hour.rainProbabilityPct)))));
  const windSpeed = (android ? weather : state.weather).current.windMs;
  const androidWindUnknown = android && (!androidWeatherKnown || weather.current.windAvailable === false || !Number.isFinite(windSpeed) || windSpeed < 0);
  const feelsLikeDelta = Math.round(state.weather.current.feelsLikeC - state.weather.current.tempC);
  return [
    {
      kind: "temperature" as const,
      label: state.outfitContext?.temperature?.basis === "air" ? "현재 기온" : "체감 온도",
      value: state.outfitContext ? state.outfitContext.temperature ? `${Math.round(state.outfitContext.temperature.value)}도` : "확인 필요" : `${Math.round(state.weather.current.feelsLikeC)}도`,
      detail: state.outfitContext ? !state.outfitContext.temperature ? "온도 정보 없음" : state.outfitContext.currentBasis === "forecast" ? state.outfitContext.reliable ? "제공된 예보 기준" : "최근 예보" : !state.outfitContext.reliable ? "최근 관측 기준" : state.outfitContext.temperature.basis === "air" ? "현재 기온 기준" : "현재 체감 기준" : feelsLikeDelta === 0
        ? "딱 쾌적해요"
        : feelsLikeDelta > 0
          ? `${feelsLikeDelta}도 더 더워요`
          : `${Math.abs(feelsLikeDelta)}도 더 선선해요`,
      icon: uiIconAssets.uv,
      color: theme.gold,
    },
    {
      kind: "umbrella" as const,
      label: "비 가능성",
      value: androidRainUnknown || (state.outfitContext && (!state.outfitContext.reliable || !state.outfitContext.complete)) ? "예보 확인 필요" : rainProbability > 0 ? `최대 ${Math.round(rainProbability)}%` : android ? "0%" : "비 없음",
      detail: androidRainUnknown ? "강수 확률 확인 중" : state.outfitContext ? state.outfitContext.status : rainProbability >= 50 ? "우산 챙겨요" : rainProbability > 0 ? "가벼운 비예요" : "비 걱정 없어요",
      icon: uiIconAssets.rain,
      color: rainProbability >= 50 ? theme.sky : theme.clear,
    },
    {
      kind: "wind" as const,
      label: "바람",
      value: androidWindUnknown ? "—" : `${formatWindSpeed(windSpeed)}m/s`,
      detail: androidWindUnknown ? "바람 정보 없음" : windSpeed >= 8 ? "바람이 세요" : windSpeed >= 4 ? "산들바람이에요" : "바람이 잔잔해요",
      icon: uiIconAssets.wind,
      color: windSpeed >= 8 ? theme.gold : theme.sky,
    },
  ];
}

function getRainSignalPct(state: P0ScreenProps["state"]) {
  const weather = state.outfitContext?.weather ?? state.weather;
  return Math.round(
    Math.max(
      weather.current.rainProbabilityPct,
      ...weather.hourly.map((item) => item.rainProbabilityPct),
    ),
  );
}

function formatAdviceTime(value: string) {
  return formatDisplayClockTime(value);
}

function getTimeAdvicePresentation(rainProbabilityPct: number, tempC: number, theme: ReturnType<typeof useAppTheme>) {
  if (rainProbabilityPct >= 60) {
    return { copy: "우산·방수 챙겨요", icon: uiIconAssets.rain, color: theme.sky };
  }
  if (tempC < 18) {
    return { copy: "겉옷을 더해요", icon: uiIconAssets.shirt, color: theme.gold };
  }
  return { copy: "지금 세트 그대로", icon: uiIconAssets.check, color: theme.success };
}

function formatWindSpeed(value: number) {
  return value >= 10 ? Math.round(value).toString() : value.toFixed(1);
}
