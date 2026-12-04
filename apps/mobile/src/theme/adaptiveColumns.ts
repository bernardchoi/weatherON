/** Fit up to three columns against the inner width, leaving room for Dynamic Type. */
export function fitAdaptiveColumns(
  innerWidth: number,
  fontScale: number,
  minimum: { base: number; text: number },
  gap: number,
  maxColumns: 2 | 3 = 3,
): 1 | 2 | 3 {
  const minimumWidth = minimum.base + minimum.text * Math.max(1, fontScale);
  if (maxColumns === 3 && innerWidth >= 3 * minimumWidth + 2 * gap) return 3;
  return innerWidth >= 2 * minimumWidth + gap ? 2 : 1;
}
