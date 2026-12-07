import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { handleProxyRoute } from "../apps/server/src/proxyCore.mjs";

function load(path, imports = {}) {
  const exports = {};
  const out = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function("exports", "require", out)(exports, name => {
    assert.ok(name in imports, "Unexpected dependency: " + name);
    return imports[name];
  });
  return exports;
}
const directory = load("apps/mobile/src/providers/kmaAlertZoneDirectory.ts");
const zones = load("apps/mobile/src/providers/kmaAlertZones.ts", { "./kmaAlertZoneDirectory": directory });
const bulletin = load("apps/mobile/src/providers/kmaAlertBulletin.ts", { "./kmaAlertZones": zones });
const { normalizeKmaOfficialSpecialAlerts: normalize } = load("apps/mobile/src/providers/weatherProvider.ts", {
  "@weatheron/shared": {}, "./japanWeatherAlerts": {}, "./kmaAlertBulletin": bulletin, "../localization/react-native": {},
  "../config/weatherEnv": {}, "./weatherClient": {}, "./weatherLocations": {},
});

const snapshot = (tmFc, tmEf, t6, tmSeq = 0) => ({ tmFc, tmEf, t6, tmSeq });
const detail = (tmFc, t2, t3, tmSeq = 0, stnId = 108) => ({ stnId, tmFc, tmSeq, t2, t3 });
const kst = time => Date.parse(time + ":00+09:00");
const present = (records, details) => ({
  response: { header: { resultCode: "00" }, body: { items: { item: records } } },
  ...(details ? { kmaAlertDetails: details } : {}),
});
// https://www.weather.go.kr/w/special-report/list.do
// Public archive reconstructed into the documented two API shapes;
// these are not captured authenticated WeatherON requests.
const areas = [
  "전남광주통합시(광양)", "전북자치도(무주)", "전북자치도(장수)", "울릉도.독도", "경상북도(경주중북부)",
];
const active = (...wanted) => "o 호우주의보 : " + wanted.join(", ");
const orig = snapshot("202612052355", "202612052355", active(...areas), 1);
const phased = [
  orig,
  snapshot("202612060010", "202612060200", active(...areas.filter(x => x !== areas[1])), 2),
  snapshot("202612060030", "202612060200", active(areas[2], areas[3], areas[4]), 3),
  snapshot("202612060100", "202612060200", active(areas[3], areas[4]), 4),
  snapshot("202612060130", "202612060200", active(areas[3], areas[4]), 5),
  snapshot("202612060200", "202612060400", active(areas[4]), 6),
  snapshot("202612060220", "202612060400", "o 없음", 7),
];
const releases = [
  ["202612060010", areas[1], "00시 10분"],
  ["202612060030", areas[0], "00시 30분"],
  ["202612060100", areas[2], "01시 00분"],
  ["202612060200", areas[3], "02시 00분"],
  ["202612060220", areas[4], "02시 20분"],
].map(([pub, where, time], i) => detail(pub, "(1) 호우주의보 해제 : " + where, "(1) 호우주의보 해제 : 2026년 12월 06일 " + time, [2, 3, 4, 6, 7][i]));

const sites = [
  "전라남도 광양시", "전북특별자치도 무주군", "전북특별자치도 장수군", "경상북도 울릉군 울릉읍", "경상북도 경주시 안강읍",
];
let checks = 0;
function assertState(records, details, address, time, expected) {
  for (const gps of [false, true]) {
    const location = gps ? { locationName: "저장한 목적지", kmaAdministrativeArea: address } : { locationName: address };
    const { officialSpecialAlert: alert } = normalize(present(records, details), location, kst(time));
    assert.equal(alert.active ? "active" : alert.rawStatus === "feed_unavailable" ? "unknown" : "none",
      expected, [address, time, gps].join(" / "));
    checks++;
  }
}
assertState(phased, releases, sites[1], "2026-12-06T00:09", "active");
assertState(phased, releases, sites[1], "2026-12-06T00:10", "none");
assertState(phased, releases, sites[2], "2026-12-06T00:11", "active");
assertState(phased, releases, sites[0], "2026-12-06T00:29", "active");
assertState(phased, releases, sites[0], "2026-12-06T00:31", "none");
assertState(phased, releases, sites[2], "2026-12-06T00:59", "active");
assertState(phased, releases, sites[2], "2026-12-06T01:00", "none");
assertState(phased, releases, sites[3], "2026-12-06T01:59", "active");
assertState(phased, releases, sites[3], "2026-12-06T02:01", "none");
assertState(phased, releases, sites[4], "2026-12-06T02:19", "active");
assertState(phased, releases, sites[4], "2026-12-06T02:21", "none");
assertState(phased, null, sites[0], "2026-12-06T00:31", "unknown");
assertState(phased, null, sites[2], "2026-12-06T00:31", "active");

