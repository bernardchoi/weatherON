import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { handleProxyRoute } from "../apps/server/src/proxyCore.mjs";

function load(path, imports = {}, source = readFileSync(path, "utf8")) {
  const exports = {};
  const out = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  new Function("exports", "require", out)(exports, name => {
    assert.ok(name in imports, "Unexpected dependency: " + name);
    return imports[name];
  });
  return exports;
}
const japanAlerts = load("apps/mobile/src/providers/japanWeatherAlerts.ts");
const directory = load("apps/mobile/src/providers/kmaAlertZoneDirectory.ts");
const zones = load("apps/mobile/src/providers/kmaAlertZones.ts", { "./kmaAlertZoneDirectory": directory });
const bulletin = load("apps/mobile/src/providers/kmaAlertBulletin.ts", { "./kmaAlertZones": zones });
const { normalizeKmaOfficialSpecialAlert: normalize, normalizeKmaOfficialSpecialAlerts: normalizeAll } = load("apps/mobile/src/providers/weatherProvider.ts", {
  "@weatheron/shared": {}, "./japanWeatherAlerts": japanAlerts, "./kmaAlertBulletin": bulletin, "../localization/react-native": {}, "../config/weatherEnv": {},
  "./weatherClient": {}, "./weatherLocations": {},
});
const location = (locationName) => ({ locationName, countryCode: "KR", coordinate: { latitude: 37.6, longitude: 127.1 } });
const now = Date.parse("2026-11-23T08:00:00+09:00");
const issued = { tmFc: "202611230700", tmSeq: 3, tmEf: "202611230730" };
const payload = (...item) => ({ response: { header: { resultCode: "00" }, body: { items: { item } } } });
const record = { ...issued, t6: "o 호우경보 : 경기도(고양, 파주)\n o 폭염주의보 : 서울\n o 강풍주의보 : 부산", t7: "o 호우경보 : 김포", other: "o 폭염경보 : 인천" };
const alert = (name, ...records) => normalize(payload(...records), location(name), now);
const goyang = alert("고양시 삼송동", record);
assert.equal(goyang.title, "호우경보");
assert.equal(goyang.issuedAt, undefined, "nationwide publication is not a local issuance time");
assert.equal(goyang.effectiveAt, undefined, "nationwide snapshot time is not a local effective time");
assert.equal(alert("파주시 운정동", record).active, true);
assert.equal(alert("서울 성수동", record).title, "폭염주의보");
for (const name of ["김포시", "인천", "부산", "경기도 양주시", "내 위치 주변"]) assert.equal(alert(name, record).active, false);
assert.equal(alert("고양시", record, { ...issued, tmFc: "202611230755", t6: "o 특보 없음" }).active, false, "latest bulletin supersedes earlier alerts");
assert.equal(alert("고양시", record, { ...issued, tmFc: "202611230755", t6: "" }).active, false, "blank newest bulletin cannot resurrect older data");
assert.equal(alert("고양시", { ...record, tmEf: "202611230801" }).active, false);
assert.equal(alert("고양시", { ...record, tmFc: "202611230801" }).active, false);
assert.equal(alert("고양시", { ...record, tmFc: "202611150700", tmEf: "202611150730" }).active, false);
assert.equal(alert("고양시", { ...record, tmEf: "202611310730" }).rawStatus, "feed_unavailable");
assert.equal(alert("고양시", { ...record, tmFc: undefined }).rawStatus, "feed_unavailable");
assert.equal(alert("고양시", { ...record, tmEf: undefined }).rawStatus, "feed_unavailable");
assert.equal(alert("고양시", record, { ...record, tmFc: "202611230755", tmEf: "bad" }).rawStatus,
  "feed_unavailable", "a possibly newer snapshot may supersede the active one");
assert.equal(alert("고양시", record, { ...record, tmFc: "202611230659", tmEf: "bad" }).active,
  true, "a provably older malformed snapshot cannot supersede a valid active one");
assert.equal(alert("고양시", record, { ...record, tmEf: "bad" }).rawStatus,
  "feed_unavailable", "equal publication time does not prove the malformed row is superseded");
assert.equal(alert("고양시", { ...record, tmFc: "202611230801", tmEf: "bad" }).rawStatus,
  undefined, "a future publication cannot be current");
assert.equal(alert("고양시", { ...record, tmFc: "202611150700", tmEf: "bad" }).rawStatus,
  undefined, "an expired publication cannot be current");
assert.equal(alert("고양시", { ...record, tmFc: undefined, tmEf: "202611230801" }).rawStatus,
  undefined, "a known future effective time cannot be current");
