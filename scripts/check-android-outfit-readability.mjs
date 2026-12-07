import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const read = path => readFileSync(new URL(`../apps/mobile/src/${path}`, import.meta.url), "utf8");
const overview = read("screens/OutfitScreen.tsx");
const detail = read("screens/OutfitDetailScreen.tsx");
const logic = read("utils/homeOutfitSummary.ts");
const helpers = await import("data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(logic)).toString("base64"));
const decision = "따뜻하게 겹쳐 입어요 · 강수·강풍엔 방수 겉옷을 챙겨요 · 먼지에 대비해 마스크를 챙겨요 · 오늘 18:00 무렵 비 예보";
const preview = helpers.buildOutfitPreview(decision);
assert.deepEqual(helpers.getOutfitOverviewGuidance(preview).advice,
  ["강수·강풍엔 방수 겉옷을 챙겨요", "따뜻하게 겹쳐 입어요"]);
assert.equal(preview.precipitation, "오늘 18:00 무렵 비 예보");
assert.equal(helpers.getOutfitOverviewGuidance(preview, {
  reliable: true, currentAvailable: true, status: "오늘 예보 일부 미확인",
}).coverageNotice, "오늘 예보 일부 미확인");
assert.match(overview, /const compactGuidance = ambient \|\| android;/u);
assert.match(overview, /compactGuidance \? <View[^]*primaryAdvice[^]*secondaryAdvice[^]*OutfitPrecipitationRow/u);
assert.match(detail, /android-outfit-detail-guidance[^]*guidance\.advice\.map[^]*android-outfit-detail-precipitation/u);
assert.match(detail, /extraAdviceVisible \? extraAdvice\.map/u);
assert.match(detail, /androidLargeCopy[^\n]+layout\.width < 350 \|\| fontScale > 1\.3/u);
assert.doesNotMatch(detail, /android-outfit-detail-guidance[^]*?numberOfLines[^]*?android-outfit-detail-precipitation/u);

const reasonCode = detail.slice(detail.indexOf("function buildWeatherReasons("));
const { buildWeatherReasons } = new Function("const uiIconAssets = {}; " + stripTypeScriptTypes(reasonCode) +
  "\nreturn { buildWeatherReasons };")();
const theme = {};
const zero = { source: "kma", current: { rainProbabilityPct: 0, windMs: 0, feelsLikeC: 2, tempC: 2 }, hourly: [] };
const reasons = (weather) => buildWeatherReasons({ weather }, theme, true);
const pick = (weather, key) => reasons(weather).find(reason => reason.kind === key).value;
assert.equal(pick(zero, "umbrella"), "0%");
assert.equal(pick(zero, "wind"), "0.0m/s");
assert.equal(pick({ ...zero, source: "fallback" }, "umbrella"), "예보 확인 필요");
assert.equal(pick({ ...zero, current: { ...zero.current, windAvailable: false } }, "wind"), "—");
assert.equal(pick({ ...zero, hourly: [{ rainProbabilityPct: 0, available: { rainProbability: false } }] }, "umbrella"), "예보 확인 필요");
assert.equal(pick({ ...zero, hourly: [{ rainProbabilityPct: 75 }] }, "umbrella"), "최대 75%");
console.log("Android outfit: separate short advice, further advice, and real zero vs unavailable passed.");
