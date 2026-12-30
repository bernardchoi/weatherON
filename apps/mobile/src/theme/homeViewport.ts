// The measured ScrollView frame already excludes native safe areas and the sibling dock.
// The weather credits are measured separately. Interpolate whitespace in the
// remaining space so a wrapping footer doesn't change every margin at once.
function homeSpacing(height: number, min: number, max: number) {
  const progress = height > 0 ? Math.min(1, Math.max(0, (height - 500) / 200)) : 1;
  return Math.round(min + (max - min) * progress);
}

export function resolveHomeViewportSpacing(availableHeight: number) {
  const compact = availableHeight > 0 && availableHeight < 800;
  return {
    contentGap: homeSpacing(availableHeight, 8, 16),
    maxContentGap: homeSpacing(availableHeight, 16, 24),
    topPadding: homeSpacing(availableHeight, 6, 16),
    planMargin: compact ? 8 : 12,
    planGap: compact ? 14 : 16,
    heroGap: compact ? 6 : 10,
    outfitTop: homeSpacing(availableHeight, 10, 20),
    outfitBottom: homeSpacing(availableHeight, 10, 20),
    planPadding: homeSpacing(availableHeight, 6, 14),
  };
}

// Use stable safe-area dimensions here. Measuring the footer or refreshing a
// route must never swap the cards while the user is reading or using VoiceOver.
export function prioritizeHomeDeparture(width: number, height: number, fontScale: number) {
  return (width < 335 && height < 620)
    || (fontScale > 1.1 && (width < 390 || height < 780));
}

/** Home-specific density. The native viewport already excludes the dock.
 * Accessibility sizes keep natural wrapping and scrolling; never clip the card.
 */
export function resolveHomeCardDensity(viewportHeight: number, width: number, fontScale: number) {
  const compact = viewportHeight > 0 && viewportHeight < 800 && fontScale <= 1.3;
  const dense = compact && viewportHeight < 680;
  const short = compact && viewportHeight < 560;
  return {
    compact, short,
    heroTemperature: short ? 70 : dense ? 76 : compact ? 84 : 96,
    heroLine: short ? 70 : dense ? 76 : compact ? 84 : 92,
    mascotMax: dense ? 148 : compact ? 166 : 176,
    outfitPhotoHeight: dense ? 60 : compact ? 72 : 96,
    stackOutfit: fontScale > 1.3 || width < (compact ? 335 : 390),
    cardGap: compact ? homeSpacing(viewportHeight, 4, 8) : 8,
  };
}