assert.equal(alert("고양시", { ...record, t6: "o 호우경보 : 경기도(김포, 고양 제외)" }).active, false);
assert.equal(alert("김포시", { ...record, t6: "o 호우경보 : 경기도(김포, 고양 제외)" }).active, false);
assert.equal(alert("경기도 광주시", { ...record, t6: "o 호우경보 : 광주" }).active, false);
assert.equal(alert("강원도 고성군", { ...record, t6: "o 호우경보 : 경상남도(고성)" }).active, false);
assert.equal(alert("경상남도 고성군", { ...record, t6: "o 호우경보 : 경상남도(고성)" }).active, true);
assert.equal(alert("서울 성수동", { ...record, t6: "o 호우경보 : 서울(동남권 제외)" }).active, false, "unresolved subregion is not asserted");
assert.equal(alert("고양시", { ...record, t6: "o 호우주의보 : 경기(김포,\n 고양)<br>o 폭염경보 : 고양" }).title, "폭염경보");
assert.equal(normalize({ response: { header: { resultCode: "30" } } }, location("고양시"), now).rawStatus, "feed_unavailable");
assert.equal(alert("고양시", { wrn: "O", lvl: "W", regKo: "고양" }).active, false);
assert.equal(alert("고양시", { wrn: "H", lvl: "W", regKo: "고양" }).title, "폭염경보");
// Trimmed archived bulletin sections, not authenticated API payloads.
// https://www.weatheri.co.kr/special/special01_f.php?go=072810
// https://www.weatheri.co.kr/special/special01_f.php?go=072816
const julyLocation = location("전라남도 광양시");
const july = (...records) => (at, details = []) => normalize(
  { ...payload(...records), kmaAlertDetails: details }, julyLocation, Date.parse(at),
);
const beforeDowngrade = {
  tmFc: "202607281000", tmEf: "202607281100", tmSeq: 1,
  t6: "o 폭염중대경보 : 전라남도(광양)\n o 폭염경보 : 전라남도(담양)",
};
const downgraded = {
  tmFc: "202607281600", tmEf: "202607281600", tmSeq: 2,
  t6: "o 폭염중대경보 : 경상북도(경산)\n o 폭염경보 : 전라남도(광양)",
};
const release = {
  tmFc: "202607281750", tmEf: "202607281800", tmSeq: 3,
  t6: "o 폭염중대경보 : 경상북도(경산)",
};
const chronological = july(release, downgraded, beforeDowngrade);
assert.equal(chronological("2026-07-28T10:59:59+09:00").active, false);
assert.equal(chronological("2026-07-28T11:00:00+09:00").level, "critical");
assert.equal(chronological("2026-07-28T15:59:59+09:00").title, "폭염중대경보");
assert.equal(chronological("2026-07-28T16:00:00+09:00").title, "폭염경보");
const julyReleaseDetail = [{
  stnId: "108", tmFc: release.tmFc, tmSeq: release.tmSeq,
  t2: "(1) 폭염경보 해제 : 전라남도(광양)",
  t3: "(1) 폭염경보 해제 : 2026년 07월 28일 18시 00분",
}];
assert.equal(chronological("2026-07-28T17:59:59+09:00", julyReleaseDetail).level, "warning");
assert.equal(chronological("2026-07-28T17:59:59+09:00").rawStatus, "feed_unavailable",
  "a changing future national snapshot without local timing cannot confirm the old state");
assert.equal(chronological("2026-07-28T18:00:00+09:00").active, false);
assert.equal(alert("고양시", { ...record, t6: "o 폭염 중대 경보： 경기(고양)<br>o 호우경보 : 경기도(고양)" }).title, "폭염중대경보");
assert.equal(alert("고양시", { ...record, t6: "o 호우 중대경보 : 고양" }).active, false);
assert.equal(alert("고양시", { ...record, t6: "o 폭염중대경보 해제 : 고양" }).active, false);
assert.equal(alert("고양시", { ...record, t6: "o 특보 없음", t7: "o 폭염중대경보 : 고양" }).active, false);
assert.equal(alert("고양시", { wrn: "H", lvl: "W", titl: "폭염 중대경보 발표", regKo: "고양" }).level, "critical");
assert.equal(alert("고양시", { wrn: "H", lvl: "W", titl: "폭염중대경보 해제", regKo: "고양" }).active, false);
assert.equal(alert("고양시", { wrn: "H", lvl: "W", content: "폭염중대경보 기준 안내", regKo: "고양" }).level, "warning");
assert.equal(alert("고양시", { wrn: "H", lvl: "4", regKo: "고양" }).active, false, "undocumented codes are not guessed");

// Mixed hazards remain independent; overlapping zones for one hazard do not duplicate it.
const mixed = {
  ...record,
  t6: "o 폭염 중대 경보： 경기(고양)<br>o 호우경보 : 경기도(고양)<br>o 호우주의보 : 고양<br>o 호우경보 : 고양",
};
const both = normalizeAll(payload(mixed), location("고양시"), now);
assert.deepEqual(both.officialSpecialAlerts.map(a => [a.type, a.level]), [
  ["heatwave", "critical"], ["heavy-rain", "warning"],
]);
assert.equal(both.officialSpecialAlert, both.officialSpecialAlerts[0]);
assert.deepEqual(normalizeAll(payload(mixed, {
  ...issued, tmFc: "202611230755", t6: "o 호우주의보 : 고양",
}), location("고양시"), now).officialSpecialAlerts.map(a => a.type), ["heavy-rain"]);
assert.deepEqual(normalizeAll(payload(mixed, { ...issued, tmFc: "202611230755", t6: "" }),
  location("고양시"), now).officialSpecialAlerts, []);
assert.deepEqual(normalizeAll({ response: { header: { resultCode: "30" } } },
  location("고양시"), now).officialSpecialAlerts, []);
const structuredBoth = normalizeAll(payload(
  { wrn: "H", lvl: "W", regKo: "고양" },
  { wrn: "R", lvl: "A", regKo: "고양" },
  { wrn: "R", lvl: "W", regKo: "고양" },
), location("고양시"), now);
assert.deepEqual(structuredBoth.officialSpecialAlerts.map(a => a.title), ["호우경보", "폭염경보"]);

