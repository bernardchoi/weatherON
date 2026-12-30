import React from "react";
import { RawText, StyleSheet, Text, View, useWindowDimensions } from "../localization/react-native";
import type { OutfitRecommendation } from "@weatheron/shared";
import { useAmbientReadingSurface } from "./AmbientReadingSurface";
import { getOutfitImageSource } from "../assets";
import { FeedbackPressable } from "./FeedbackPressable";
import { useAppTheme } from "../theme/AppThemeContext";
import { pageStyles } from "../theme/pageStyles";
import { useResponsiveLayout } from "../theme/responsiveLayout";
import { radius, semanticColor, spacing } from "../theme/tokens";
import { AmbientReveal } from "./AmbientReveal";
import { OutfitMotionImage } from "./OutfitMotion";

type OutfitGridProps = {
  outfit: OutfitRecommendation;
  maxItems?: number;
  mainVisual?: boolean;
  compact?: boolean;
  dense?: boolean;
  onePage?: boolean;
  singleRow?: boolean;
  onItemPress?: (slot: string) => void;
};

const slotLabel: Record<string, string> = {
  outer: "겉옷",
  top: "상의",
  bottom: "하의",
  shoes: "신발",
  accessory: "소품",
};

export function OutfitGrid({ outfit, maxItems, mainVisual = false, compact = false, dense = false, onePage = false, singleRow = false, onItemPress }: OutfitGridProps) {
  const theme = useAppTheme();
  const ambient = useAmbientReadingSurface();
  const { width, contentMaxWidth, screenHorizontalPadding } = useResponsiveLayout();
  const { fontScale } = useWindowDimensions();
  const entries = Object.entries(outfit.items)
    .filter(([, item]) => Boolean(item))
    .slice(0, maxItems);
  const showcase = mainVisual && entries.length > 0;
  const isExtra = (slot: string) => slot === "shoes" || slot === "accessory";
  const garments = entries.filter(([slot]) => !isExtra(slot));
  const extras = entries.filter(([slot]) => isExtra(slot));
  // The reading pane can be much narrower than the window in split layouts.
  const padding = compact ? spacing.sm : spacing.md;
  const gridWidth = Math.min(width, contentMaxWidth) - 2 * (screenHorizontalPadding + padding);
  const columns = Math.max(garments.length, 1);
  const columnWidth = (gridWidth - (columns - 1) * spacing.sm) / columns;
  const stackGarments = columnWidth < 92 * Math.max(1, fontScale);
  const garmentHeight = Math.min(compact ? 116 : 156, Math.round(columnWidth * 1.25));
  const thumbnailSize = compact ? 46 : 54;
  const stackExtras = gridWidth < (thumbnailSize + spacing.sm + 80 * fontScale) * 2 + spacing.sm;
  const inlineLabels = gridWidth >= thumbnailSize + spacing.sm + 66 * fontScale;

  function renderItem([slot, item]: typeof entries[number], index: number) {
    if (!item) return null;
    const imageSource = getOutfitImageSource(item.imageUrl);
    const extra = showcase && isExtra(slot);
    const thumbnail = showcase && (extra || stackGarments);
    const inline = thumbnail && inlineLabels;
    const imageHeight = thumbnail ? thumbnailSize
      : showcase ? garmentHeight
      : ambient ? width < 390 ? 106 : 118
      : singleRow ? 54 : 100;
    const ItemName = item.source === "photo" ? RawText : Text;
    const slotText = (
      <Text
        style={[pageStyles.compactCaption, { color: ambient ? theme.muted : theme.clear }]}
        numberOfLines={showcase ? undefined : 1}
      >{slotLabel[slot] ?? "아이템"}</Text>
    );
    const name = (
      <ItemName style={[
        styles.itemName,
        dense && styles.itemNameDense,
        onePage && styles.itemNameOnePage,
        singleRow && styles.itemNameSingleRow,
        ambient && styles.readingName,
        showcase && !extra && styles.garmentName,
        showcase && !thumbnail && garments.length === 3 && styles.layerName,
        inline && styles.inlineName,
        { color: theme.text },
      ]}>{item.name}</ItemName>
    );
    return (
      <FeedbackPressable
        key={slot}
        accessibilityLabel={`${slotLabel[slot] ?? "아이템"} ${item.name}${onItemPress ? " 상세 보기" : ""}`}
        accessibilityRole={onItemPress ? "button" : undefined}
        disabled={!onItemPress}
        onPress={onItemPress ? () => onItemPress(slot) : undefined}
        style={[
          pageStyles.unboxed,
          showcase ? styles.showcaseItem : [
            styles.itemCell,
            dense && styles.itemCellDense,
            onePage && styles.itemCellOnePage,
            singleRow && styles.itemCellSingleRow,
            ambient && styles.readingCell,
            ambient && fontScale > 1.5 && styles.fullWidth,
          ],
          inline && styles.inline,
          showcase && (extra ? stackExtras : stackGarments) && styles.stackedItem,
        ]}
      >
        <AmbientReveal testID={`outfit-image-${slot}`} order={index}
          style={[
            styles.imageWell,
            { height: imageHeight },
            showcase && theme.name === "dark" && {
              backgroundColor: semanticColor(theme, "outfitImageSurface"),
              borderRadius: extra ? radius.pill : radius.md,
              padding: 3,
            },
            showcase ? thumbnail && { width: imageHeight } : {
              backgroundColor: semanticColor(theme, "outfitImageSurface"),
              borderRadius: radius.md,
              padding: spacing.xs,
            },
          ]}
        >
          {imageSource ? (
            <OutfitMotionImage outfitItemId={item.id} imageKey={item.imageUrl}
              source={imageSource}
              style={showcase ? styles.showcaseImage : {
                width: ambient && slot === "bottom" ? "74%" : "92%",
                height: ambient ? slot === "shoes" ? imageHeight * 0.70 : slot === "accessory" ? imageHeight * 0.65 : imageHeight - spacing.md : singleRow ? 42 : 86,
              }}
              resizeMode="contain"
            />
          ) : null}
        </AmbientReveal>
        {inline ? <View style={styles.inlineCopy}>{slotText}{name}</View> : slotText}
        {!inline && name}
      </FeedbackPressable>
    );
  }

  if (!showcase) {
    return (
      <View style={[styles.outfitGrid, singleRow && styles.outfitGridSingleRow]}>
        {entries.map(renderItem)}
      </View>
    );
  }

  return (
    <View style={[
      styles.showcase,
      { backgroundColor: theme.card, padding },
      stackGarments && styles.stacked,
    ]}>
      {garments.map(renderItem)}
      {extras.length > 0 ? (
        <View style={[
          styles.extras,
          garments.length > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.border, paddingTop: spacing.sm },
          stackExtras && styles.stacked,
        ]}>
          {extras.map((entry, index) => renderItem(entry, garments.length + index))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  showcase: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    borderRadius: radius.xl,
  },
  showcaseItem: {
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 0,
    alignItems: "center",
    gap: spacing.xs,
    borderRadius: 0,
  },
  showcaseImage: { width: "100%", height: "100%" },
  garmentName: { fontSize: 15, lineHeight: 21, fontWeight: "600" },
  layerName: { fontSize: 14, lineHeight: 19 },
  extras: {
    width: "100%",
    flexDirection: "row",
    gap: spacing.sm,
  },
  inline: { flexDirection: "row", gap: spacing.sm },
  inlineCopy: { flex: 1, minWidth: 0, gap: 2 },
  inlineName: { textAlign: "left", fontWeight: "600" },
  stackedItem: { flexBasis: "auto", flexGrow: 0 },
  stacked: { flexDirection: "column", flexWrap: "nowrap" },
  outfitGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: spacing.sm,
    rowGap: spacing.sm,
  },
  outfitGridSingleRow: {
    flexWrap: "nowrap",
    columnGap: 5,
    rowGap: 0,
  },
  itemCell: {
    flexBasis: "48%",
    flexGrow: 1,
    maxWidth: "49%",
    minHeight: 142,
    gap: 7,
    borderRadius: 0,
  },
  itemCellDense: { gap: 5 },
  itemCellOnePage: { gap: 4 },
  itemCellSingleRow: { flexBasis: 0, maxWidth: undefined, minHeight: 102, gap: 2 },
  readingCell: { gap: 3, minHeight: 0, alignItems: "center" },
  fullWidth: { flexBasis: "100%", maxWidth: "100%" },
  imageWell: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  readingName: { fontSize: 14, lineHeight: 19, textAlign: "center" },
  itemName: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "500",
  },
  itemNameDense: {
    fontSize: 13,
    lineHeight: 17,
  },
  itemNameOnePage: {
    fontSize: 12,
    lineHeight: 15,
  },
  itemNameSingleRow: {
    fontSize: 10,
    lineHeight: 13,
  },
});
