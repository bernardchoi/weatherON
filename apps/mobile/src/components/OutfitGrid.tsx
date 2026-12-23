import React from "react";
import { RawText, StyleSheet, Text, View } from "../localization/react-native";
import type { OutfitRecommendation } from "@weatheron/shared";
import { useAmbientReadingSurface } from "./AmbientReadingSurface";
import { useWindowDimensions } from "../localization/react-native";
import { getOutfitImageSource } from "../assets";
import { FeedbackPressable } from "./FeedbackPressable";
import { useAppTheme } from "../theme/AppThemeContext";
import { pageStyles } from "../theme/pageStyles";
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
  const { width, height, fontScale } = useWindowDimensions();
  const imageHeight = ambient && mainVisual ? compact ? (width < 360 ? 86 : 96) : height >= 900 ? 116 : width < 360 ? 100 : 110 : width < 390 ? 106 : 118;
  const entries = Object.entries(outfit.items)
    .filter(([, item]) => Boolean(item))
    .slice(0, maxItems);
  return (
    <View style={[styles.outfitGrid, onePage ? styles.outfitGridOnePage : null, singleRow ? styles.outfitGridSingleRow : null, ambient && mainVisual && { rowGap: 8 }]}>
      {entries.map(([slot, item], index) => {
        const imageSource = getOutfitImageSource(item?.imageUrl);
        return item ? (
          <FeedbackPressable
            key={slot}
            accessibilityLabel={`${slotLabel[slot] ?? "아이템"} ${item.name}${onItemPress ? " 상세 보기" : ""}`}
            accessibilityRole={onItemPress ? "button" : undefined}
            disabled={!onItemPress}
            onPress={onItemPress ? () => onItemPress(slot) : undefined}
            style={[
              styles.itemCell,
              compact ? styles.itemCellCompact : null,
              dense ? styles.itemCellDense : null,
              onePage ? styles.itemCellOnePage : null,
              singleRow ? styles.itemCellSingleRow : null,
              { backgroundColor: theme.cardMuted, borderColor: theme.border },
              { ...pageStyles.unboxed, borderRadius: 0, padding: 0, minHeight: singleRow ? 102 : 142 },
              ambient && { gap: 3, minHeight: 0, alignItems: "center", ...(fontScale > 1.5 ? { flexBasis: "100%", maxWidth: "100%" } : {}) },
            ]}
          >
            <AmbientReveal testID={`outfit-image-${slot}`} order={index}
              style={[
                styles.imageWell,
                compact ? styles.imageWellCompact : null,
                dense ? styles.imageWellDense : null,
                onePage ? styles.imageWellOnePage : null,
                singleRow ? styles.imageWellSingleRow : null,
                { backgroundColor: theme.cardMuted },
                { height: singleRow ? 54 : 100, borderRadius: 18 },
                ambient && { height: imageHeight, width: "100%" },
                { backgroundColor: semanticColor(theme, "outfitImageSurface"), borderRadius: radius.md, padding: spacing.xs },
              ]}
            >
              {imageSource ? (
                <OutfitMotionImage outfitItemId={item.id} imageKey={item.imageUrl}
                  source={imageSource}
                  style={[
                    styles.itemImage,
                    compact ? styles.itemImageCompact : null,
                    dense ? styles.itemImageDense : null,
                    onePage ? styles.itemImageOnePage : null,
                    singleRow ? styles.itemImageSingleRow : null,
                    { height: singleRow ? 42 : 86 },
                    ambient && { height: slot === "shoes" ? imageHeight * 0.70 : slot === "accessory" ? imageHeight * 0.65 : imageHeight - spacing.md, width: slot === "bottom" ? "74%" : "92%" },
                  ]}
                  resizeMode="contain"
                />
              ) : null}
            </AmbientReveal>
            <Text style={[styles.itemSlot, singleRow ? styles.itemSlotSingleRow : null, pageStyles.compactCaption, { color: ambient ? theme.muted : theme.clear }]} numberOfLines={ambient && mainVisual ? undefined : 1}>{slotLabel[slot] ?? "아이템"}</Text>
            {item.source === "photo" ? <RawText style={[styles.itemName,
                { fontWeight: "500" }, dense ? styles.itemNameDense : null, onePage ? styles.itemNameOnePage : null, singleRow ? styles.itemNameSingleRow : null, { color: theme.text }, ambient && { fontSize: 14, lineHeight: 19, textAlign: "center" }]}>{item.name}</RawText> : <Text style={[styles.itemName,
                { fontWeight: "500" }, dense ? styles.itemNameDense : null, onePage ? styles.itemNameOnePage : null, singleRow ? styles.itemNameSingleRow : null, { color: theme.text }, ambient && { fontSize: 14, lineHeight: 19, textAlign: "center" }]}>{item.name}</Text>}
          </FeedbackPressable>
        ) : null;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  outfitGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: spacing.sm,
    rowGap: spacing.sm,
  },
  outfitGridOnePage: {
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
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  itemCellCompact: {
    minHeight: 118,
  },
  itemCellDense: {
    minHeight: 112,
    gap: 5,
    padding: spacing.sm,
  },
  itemCellOnePage: {
    minHeight: 88,
    gap: 4,
    padding: spacing.sm,
  },
  itemCellSingleRow: {
    flexBasis: 0,
    maxWidth: undefined,
    minHeight: 74,
    gap: 2,
    padding: 5,
  },
  imageWell: {
    height: 70,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
  },
  imageWellCompact: {
    height: 56,
  },
  imageWellDense: {
    height: 58,
  },
  imageWellOnePage: {
    height: 42,
    borderRadius: radius.xs,
  },
  imageWellSingleRow: {
    height: 28,
  },
  itemImage: {
    width: "92%",
    height: 64,
  },
  itemImageCompact: {
    height: 52,
  },
  itemImageDense: {
    height: 54,
  },
  itemImageOnePage: {
    height: 39,
  },
  itemImageSingleRow: {
    height: 26,
  },
  itemSlot: {
    fontSize: 10,
    fontWeight: "900",
  },
  itemSlotSingleRow: {
    fontSize: 9,
  },
  itemName: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "800",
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