const makeSnapshot = (_payload, input) => ({
  ...input, source: "weatherkit", observedAt: new Date().toISOString(), current: {}, hourly: [], daily: [],
});
const { createWeatherProvider, getKmaAlertPresentation } = load("apps/mobile/src/providers/weatherProvider.ts", {
  "@weatheron/shared": { isValidIanaTimeZone: () => true, getWeatherObservationTime: load("packages/shared/src/weather/timezone.ts").getWeatherObservationTime, normalizeWeatherKitWeather: makeSnapshot, normalizeOpenMeteoWeather: makeSnapshot },
  "./japanWeatherAlerts": japanAlerts, "./kmaAlertBulletin": bulletin, "../localization/react-native": { Platform: { OS: "ios" } },
  "../config/weatherEnv": {}, "./weatherClient": {}, "./weatherLocations": {},
});
const kmaLocation = { ...location("고양시 삼송동"), locationId: "goyang", timezone: "Asia/Seoul" };
const otherKmaLocation = { ...kmaLocation, locationId: "seoul", locationName: "서울" };
const activePayload = payload(
  { wrn: "H", lvl: "W", regKo: "고양" },
  { wrn: "R", lvl: "W", regKo: "고양" },
);
async function kmaRefresh(settle) {
  let resolve, reject, forecastPublished;
  const alertResponse = new Promise((res, rej) => { resolve = res; reject = rej; });
  const firstUpdate = new Promise(res => { forecastPublished = res; });
  let calls = 0;
  const provider = createWeatherProvider({
    fetchWeatherKitForecast: async () => ({}),
    fetchKmaSpecialAlert: () => {
      calls += 1;
      return calls === 1 ? Promise.resolve(activePayload) : alertResponse;
    },
  }, { platform: "ios" });
  const options = { currentLocation: kmaLocation, destinationLocation: kmaLocation };
  const previous = await provider.getSnapshots("ready", options);
  assert.equal(previous.kmaAlertFeed.status, "active");
  assert.equal(previous.officialSpecialAlerts.length, 2);
  const pending = provider.getSnapshots("ready", { ...options, onUpdate: forecastPublished });
  const first = await firstUpdate;
  assert.equal(first.status, "ready", "forecast publishes without waiting for KMA");
  assert.equal(first.kmaAlertFeed?.status, "checking");
  assert.deepEqual(first.officialSpecialAlerts, []);
  assert.equal(getKmaAlertPresentation(previous, otherKmaLocation, "checking").kmaAlertFeed.locationId, "seoul");
  assert.deepEqual(getKmaAlertPresentation(previous, otherKmaLocation, "checking").officialSpecialAlerts, []);
  assert.equal(getKmaAlertPresentation(previous, { ...otherKmaLocation, countryCode: "JP" }, "checking").kmaAlertFeed, undefined);
  settle(resolve, reject);
  const result = await pending;
  assert.equal(calls, 2, "one KMA request per eligible refresh");
  assert.equal(result.status, "ready");
  return result;
}
const restored = await kmaRefresh(resolve => resolve(activePayload));
assert.equal(restored.kmaAlertFeed.status, "active");
assert.equal(restored.officialSpecialAlerts.length, 2);
const refreshTime = new Date(Date.now() + 9 * 3_600_000 - 60_000).toISOString().slice(0, 16).replace(/\D/gu, "");
const liveBulletin = { tmFc: refreshTime, tmEf: refreshTime, t6: "o 호우경보 : 고양" };
for (const confirmEmpty of [
  payload(), { response: { header: { resultCode: "03" } } },
  payload({ ...liveBulletin, t6: "o 특보 없음" }),
  payload({ ...liveBulletin, t6: "o 강풍주의보 : 고양" }),
]) {
  const cleared = await kmaRefresh(resolve => resolve(confirmEmpty));
  assert.equal(cleared.kmaAlertFeed.status, "none");
  assert.deepEqual(cleared.officialSpecialAlerts, []);
}
for (const unavailable of [
  (_resolve, reject) => reject(Error("network failed")),
  resolve => resolve(payload({ ...liveBulletin, tmEf: "202611310730" })),
  resolve => resolve(payload({ ...liveBulletin, tmFc: undefined })),
  resolve => resolve({ response: { header: { resultCode: "30" } } }),
  resolve => resolve({ response: { header: { resultCode: "00" }, body: { changedShape: true } } }),
]) {
  const failed = await kmaRefresh(unavailable);
  assert.equal(failed.kmaAlertFeed.status, "unavailable");
  assert.deepEqual(failed.officialSpecialAlerts, []);
}
const noKmaClient = createWeatherProvider({ fetchWeatherKitForecast: async () => ({}) }, { platform: "ios" });
assert.equal((await noKmaClient.getSnapshots("ready", { currentLocation: kmaLocation, destinationLocation: kmaLocation })).kmaAlertFeed.status, "unavailable");
assert.equal((await noKmaClient.getSnapshots("error", { currentLocation: kmaLocation, destinationLocation: kmaLocation })).kmaAlertFeed.status, "unavailable");

