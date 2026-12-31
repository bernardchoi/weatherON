import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { handleProxyRoute } from '../apps/server/src/proxyCore.mjs';

const originalFetch = globalThis.fetch;
const originalDate = globalThis.Date;
let now = Date.parse('2090-01-01T00:00:00Z');
class TestDate extends originalDate { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
globalThis.Date = TestDate;
const calls = [];
let response;
const env = { KAKAO_REST_API_KEY: 'mock', GOOGLE_MAPS_API_KEY: 'mock', WEATHER_TIMEOUT_MS: '20', ROUTE_CACHE_TTL_MS: '600000' };
const current = seconds => ({ routes: [{ result_code: 0, summary: { duration: seconds, distance: 18000 } }] });
const transit = (seconds, transfers = 0) => ({ properties: { type: 'BUS', totalTime: seconds, totalDistance: 8000, transfers }, steps: [{ properties: { type: 'BUS', time: seconds - 60, distance: 7900, stops: [{ name: 'A' }], vehicles: [{ type: 'BUS', name: '1' }] } }, { properties: { type: 'WALKING', time: 60, distance: 100 } }] });
let counter = 0;
async function route(mode, extra = {}, sameKey) {
  const url = new URL('https://test/routes/estimate');
  url.search = new URLSearchParams({ origin: `37.54,${127 + (sameKey ?? counter++) / 100000}`, destination: '37.56,126.97', originCountryCode: 'KR', destinationCountryCode: 'KR', transportMode: mode, ...extra }).toString();
  return (await handleProxyRoute(url, key => env[key], () => null)).payload;
}
globalThis.fetch = async (input, options) => {
  const url = new URL(input); calls.push(url);
  const body = await response(url, options);
  return body instanceof Response ? body : new Response(JSON.stringify(body));
};
try {
  const target = '2090-01-01T09:00:00.000Z';
  for (const basis of ['arrivalTime', 'departureTime']) {
    response = () => ({ status: 'OK', routes: [transit(3000, 1), transit(2400)] });
    const result = await route('transit', { [basis]: target });
    assert.equal(result.provider, 'kakao-transit');
    assert.equal(result.durationSeconds, 2400);
    assert.equal(result.routeOptions[0].transfers, 0);
    assert.deepEqual(result.routeOptions[0].steps.map(step => step.type), ['BUS', 'WALKING']);
    assert.match(result.message, /경로 소요시간 기준 예상/);
    assert.match(result.message, /운행·대기시간 확인 필요/);
    assert.equal(calls.at(-1).pathname, '/v2/routing/publictraffic');
    assert.deepEqual([...calls.at(-1).searchParams.keys()].sort(), ['e_name', 'end_x', 'end_y', 's_name', 'start_x', 'start_y']);
  }
  // User case and backwards-compatible cache policy: old clients sending 20m
  // share the target-aligned result, with no extra route lookup.
  response = () => ({ status: 'OK', routes: [transit(3000)] });
  const policyKey = counter++;
  const caseTarget = '2090-01-01T08:40:00+09:00';
  const caseResult = await route('transit', { arrivalTime: caseTarget, arrivalBufferSeconds: '1200' }, policyKey);
  assert.equal(caseResult.departureAt, new Date('2090-01-01T07:50:00+09:00').toISOString());
  assert.equal(caseResult.arrivalAt, new Date(caseTarget).toISOString());
  const beforePolicyCache = calls.length;
  const caseCached = await route('transit', { arrivalTime: caseTarget, arrivalBufferSeconds: '0' }, policyKey);
  assert.equal(calls.length, beforePolicyCache);
  assert.equal(caseCached.updatedAt, caseResult.updatedAt);
  assert.equal(caseCached.bufferSeconds, 0);
  response = () => ({ status: 'OK', route: { properties: { totalTime: 223, totalDistance: 247 } } });
  const walk = await route('walk', { departureTime: target });
  assert.equal(walk.durationSeconds, 223);
  assert.equal(walk.distanceMeters, 247);
  assert.equal(calls.at(-1).pathname, '/v2/routing/walk');
  response = () => ({ status: 'OK', rows: [{ elements: [{ status: 'OK', duration: { value: 223 }, distance: { value: 247 } }] }] });
  const foreignWalk = await route('walk', { originCountryCode: 'JP', destinationCountryCode: 'JP', origin: '35.6812,139.7671', destination: '35.68,139.768' });
  assert.equal(foreignWalk.provider, 'google');
  assert.match(foreignWalk.message, /도보.*시간대 미반영/);
  assert.equal(calls.at(-1).searchParams.has('departure_time'), false);
  const foreignTransit = await route('transit', { originCountryCode: 'JP', destinationCountryCode: 'JP' });
  assert.equal(calls.at(-1).searchParams.get('departure_time'), 'now');
  assert.match(foreignTransit.message, /운행·대기시간 확인 필요/);

  for (const mode of ['walk', 'transit', 'drive']) {
    response = () => ({ status: 'OK', rows: [{ elements: [{ status: 'OK', duration: { value: 3000 }, distance: { value: 8000 } }] }] });
    const foreignArrival = await route(mode, { originCountryCode: 'JP', destinationCountryCode: 'JP', arrivalTime: target, arrivalBufferSeconds: '1200' });
    assert.match(foreignArrival.provider, /^google/);
    assert.equal(foreignArrival.bufferSeconds, 0);
    assert.equal(foreignArrival.arrivalAt, target);
    assert.equal(Date.parse(foreignArrival.departureAt), Date.parse(target) - 3000000);
    if (mode === 'transit') assert.equal(calls.at(-1).searchParams.get('arrival_time'), String(Date.parse(target) / 1000));
  }

  // Increasing/decreasing/oscillating traffic retains an actual sampled duration,
  // with the same bounded search budget, then aligns that duration to the target.
  for (const sequence of [[3000, 4200, 4200], [4200, 2400, 2400], [2400, 3600, 2400, 3600, 2400, 3600], [2400, 6000, 7200, 8400, 9600, 10800]]) {
    const sampled = []; let index = 0;
    response = url => {
      const duration = sequence[Math.min(index++, sequence.length - 1)];
      sampled.push({ at: url.searchParams.get('departure_time'), duration });
      return current(duration);
    };
    const before = calls.length;
    const result = await route('drive', { arrivalTime: target, arrivalBufferSeconds: '600' });
    assert.ok(calls.length - before <= 6);
    assert.equal(result.arrivalAt, target);
    assert.equal(result.bufferSeconds, 0, 'legacy request buffer cannot shift the target');
    assert.equal(Date.parse(result.arrivalAt) - Date.parse(result.departureAt), result.durationSeconds * 1000);
    assert.ok(sampled.some(sample => sample.duration === result.durationSeconds), 'duration must come from an actual query, even when traffic oscillates');
  }
  response = () => current(2401);
  const rounded = await route('drive', { arrivalTime: target, arrivalBufferSeconds: '600' });
  assert.equal(rounded.durationSeconds, 2401);
  assert.equal(rounded.arrivalAt, target);
  assert.equal(Date.parse(rounded.departureAt), Date.parse(target) - 2401000);
  const late = await route('drive', { arrivalTime: '2089-12-31T23:50:00Z' });
  assert.equal(late.arrivalFeasible, false);
  assert.equal(Date.parse(late.departureAt), Date.parse(late.arrivalAt) - late.durationSeconds * 1000);
  assert.ok(Date.parse(late.departureAt) < now, 'missed planned departure is not silently moved to now/tomorrow');
  assert.equal(calls.at(-1).pathname, '/v1/directions');
  assert.match(late.message, /출발 예상/);

  // Validation must fail before any upstream request.
  for (const extra of [{ origin: '91,127' }, { origin: '37,181' }, { origin: ',127' }, { origin: ' ,127' }, { origin: '37,127,0' }, { transportMode: 'car' }, { arrivalTime: 'tomorrow' }, { arrivalTime: '2090-02-30T09:00:00Z' }, { arrivalTime: '2090-01-01T09:00:00' }, { arrivalTime: target, departureTime: target }, { arrivalBufferSeconds: '-1' }]) {
    const before = calls.length;
    await assert.rejects(() => route('drive', extra));
    assert.equal(calls.length, before);
  }
  const same = await route('drive', { origin: '37.56,126.97', destination: '37.56,126.97' });
  assert.equal(same.durationSeconds, 0);
  assert.equal(same.distanceMeters, 0);
  response = () => ({ status: 'OK', route: { properties: { totalTime: 1, totalDistance: 1 } } });
  assert.equal((await route('walk')).durationSeconds, 1);

  for (const status of [401, 403, 429, 500, 503]) {
    response = () => new Response('{}', { status });
    const failed = await route('transit', { arrivalTime: target });
    assert.equal(failed.status, 'error'); assert.equal(failed.travelMinutes, 0);
    assert.equal(failed.failureReason, `upstream_http_${status}`);
  }
  for (const body of [{ status: 'ZERO_RESULTS' }, { status: 'OK', routes: [] }, { status: 'OK', routes: [transit(-1)] }, { status: 'OK', routes: [transit(null)] }, { routes: [transit(2400)] }]) {
    response = () => body;
    assert.equal((await route('transit')).status, 'error');
  }
  for (const body of [{ routes: [{ result_code: 1, summary: { duration: 2400, distance: 1 } }] }, current(-1), current(null), current(99999999), {}]) {
    response = () => body;
    assert.equal((await route('drive')).status, 'fallback');
  }
  response = () => new Response('invalid-json');
  assert.equal((await route('transit')).status, 'error');
  response = (_, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('timeout'))));
  assert.equal((await route('transit')).status, 'error');
  response = () => { throw new TypeError('offline'); };
  assert.equal((await route('transit')).status, 'error');
  // Failed results are not cached. Cache hits preserve original lookup/expiry and stale state is explicit.
  const key = counter++;
  response = () => ({ status: 'ZERO_RESULTS' });
  assert.equal((await route('transit', {}, key)).status, 'error');
  response = () => ({ status: 'OK', routes: [transit(2400)] });
  const fresh = await route('transit', {}, key); const before = calls.length;
  const cached = await route('transit', {}, key);
  assert.equal(calls.length, before); assert.equal(cached.updatedAt, fresh.updatedAt); assert.equal(cached.expiresAt, fresh.expiresAt); assert.equal(cached.cacheStatus, 'cached');
  now += 601000;
  response = () => { throw new TypeError('offline'); };
  const stale = await route('transit', {}, key);
  assert.equal(stale.updatedAt, fresh.updatedAt); assert.equal(stale.expiresAt, fresh.expiresAt); assert.equal(stale.cacheStatus, 'stale');
  response = () => ({ status: 'OK', routes: [transit(2500)] });
  assert.equal((await route('transit', {}, key)).durationSeconds, 2500);

  // Untimed current queries have their own cache and use the current driving endpoint.
  const nowKey = counter++;
  response = () => current(2400);
  await route('drive', { departureTime: target }, nowKey);
  response = () => current(1500);
  const currentRoute = await route('drive', {}, nowKey);
  assert.equal(currentRoute.requestKind, 'now');
  assert.equal(currentRoute.timingBasis, 'current');
  assert.equal(currentRoute.durationSeconds, 1500);
  assert.equal(calls.at(-1).pathname, '/v1/directions');
  assert.equal(calls.at(-1).searchParams.has('departure_time'), false);
  const currentCalls = calls.length;
  assert.equal((await route('drive', {}, nowKey)).updatedAt, currentRoute.updatedAt);
  assert.equal(calls.length, currentCalls);
  now += 61000;
  response = () => { throw new TypeError('offline'); };
  const currentStale = await route('drive', {}, nowKey);
  assert.equal(currentStale.durationSeconds, 1500);
  assert.equal(currentStale.cacheStatus, 'stale');
  assert.equal(currentStale.updatedAt, currentRoute.updatedAt);
  console.log('PASS server: public Kakao priority/walk, all solver directions/budget/route identity, seconds/minute tolerance, past/near/same points, input validation, 401/403/429/5xx/timeout/schema/offline and cache provenance/recovery.');
} finally { globalThis.fetch = originalFetch; globalThis.Date = originalDate; }

