import assert from "node:assert/strict";
import { build } from "esbuild";

// Bundle actual normalization with only OS/storage boundaries replaced.
const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    export { normalizePersistedAppState } from "./apps/mobile/src/state/persistedAppState";
    export { createSavedOutfitSnapshot, normalizeSavedOutfitSnapshot } from "./apps/mobile/src/utils/savedOutfit";
  ` }, bundle: true, platform: "node", format: "cjs", write: false,
  plugins: [{ name: "platform-boundaries", setup(b) {
    b.onResolve({ filter: /localization\/react-native$/ }, () => ({ path: "platform", namespace: "test" }));
    b.onResolve({ filter: /providers\/appStorage$/ }, () => ({ path: "storage", namespace: "test" }));
    b.onLoad({ filter: /.*/, namespace: "test" }, ({ path }) => ({ contents: path === "platform" ? 'export const Platform = { OS: "ios" };' : 'export const readAppValue = async () => null; export const writeAppValue = async () => {};' }));
  } }],
});
const module = { exports: {} }; new Function("exports", "module", bundle.outputFiles[0].text)(module.exports, module);
const { normalizePersistedAppState: normalize, createSavedOutfitSnapshot, normalizeSavedOutfitSnapshot } = module.exports;
const weather = { locationId: "seoul", locationName: "서울", observedAt: "2026-11-05T01:00:00Z", timezone: "Asia/Seoul" };
const recordedOuter = {
  id: "photo-rain-shell", source: "photo", category: "outer", name: "방수 쉘", seasons: ["fall"],
  purposes: ["daily"], weatherTags: ["rain"], imageUrl: "wardrobe-photos/photo-rain-shell.jpg",
  owned: true, outerwearRainProtection: "waterproof",
};
const legacyOuter = { ...recordedOuter, id: "photo-legacy-shell", outerwearRainProtection: undefined };
const partialOuter = { ...recordedOuter, id: "photo-partial-shell", outerwearRainProtection: "water-repellent" };
const malformedTop = { ...recordedOuter, id: "photo-bad-category", category: "top" };
const restoredRainItems = normalize(JSON.parse(JSON.stringify({ photoWardrobeItems: [recordedOuter, legacyOuter, partialOuter, malformedTop] }))).photoWardrobeItems;
assert.deepEqual(restoredRainItems.map(item => item.outerwearRainProtection), ["waterproof", undefined, "water-repellent", undefined]);
const rainSnapshot = createSavedOutfitSnapshot({
  id: "outfit-test", weatherSnapshotId: "seoul", variant: "rain", ruleVersion: "test",
  reasons: [], timeAdvice: [], decisionText: "방수 겉옷 확인", items: { outer: partialOuter },
  preparation: { ownedItemCount: 1, totalItemCount: 1, missingItemNames: [], rainProtectionGaps: ["outer"], needsWaterproofOuterwear: true },
}, weather);
assert.equal(rainSnapshot.outfit.items.outer.outerwearRainProtection, "water-repellent");
assert.equal(rainSnapshot.outfit.preparation.needsWaterproofOuterwear, true);
assert.deepEqual(normalizeSavedOutfitSnapshot(JSON.parse(JSON.stringify(rainSnapshot))), rainSnapshot);
console.log("Outerwear rain protection persistence and legacy compatibility passed.");
