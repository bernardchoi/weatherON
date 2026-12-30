import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

const read = path => fs.readFileSync(`apps/mobile/src/${path}`, "utf8");
const helpers = {};
new Function("exports", ts.transpileModule(read("utils/homeOutfitSummary.ts"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText)(helpers);
const preview = helpers.buildOutfitPreview("따뜻하게 겹쳐 입어요 · 강수·강풍엔 방수 겉옷을 챙겨요 · 오늘 17:00 무렵 비 예보");
const clearPreview = helpers.buildOutfitPreview("시원한 옷에 물도 챙겨요 · 먼지에 대비해 마스크를 챙겨요");
assert.equal(helpers.additionalPlanAdvice("시원한 옷에 물도 챙겨요", clearPreview), "");
const wetPreview = helpers.buildOutfitPreview("움직이기 편한 차림이 좋아요 · 비에 대비해 우산을 챙겨요");
assert.equal(helpers.additionalPlanAdvice("움직이기 편한 차림이 좋아요 · 비에 대비해 우산을 챙겨요", wetPreview), "");
assert.equal(helpers.additionalPlanAdvice("비에 대비해 우산을 챙겨요 · 강수·강풍엔 방수 겉옷을 챙겨요", wetPreview), "강수·강풍엔 방수 겉옷을 챙겨요");
assert.equal(helpers.additionalPlanAdvice("오늘 18:00 무렵 비 예보", preview), "오늘 18:00 무렵 비 예보");
const context = { reliable: true, currentAvailable: true };
const normal = helpers.getOutfitOverviewGuidance(preview, { ...context, status: "오늘 남은 시간 기준" });
assert.deepEqual(normal, { advice: ["강수·강풍엔 방수 겉옷을 챙겨요", "따뜻하게 겹쳐 입어요"], coverageNotice: undefined });
assert.equal(preview.precipitation, "오늘 17:00 무렵 비 예보");
for (const status of ["오늘 예보 일부 미확인", "오늘 남은 시간 예보 없음"]) {
  assert.equal(helpers.getOutfitOverviewGuidance(preview, { ...context, status }).coverageNotice, status);
}
for (const [status, flags] of [
  ["최근 자료 · 최신 확인 필요", { reliable: false }],
  ["온도 확인 필요", { currentAvailable: false }],
  ["위치 시간대 확인 필요", {}],
]) {
  const result = helpers.getOutfitOverviewGuidance({ advice: ["다시 확인해요", status] }, { ...context, ...flags, status });
  assert.deepEqual(result, { advice: ["다시 확인해요"] });
}
const overview = read("screens/OutfitScreen.tsx");
assert.match(overview, /primaryAdvice[^]*<OutfitPrecipitationRow[^]*outfit-coverage-notice/);
assert.doesNotMatch(overview, /testID="outfit-summary"[^>]+numberOfLines/);
assert.match(read("screens/OutfitDetailScreen.tsx"), /outfitContext\.observedLabel/);
console.log("PASS: iOS outfit prioritizes action, keeps precipitation separate, and retains exception and detail information.");