// Execute production TypeScript with the existing transpile-based regression pattern.
const modules = new Map();
function load(file, mocks = {}) {
  if (file.endsWith(".json")) return { __esModule: true, default: JSON.parse(fs.readFileSync(file, "utf8")) };
  const absolute = path.resolve(file);
  if (modules.has(absolute) && !Object.keys(mocks).length) return modules.get(absolute);
  const module = { exports: {} }; modules.set(absolute, module.exports);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('module', 'exports', 'require', code)(module, module.exports, id => {
    if (id === 'react-native' || id.endsWith('/localization/react-native')) return { Platform: { OS: 'ios' } };
    if (id.endsWith('.png')) return id;
    if (id.endsWith('/localization/localization')) return { getLocalePolicy: () => ({ language: 'ko', languageTag: 'ko-KR' }), translateText: value => value };
    if (id.endsWith('/LocalizationProvider')) return {};
    if (id in mocks) return mocks[id];
    if (id === '@weatheron/shared') return load('packages/shared/src/index.ts');
    if (!id.startsWith('.')) return {};
    const target = path.resolve(path.dirname(file), id);
    return load([target + '.ts', target + '.tsx', target + '/index.ts'].find(file => fs.existsSync(file)) ?? target);
  });
  return module.exports;
}
const zoned = load('apps/mobile/src/utils/zonedDateTime.ts');
const travel = load('apps/mobile/src/utils/travelEstimate.ts');
const helpers = load('apps/mobile/src/state/appStateHelpers.ts');
const estimate = { originPlaceId: 'origin', destinationPlaceId: 'destination', provider: 'kakao-transit', status: 'ready', travelMinutes: 40, durationSeconds: 2400, distanceMeters: 8000, transportMode: 'transit', timingBasis: 'route', message: 'route', updatedAt: '2090-01-01T00:00:00.000Z', expiresAt: '2090-01-01T00:10:00.000Z' };
const departure = travel.resolveTravelTiming(estimate, '2090-01-01T08:00:00+09:00', 'departure', 40, 10, 15);
assert.equal(travel.formatRouteClock(departure.arrivalAt, 'Asia/Seoul'), '08:40');
assert.equal(travel.formatRouteClock(departure.preparationAt, 'Asia/Seoul'), '07:45');
const arrival = travel.resolveTravelTiming(estimate, '2090-01-01T09:00:00+09:00', 'arrival', 40, 10, 15);
assert.equal(travel.formatRouteClock(arrival.departureAt, 'Asia/Seoul'), '08:20');
assert.equal(travel.formatRouteClock(arrival.arrivalAt, 'Asia/Seoul'), '09:00');
assert.equal(travel.formatRouteClock(arrival.preparationAt, 'Asia/Seoul'), '08:05');
assert.equal(travel.getTravelMinutesForTransport({ ...estimate, provider: 'kakao', transportMode: undefined }, 'walk'), undefined);
assert.equal(travel.getTravelMinutesForTransport({ ...estimate, provider: 'kakao' }, 'transit'), undefined);
assert.equal(travel.getTravelMinutesForTransport({ ...estimate, transportMode: 'walk', durationSeconds: 223, provider: 'kakao' }, 'walk'), 223 / 60);
assert.equal(zoned.addMinutesToTime('23:50', 40), '00:30');
assert.equal(zoned.addMinutesToTime('00:00', -40.1), '23:19');
for (const [at, expected] of [['2090-01-31T23:50:00+09:00', '2090-02-01T00:30:00+09:00'], ['2090-12-31T23:50:00+09:00', '2091-01-01T00:30:00+09:00']]) {
  assert.equal(Date.parse(travel.resolveTravelTiming(estimate, at, 'departure', 40, 0).arrivalAt), Date.parse(expected));
}
for (const zone of ['Asia/Seoul', 'Asia/Tokyo', 'America/Los_Angeles']) {
  const target = helpers.getRouteArrivalTimeIso('09:00', zone, Date.parse('2090-01-01T00:00:00Z'), false, []);
  assert.equal(travel.formatRouteClock(target, zone), '09:00');
}
const friday = Date.parse('2026-10-30T23:59:00+09:00');
assert.equal(helpers.getRouteArrivalTimeIso('08:00', 'Asia/Seoul', friday, true, ['mon']), '2026-11-01T23:00:00.000Z');
assert.equal(helpers.getRouteArrivalTimeIso('08:00', 'Asia/Seoul', friday, false, []), '2026-10-29T23:00:00.000Z', 'past one-off target stays on the same date');
const schedule = { timeBasis: 'arrival', targetArrivalTime: '09:00', transportMode: 'transit', repeatEnabled: false, repeatDays: [] };
const scheduleNow = Date.parse('2090-01-01T05:00:00+09:00');
const actualTarget = helpers.getRouteArrivalTimeIso('09:00', 'Asia/Seoul', scheduleNow, false, []);
const verified = { ...estimate, updatedAt: new Date(scheduleNow - 60000).toISOString(), expiresAt: new Date(scheduleNow + 600000).toISOString(), requestArrivalTime: actualTarget, departureAt: new Date(Date.parse(actualTarget) - 50 * 60000).toISOString(), arrivalAt: new Date(Date.parse(actualTarget) - 10 * 60000).toISOString(), bufferSeconds: 600 };
const timing = helpers.getDestinationTiming(verified, schedule, 'Asia/Seoul', scheduleNow, 'KR', 'KR', 'origin');
assert.equal(travel.formatRouteClock(timing.departureAt, 'Asia/Seoul'), '08:20');
assert.equal(helpers.getDestinationTiming(verified, { ...schedule, targetArrivalTime: '10:00' }, 'Asia/Seoul', scheduleNow), undefined);
assert.equal(helpers.getDestinationTiming(verified, schedule, 'Asia/Seoul', scheduleNow, 'KR', 'KR', 'other-origin'), undefined);
console.log('PASS shared timing: 08:00→08:40, 09:00/40m/legacy10m→08:20/09:00, preparation separate, seconds, midnight/month/year, repeat days/timezones, past targets, mode/origin/time mismatch.');