const mixedIssue = [
  orig,
  snapshot("202612060005", "202612060200", active(areas[0], areas[2], areas[3], areas[4], "전북자치도(진안)"), 2),
];
const mixedDetail = detail("202612060005",
  "(1) 호우주의보 해제 : 전북자치도(무주) (2) 호우주의보 발표 : 전북자치도(진안) (3) 풍랑주의보 해제 : 남해먼바다",
  "(1) 호우주의보 해제 : 2026년 12월 06일 00시 10분<br>(2) 호우주의보 발표 : 2026년 12월 06일 01시 00분<br>(3) 풍랑주의보 해제 : 2026년 12월 06일 02시 00분", 2);
assertState(mixedIssue, [mixedDetail], sites[1], "2026-12-06T00:09", "active");
assertState(mixedIssue, [mixedDetail], sites[1], "2026-12-06T00:10", "none");
assertState(mixedIssue, [mixedDetail], "전북특별자치도 진안군", "2026-12-06T00:59", "none");
assertState(mixedIssue, [mixedDetail], "전북특별자치도 진안군", "2026-12-06T01:00", "active");
assertState(mixedIssue, [{ ...mixedDetail, t3: mixedDetail.t3.replace("01시 00분", "오전") }],
  "전북특별자치도 진안군", "2026-12-06T00:59", "unknown");
assertState(mixedIssue, [{ ...mixedDetail, t3: mixedDetail.t3.replace("(2)", "(1)") }],
  "전북특별자치도 진안군", "2026-12-06T00:59", "unknown");
assertState(mixedIssue, [{ ...mixedDetail, stnId: "146" }],
  sites[1], "2026-12-06T00:10", "unknown");
assertState(mixedIssue, [{ ...mixedDetail, stnId: "146" }],
  sites[2], "2026-12-06T00:10", "active");

const early = "202612052000";
const gIssue = detail(early, "(1) 호우주의보 발표 : 전남광주통합시(광양)",
  "(1) 호우주의보 발표 : 2026년 12월 05일 20시 05분");
const later = [snapshot("202612052000", "202612052005", active(areas[0])),
  snapshot("202612052140", "202612052140", active(areas[0], "경상남도(함양중부, 거창북부)"))];
const result = detailRows => normalize(present(later, detailRows), { locationName: sites[0] }, kst("2026-12-05T21:45")).officialSpecialAlert;
assert.equal(result([]).issuedAt, undefined);
assert.equal(result([]).effectiveAt, undefined);
assert.equal(result([gIssue]).issuedAt, "2026-12-05T11:00:00.000Z");
assert.equal(result([gIssue]).effectiveAt, "2026-12-05T11:05:00.000Z");
const gUpdate = detail("202612052142", "(1) 호우주의보 변경 : 전남광주통합시(광양)",
  "(1) 호우주의보 변경 : 2026년 12월 05일 21시 43분", 3);
assert.equal(result([gIssue, gUpdate]).issuedAt, "2026-12-05T11:00:00.000Z");
assert.equal(result([gIssue, gUpdate]).effectiveAt, "2026-12-05T12:43:00.000Z");
const conflicting = { ...releases[0], t3: releases[0].t3.replace("00시 10분", "01시 00분") };
assertState(phased, [releases[0], conflicting], sites[1], "2026-12-06T00:11", "unknown");
const conflictingArea = { ...releases[0], t2: releases[0].t2.replace("무주", "장수") };
assertState(phased, [releases[0], conflictingArea], sites[1], "2026-12-06T00:11", "unknown");
assertState(phased, [releases[0], conflictingArea], sites[2], "2026-12-06T00:11", "unknown");