const homePath = "apps/mobile/src/screens/HomeScreen.tsx";
const home = ts.createSourceFile(homePath, readFileSync(homePath, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const copyFunction = home.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "getHomeSpecialAlertCopy");
assert.ok(copyFunction);
const { getHomeSpecialAlertCopy: homeCopy } = load(homePath, {}, "export " + copyFunction.getText(home));
assert.deepEqual(homeCopy(chronological("2026-07-28T11:00:00+09:00")), {
  title: "폭염중대경보", body: "야외 활동을 피하고 실내에서 쉬어요",
});
assert.equal(homeCopy(chronological("2026-07-28T16:00:00+09:00")).title, "오늘은 더위 조심해요");

// Render the real card and screen functions into inspectable JSX trees.
const jsx = (type, props) => ({ type, ...props });
const jsxRuntime = { "react/jsx-runtime": { jsx, jsxs: jsx } };
const uiGlobals = `
const styles = {}, ambientVisual = {}, pageStyles = {}, screenIcons = {}, uiIconAssets = {};
const Platform = { OS: "ios" };
const View = "View", Text = "Text", ScrollView = "ScrollView", Pressable = "Pressable", Image = "Image";
const Linking = { openURL: async () => {} };
const FeedbackPressable = "FeedbackPressable", CompactSection = "CompactSection", BackButton = "BackButton";
const useAppTheme = () => ({});
const useResponsiveLayout = () => ({});
const isHomeTightLayout = () => true;
const translateText = (copy) => copy;
const useMemo = (factory) => factory();
const buildInbox = () => [];
const EmptyState = "EmptyState";
`;
function getFunction(source, name) {
  const fn = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert.ok(fn, name + " must exist");
  return fn.getText(source);
}
function allChildren(node) {
  if (Array.isArray(node)) return node.flatMap(allChildren);
  if (!node || typeof node !== "object") return [];
  return [node, ...allChildren(node.children)];
}
const cardFactory = load(homePath, jsxRuntime, uiGlobals + copyFunction.getText(home) + "\nexport " +
  getFunction(home, "SpecialWeatherAlertCard")).SpecialWeatherAlertCard;
const renderCard = (count, onPress = () => {}) => cardFactory({ alert: both.officialSpecialAlert, additionalCount: count,
  compact: true, theme: {}, onPress });
let opened = 0;
const mixedCard = renderCard(1, () => opened++);
assert.match(mixedCard.accessibilityLabel, /폭염중대경보.*외 1건/u);
assert.ok(allChildren(mixedCard).some(node => node.type === "Text" && node.children === "외 1건"));
assert.ok(!allChildren(renderCard(0)).some(node => node.children === "외 0건"));
mixedCard.onPress();
assert.equal(opened, 1);
assert.match(readFileSync(homePath, "utf8"), /<SpecialWeatherAlertCard[\s\S]*?onPress=\{\(\) => onNavigate\("H3"\)\}/u);

const inboxPath = "apps/mobile/src/screens/NotificationCenterScreen.tsx";
const inboxSource = ts.createSourceFile(inboxPath, readFileSync(inboxPath, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const renderInbox = load(inboxPath, jsxRuntime, uiGlobals + getFunction(inboxSource, "NotificationCenterScreen")).NotificationCenterScreen;
const renderSections = (alerts, notifications = [], status) => allChildren(renderInbox({ state: { officialSpecialAlerts: alerts, notifications, kmaAlertFeed: status ? { status } : undefined },
  savedDestinations: [], readNotificationIds: [], notificationHistory: [], permissionReady: true, smartCareEnabled: false }))
  .filter(node => node.type === "CompactSection");
const mixedSection = renderSections(both.officialSpecialAlerts)[0];
assert.equal(mixedSection.title, "현재 기상 특보");
assert.deepEqual(allChildren(mixedSection).filter(node => node.type === "Text")
  .map(node => node.children).filter(copy => /경보$/u.test(copy)), ["폭염중대경보", "호우경보"]);
assert.equal(renderSections([both.officialSpecialAlert]).length, 1);
assert.deepEqual(renderSections([]), []);
assert.equal(renderSections([], [{ active: true, reason: "기존 날씨 안내" }])[0].title, "지금 확인할 날씨");

for (const [status, copy] of [
  ["checking", "기상청 특보를 확인하고 있어요."],
  ["unavailable", "기상청 특보를 확인하지 못했어요."],
  ["none", "표시할 호우·폭염 특보가 없어요."],
]) {
  const [section, ordinary] = renderSections([], [{ active: true, reason: "기존 날씨 안내" }], status);
  assert.equal(section.title, "현재 기상 특보");
  assert.equal(ordinary.title, "지금 확인할 날씨");
  assert.ok(allChildren(section).some(node => node.children === copy));
  assert.equal(allChildren(section).some(node => node.accessibilityRole === "link"), status === "unavailable");
}
assert.match(readFileSync(inboxPath, "utf8"), /https:\/\/www\.weather\.go\.kr\/w\/special-report\/overall\.do/u);

const reading = (area) => ({ ...record, t6: "o 호우주의보 : " + area });
const zoneAlert = (area, locationName, kmaAdministrativeArea) => normalize(
  payload(reading(area)), { ...location(locationName), kmaAdministrativeArea }, now,
);
const cases = [
  ...["광주광역시", "전남광주통합특별시"].flatMap(parent =>
    ["동구", "서구", "남구", "북구", "광산구"].flatMap(district => [
      ["광주", parent + " " + district, true],
      ["광주동부", parent + " " + district, district !== "광산구"],
      ["광주서부", parent + " " + district, district === "광산구"],
    ])),
  ["광주", "전남광주통합특별시 서구 내방로 111", true],
  ["광주", "전남광주통합특별시 광주광역시 광산구", true],
  ["광주", "전남광주통합특별시", false],
  ["광주", "전남광주통합특별시 나주시 서구전시장", false],
  ["광주", "경기도 광주시", false],
  ["광주", "부산광역시 서구", false],
  ["광주", "전라남도 광양시", false],
  ["광주동부", "서구", false],
  ["광주동부", "전남광주통합특별시 나주시 서구", false],
  ["광주(동부)", "전남광주통합특별시 북구", true],
  ["전남광주통합특별시(광주서부)", "전남광주통합특별시 광산구", true],
  ["전남광주통합특별시(광주서부)", "전남광주통합특별시 순천시", false],
  ["전라남도(광주서부)", "전남광주통합특별시 광산구", false],
  ["광주(서구)", "전남광주통합특별시 서구", true],
  ["광주(서구)", "전남광주통합특별시 북구 서구", false],
  ["광주(광주동부 제외)", "전남광주통합특별시 광산구", true],
  ["광주(광주동부 제외)", "전남광주통합특별시 순천시", false],
  ["전남광주통합특별시(광양)", "전남광주통합특별시 광양시", true],
  ["서울(서울동남권)", "서울특별시 강동구 천호동", true],
  ["서울(동남권)", "서울 송파구 잠실동", true],
  ["서울동남권", "서울특별시 강동구 천호동", true],
  ["서울(서울동남권)", "서울특별시 마포구 공덕동", false],
  ["서울(서울동남권)", "서울특별시", false],
  ["경기도(서울동남권)", "서울특별시 강동구 천호동", false],
  ["서울동북권", "서울특별시 성동구 성수동", true],
  ["서울서남권", "부산광역시 강서구", false],
  ["서울서북권", "서울 중구 명동", true],
  ["서울(동남권 제외)", "서울특별시 마포구 공덕동", true],
  ["서울(동남권 제외)", "서울특별시 강동구 천호동", false],
  ["경기도(파주동북부)", "경기도 파주시 문산읍", true],
  ["경기도(파주동북부)", "경기 파주시 조리읍", false],
  ["파주동북부", "파주시 법원읍", true],
  ["파주(동북부)", "파주시 법원읍", false], // unpublished label, never guess
  ["경기도(파주동북부, 고양)", "고양시 삼송동", true],
  ["파주동북부", "경기도 파주시", false],
  ["파주동북부", "문산읍", false],
  ["파주동북부", "경기도 양주시 문산읍", false],
  ["파주서북부", "경기도 파주시 진동면", true],
  ["파주남부", "경기도 파주시 광탄면", true],
  ["부산(부산동부 제외)", "부산광역시 연제구 거제동", true],
  ["부산(부산동부 제외)", "부산광역시 해운대구 우동", false],
  ["부산(부산동부 제외)", "부산광역시", false],
  ["부산(미확인구역 제외)", "부산 연제구", false],
  ["부산(부산동부 제외, 미확인 제외)", "부산 연제구", false],
  ["부산(부산중부)", "부산광역시 연제구", true],
  ["부산(부산중부)", "광주광역시 북구", false],
  ["완도(여서도 제외)", "전라남도 완도군 완도읍", true],
  ["전라남도(완도(여서도 제외))", "전라남도 완도군 완도읍", true],
  ["전라남도(완도군(여서도 제외))", "전남광주통합특별시 완도군 신지면", true],
  ["완도군(여서도 제외)", "전라남도 완도군 청산면 여서리", false],
  ["완도군(여서도 제외)", "전라남도 완도군 청산면 도청리", true],
  ["완도군(여서도 제외)", "전라남도 완도군 청산면", false],
  ["완도군(여서도 제외)", "전라남도 완도군", false],
  ["완도여서도", "전라남도 완도군 청산면 여서리", true],
  ["완도여서도", "전라남도 완도군 완도읍", false],
  ["완도", "전라남도 완도군 완도읍", true],
  ["전라남도(완도(여서도 제외), 광양)", "전라남도 광양시", true],
];
for (const [area, name, expected] of cases) {
  assert.equal(zoneAlert(area, name).active, expected, area + " / " + name);
}
assert.equal(normalize(payload({ ...record, t6: "o 폭염주의보 : 부산(부산동부 제외)" }), location("부산 연제구"), now).type, "heatwave");
assert.equal(zoneAlert("서울동남권", "카페", zones.readKmaAdministrativeArea("대한민국 서울특별시 강동구 천호대로 100")).active, true);
assert.equal(zoneAlert("서울동남권", "서울 강동구 전시장", "서울특별시 마포구").active, false);
assert.equal(zones.readKmaAdministrativeArea("서울특별시 마포구 공덕동 공덕로 123-4"), "서울특별시 마포구 공덕동");
assert.equal(zones.readKmaAdministrativeArea("부산광역시 연제구 카페 해운대구"), "부산광역시 연제구");
assert.equal(zones.readKmaAdministrativeArea("카페 서울특별시 마포구"), undefined);

// One representative per land-table row (including aggregate and duplicate
// display rows); the JSON expectations are independent of the runtime registry.
const national = JSON.parse(readFileSync("scripts/fixtures/kma-land-warning-zones.json", "utf8"));
for (const [area, address, expected] of national) {
  assert.equal(bulletin.matchKmaBulletinArea(area, location(address)), expected, area + " / " + address);
  assert.equal(zoneAlert(area, address).active, expected === "in", "bulletin / " + area + " / " + address);
  const structured = normalize(payload({ wrn: "R", lvl: "W", regKo: area }), location(address), now);
  assert.equal(structured.active, expected === "in", "structured / " + area + " / " + address);
  if (expected === "unknown") {
    assert.equal(zoneAlert(area, address).rawStatus, "feed_unavailable", area);
    assert.equal(structured.rawStatus, "feed_unavailable", area);
  }
}

let memberChecks = 0;
for (const [city, groups] of Object.entries(directory.subdivisions)) {
  if (city === "대구") continue; // City core has a dedicated authoritative fixture.
  for (const [zone, members] of Object.entries(groups)) {
    const row = national.find(([label]) => label === zone);
    assert.ok(row, zone);
    const parent = row[1].split(" ").slice(0, -1).join(" ");
    for (const member of members.split(" ")) {
      if (member === "@동") continue; // Concrete dong examples are exercised below.
      for (const other of Object.keys(groups)) {
        assert.equal(bulletin.matchKmaBulletinArea(other, location(parent + " " + member)),
          other === zone ? "in" : "out", other + " / " + member);
        memberChecks++;
      }
    }
  }
}

const boundaries = [
  ["인천(강화, 인천영종)", "인천광역시 영종구 운서동", "in"],
  ["인천(강화, 인천영종)", "인천광역시 중구 운서1동", "in"],
  ["인천(강화, 인천영종)", "인천광역시 연수구 송도동", "out"],
  ["인천(강화, 인천영종)", "인천광역시 중구", "unknown"],
  ["인천남부", "인천광역시 중구 신포동", "in"],
  ["인천남부", "인천광역시 영종구 운서동", "out"],
  ["인천북부", "인천광역시 검단구 당하동", "in"],
  ["인천북부", "인천광역시 서해구 청라동", "in"],
  ["인천광역시(옹진군,인천영종)", "인천광역시 옹진군 대청면", "out"],
  ["인천북부", "인천광역시 남동구", "out"],
  ["인천남부", "인천광역시 남동구", "in"],
  ["인천남부", "인천광역시 계양구", "out"],
  ["강화", "인천광역시 강화군 서도면 우도", "out"],
  ["서해5도", "인천광역시 강화군 서도면 우도", "in"],
  ["서해5도", "제주특별자치도 제주시 우도면", "out"],
  ["옹진", "인천광역시 옹진군 대청면", "out"],
  ["인천", "인천광역시 옹진군 영흥면", "out"],
  ["경기(파주남부)", "경기도 파주시 와동동", "in"],
  ["경기(파주남부)", "경기도 양주시 옥정동", "out"],
  ["용인동북부", "경기도 용인시 처인구 역북동", "in"],
  ["용인동북부", "경기도 용인시 기흥구 중동", "out"],
  ["용인남부", "경기도 용인시 처인구", "unknown"],
  ["충청북도(청주서부)", "충청북도 청주시 상당구 용암동", "in"],
  ["충청북도(청주서부)", "충청북도 청주시 상당구 문의면", "out"],
  ["세종남부", "세종특별자치시 새롬동", "in"],
  ["세종남부", "세종특별자치시 조치원읍", "out"],
  ["세종남부", "세종특별자치시", "unknown"],
  ["강원(고성군산지)", "강원특별자치도 고성군 간성읍", "in"],
  ["강원(고성군산지)", "경상남도 고성군", "out"],
  ["경상남도(고성)", "강원특별자치도 고성군", "out"],
  ["경상북도(울릉도·독도)", "경상북도 울릉군 울릉읍", "in"],
  ["경북북부앞바다", "경상북도 울릉군 울릉읍", "out"],
  ["울산(울산서부)", "울산광역시 울주군 범서읍", "in"],
  ["대구(달성남부)", "대구광역시 달성군 구지면", "in"],
  ["대구중부", "대구광역시 군위군", "out"],
  ["전북(군산옥도면(어청도 제외), 군산어청도)", "전북특별자치도 군산시 옥도면 선유도리", "in"],
  ["전북(군산옥도면(어청도 제외))", "전북특별자치도 군산시 옥도면 어청도리", "out"],
  ["군산옥도면(어청도 제외)", "전북특별자치도 군산시 옥도면", "unknown"],
  ["전북(부안(부안군 위도면 제외))", "전북특별자치도 부안군 위도면", "out"],
  ["전라남도(신안(흑산면 제외))", "전남광주통합특별시 신안군 흑산면", "out"],
  ["전라남도(영광낙월면)", "전남광주통합특별시 영광군 낙월면", "in"],
  ["전라남도(광양)", "전남광주통합특별시 광양시", "in"],
  ["경기도(광주)", "경기도 광주시", "in"],
  ["경기도(광주)", "전남광주통합특별시 광산구", "out"],
  ["광주", "경기도 광주시", "out"],
  ["제주도(제주도북부중산간)", "제주특별자치도 제주시 조천읍", "unknown"],
  ["제주도(제주시중산간)", "제주특별자치도 제주시 우도면", "out"],
  ["제주도산지", "서울특별시 중구", "out"],
  ["제주도(서귀포시남부 제외)", "제주특별자치도 서귀포시 안덕면", "unknown"],
  ["제주도(서귀포시남부 제외)", "제주특별자치도 서귀포시 성산읍", "in"],
  ["제주시동부", "제주특별자치도 제주시 애월읍", "out"],
  ["구례산간", "전남광주통합특별시 구례군 구례읍", "out"],
  ["구례산간", "전남광주통합특별시 구례군 토지면", "unknown"],
  ["강원(강릉산지)", "강원특별자치도 강릉시 연곡면", "in"],
  ["서울동남권", "서울특별시 마포구 강남구 전시장", "out"],
];
for (const [area, address, expected] of boundaries) {
  assert.equal(bulletin.matchKmaBulletinArea(area, location(address)), expected, area + " / " + address);
}
const unresolvedAndConfirmed = normalizeAll(payload({
  ...record, t6: "o 호우경보 : 제주도산지\n o 폭염주의보 : 제주도",
}), location("제주특별자치도 제주시 한림읍"), now);
assert.deepEqual(unresolvedAndConfirmed.officialSpecialAlerts.map(a => a.type), ["heatwave"]);
assert.equal(normalize(payload({ wrn: "R", lvl: "W" }), location("서울"), now).rawStatus, "feed_unavailable");
assert.equal(normalize(payload({ wrn: "R", lvl: "W", regKo: "인천영종" }),
  { ...location("인천광역시 영종구"), kmaAdministrativeArea: "인천광역시 연수구 송도동" }, now).active, false);

const locationProvider = load("apps/mobile/src/providers/weatherLocations.ts", {
  "@weatheron/shared": { convertWgs84ToKmaGrid: () => ({ nx: 60, ny: 127 }) },
});
const { createWeatherLocationFromPlace } = load("apps/mobile/src/state/appStateHelpers.ts", {
  "@weatheron/shared": {}, "../utils/travelEstimate": {}, "../navigation/routes": {},
  "../navigation/routeLabels": {}, "../utils/zonedDateTime": {},
  "../providers/weatherLocations": locationProvider, "../providers/kmaAlertZones": zones,
});
const place = createWeatherLocationFromPlace({
  id: "test", coordinate: location("").coordinate, countryCode: "KR",
  name: "아무 이름", address: "경기도 파주시 문산읍 길 10",
});
assert.equal(place.locationName, "아무 이름");
assert.equal(place.kmaAdministrativeArea, "경기도 파주시 문산읍");
assert.equal(normalize(payload(reading("경기도(파주동북부)")), place, now).active, true);

const gwangjuPlace = createWeatherLocationFromPlace({
  id: "gwangju-hall", coordinate: location("").coordinate, countryCode: "KR",
  name: "시청", address: "전남광주통합특별시 서구 내방로 111",
});
assert.equal(gwangjuPlace.kmaAdministrativeArea, "전남광주통합특별시 서구");
assert.equal(normalize(payload(reading("광주동부")), gwangjuPlace, now).active, true);
assert.equal(normalize(payload({ wrn: "R", lvl: "W", regKo: "광주동부" }), gwangjuPlace, now).active, true);
assert.equal(normalize(payload({ wrn: "R", lvl: "W", regKo: "광주동부" }),
  location("전남광주통합특별시 나주시"), now).active, false);
assert.equal(zoneAlert("광주동부", "전남광주통합특별시 서구 시청", "전남광주통합특별시 순천시").active, false);

// Dec 5 archived notices and detailed status (reconstructed inputs, not a live
// API capture). Verify both GPS-name and searched/saved administrative paths;
// include adjacent/different provinces and unresolved altitude.
const decemberZoneCases = [
  ["전남광주통합시(광양)", "전라남도 광양시 중동", "in"],
  ["전남광주통합시(광양)", "전남광주통합특별시 광양시 중동", "in"],
  ["전남광주통합시(광양)", "전남광주통합시 광양시 중동", "in"],
  ["전남광주통합시(광양)", "전남광주통합특별시 순천시", "out"],
  ["전남광주통합시(광양)", "광주광역시 광산구", "out"],
  ["전남광주통합시(광양)", "경기도 광주시", "out"],
  ["전남광주통합시(광주서부)", "전남광주통합특별시 광산구", "in"],
  ["전남광주통합시(광주서부)", "전남광주통합특별시 광양시", "out"],
  ["전남광주통합시(구례산간)", "전라남도 구례군 토지면", "unknown"],
  ["전남광주통합시(구례산간)", "전남광주통합특별시 구례군 구례읍", "out"],
  ["경상남도(하동남부)", "경상남도 하동군 옥종면", "in"],
  ["경상남도(하동남부)", "경상남도 하동군 화개면", "out"],
  ["하동군남부", "경상남도 하동군 옥종면", "in"],
  ["하동군남부", "경상남도 하동군 옥정면", "unknown"],
  ["하동군남부", "경상남도 하동군", "unknown"],
  ["하동군남부", "경기도 양주시 옥정동", "out"],
  ["경상남도(하동군남부)", "경상남도 하동군 금남면", "in"],
  ["경상남도(하동군남부)", "세종특별자치시 금남면", "out"],
  ["경상남도(함양중부, 거창북부)", "경상남도 함양군 안의면", "in"],
  ["경상남도(함양중부, 거창북부)", "경상남도 함양군 서상면", "out"],
  ["경상남도(함양중부, 거창북부)", "경상남도 거창군 위천면", "in"],
  ["거창군북부", "경상남도 거창군 주상면", "in"],
  ["거창군북부", "경상남도 거창군 가조면", "out"],
  ["경상남도(거창군북부)", "경상남도 거창군", "unknown"],
  ["울릉도독도", "경상북도 울릉군 울릉읍", "in"],
  ["울릉도독도", "경상북도 포항시 남구", "out"],
  ["전남광주통합시(흑산도홍도)", "전라남도 신안군 흑산면 홍도리", "in"],
  ["전남광주통합시(흑산도홍도)", "전라남도 신안군 지도읍", "out"],
];
for (const [area, address, expected] of decemberZoneCases) {
  const searched = createWeatherLocationFromPlace({
    id: "december-warning", coordinate: location("").coordinate, countryCode: "KR",
    name: "장소 이름", address: address + " 100",
  });
  assert.equal(searched.kmaAdministrativeArea, address);
  for (const [path, input] of [["gps", location(address)], ["search", searched]]) {
    const label = path + " / " + area + " / " + address;
    assert.equal(bulletin.matchKmaBulletinArea(area, input), expected, label);
    const composite = normalize(payload(reading(area)), input, now);
    const structured = normalize(payload({ wrn: "R", lvl: "W", regKo: area }), input, now);
    for (const alert of [composite, structured]) {
      assert.equal(alert.active, expected === "in", label);
      assert.equal(alert.rawStatus === "feed_unavailable", expected === "unknown", label);
    }
  }
}
assert.equal(zoneAlert("하동군(하동군남부 제외)", "경상남도 하동군 화개면").active, true);
assert.equal(zoneAlert("하동군(하동군남부 제외)", "경상남도 하동군 옥종면").active, false);
assert.equal(zoneAlert("전라남도(거창군북부)", "경상남도 거창군 주상면").active, false);

// Mock the existing Kakao request with its two distinct address fields.
const originalFetch = globalThis.fetch;
let kakaoCalls = 0;
try {
  globalThis.fetch = async url => {
    assert.equal(new URL(url).hostname, "kakao.test");
    kakaoCalls++;
    return Response.json({ meta: { is_end: true }, documents: [{
      id: "test-t1", place_name: "인천국제공항 제1여객터미널",
      road_address_name: "인천광역시 중구 공항로 272",
      address_name: "인천광역시 중구 운서동 2840",
      x: "126.451", y: "37.448",
    }] });
  };
  const env = { KAKAO_REST_API_KEY: "test-key", KAKAO_LOCAL_KEYWORD_URL: "https://kakao.test/keyword" };
  const query = new URL("https://weather.test/places/search?countryCode=KR");
  query.searchParams.set("q", "인천국제공항 제1여객터미널 테스트");
  const result = await handleProxyRoute(query, key => env[key], () => undefined);
  assert.equal(result.status, 200);
  assert.equal(kakaoCalls, 1);
  const airport = result.payload.find(place => place.provider === "kakao");
  assert.ok(airport);
  assert.equal(airport.address, "인천광역시 중구 공항로 272");
  assert.equal(airport.kmaAdministrativeArea, "인천광역시 중구 운서동");
  const incheonPlace = createWeatherLocationFromPlace(airport);
  assert.equal(incheonPlace.kmaAdministrativeArea, "인천광역시 중구 운서동");
  // This region text is documented in KMA's 2026-10-18 12:00 bulletin.
  assert.equal(zoneAlert("인천(강화, 인천영종)", airport.name, incheonPlace.kmaAdministrativeArea).active, true);
  assert.equal(zoneAlert("인천(강화, 인천영종)", airport.name,
    createWeatherLocationFromPlace({ ...airport, kmaAdministrativeArea: undefined }).kmaAdministrativeArea,
  ).rawStatus, "feed_unavailable", "road-only response cannot disambiguate old Jung-gu");
} finally {
  globalThis.fetch = originalFetch;
}

let geocodes = 0;
let geocoderAddress = { region: "서울특별시", city: "서울", district: "강동구",
  name: "아무 건물", street: "천호대로", isoCountryCode: "KR" };
const { requestDeviceWeatherLocation } = load("apps/mobile/src/providers/deviceLocation.ts", {
  "expo-location": {
    hasServicesEnabledAsync: async () => true,
    requestForegroundPermissionsAsync: async () => ({ granted: true }),
    getCurrentPositionAsync: async () => ({ coords: location("").coordinate }),
    Accuracy: { Balanced: 3 },
    reverseGeocodeAsync: async () => {
      geocodes++;
      return [geocoderAddress];
    },
  },
  "./placeSearchClient": {}, "./weatherLocations": locationProvider, "./kmaAlertZones": zones,
});
const device = await requestDeviceWeatherLocation();
assert.equal(device.status, "granted");
assert.equal(geocodes, 1);
assert.equal(device.location.kmaAdministrativeArea, "서울 강동구");
assert.equal(normalize(payload(reading("서울(서울동남권)")), device.location, now).active, true);
for (const [address, area, expectedPath, expected, name] of [
  [{ region: "인천광역시", city: "인천", district: "영종구", formattedAddress: "대한민국 인천광역시 영종구 운서1동 공항로 272" },
    "인천(강화, 인천영종)", "인천광역시 영종구 운서1동", true, "new Incheon GPS address"],
  [{ region: "인천광역시", city: "인천", district: "중구", formattedAddress: "대한민국 인천광역시 중구 운서동 공항로 272" },
    "인천(강화, 인천영종)", "인천광역시 중구 운서동", true, "old Incheon GPS address"],
  [{ region: "제주특별자치도", city: "제주시", district: "우도면" },
    "제주도(제주시동부)", "제주특별자치도 제주시 우도면", true, "Jeju province and city remain distinct"],
  [{ region: "충청북도", city: "청주시", subregion: "상당구", district: "문의면" },
    "충청북도(청주서부)", "충청북도 청주시 상당구 문의면", false, "same-city excluded area"],
]) {
  geocoderAddress = { ...address, isoCountryCode: "KR" };
  const located = await requestDeviceWeatherLocation();
  assert.equal(located.location.kmaAdministrativeArea, expectedPath, name);
  assert.equal(normalize(payload(reading(area)), located.location, now).active, expected, name);
}
console.log(`PASS: KMA bulletin, concurrent hazards, critical heat lifecycle, availability and Home/inbox copy, ${national.length} nationwide table rows and ${cases.length + boundaries.length} targeted scopes, ${memberChecks} subdivision membership comparisons, and ${decemberZoneCases.length * 2} December zone/path cases replayed with both response shapes.`);