// Target policy is independent of query time, old buffers and sampled departures.
// Whole-second duration is authoritative; no minute rounding/double subtraction.
for (const zone of ['Asia/Seoul', 'Asia/Tokyo', 'America/Los_Angeles', 'America/New_York']) {
  for (const at of ['2026-11-03T08:40:00+09:00', '2026-12-31T00:10:00+09:00', '2026-11-01T06:30:00Z']) {
    for (const seconds of [0, 223, 3000, 9000]) for (const oldBuffer of [0, 300, 1200]) {
      const old = { ...estimate, durationSeconds: seconds, bufferSeconds: oldBuffer, requestArrivalTime: at,
        departureAt: new Date(Date.parse(at) - (seconds + oldBuffer) * 1000).toISOString() };
      const aligned = travel.resolveTravelTiming(old, at, 'arrival', 99, 20);
      assert.equal(Date.parse(aligned.departureAt), Date.parse(at) - seconds * 1000);
      assert.equal(Date.parse(aligned.arrivalAt), Date.parse(at));
      assert.equal(aligned.bufferSeconds, 0);
      assert.equal(travel.formatRouteClock(aligned.arrivalAt, zone), travel.formatRouteClock(at, zone));
      const fixedDeparture = travel.resolveTravelTiming(old, at, 'departure', 99, 20);
      assert.equal(Date.parse(fixedDeparture.departureAt), Date.parse(at));
      assert.equal(Date.parse(fixedDeparture.arrivalAt), Date.parse(at) + seconds * 1000);
    }
  }
}
console.log('PASS target-aligned policy matrix: 08:40/50m→07:50, legacy 0/5/20m, seconds/zero, departure mode, midnight/year/DST instants and four display timezones.');