const deputy = detail("202612060002", "(1) 호우주의보 해제 : 전북자치도(장수)",
  "(1) 호우주의보 해제 : 2026년 12월 06일 00시 02분", 2, 146);
assertState([orig], [deputy], sites[2], "2026-12-06T00:03", "active");

// Exact matched command still works if status has lagged and projects no future snapshot.
assertState([orig], releases, sites[1], "2026-12-06T00:10", "none");
assertState([orig], releases, sites[2], "2026-12-06T00:10", "active");
// A later authoritative clear supersedes an earlier pending-issued command,
// even if the old command was originally scheduled far into the future.
const oldIssue = detail("202612060005", "(1) 호우주의보 발표 : 전북자치도(진안)",
  "(1) 호우주의보 발표 : 2026년 12월 06일 01시 00분", 2);
const newerClear = snapshot("202612060030", "202612060030", "o 없음", 3);
assertState([newerClear], [oldIssue], "전북특별자치도 진안군", "2026-12-06T01:01", "none");
assertState([orig, { ...newerClear, stnId: 146 }], [deputy], sites[2], "2026-12-06T00:31", "active");


function wire(rows, count = rows.length) {
  return { response: { header: { resultCode: "00" }, body: { totalCount: count, items: { item: rows } } } };
}
const savedFetch = globalThis.fetch;
const savedNow = Date.now;
let mockNow = kst("2026-12-06T00:30");
Date.now = () => mockNow;
let requests;
let bad = false;
let routeSalt = 0;
const env = name => ({
  KMA_SERVICE_KEY: "test-key",
  KMA_SPECIAL_ALERT_URL: "https://example.invalid/status",
  KMA_SPECIAL_ALERT_DETAIL_URL: "https://example.invalid/detail?test=" + routeSalt,
})[name];
globalThis.fetch = async url => {
  requests.push(new URL(url));
  if (url.pathname === "/status") return new Response(JSON.stringify(wire([orig])), { status: 200 });
  if (url.pathname === "/detail") {
    if (bad) return new Response("not reachable", { status: 503 });
    return new Response(JSON.stringify(wire([releases[0], deputy], routeSalt === 2 ? 3 : 2)), { status: 200 });
  }
  throw new Error("Non-alert requests must not use the detail endpoint");
};
try {
  requests = [];
  const route = extra => handleProxyRoute(new URL("https://example.invalid/weather/kma-special-alert" + extra), env, () => undefined);
  const legacy = await route("");
  assert.equal(legacy.payload.kmaAlertDetails, undefined);
  assert.deepEqual(requests.map(r => r.pathname), ["/status"]);

  const enriched = await route("?detail=1");
  assert.deepEqual(requests.map(r => r.pathname), ["/status", "/detail"]);
  assert.deepEqual(enriched.payload.kmaAlertDetails, [releases[0]]);
  assert.equal(requests[1].searchParams.get("stnId"), "108");
  assert.match(requests[1].searchParams.get("fromTmFc"), /^\d{8}$/u);
  assert.match(requests[1].searchParams.get("toTmFc"), /^\d{8}$/u);
  await route("?detail=1");
  assert.equal(requests.length, 2, "national detail shares cache across clients");

  bad = true;
  mockNow += 11 * 60_000;
  const unavailable = await route("?detail=1");
  assert.equal(unavailable.payload.kmaAlertDetails, undefined);
  assert.deepEqual(unavailable.payload.response, legacy.payload.response, "detail outage preserves the independent snapshot");

  bad = false;
  routeSalt = 2;
  const truncated = await route("?detail=1");
  assert.equal(truncated.payload.kmaAlertDetails, undefined, "partial command list cannot be trusted");
} finally {
  globalThis.fetch = savedFetch;
  Date.now = savedNow;
}
console.log(`PASS: ${checks} KMA location-time state checks, separate notice timestamps, mixed scopes, and optional cached proxy details.`);
