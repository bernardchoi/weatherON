import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";

const care = readFileSync(new URL("../apps/mobile/src/screens/DestinationCareScreen.tsx", import.meta.url), "utf8");
const policy = care.match(/function androidCareUsesStackedLayout\([^]*?\n\}/u)?.[0];
assert.ok(policy);
const stacks = runInNewContext(stripTypeScriptTypes(policy) + "\nandroidCareUsesStackedLayout");
for (const scale of [1, 1.15, 1.3, 1.5, 2]) {
  assert.equal(stacks(270, scale), true, `narrow card at ${scale}`);
  assert.equal(stacks(500, scale), false, `large card at ${scale}`);
}
assert.equal(stacks(325, 1), false);
assert.equal(stacks(325, 1.3), true);

// Execute the same expressions used for Android wheel sizing and selected scroll offset.
const wheel = care.match(/const rowHeight = [^\n]+;\n  const wheelPadding = [^\n]+;[^]*?const centerOffset = [^\n]+;/u)?.[0];
assert.ok(wheel);
for (const fontScale of [1, 1.3, 1.5, 2]) {
  for (const selectedIndex of [0, 5, 11, 23]) {
    const { rowHeight, wheelPadding, centerOffset } = runInNewContext(
      wheel + "\n({ rowHeight, wheelPadding, centerOffset })",
      { fontScale, selectedIndex, android: true, TIME_WHEEL_ROW_HEIGHT: 48, TIME_WHEEL_VIEWPORT: 148 },
    );
    assert.ok(rowHeight >= Math.ceil(20 * fontScale) + 16 && rowHeight >= 48);
    assert.equal(selectedIndex * rowHeight + wheelPadding + rowHeight / 2 - centerOffset, 74);
  }
}
assert.match(care, /androidCompact && styles\.androidConditionStacked/u);
assert.match(care, /androidCompact && styles\.androidTimeBasisStacked/u);
assert.match(care, /renderSummaryChips\(androidCompact\)/u);
assert.match(care, /hapticFeedback=\{Platform\.OS === "ios" \? "none" : "automatic"\}/u);
assert.match(care, /<BackButton onPress=\{\(\) => onNavigate\("G1"\)\} \/>/u);
assert.match(care, /onPress=\{\(\) => void openDirections\(\)\}/u);
console.log("PASS: Android care card thresholds, large text wheel endpoints, and preserved routing/feedback wiring. Native layout not measured.");