// SQL migration and persistence use actual SQLite, not an imitation of SQL.
const storageSource = fs.readFileSync('apps/mobile/src/providers/appStorage.ts', 'utf8');
const ast = ts.createSourceFile('appStorage.ts', storageSource, ts.ScriptTarget.Latest, true);
const names = ['clearStoredGoogleRoutes', 'ensureDestinationScheduleColumns', 'writeSavedDestinations', 'replaceDestinationRepeatDays', 'writeDestinationPreview', 'travelEstimateFromRow', 'objectRecord', 'textValue', 'numberValue', 'boolValue', 'arrayValue', 'stringArray', 'parseJsonArray', 'resolveStoredTimeZone'];
const selectedCode = ast.statements.filter(node => ts.isFunctionDeclaration(node) && names.includes(node.name?.text)).map(node => node.getText(ast)).join('\n');
const db = new DatabaseSync(':memory:');
for (const sql of storageSource.match(/CREATE TABLE IF NOT EXISTS (?:destinations|destination_preview|destination_repeat_days|preview_repeat_days)\s*\([\s\S]*?;/g)) db.exec(sql.replace(/\s*travel_result_json TEXT NOT NULL DEFAULT '\{\}',/g, ''));
const database = { getAllAsync: async (sql, ...args) => db.prepare(sql).all(...args), runAsync: async (sql, ...args) => db.prepare(sql).run(...args) };
const sqlContext = { JSON, Array, Object, Set };
vm.runInNewContext(ts.transpileModule(selectedCode, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, sqlContext);
await sqlContext.ensureDestinationScheduleColumns(database);
await sqlContext.ensureDestinationScheduleColumns(database);
const place = { id: 'destination', name: 'Public place', address: '', category: 'custom', coordinate: { latitude: 37.56, longitude: 126.97 }, countryCode: 'KR', timezone: 'Asia/Seoul', provider: 'kakao' };
const saved = { place, label: null, careEnabled: true, alertCondition: { rainThresholdPct: 50, leadTimeMinutes: 60, windThresholdMs: 8 }, schedulePreference: schedule, travelEstimate: verified };
await sqlContext.writeSavedDestinations(database, [saved], scheduleNow);
await sqlContext.writeDestinationPreview(database, { previewDestinationSchedulePreference: schedule, previewDestinationTravelEstimate: verified }, scheduleNow);
const persistence = load('apps/mobile/src/state/persistedAppState.ts', { '../providers/appStorage': {}, '../providers/weatherProvider': {} });
for (const table of ['destinations', 'destination_preview']) {
  const row = db.prepare(`SELECT * FROM ${table}`).get();
  const restored = persistence.normalizeDestinationTravelEstimate(sqlContext.travelEstimateFromRow(row), { locationId: 'origin' }, place);
  assert.equal(restored.durationSeconds, 2400); assert.equal(restored.updatedAt, verified.updatedAt); assert.equal(restored.expiresAt, verified.expiresAt);
  assert.equal(restored.requestArrivalTime, verified.requestArrivalTime); assert.equal(restored.bufferSeconds, 0);
  assert.equal(helpers.getDestinationTiming(restored, schedule, place.timezone, scheduleNow, 'KR', 'KR', 'origin').departureAt, timing.departureAt);
}
for (const [table, provider] of [['destinations', 'google'], ['destination_preview', 'google-transit']]) {
  db.prepare(`UPDATE ${table} SET travel_provider = ?`).run(provider);
}
await sqlContext.clearStoredGoogleRoutes(database);
await sqlContext.clearStoredGoogleRoutes(database);
for (const table of ['destinations', 'destination_preview']) {
  const row = db.prepare(`SELECT * FROM ${table}`).get();
  assert.equal(row.travel_status, 'idle');
  assert.equal(row.travel_minutes, 0);
  assert.equal(row.travel_distance_meters, 0);
  assert.equal(row.travel_result_json, '{}');
  assert.equal(row.travel_route_options_json, '[]');
}
const legacy = persistence.normalizeDestinationTravelEstimate({ provider: 'kakao', status: 'ready', travelMinutes: 40, distanceMeters: 1000 }, { locationId: 'origin' }, place);
assert.equal(legacy.updatedAt, '', 'unknown original lookup must not become now');
assert.equal(legacy.travelMinutes, 40);
for (const durationSeconds of [0, 223, 3000]) {
  const old = { ...verified, durationSeconds, bufferSeconds: 1200, cacheStatus: 'stale' };
  const migrated = persistence.normalizeDestinationTravelEstimate(JSON.parse(JSON.stringify(old)), { locationId: 'origin' }, place);
  assert.equal(migrated.bufferSeconds, 0);
  assert.equal(migrated.arrivalAt, actualTarget);
  assert.equal(Date.parse(migrated.departureAt), Date.parse(actualTarget) - durationSeconds * 1000);
  assert.equal(migrated.updatedAt, old.updatedAt);
  assert.equal(migrated.expiresAt, old.expiresAt);
  assert.equal(migrated.cacheStatus, 'stale', 'migration is not a successful refresh');
  assert.deepEqual(persistence.normalizeDestinationTravelEstimate(migrated, { locationId: 'origin' }, place), migrated, 'migration is idempotent');
}
const oldNow = { ...verified, requestArrivalTime: undefined, requestKind: 'now' };
const restoredNow = persistence.normalizeDestinationTravelEstimate(oldNow, { locationId: 'origin' }, place);
assert.equal(restoredNow.departureAt, oldNow.departureAt, 'current-query basis remains its original instant');
assert.equal(restoredNow.arrivalAt, oldNow.arrivalAt);
console.log('PASS actual SQLite: additive/idempotent legacy migration, saved/preview round trip, duration/absolute schedule/provenance/expiry preserved, and old data retained.');

// Actual notification scheduling and UI model consume the same result.
const demo = load('apps/mobile/src/data/demoState.ts', { '../providers/weatherProvider': {}, '../localization/react-native': { Platform: { OS: 'ios' } } });
const weather = { locationId: 'origin', locationName: 'Origin', countryCode: 'KR', timezone: 'Asia/Seoul', source: 'weatherkit', observedAt: new Date(scheduleNow).toISOString(), stale: false, current: { tempC: 20, feelsLikeC: 20, precipitationMm: 0, rainProbabilityPct: 80, humidityPct: 50, windMs: 2, condition: 'rain' }, hourly: ['07:00', '08:00', '09:00'].map(time => ({ time: `2090-01-01T${time}`, tempC: 20, rainProbabilityPct: 80, precipitationMm: 1, windMs: 2, condition: 'rain' })), daily: [] };
const destinationWeather = { ...weather, locationId: 'destination', locationName: place.name };
const result = demo.buildDemoStateFromWeatherResult({ current: weather, destination: destinationWeather, destinationSnapshots: [destinationWeather], status: 'ready', fallbackUsed: false }, true, { hasDestination: true, destination: place, destinationCareEnabled: true, destinationSchedule: { ...verified, ...schedule }, savedDestinations: [saved], notificationNow: scheduleNow });
assert.equal(result.destinationCare.departureAdvice.departureAt, timing.departureAt);
assert.equal(result.destinationCare.departureAdvice.arrivalAt, timing.arrivalAt);
assert.equal(result.destinationCare.departureAdvice.recommendedDepartureTime, '08:20');
const notification = result.notifications.find(item => item.id.endsWith(':destination'));
assert.ok(notification); assert.equal(notification.scheduledAt, new Date(Date.parse(timing.departureAt) - 60 * 60000).toISOString());
assert.ok(notification.pushBody.includes(verified.message));
console.log('PASS UI model/notification: identical departure/arrival, separate reminder lead time, and route provenance in notification.');

// Run the real request effect, including cleanup when settings change during a slow response.
const stateSource = fs.readFileSync('apps/mobile/src/state/useWeatherOnAppState.ts', 'utf8');
const stateAst = ts.createSourceFile('state.ts', stateSource, ts.ScriptTarget.Latest, true);
let routeEffect;
function visit(node) {
  if (ts.isCallExpression(node) && node.expression.getText(stateAst) === 'useEffect' && node.arguments[0]?.getText(stateAst).includes('runtimeTravelEstimateClient.estimateRoute')) routeEffect = node.arguments[0].getText(stateAst);
  ts.forEachChild(node, visit);
}
visit(stateAst); assert.ok(routeEffect);
const flush = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { resolve, reject, promise }; };
now = scheduleNow;
globalThis.Date = TestDate;
const effects = [];
let destinations = [saved];
const attempts = { current: new Map() };
const requests = [];
const context = {
  ...load("apps/mobile/src/utils/googleMapsContent.ts"),
    ...load("apps/mobile/src/utils/homeUpdateState.ts"), homeRouteRevisionRef: { current: 0 }, setHomeRouteRequests() {},
  appStateHydrated: true, AppState: { currentState: 'active' }, placeSearchOrigin: { coordinate: { latitude: 37.5, longitude: 127 }, locationId: 'origin', countryCode: 'KR' },
  routeRequests: [{ place, schedule }], nowMinuteTick: scheduleNow,
  savedDestinationsRef: { get current() { return destinations; } }, previewDestinationTravelEstimate: verified,
  scheduledRoutePointKeys: { current: new WeakMap() },
  routeAttemptsRef: attempts, selectedDestinationPlace: place, getRouteArrivalTimeIso: helpers.getRouteArrivalTimeIso, getDestinationTiming: helpers.getDestinationTiming,
  createDestinationTravelEstimate: helpers.createDestinationTravelEstimate,
  destinationLeavingNow: {}, leavingNowRoutes: {},
  getLeavingNowRouteKey: travel.getLeavingNowRouteKey, isLeavingNowRouteResult: travel.isLeavingNowRouteResult,
  setLeavingNowRoutes() { throw new Error('future schedules must not update leaving-now state'); },
  runtimeTravelEstimateClient: { estimateRoute: input => { const pending = deferred(); requests.push({ input, ...pending }); return pending.promise; } },
  setDestinationTravelEstimateRequestStatus: value => effects.push(['status', value]), setPreviewDestinationTravelEstimate: value => effects.push(['preview', value]),
  updateSavedDestinations: update => { destinations = update(destinations); },
};

// Avoid exports boilerplate by compiling just an expression.
const makeEffect = input => new Function(...Object.keys(input), ts.transpileModule(`const run = ${routeEffect};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText + '\nreturn run;')(...Object.values(input));
let cleanup = makeEffect(context)();
assert.equal(requests.length, 1);
assert.equal(requests[0].input.arrivalBufferSeconds, 0, 'actual route effect discards persisted buffer');
cleanup();
const laterSchedule = { ...schedule, targetArrivalTime: '10:00' };
cleanup = makeEffect({ ...context, routeRequests: [{ place, schedule: laterSchedule }] })();
assert.equal(requests.length, 2);
const latestResult = { ...verified, requestArrivalTime: helpers.getRouteArrivalTimeIso('10:00', place.timezone, scheduleNow, false, []), durationSeconds: 2500 };
requests[1].resolve(latestResult); await flush();
requests[0].resolve({ ...verified, durationSeconds: 9000 }); await flush();
assert.equal(destinations[0].travelEstimate.durationSeconds, 2500, 'slow obsolete request must not overwrite latest settings');
cleanup();
const beforeThrottle = requests.length;
effects.push(['status', 'loading']);
makeEffect({ ...context, routeRequests: [{ place, schedule: laterSchedule }] })();
assert.equal(requests.length, beforeThrottle, 'far departures are bounded to ten-minute retries');
assert.deepEqual(effects.at(-1), ['status', 'idle'], 'returning to a completed throttled setting clears obsolete loading state');
attempts.current.clear();
makeEffect({ ...context, AppState: { currentState: 'background' } })();
assert.equal(requests.length, beforeThrottle, 'no background refresh guarantee');
cleanup = makeEffect(context)();
requests.at(-1).reject(new TypeError('offline')); await flush();
assert.equal(destinations[0].travelEstimate.cacheStatus, 'stale');
assert.equal(destinations[0].travelEstimate.updatedAt, verified.updatedAt);
cleanup();
attempts.current.clear();
cleanup = makeEffect(context)();
requests.at(-1).resolve(verified); await flush();
assert.equal(destinations[0].travelEstimate.durationSeconds, 2400);
cleanup();
console.log('PASS actual request effect: fast setting changes reject obsolete responses, ten-minute throttle, background guard, offline provenance and recovery. Foreground/restart clear/requery is covered separately by lifecycle/storage checks.');

globalThis.Date = originalDate;

// Native inputs and widget payload share exactly the same timing result.
now = scheduleNow; globalThis.Date = TestDate;
let buildInputSource;
function findBuilder(node) {
  if (ts.isPropertyAssignment(node) && node.name.getText(stateAst) === 'buildInput' && node.initializer.getText(stateAst).includes('getDestinationTiming')) buildInputSource = node.initializer.getText(stateAst);
  ts.forEachChild(node, findBuilder);
}
findBuilder(stateAst); assert.ok(buildInputSource);
const nativeContext = {
  ...load("apps/mobile/src/utils/googleMapsContent.ts"),
  ...load("apps/mobile/src/providers/departureLiveActivity.shared.ts"),
  Date: TestDate,
  getRouteArrivalTimeIso: helpers.getRouteArrivalTimeIso, getDestinationTiming: helpers.getDestinationTiming,
  canScheduleTravelEstimate: travel.canScheduleTravelEstimate,
  nowMinuteTick: scheduleNow, placeSearchOrigin: context.placeSearchOrigin, activeWeatherLocation: { countryCode: 'KR' },
  weatherProviderResult: { destinationSnapshots: [destinationWeather] },
  localePolicy: { language: 'ko' }, translateText: value => value,
  departureActivityReplacementDestinationId: null, formatDisplayTime: travel.formatRouteClock,
};
const buildInput = new Function(...Object.keys(nativeContext), ts.transpileModule(`const run = ${buildInputSource};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText + '\nreturn run;')(...Object.values(nativeContext));
assert.equal(buildInput(saved).departureAt, timing.departureAt);
assert.equal(buildInput(saved).departureTimeLabel, '08:20');
assert.ok(buildInput(saved).guidance.includes(verified.message));
const transitEstimate = { ...verified, message: "경로 소요시간 기준 예상 · 시간대 미반영 · 운행·대기시간 확인 필요" };
const transitTrip = { ...saved, travelEstimate: transitEstimate };
assert.equal(nativeContext.departureRouteRequiresConfirmation(transitEstimate), true);
assert.equal(nativeContext.departureRouteRequiresConfirmation({ ...transitEstimate, durationSeconds: 0 }), false);
assert.equal(nativeContext.getDepartureRouteGuidance({ ...transitEstimate, cacheStatus: "stale" }), "이전 조회 결과");
assert.equal(nativeContext.getDepartureRouteGuidance({ ...transitEstimate, arrivalFeasible: false }), "지각 가능");
const readings = (available, rain = 0, wind = 0) => ({
  ...destinationWeather,
  current: {
    ...destinationWeather.current, windAvailable: available, rainProbabilityAvailable: available, rainProbabilityPct: rain,
    windMs: wind, tempAvailable: available, feelsLikeAvailable: available, humidityAvailable: available,
    precipitationAvailable: available, atmosphere: { conditionAvailable: available }, condition: "clear",
  },
  hourly: Array.from({ length: 6 }, () => ({
    ...destinationWeather.hourly[0], available: { rainProbability: available, wind: available, temp: available, condition: available, precipitation: available },
    rainProbabilityPct: rain, windMs: wind, precipitationMm: 0, condition: "clear",
  })),
});
const guidanceFor = snapshot => {
  nativeContext.weatherProviderResult.destinationSnapshots = [snapshot];
  return buildInput(transitTrip);
};
const unknown = guidanceFor(readings(false));
assert.equal(unknown.guidanceKind, "unknown");
assert.equal(unknown.guidanceSymbol, "questionmark.circle.fill");
assert.equal(unknown.guidance, "날씨 확인 필요 · 운행·대기 확인");
for (const source of ["weatherkit", "kma", "openmeteo"]) {
  assert.equal(guidanceFor({ ...readings(true), source }).guidanceKind, "clear", source + " real zeros are usable");
  assert.equal(guidanceFor({ ...readings(false), source }).guidanceKind, "unknown");
}
assert.equal(guidanceFor(readings(false, 90, 15)).guidanceKind, "unknown", "ignore synthetic peaks");
assert.equal(guidanceFor(readings(true, NaN, 2)).guidanceKind, "unknown");
assert.equal(guidanceFor(readings(true, 101, -1)).guidanceKind, "unknown");
assert.equal(guidanceFor({ ...readings(true), stale: true }).guidanceKind, "unknown");
assert.equal(guidanceFor({ ...readings(true, 90, 15), locationUnverified: true }).guidanceKind, "unknown");
assert.equal(guidanceFor({ ...readings(true, 90, 15), source: "fallback" }).guidanceKind, "unknown");
const partial = readings(false);
partial.hourly[5].available.wind = true;
partial.hourly[5].windMs = 8;
assert.equal(guidanceFor(partial).guidanceKind, "wind", "missing rain cannot hide a real wind warning");
partial.current.rainProbabilityAvailable = true;
partial.current.rainProbabilityPct = 50;
assert.equal(guidanceFor(partial).guidance, "우산 챙기고 강풍 조심해요 · 운행·대기 확인");
partial.hourly[5].available.wind = false;
assert.equal(guidanceFor(partial).guidanceKind, "rain", "an unavailable hourly wind peak is ignored");
nativeContext.weatherProviderResult.destinationSnapshots = [destinationWeather];
assert.equal(buildInput({ ...saved, schedulePreference: { ...schedule, transportMode: 'walk' } }), null, 'a mismatched mode ends the outdated countdown');
const unsafeEstimates = [
  { ...verified, status: 'error' },
  { ...verified, status: 'fallback', provider: 'fallback', timingBasis: 'distance', transportMode: 'drive' },
  { ...verified, provider: 'fallback', timingBasis: 'distance' },
  { ...verified, cacheStatus: 'stale' },
  { ...verified, expiresAt: new Date(scheduleNow).toISOString() },
  { ...verified, expiresAt: undefined, updatedAt: '' },
];
for (const unsafe of unsafeEstimates) {
  const destination = { ...saved, travelEstimate: unsafe, schedulePreference: { ...schedule, transportMode: unsafe.transportMode } };
  const candidate = buildInput(destination);
  assert.ok(candidate === null || candidate.preserveExistingOnly === true, 'unverified routes can only end or preserve an exact accepted trip, never create/replace');
  const model = demo.buildDemoStateFromWeatherResult({ current: weather, destination: destinationWeather, destinationSnapshots: [destinationWeather], status: 'ready', fallbackUsed: false }, true, { hasDestination: true, destination: place, savedDestinations: [destination], notificationNow: scheduleNow });
  const alert = model.notifications.find(item => item.id.endsWith(':destination'));
  assert.equal(alert.active, false);
  assert.equal(alert.scheduledAt, undefined);
}
assert.equal(travel.canScheduleTravelEstimate({ ...verified, cacheStatus: 'cached' }, scheduleNow), true);
const serializers = load('apps/mobile/src/providers/widgetSnapshot.shared.ts');
const { recommendUmbrella } = load('packages/shared/src/rules/umbrella.ts');
const serialized = (available) => JSON.parse(JSON.stringify(serializers.createWeatheronWidgetLocationSnapshot(
  readings(available), result.outfit, recommendUmbrella(readings(available)), {
    routeExpiresAt: transitEstimate.expiresAt, routeStale: false,
    routeRequiresConfirmation: nativeContext.departureRouteRequiresConfirmation(transitEstimate),
    routeMessage: transitEstimate.message,
  },
)));
for (const available of [false, true]) {
  const snapshot = serialized(available);
  assert.equal(snapshot.windAvailable, available);
  assert.equal(snapshot.humidityAvailable, available);
  assert.equal(snapshot.temperatureAvailable, available);
  assert.equal(Boolean(snapshot.weatherValidInstant), available);
  assert.equal(snapshot.rainProbabilityAvailable, available);
  assert.equal(snapshot.preparationUnavailable, !available);
  assert.equal(snapshot.umbrellaNeeded, false, "missing evidence and confirmed dry conditions do not suggest an umbrella");
  if (!available) assert.deepEqual(snapshot.outfitItems, []);
  assert.equal(snapshot.hourly[0].temperatureAvailable, available);
  assert.equal(snapshot.hourly[0].conditionAvailable, available);
  assert.equal(snapshot.hourly[0].rainProbabilityAvailable, available);
  assert.equal(snapshot.routeMessage, transitEstimate.message, "full provenance is retained in widget data");
  assert.equal(snapshot.routeExpiresAt, transitEstimate.expiresAt);
  assert.equal(snapshot.routeStale, false);
  assert.equal(snapshot.routeRequiresConfirmation, true);
}
const lightRain = readings(true, 45);
const optionalUmbrella = recommendUmbrella(lightRain);
assert.equal(optionalUmbrella.level, 'notice');
assert.equal(serializers.createWeatheronWidgetLocationSnapshot(lightRain, result.outfit, optionalUmbrella).umbrellaNeeded, true, 'valid optional advice survives');
const unverified = serializers.createWeatheronWidgetLocationSnapshot({ ...lightRain, locationUnverified: true }, result.outfit, optionalUmbrella);
assert.equal(unverified.umbrellaNeeded, false);
assert.equal(unverified.preparationUnavailable, true);
assert.deepEqual(unverified.outfitItems, []);
console.log("PASS native guidance and widget availability, valid zero, warnings despite gaps, compact route guidance and expiry.");
const widget = serializers.createWeatheronWidgetLocationSnapshot(destinationWeather, result.outfit, result.umbrella, { departureTime: travel.formatRouteClock(timing.departureAt, place.timezone), arrivalTime: travel.formatRouteClock(timing.arrivalAt, place.timezone), departureAt: timing.departureAt, arrivalAt: timing.arrivalAt, durationSeconds: timing.durationSeconds, bufferSeconds: timing.bufferSeconds, travelMinutes: 2401/60, routeMessage: verified.message, routeUpdatedAt: verified.updatedAt });
assert.equal(widget.departureAt, buildInput(saved).departureAt);
assert.equal(widget.arrivalAt, result.destinationCare.departureAdvice.arrivalAt);
assert.equal(widget.routeUpdatedAt, verified.updatedAt);
assert.equal(widget.travelMinutes, 41);
const past = helpers.getDestinationTiming(verified, schedule, place.timezone, Date.parse('2090-01-01T10:00:00+09:00'), 'KR', 'KR', 'origin');
assert.equal(past.nowArrivalAt, undefined, 'scheduled duration must not fabricate a leaving-now ETA');
assert.equal(travel.formatRouteClock(past.departureAt, place.timezone), '08:20', 'past recommendation must not become tomorrow');
globalThis.Date = originalDate;
console.log('PASS native input/widget payload: same departure/arrival/duration/buffer as UI and notification, provenance preserved, conservative minute display, and leaving-now ETA separated from past recommendation.');

// End-to-end user example across the common model and all delivery inputs.
const userSchedule = { ...schedule, targetArrivalTime: '08:40' };
const userTarget = helpers.getRouteArrivalTimeIso('08:40', place.timezone, scheduleNow, false, []);
const userEstimate = { ...verified, durationSeconds: 3000, travelMinutes: 50, bufferSeconds: 1200,
  requestArrivalTime: userTarget, departureAt: new Date(Date.parse(userTarget) - 70 * 60000).toISOString(),
  arrivalAt: new Date(Date.parse(userTarget) - 20 * 60000).toISOString() };
const userDestination = { ...saved, schedulePreference: userSchedule, travelEstimate: userEstimate };
const userModel = demo.buildDemoStateFromWeatherResult({ current: weather, destination: destinationWeather, destinationSnapshots: [destinationWeather], status: 'ready', fallbackUsed: false }, true,
  { hasDestination: true, destination: place, destinationCareEnabled: true, destinationSchedule: { ...userEstimate, ...userSchedule, travelStatus: userEstimate.status, travelProvider: userEstimate.provider }, savedDestinations: [userDestination], notificationNow: scheduleNow });
const userAdvice = userModel.destinationCare.departureAdvice;
const homeSummary = load('apps/mobile/src/utils/homeCompanion.ts').getHomeDepartureSummary(userModel.destinationCare, true, userAdvice.departureAt, scheduleNow, 'arrival');
assert.equal(homeSummary.value, '07:50');
assert.equal(userAdvice.recommendedDepartureTime, '07:50');
assert.equal(travel.formatRouteClock(userAdvice.arrivalAt, place.timezone), '08:40');
assert.equal(userAdvice.bufferMinutes, 0);
assert.equal(buildInput(userDestination).departureAt, userAdvice.departureAt);
assert.equal(buildInput(userDestination).departureTimeLabel, '07:50');
const userAlert = userModel.notifications.find(item => item.id.endsWith(':destination'));
assert.equal(travel.formatRouteClock(userAlert.scheduledAt, place.timezone), '06:50');
assert.equal(load('apps/mobile/src/providers/departureLiveActivity.shared.ts').getDepartureLiveActivityActivationDelay(userAdvice.departureAt, scheduleNow), 110 * 60000);
const userWidget = serializers.createWeatheronWidgetLocationSnapshot(destinationWeather, result.outfit, result.umbrella,
  { departureAt: userAdvice.departureAt, arrivalAt: userAdvice.arrivalAt, durationSeconds: userAdvice.durationSeconds, bufferSeconds: userAdvice.bufferMinutes * 60 });
assert.equal(userWidget.departureAt, userAdvice.departureAt);
assert.equal(userWidget.arrivalAt, userTarget);
console.log('PASS user case: legacy 07:30/08:20/20m → Home/detail model 07:50/08:40, reminder 06:50, Activity activation 06:50, widget identical.');

// Execute both actual schedule prop builders: selected destination and committed Home owner.
const scheduleBuilders = [];
function findScheduleBuilders(node) {
  if (ts.isPropertyAssignment(node) && node.name.getText(stateAst) === 'destinationSchedule') scheduleBuilders.push(node.initializer.getText(stateAst));
  ts.forEachChild(node, findScheduleBuilders);
}
findScheduleBuilders(stateAst);
assert.equal(scheduleBuilders.length, 2);
const repeatSchedule = { ...schedule, repeatEnabled: true, repeatDays: ['mon'] };
const repeatTarget = helpers.getRouteArrivalTimeIso('09:00', place.timezone, friday, true, ['mon']);
const repeatEstimate = { ...verified, requestArrivalTime: repeatTarget, departureAt: new Date(Date.parse(repeatTarget) - 2400000).toISOString() };
const propsContext = {
  selectedDestinationTravelEstimate: repeatEstimate, selectedDestinationSchedulePreference: repeatSchedule,
  selectedDestinationTiming: timing, timing,
  selectedDestinationBufferMinutes: 10, travelEstimate: repeatEstimate,
  activeDestination: { schedulePreference: repeatSchedule }, bufferMinutes: 10,
};
for (const source of scheduleBuilders) {
  const props = new Function(...Object.keys(propsContext), `return (${source});`)(...Object.values(propsContext));
  assert.deepEqual(props.repeatDays, ['mon']);
  assert.equal(props.repeatEnabled, true);
  const model = demo.buildDemoStateFromWeatherResult({ current: weather, destination: destinationWeather, destinationSnapshots: [destinationWeather], status: 'ready', fallbackUsed: false }, true, { hasDestination: true, destination: place, destinationSchedule: props, notificationNow: friday });
  assert.equal(model.destinationCare.departureAdvice.departureAt, repeatEstimate.departureAt);
  const pendingProps = new Function(...Object.keys(propsContext), `return (${source});`)(...Object.values({ ...propsContext, selectedDestinationTiming: undefined, timing: undefined }));
  const pendingModel = demo.buildDemoStateFromWeatherResult({ current: weather, destination: destinationWeather, destinationSnapshots: [destinationWeather], status: 'ready', fallbackUsed: false }, true, { hasDestination: true, destination: place, destinationSchedule: pendingProps, notificationNow: friday });
  assert.equal(pendingModel.destinationCare.departureAdvice.departureAt, undefined, 'flattened new schedule must not revive an old route rejected by the common timing helper');
}

// Execute the OS adapter with a native boundary double; this is not device delivery proof.
now = scheduleNow; globalThis.Date = TestDate;
const reservations = new Map();
const nativeNotifications = {
  setNotificationHandler() {}, getPermissionsAsync: async () => ({ granted: true }),
  getAllScheduledNotificationsAsync: async () => [...reservations.values()], getPresentedNotificationsAsync: async () => [],
  scheduleNotificationAsync: async request => { reservations.set(request.identifier, request); return request.identifier; },
  cancelScheduledNotificationAsync: async id => { reservations.delete(id); },
  SchedulableTriggerInputTypes: { DATE: 'date', CALENDAR: 'calendar' },
};
const notifications = load('apps/mobile/src/providers/localNotifications.ts', {
  'expo-notifications': nativeNotifications,
  './appStorage': { readAppValue: async () => ({}), writeAppValue: async () => {} },
});
// This block tests absolute DATE-trigger identity, independent of the host's
// local quiet hours. Exercise the real quiet-hours policy separately below.
const adapterOptions = { enabled: true, reducedInterruptions: false };
await notifications.syncLocalWeatherNotifications({ ...adapterOptions, notifications: [notification] });
assert.equal(reservations.size, 1);
const reservation = [...reservations.values()][0];
assert.equal(reservation.trigger.date.toISOString(), notification.scheduledAt);
assert.equal(reservation.content.data.scheduledAt, notification.scheduledAt);
for (const durationSeconds of [3000, 1800, 2400, 3000, 2400]) {
  const changed = { ...verified, durationSeconds, travelMinutes: durationSeconds / 60, departureAt: new Date(Date.parse(actualTarget) - (durationSeconds + 600) * 1000).toISOString() };
  const destination = { ...saved, travelEstimate: changed };
  const model = demo.buildDemoStateFromWeatherResult({ current: weather, destination: destinationWeather, destinationSnapshots: [destinationWeather], status: 'ready', fallbackUsed: false }, true, { hasDestination: true, destination: place, savedDestinations: [destination], notificationNow: scheduleNow });
  const alert = model.notifications.find(item => item.id.endsWith(':destination'));
  await notifications.syncLocalWeatherNotifications({ ...adapterOptions, notifications: [alert] });
  assert.equal(reservations.size, 1, 'duration changes replace the existing OS request without duplicates');
  assert.equal([...reservations.values()][0].trigger.date.getTime(), Date.parse(buildInput(destination).departureAt) - 3600000, 'notification and countdown follow increases, decreases and oscillation');
}
await notifications.syncLocalWeatherNotifications({ ...adapterOptions, notifications: [{ ...notification, active: false, scheduledAt: undefined }] });
assert.equal(reservations.size, 0, 'an invalidated route removes the prior native reservation');
const { applyLocalNotificationPolicy } = load('apps/mobile/src/providers/notificationPolicy.ts');
// Construct local wall-clock fixtures so UTC and Asia/Seoul both exercise
// 22:00–07:00, rather than accidentally testing Seoul's 07:10 as UTC's 22:10.
const localPolicyItem = hour => {
  const date = new TestDate();
  date.setDate(date.getDate() + 1);
  date.setHours(hour, 0, 0, 0);
  return { ...notification, id: `local-hour-${hour}`, scheduledAt: date.toISOString() };
};
for (const hour of [0, 6, 7, 12, 21, 22, 23]) {
  const item = localPolicyItem(hour);
  assert.equal(applyLocalNotificationPolicy([item], { reducedInterruptions: true }).length, hour >= 7 && hour < 22 ? 1 : 0, `local quiet-hours boundary ${hour}`);
  assert.equal(applyLocalNotificationPolicy([item], { reducedInterruptions: false }).length, 1, 'explicit policy off permits a future notification');
}
globalThis.Date = originalDate;
console.log('PASS connection gaps: selected/committed Home repeat schedule, unsafe route notification/countdown suppression, native DATE trigger identity/cancellation independent of host timezone, and real local quiet-hours boundaries.');

const clients = load('apps/mobile/src/providers/travelEstimateClient.ts', { '../config/weatherEnv': { DEFAULT_WEATHER_TIMEOUT_MS: 15000, getWeatherRuntimeConfig: () => ({ clientMode: 'fixture' }) } });
let clientRequest;
const proxy = clients.createProxyTravelEstimateClient({ apiBaseUrl: 'https://mock', fetchImpl: async input => { clientRequest = new URL(input); return new Response(JSON.stringify({ ...verified, cacheStatus: 'cached' })); } });
const fromClient = await proxy.estimateRoute({ origin: { latitude: 37.5, longitude: 127 }, destination: place.coordinate, transportMode: 'transit', arrivalTime: actualTarget, arrivalBufferSeconds: 600 });
assert.equal(clientRequest.searchParams.get('arrivalBufferSeconds'), '0');
assert.equal(fromClient.bufferSeconds, 0);
assert.equal(fromClient.arrivalAt, actualTarget);
assert.equal(fromClient.departureAt, timing.departureAt);
assert.equal(fromClient.message, verified.message, 'client must not overwrite server prediction provenance');
assert.equal(fromClient.updatedAt, verified.updatedAt, 'cache read must not fabricate a lookup timestamp');
assert.equal(fromClient.expiresAt, verified.expiresAt);
// Production build 79 received valid London durations from a Worker predating requestKind.
const londonLookup = { origin: { latitude: 51.5072, longitude: -0.1276 }, destination: { latitude: 51.4994, longitude: -0.1273 }, transportMode: 'drive' };
const legacyLondon = { provider: 'google', status: 'ready', transportMode: 'drive', timingBasis: 'current', durationSeconds: 840, travelMinutes: 14, distanceMeters: 2100, message: '현재 교통 기준 추정', updatedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60000).toISOString(), cacheStatus: 'fresh' };
async function classifyLegacyRoute(response, params = londonLookup) {
  const client = clients.createProxyTravelEstimateClient({ apiBaseUrl: 'https://mock', fetchImpl: async () => new Response(JSON.stringify(response)) });
  return (await client.estimateRoute(params)).requestKind;
}
assert.equal(await classifyLegacyRoute(legacyLondon), 'now');
for (const overrides of [{ requestArrivalTime: actualTarget }, { requestDepartureTime: actualTarget }, { targetArrivalAt: actualTarget }, { cacheStatus: 'stale' }, { cacheStatus: 'cached' }, { status: 'error' }]) {
  assert.equal(await classifyLegacyRoute({ ...legacyLondon, ...overrides }), undefined);
}
assert.equal(await classifyLegacyRoute(legacyLondon, { ...londonLookup, arrivalTime: actualTarget }), undefined);
assert.equal(await classifyLegacyRoute(legacyLondon, { ...londonLookup, departureTime: actualTarget }), undefined);
assert.equal(await classifyLegacyRoute({ ...legacyLondon, requestKind: 'scheduled' }), 'scheduled');
const invalidClient = clients.createProxyTravelEstimateClient({ apiBaseUrl: 'https://mock', fetchImpl: async () => new Response(JSON.stringify({ ...verified, durationSeconds: -1 })) });
await assert.rejects(() => invalidClient.estimateRoute({ origin: place.coordinate, destination: place.coordinate }), /Invalid route response/);
assert.equal((await clients.fallbackTravelEstimateClient.estimateRoute({ origin: place.coordinate, destination: place.coordinate, transportMode: 'transit' })).status, 'error');
const localization = load('apps/mobile/src/localization/localization.ts');
for (const language of ['en', 'ja']) {
  const text = localization.translateText('이전 조회 결과 · 시간대 교통 예측 반영 · 제한된 탐색', language);
  assert.doesNotMatch(text, /[가-힣]/u);
  assert.doesNotMatch(localization.translateText('지금 출발 시 10:40 도착 예상 · 지각 가능', language), /[가-힣]/u);
}
// Browser timers require the global receiver even when supplied as object properties.
const timerContext = { marker: true, exports: {}, setTimeout: function () { assert.equal(this.marker, true); return 1; }, clearTimeout: function () { assert.equal(this.marker, true); } };
vm.runInNewContext(ts.transpileModule(fs.readFileSync('apps/mobile/src/providers/notificationSync.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, timerContext);
const notificationSync = timerContext.exports.createNotificationSync(async () => ({ status: 'unavailable', scheduledCount: 0 }));
notificationSync.request('test', { enabled: false }, () => {}); await flush(); notificationSync.stop();
console.log('PASS client/localization: server provenance/timestamps preserved, malformed result rejected, no fabricated transit fallback, composed route messages use OS language catalogs, and browser notification timer receiver retained.');

// Leaving-now lookup is independent of the persisted trip and its original duration.
now = Date.parse('2090-01-01T10:00:00+09:00'); globalThis.Date = TestDate;
destinations = [saved];
const originalSchedule = JSON.stringify(destinations);
let nowStates = {};
const origin = context.placeSearchOrigin;
const nowContext = (mode = 'transit', destination = place) => ({
  ...context, nowMinuteTick: now, routeRequests: [{ place: destination, schedule: { ...schedule, transportMode: mode } }],
  destinationLeavingNow: { [destination.id]: true }, leavingNowRoutes: nowStates,
  setLeavingNowRoutes: update => { nowStates = update(nowStates); },
});
const currentResult = (seconds, mode = 'transit') => ({
  ...estimate, requestKind: 'now', transportMode: mode, provider: mode === 'transit' ? 'kakao-transit' : 'kakao',
  timingBasis: mode === 'drive' ? 'current' : 'route', durationSeconds: seconds, travelMinutes: Math.ceil(seconds / 60),
  departureAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(), expiresAt: new Date(now + 60000).toISOString(),
});
const londonResultAtReceipt = { ...legacyLondon, requestKind: 'now', updatedAt: new Date(now + 45).toISOString(), expiresAt: new Date(now + 60045).toISOString() };
assert.equal(travel.isLeavingNowRouteResult(londonResultAtReceipt, now), true, 'fresh London response with observed phone-to-Worker clock skew');
assert.equal(travel.isLeavingNowRouteResult({ ...londonResultAtReceipt, updatedAt: new Date(now + 1001).toISOString() }, now), false);
assert.equal(travel.resolveLeavingNowTiming({ status: 'ready', result: londonResultAtReceipt }, now).nowArrivalAt, new Date(now + 840000).toISOString());
assert.equal(travel.resolveLeavingNowTiming({ status: 'ready', result: londonResultAtReceipt }, now + 60046).nowArrivalReference, true);
const currentKey = travel.getLeavingNowRouteKey(origin, place, 'transit');
assert.equal(currentKey, travel.getLeavingNowRouteKey({ ...origin, coordinate: { longitude: origin.coordinate.longitude, latitude: origin.coordinate.latitude } }, place, 'transit'));
const currentTiming = () => helpers.getDestinationLeavingNowTiming(verified, schedule, place.timezone, now, 'KR', 'KR', 'origin', nowStates[currentKey]);
assert.equal(currentTiming().nowArrivalAt, undefined);
assert.match(currentTiming().nowArrivalDescription, /確認|확인 불가/);
for (const [seconds, clock] of [[1500, '10:25'], [3300, '10:56']]) {
  attempts.current.clear();
  const before = requests.length;
  cleanup = makeEffect(nowContext())();
  assert.equal(nowStates[currentKey].status, 'loading');
  assert.equal(requests.at(-1).input.departureTime, undefined);
  assert.equal(requests.at(-1).input.arrivalTime, undefined);
  requests.at(-1).resolve(currentResult(seconds)); await flush();
  assert.equal(travel.formatRouteClock(currentTiming().nowArrivalAt, place.timezone), clock);
  assert.equal(currentTiming().nowArrivalReference, false);
  cleanup();
  makeEffect(nowContext())();
  assert.equal(requests.length, before + 1, 'same current context is throttled to one lookup per minute');
  assert.equal(JSON.stringify(destinations), originalSchedule, 'leaving-now results never overwrite the saved 40-minute trip');
  now += 61000;
}
const previous = nowStates[currentKey].result;
for (const error of [new Error('503'), new TypeError('offline')]) {
  attempts.current.clear();
  cleanup = makeEffect(nowContext())();
  assert.equal(currentTiming().nowArrivalReference, true, 'loading retains a clearly marked previous current lookup');
  requests.at(-1).reject(error); await flush();
  assert.equal(nowStates[currentKey].status, error instanceof TypeError ? 'offline' : 'error');
  assert.equal(currentTiming().nowArrivalAt, new Date(Date.parse(previous.departureAt) + previous.durationSeconds * 1000).toISOString());
  assert.equal(currentTiming().nowRouteUpdatedAt, previous.updatedAt);
  assert.match(currentTiming().nowArrivalDescription, /이전 조회 기준 참고/);
  assert.ok(currentTiming().nowArrivalDescription.includes(travel.formatRouteClock(previous.updatedAt, place.timezone)));
  cleanup(); now += 61000;
}
attempts.current.clear();
cleanup = makeEffect(nowContext('walk'))();
const abandoned = requests.at(-1); cleanup();
const changedPlace = { ...place, id: 'another-place', coordinate: { latitude: 37.55, longitude: 126.98 } };
cleanup = makeEffect(nowContext('drive', changedPlace))();
requests.at(-1).resolve(currentResult(1500, 'drive')); await flush();
abandoned.resolve(currentResult(3300, 'walk')); await flush();
assert.equal(nowStates[travel.getLeavingNowRouteKey(origin, changedPlace, 'drive')].result.durationSeconds, 1500);
assert.equal(nowStates[travel.getLeavingNowRouteKey(origin, place, 'walk')].result, undefined, 'late obsolete mode/destination response is discarded');
cleanup();
attempts.current.clear();
cleanup = makeEffect(nowContext('walk'))();
requests.at(-1).reject(new TypeError('Network request failed')); await flush();
const unavailable = travel.resolveLeavingNowTiming(nowStates[travel.getLeavingNowRouteKey(origin, place, 'walk')], now);
assert.equal(unavailable.nowArrivalAt, undefined);
assert.match(travel.getLeavingNowDescription(unavailable, place.timezone), /오프라인.*확인 불가/);
cleanup();
attempts.current.clear();
cleanup = makeEffect(nowContext())();
requests.at(-1).resolve(currentResult(1500)); await flush();
const recovered = currentTiming();
assert.equal(recovered.nowArrivalReference, false);
assert.equal(recovered.nowArrivalStatus, 'ready');
let mapBuilder;
function findCurrentDisplayMap(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(stateAst) === 'destinationLeavingNow') mapBuilder = node.initializer.arguments[0].getText(stateAst);
  ts.forEachChild(node, findCurrentDisplayMap);
}
findCurrentDisplayMap(stateAst);
const mapContext = { routeRequests: [{ place, schedule }], savedDestinations: destinations, storedDestinationTravelEstimate: verified, placeSearchOrigin: origin, nowMinuteTick: now - 30000, leavingNowRoutes: nowStates, getDestinationLeavingNowTiming: helpers.getDestinationLeavingNowTiming, getLeavingNowRouteKey: travel.getLeavingNowRouteKey };
const displayMap = new Function(...Object.keys(mapContext), ts.transpileModule(`const run = ${mapBuilder};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText + '\nreturn run();')(...Object.values(mapContext));
assert.equal(displayMap[place.id].nowArrivalAt, recovered.nowArrivalAt, 'response newer than the minute tick is immediately visible across every display');
let expiryEffect;
function findExpiryEffect(node) {
  if (ts.isCallExpression(node) && node.expression.getText(stateAst) === 'useEffect' && node.arguments[0]?.getText(stateAst).includes('const nextExpiry')) expiryEffect = node.arguments[0].getText(stateAst);
  ts.forEachChild(node, findExpiryEffect);
}
findExpiryEffect(stateAst);
let expiryTimer, refreshedAt;
const expiryContext = { appStateHydrated: true, AppState: { currentState: 'active' }, destinationLeavingNow: displayMap, setTimeout: (callback, delay) => { expiryTimer = { callback, delay }; return 1; }, clearTimeout() {}, setNowMinuteTick: value => { refreshedAt = value; } };
const runExpiry = context => new Function(...Object.keys(context), ts.transpileModule(`const run = ${expiryEffect};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText + '\nreturn run();')(...Object.values(context));
const cancelExpiry = runExpiry(expiryContext);
assert.equal(expiryTimer.delay, 60001, 'cache expiry triggers one refresh instead of waiting for another minute tick');
now += 60001; expiryTimer.callback();
assert.equal(refreshedAt, now);
cancelExpiry(); expiryTimer = undefined;
runExpiry({ ...expiryContext, AppState: { currentState: 'background' } });
assert.equal(expiryTimer, undefined);
now -= 60001;
assert.equal(travel.resolveLeavingNowTiming({ status: 'ready', result: verified }, now).nowArrivalAt, undefined, 'old planned duration is never a current result');
assert.equal(travel.resolveLeavingNowTiming({ status: 'ready', result: { ...currentResult(2400), provider: 'fallback', status: 'fallback' } }, now).nowArrivalAt, undefined);
assert.equal(JSON.stringify(destinations), originalSchedule);
const nowModel = demo.buildDemoStateFromWeatherResult({ current: weather, destination: destinationWeather, destinationSnapshots: [destinationWeather], status: 'ready', fallbackUsed: false }, true, { hasDestination: true, destination: place, destinationSchedule: { ...verified, ...schedule }, leavingNow: recovered, savedDestinations: [saved], notificationNow: now });
assert.equal(nowModel.destinationCare.departureAdvice.nowArrivalDescription, recovered.nowArrivalDescription);
assert.equal(nowModel.destinationCare.departureAdvice.departureAt, timing.departureAt);
assert.equal(buildInput(saved), null, 'a current ETA must not restart the expired scheduled Live Activity');
assert.ok(nowModel.notifications.filter(item => item.type === 'destination').every(item => !item.active && !item.scheduledAt));
const nowWidget = serializers.createWeatheronWidgetLocationSnapshot(destinationWeather, result.outfit, result.umbrella, recovered);
assert.equal(nowWidget.nowArrivalAt, recovered.nowArrivalAt);
assert.equal(nowWidget.nowArrivalDescription, nowModel.destinationCare.departureAdvice.nowArrivalDescription);
assert.equal(nowWidget.nowRouteUpdatedAt, recovered.nowRouteUpdatedAt);
assert.equal(nowWidget.nowRouteExpiresAt, recovered.nowRouteExpiresAt);
assert.equal(nowWidget.nowArrivalReferenceDescription, recovered.nowArrivalReferenceDescription);
assert.match(recovered.nowArrivalReferenceDescription, /이전 조회 기준 참고/);
assert.doesNotMatch(recovered.nowArrivalReferenceDescription, /최신 조회/);
assert.equal(recovered.nowArrivalReferenceDescription, helpers.getDestinationLeavingNowTiming(verified, schedule, place.timezone, now + 60001, 'KR', 'KR', 'origin', nowStates[currentKey]).nowArrivalDescription, 'the native expiry fallback is identical to the app reference text and query time');
for (const language of ['en', 'ja']) {
  assert.doesNotMatch(localization.translateText(recovered.nowArrivalDescription, language), /[가-힣]/u);
  assert.doesNotMatch(localization.translateText(recovered.nowArrivalReferenceDescription, language), /[가-힣]/u);
}
const unavailableModel = demo.buildDemoStateFromWeatherResult({ current: weather, destination: destinationWeather, destinationSnapshots: [destinationWeather], status: 'ready', fallbackUsed: false }, true, { hasDestination: true, destination: place, destinationSchedule: { ...verified, ...schedule, status: 'error', travelStatus: 'error' }, leavingNow: { ...unavailable, nowArrivalDescription: travel.getLeavingNowDescription(unavailable, place.timezone), nowArrivalReferenceDescription: travel.getLeavingNowDescription(unavailable, place.timezone) }, savedDestinations: [saved], notificationNow: now });
assert.equal(unavailableModel.destinationCare.departureAdvice.nowArrivalAt, undefined);
assert.match(unavailableModel.destinationCare.departureAdvice.nowArrivalDescription, /확인 불가/);
cleanup();
now = Date.parse('2090-12-31T23:50:00+09:00');
const rollover = travel.resolveLeavingNowTiming({ status: 'ready', result: currentResult(1500) }, now);
assert.equal(rollover.nowArrivalAt, new Date(Date.parse('2091-01-01T00:15:00+09:00')).toISOString());
assert.match(travel.getLeavingNowDescription(rollover, place.timezone), /2091\/1\/1 00:15/);
globalThis.Date = originalDate;
console.log('PASS leaving now: separate current request/cache, 40m planned vs 25m/55m current, bounded requests, loading/error/offline/reference timestamps/recovery, late mode/destination responses, unchanged saved trip, Home/native payload identity and midnight rollover.');
