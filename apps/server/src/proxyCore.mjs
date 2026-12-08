// index.mjs(Node 서버)와 worker.mjs(Cloudflare Worker)가 공유하는 프록시 코어.
// 런타임별 어댑터는 요청/응답 변환과 CORS만 담당하고, 라우팅·업스트림 호출·캐시는 여기서 처리한다.
import { getKmaForecastBaseDateTime } from "./kmaTime.mjs";

const DEFAULT_KMA_FORECAST_URL = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst";
const DEFAULT_KMA_LIFESTYLE_INDEX_URL = "https://apis.data.go.kr/1360000/LivingWthrIdxServiceV5/getUVIdxV5";
const DEFAULT_KMA_SPECIAL_ALERT_URL = "https://apis.data.go.kr/1360000/WthrWrnInfoService/getPwnStatus";
const DEFAULT_KMA_ALERT_DETAIL_URL = "https://apis.data.go.kr/1360000/WthrWrnInfoService/getWthrWrnMsg";
const KMA_ALERT_DETAIL_MAX_ROWS = 1000;
const DEFAULT_AIRKOREA_SIDO_URL = "https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getCtprvnRltmMesureDnsty";
const DEFAULT_OPEN_METEO_FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const DEFAULT_WEATHERKIT_WEATHER_URL = "https://weatherkit.apple.com/api/v1/weather";
const DEFAULT_KAKAO_LOCAL_KEYWORD_URL = "https://dapi.kakao.com/v2/local/search/keyword.json";
const DEFAULT_KAKAO_DIRECTIONS_URL = "https://apis-navi.kakaomobility.com/v1/directions";
const DEFAULT_KAKAO_PUBLIC_TRANSIT_URL = "https://dapi.kakao.com/v2/routing/publictraffic";
const DEFAULT_GOOGLE_DISTANCE_MATRIX_URL = "https://maps.googleapis.com/maps/api/distancematrix/json";
const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_WEATHER_CACHE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_PLACE_CACHE_TTL_MS = 30 * 60 * 1000;
const DEFAULT_TIMEZONE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_ROUTE_CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;

export const PROXY_TOKEN_HEADER = "x-weatheron-proxy-token";

const forecastCache = new Map();
const placeSearchCache = new Map();
const timezoneLookupCache = new Map();
const routeEstimateCache = new Map();
const pendingCacheFetches = new Map();

// 프로바이더 장애로 만든 대체 응답은 캐시하지 않고 이 에러로 전달해,
// 장애 복구 후에도 TTL 동안 픽스처 결과가 남는 문제를 막는다.
class UncachedFallbackError extends Error {
  constructor(payload) {
    super("provider_fallback");
    this.payload = payload;
  }
}

/**
 * @param {URL} url 요청 URL
 * @param {(key: string) => string | undefined} readEnvValue 런타임별 환경변수 리더
 * @param {(name: string) => string | null | undefined} getRequestHeader 요청 헤더 리더(소문자 이름)
 * @param {{ runtime?: string }} [options] health 응답에 노출할 런타임 식별자
 * @returns {Promise<{ status: number, payload: unknown }>}
 */
export async function handleProxyRoute(url, readEnvValue, getRequestHeader, options = {}) {
  if (url.pathname === "/health") {
    return {
      status: 200,
      payload: {
        ok: true,
        service: "weatheron-weather-proxy",
        ...(options.runtime ? { runtime: options.runtime } : {}),
      },
    };
  }
  if (!isAuthorizedRequest(readEnvValue, getRequestHeader)) {
    return { status: 401, payload: { error: "unauthorized" } };
  }
  if (url.pathname === "/weather/kma") {
    return { status: 200, payload: await fetchKmaForecast(url.searchParams, readEnvValue) };
  }
  if (url.pathname === "/weather/kma-special-alert") {
    return { status: 200, payload: await fetchKmaSpecialAlert(url.searchParams, readEnvValue) };
  }
  if (url.pathname === "/weather/openmeteo") {
    return { status: 200, payload: await fetchOpenMeteoForecast(url.searchParams, readEnvValue) };
  }
  if (url.pathname === "/weather/air-quality") {
    return { status: 200, payload: await fetchOfficialLifestyleIndex(url.searchParams, readEnvValue) };
  }
  if (url.pathname === "/weather/weatherkit") {
    return { status: 200, payload: await fetchWeatherKitForecast(url.searchParams, readEnvValue) };
  }
  if (url.pathname === "/places/search") {
    return { status: 200, payload: await searchPlaces(url.searchParams, readEnvValue) };
  }
  if (url.pathname === "/routes/estimate") {
    return { status: 200, payload: await estimateRoute(url.searchParams, readEnvValue) };
  }
  return { status: 404, payload: { error: "not_found" } };
}

// PROXY_ACCESS_TOKEN이 설정된 경우에만 검사하는 옵트인 인증.
// 앱 배포와 함께 켜기 전까지는 기존 배포 클라이언트와의 호환을 유지한다.
function isAuthorizedRequest(readEnvValue, getRequestHeader) {
  const requiredToken = readEnvValue("PROXY_ACCESS_TOKEN");
  if (!requiredToken) return true;
  // 쿼리 문자열 토큰은 서버·분석 로그와 공유 URL에 남으므로 허용하지 않는다.
  const providedToken = getRequestHeader?.(PROXY_TOKEN_HEADER);
  return providedToken === requiredToken;
}

async function fetchKmaForecast(params, readEnvValue) {
  const serviceKey = readEnvValue("KMA_SERVICE_KEY");
  if (!serviceKey) throw new Error("KMA_SERVICE_KEY is not configured");
  const nx = getRequiredParam(params, "nx");
  const ny = getRequiredParam(params, "ny");
  const base = getKmaForecastBaseDateTime();
  const url = new URL(readEnvValue("KMA_FORECAST_URL") ?? DEFAULT_KMA_FORECAST_URL);
  url.searchParams.set("serviceKey", normalizeKmaServiceKey(serviceKey));
  url.searchParams.set("pageNo", params.get("pageNo") ?? "1");
  url.searchParams.set("numOfRows", params.get("numOfRows") ?? "1000");
  url.searchParams.set("dataType", "JSON");
  url.searchParams.set("base_date", params.get("baseDate") ?? params.get("base_date") ?? base.baseDate);
  url.searchParams.set("base_time", params.get("baseTime") ?? params.get("base_time") ?? base.baseTime);
  url.searchParams.set("nx", nx);
  url.searchParams.set("ny", ny);
  return fetchCachedJson(
    forecastCache,
    getUrlCacheKey("kma", url, ["serviceKey"]),
    readNumberEnv(readEnvValue, "WEATHER_CACHE_TTL_MS", DEFAULT_WEATHER_CACHE_TTL_MS),
    () => fetchJson(url, readEnvValue),
  );
}

async function fetchKmaSpecialAlert(params, readEnvValue) {
  const serviceKey = readEnvValue("KMA_SERVICE_KEY");
  if (!serviceKey) throw new Error("KMA_SERVICE_KEY is not configured");
  const statusUrl = readEnvValue("KMA_SPECIAL_ALERT_URL") ?? DEFAULT_KMA_SPECIAL_ALERT_URL;
  const url = new URL(statusUrl);
  url.searchParams.set("serviceKey", normalizeKmaServiceKey(serviceKey));
  url.searchParams.set("pageNo", params.get("pageNo") ?? "1");
  url.searchParams.set("numOfRows", params.get("numOfRows") ?? "1000");
  url.searchParams.set("dataType", params.get("dataType") ?? "JSON");
  const ttl = readNumberEnv(readEnvValue, "WEATHER_CACHE_TTL_MS", DEFAULT_WEATHER_CACHE_TTL_MS);
  const status = fetchCachedJson(forecastCache, getUrlCacheKey("kma-special-alert", url, ["serviceKey"]), ttl,
    () => fetchJson(url, readEnvValue));
  // The national status endpoint has no per-action area or effective time.
  // Only opt in for updated alert clients; never change the legacy snapshot
  // contract or fetch a second provider for a custom status endpoint by default.
  if (params.get("detail") !== "1") return status;
  const detailUrl = readEnvValue("KMA_SPECIAL_ALERT_DETAIL_URL") ??
    (statusUrl === DEFAULT_KMA_SPECIAL_ALERT_URL ? DEFAULT_KMA_ALERT_DETAIL_URL : undefined);
  if (!detailUrl) return status;
  const [payload, details] = await Promise.all([
    status,
    fetchKmaAlertDetails(detailUrl, serviceKey, ttl, readEnvValue).catch(() => undefined),
  ]);
  return details && payload && typeof payload === "object" && !Array.isArray(payload)
    ? { ...payload, kmaAlertDetails: details }
    : payload;
}

async function fetchKmaAlertDetails(endpoint, serviceKey, ttl, readEnvValue) {
  const url = new URL(endpoint);
  const kst = Date.now() + 9 * 3_600_000;
  const koreanDay = time => new Date(time).toISOString().slice(0, 10).replaceAll("-", "");
  url.searchParams.set("serviceKey", normalizeKmaServiceKey(serviceKey));
  url.searchParams.set("pageNo", "1");
  url.searchParams.set("numOfRows", String(KMA_ALERT_DETAIL_MAX_ROWS));
  url.searchParams.set("dataType", "JSON");
  url.searchParams.set("stnId", "108"); // National office; local snapshots have different scope.
  url.searchParams.set("fromTmFc", koreanDay(kst - 86_400_000));
  url.searchParams.set("toTmFc", koreanDay(kst));
  return fetchCachedJson(forecastCache, getUrlCacheKey("kma-alert-detail-national", url, ["serviceKey"]), ttl, async () => {
    const response = (await fetchJson(url, readEnvValue).catch(() => undefined))?.response;
    const code = String(response?.header?.resultCode ?? "");
    const count = Number(response?.body?.totalCount);
    const raw = response?.body?.items?.item;
    const rows = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? [raw] : [];
    if (["03", "3"].includes(code) || (["00", "0"].includes(code) && count === 0)) return [];
    // Use no details rather than an arbitrary page when the national response is
    // incomplete or the service/key is unavailable. Do not cache malformed data.
    if (!["00", "0"].includes(code) || !Number.isInteger(count) || count !== rows.length
      || count > KMA_ALERT_DETAIL_MAX_ROWS || !rows.every(row => row && typeof row === "object")) return undefined;
    return rows.filter(row => String(row.stnId) === "108").map(({ stnId, tmFc, tmSeq, t2, t3 }) =>
      ({ stnId, tmFc, tmSeq, t2, t3 }));
  }, Array.isArray);
}

async function fetchOpenMeteoForecast(params, readEnvValue) {
  const latitude = getRequiredParam(params, "latitude");
  const longitude = getRequiredParam(params, "longitude");
  const url = new URL(readEnvValue("OPEN_METEO_FORECAST_URL") ?? DEFAULT_OPEN_METEO_FORECAST_URL);
  url.searchParams.set("latitude", latitude);
  url.searchParams.set("longitude", longitude);
  url.searchParams.set("timezone", params.get("timezone") ?? "auto");
  url.searchParams.set(
    "current",
    [
      "temperature_2m",
      "apparent_temperature",
      "precipitation",
      "rain",
      "showers",
      "snowfall",
      "weather_code",
      "wind_speed_10m",
      "relative_humidity_2m",
      "uv_index",
    ].join(","),
  );
  url.searchParams.set(
    "hourly",
    [
      "temperature_2m",
      "apparent_temperature",
      "precipitation_probability",
      "precipitation",
      "weather_code",
      "wind_speed_10m",
      "relative_humidity_2m",
      "uv_index",
    ].join(","),
  );
  url.searchParams.set("forecast_days", params.get("forecastDays") ?? "1");
  return fetchCachedJson(
    forecastCache,
    getUrlCacheKey("openmeteo", url),
    readNumberEnv(readEnvValue, "WEATHER_CACHE_TTL_MS", DEFAULT_WEATHER_CACHE_TTL_MS),
    () => fetchJson(url, readEnvValue),
  );
}

async function fetchOfficialLifestyleIndex(params, readEnvValue) {
  const countryCode = normalizeCountryCode(params.get("countryCode"));
  if (countryCode && countryCode !== "KR") return { current: {} };

  const locationName = params.get("locationName") ?? "";
  const areaNo = params.get("areaNo") ?? inferKmaLifestyleAreaNo(locationName, params);
  const [uvResult, airResult] = await Promise.allSettled([
    fetchKmaUvIndex(areaNo, params, readEnvValue),
    fetchAirKoreaDust(locationName, params, readEnvValue),
  ]);
  const uvPayload = uvResult.status === "fulfilled" ? uvResult.value : {};
  const dustPayload = airResult.status === "fulfilled" ? airResult.value : {};
  const current = {
    ...uvPayload,
    ...dustPayload,
    source: "kma-airkorea",
  };
  if (
    uvResult.status === "rejected" &&
    airResult.status === "rejected"
  ) {
    throw uvResult.reason;
  }
  return { current };
}

async function fetchKmaUvIndex(areaNo, params, readEnvValue) {
  const serviceKey = readEnvValue("KMA_SERVICE_KEY");
  if (!serviceKey) throw new Error("KMA_SERVICE_KEY is not configured");
  const url = new URL(readEnvValue("KMA_LIFESTYLE_INDEX_URL") ?? DEFAULT_KMA_LIFESTYLE_INDEX_URL);
  url.searchParams.set("serviceKey", normalizeKmaServiceKey(serviceKey));
  url.searchParams.set("pageNo", params.get("pageNo") ?? "1");
  url.searchParams.set("numOfRows", params.get("numOfRows") ?? "10");
  url.searchParams.set("dataType", params.get("dataType") ?? "JSON");
  url.searchParams.set("areaNo", areaNo);
  url.searchParams.set("time", params.get("time") ?? getKmaLifestyleIndexTimeKey());
  const payload = await fetchCachedJson(
    forecastCache,
    getUrlCacheKey("kma-lifestyle-uv", url, ["serviceKey"]),
    readNumberEnv(readEnvValue, "WEATHER_CACHE_TTL_MS", DEFAULT_WEATHER_CACHE_TTL_MS),
    () => fetchJson(url, readEnvValue),
  );
  const item = firstApiItem(payload);
  const uvIndex = readFirstNumber(item, ["h0", "h3", "h6", "h9", "h12", "value", "uvIndex"]);
  return {
    ...(typeof uvIndex === "number" ? { uv_index: uvIndex } : {}),
    areaNo,
  };
}

async function fetchAirKoreaDust(locationName, params, readEnvValue) {
  const serviceKey = readEnvValue("AIRKOREA_SERVICE_KEY") ?? readEnvValue("KMA_SERVICE_KEY");
  if (!serviceKey) throw new Error("AIRKOREA_SERVICE_KEY is not configured");
  const sidoName = params.get("sidoName") ?? inferSidoName(locationName, params);
  const url = new URL(readEnvValue("AIRKOREA_SIDO_URL") ?? DEFAULT_AIRKOREA_SIDO_URL);
  url.searchParams.set("serviceKey", normalizeKmaServiceKey(serviceKey));
  url.searchParams.set("returnType", params.get("returnType") ?? "json");
  url.searchParams.set("numOfRows", params.get("numOfRows") ?? "100");
  url.searchParams.set("pageNo", params.get("pageNo") ?? "1");
  url.searchParams.set("sidoName", sidoName);
  url.searchParams.set("ver", params.get("ver") ?? "1.0");
  const payload = await fetchCachedJson(
    forecastCache,
    getUrlCacheKey("airkorea-sido", url, ["serviceKey"]),
    readNumberEnv(readEnvValue, "WEATHER_CACHE_TTL_MS", DEFAULT_WEATHER_CACHE_TTL_MS),
    () => fetchJson(url, readEnvValue),
  );
  const items = apiItems(payload);
  const station = selectAirKoreaStation(items, locationName);
  return {
    ...(station?.pm10Value !== undefined ? { pm10: toNumberOrUndefined(station.pm10Value) } : {}),
    ...(station?.pm25Value !== undefined ? { pm2_5: toNumberOrUndefined(station.pm25Value) } : {}),
    ...(station?.stationName ? { stationName: String(station.stationName) } : {}),
  };
}

async function fetchWeatherKitForecast(params, readEnvValue) {
  const latitude = getRequiredParam(params, "latitude");
  const longitude = getRequiredParam(params, "longitude");
  const language = normalizeWeatherKitLanguage(params.get("language") ?? params.get("locale"));
  const url = new URL(`${trimTrailingSlash(readEnvValue("WEATHERKIT_WEATHER_URL") ?? DEFAULT_WEATHERKIT_WEATHER_URL)}/${language}/${latitude}/${longitude}`);
  url.searchParams.set("timezone", getRequiredParam(params, "timezone"));
  url.searchParams.set("dataSets", params.get("dataSets") ?? "currentWeather,forecastHourly,forecastDaily");
  const countryCode = normalizeWeatherKitCountryCode(params.get("countryCode"));
  if (countryCode) url.searchParams.set("countryCode", countryCode);
  if (params.get("hourlyStart")) url.searchParams.set("hourlyStart", params.get("hourlyStart"));
  if (params.get("hourlyEnd")) url.searchParams.set("hourlyEnd", params.get("hourlyEnd"));
  if (params.get("dailyStart")) url.searchParams.set("dailyStart", params.get("dailyStart"));
  if (params.get("dailyEnd")) url.searchParams.set("dailyEnd", params.get("dailyEnd"));

  return fetchCachedJson(
    forecastCache,
    getUrlCacheKey("weatherkit", url),
    readNumberEnv(readEnvValue, "WEATHER_CACHE_TTL_MS", DEFAULT_WEATHER_CACHE_TTL_MS),
    async () => fetchJson(url, readEnvValue, {
      Authorization: `Bearer ${await createWeatherKitDeveloperToken(readEnvValue)}`,
    }),
  );
}

async function searchPlaces(params, readEnvValue) {
  const query = params.get("q") ?? "";
  const searchQuery = getPlaceSearchQueryAlias(query);
  const countryCode = normalizeCountryCode(params.get("countryCode")) ?? inferPlaceSearchCountryCode(searchQuery);
  const language = normalizeSearchLanguage(params.get("language") ?? params.get("locale"));
  const origin = readOptionalSearchOrigin(params);
  const relevanceFirst = params.get("sort") === "accuracy";
  if (query.trim().length < 2) return [];

  const originKey = origin ? formatCoordinateKey(origin) : "none";
  return fetchCachedJson(
    placeSearchCache,
    `places:${params.get("countryCode") ?? "auto"}:${countryCode}:${language}:${relevanceFirst ? "accuracy" : "distance"}:${originKey}:${query.trim().toLowerCase()}`,
    readNumberEnv(readEnvValue, "PLACE_CACHE_TTL_MS", DEFAULT_PLACE_CACHE_TTL_MS),
    async () => {
      const curatedResults = localizePlaceSearchResults(searchFixturePlaces(searchQuery), language);
      try {
        if (countryCode === "KR" && readEnvValue("KAKAO_REST_API_KEY")) {
          const kakaoResults = await searchKakaoPlaces(searchQuery, relevanceFirst ? undefined : origin, readEnvValue);
          if (kakaoResults.length || params.get("countryCode") === "KR") {
            const places = mergePlaceSearchResults(curatedResults, kakaoResults);
            return sortPlacesByDistance(await ensurePlaceTimezones(places, readEnvValue), origin);
          }
        }
        if (getGoogleMapsApiKey(readEnvValue)) {
          const googleResults = localizePlaceSearchResults(
            await searchGooglePlaces(searchQuery, normalizeCountryCode(params.get("countryCode")), language, readEnvValue),
            language,
          );
          return await ensurePlaceTimezones(googleResults.length ? googleResults : curatedResults, readEnvValue);
        }
      } catch (error) {
        console.warn(`place provider fallback: ${error instanceof Error ? error.message : "unknown_error"}`);
        throw new UncachedFallbackError(curatedResults);
      }
      return curatedResults;
    },
    places => !places.some(place => place.provider === "google"),
    !getGoogleMapsApiKey(readEnvValue),
  );
}

async function estimateRoute(params, readEnvValue) {
  const origin = readCoordinate(params, "origin");
  const destination = readCoordinate(params, "destination");
  const originName = params.get("originName") ?? "현재 위치";
  const destinationName = params.get("destinationName") ?? "목적지";
  const originCountryCode = normalizeCountryCode(params.get("originCountryCode")) ?? "KR";
  const destinationCountryCode = normalizeCountryCode(params.get("destinationCountryCode")) ?? inferPlaceSearchCountryCode(destinationName);
  const transportMode = normalizeTransportMode(params.get("transportMode"));
  const arrivalTime = normalizeRouteTime(params.get("arrivalTime"));
  const departureTime = normalizeRouteTime(params.get("departureTime"));
  if (arrivalTime && departureTime) throw new Error("Specify arrivalTime or departureTime, not both");
  const legacyBufferSeconds = Number(params.get("arrivalBufferSeconds") ?? 0);
  if (!Number.isInteger(legacyBufferSeconds) || legacyBufferSeconds < 0 || legacyBufferSeconds > 86400) throw new Error("Invalid arrivalBufferSeconds");
  const bufferSeconds = 0; // Target-aligned policy; old clients may still send an automatic buffer.
  const domestic = shouldUseKakaoRoute(originCountryCode, destinationCountryCode);
  const provider = domestic ? "kakao" : "google";
  const cacheKey = `route:target-aligned-v1:${provider}:${Boolean(readEnvValue(domestic ? "KAKAO_REST_API_KEY" : "GOOGLE_MAPS_API_KEY"))}:${originCountryCode}:${destinationCountryCode}:${transportMode}:${arrivalTime}:${departureTime}:${bufferSeconds}:${origin.latitude},${origin.longitude}:${destination.latitude},${destination.longitude}:TIME`;
  const now = Date.now();
  const cached = routeEstimateCache.get(cacheKey);
  if (cached && Date.parse(cached.payload.expiresAt) > now) return { ...cached.payload, cacheStatus: "cached" };
  if (domestic && pendingCacheFetches.has(cacheKey)) return pendingCacheFetches.get(cacheKey);
  const request = (async () => {
    let result;
    try {
      if (getDistanceMeters(origin, destination) < 1) {
        result = { provider, status: "ready", durationSeconds: 0, travelMinutes: 0, distanceMeters: 0, timingBasis: "route", message: "동일 좌표 · 이동 없음" };
      } else if (domestic && readEnvValue("KAKAO_REST_API_KEY")) {
        if (transportMode === "transit") result = await estimateKakaoTransitRoute(origin, destination, originName, destinationName, readEnvValue);
        else if (transportMode === "walk") result = await estimateKakaoWalkRoute(origin, destination, originName, destinationName, readEnvValue);
        else if (arrivalTime) result = await estimateKakaoArrivalRoute(origin, destination, originName, destinationName, readEnvValue, arrivalTime, bufferSeconds);
        else result = await estimateKakaoRoute(origin, destination, originName, destinationName, readEnvValue, departureTime);
      } else if (shouldUseGoogleRoute(originCountryCode, destinationCountryCode) && getGoogleMapsApiKey(readEnvValue)) {
        result = await estimateGoogleRoute(origin, destination, destinationCountryCode, transportMode, arrivalTime, departureTime, readEnvValue);
      } else throw new Error("Route provider unavailable or outside supported region");
    } catch (error) {
      // Keep stale provenance and timestamps; never turn a failed lookup into a fresh success.
      if (cached) return { ...cached.payload, cacheStatus: "stale", message: `이전 조회 결과 · 갱신 실패 · ${cached.payload.message}` };
      const reason = error instanceof Error ? error.message : "route_lookup_failed";
      result = estimateFallbackRoute(origin, destination, originCountryCode, destinationCountryCode);
      if (transportMode === "transit") result = { provider: "fallback", status: "error", durationSeconds: 0, travelMinutes: 0, distanceMeters: 0, timingBasis: "unavailable", message: "대중교통 경로 없음/조회 실패 · 운행 확인 필요" };
      if (transportMode === "walk") {
        const distanceMeters = Math.round(getDistanceMeters(origin, destination));
        const durationSeconds = Math.ceil(distanceMeters / (4500 / 3600));
        result = { provider: "fallback", status: "fallback", durationSeconds, travelMinutes: Math.ceil(durationSeconds / 60), distanceMeters, timingBasis: "distance", message: "직선 거리·시속 4.5km 기준 대략 추정 · 도보 경로 확인 필요" };
      }
      result.failureReason = reason.replace(/upstream request failed: (\d+).*/, "upstream_http_$1");
    }
    const updatedAt = new Date().toISOString();
    // Normalize every provider/mode from its duration. A sampled driving departure
    // is a lookup basis, not an additional early-arrival margin.
    const scheduledDeparture = arrivalTime && result.status !== "error" && Number.isFinite(result.durationSeconds)
      ? new Date(Date.parse(arrivalTime) - result.durationSeconds * 1000).toISOString() : undefined;
    if (scheduledDeparture) result = {
      ...result, departureAt: scheduledDeparture, arrivalAt: arrivalTime, targetArrivalAt: arrivalTime,
      arrivalFeasible: Date.parse(scheduledDeparture) >= now,
    };
    const effectiveDeparture = scheduledDeparture ?? result.departureAt ?? departureTime ?? updatedAt;
    const ttl = Math.min(readNumberEnv(readEnvValue, "ROUTE_CACHE_TTL_MS", DEFAULT_ROUTE_CACHE_TTL_MS), Date.parse(effectiveDeparture) - now < 3600000 ? 60000 : DEFAULT_ROUTE_CACHE_TTL_MS);
    const payload = {
      ...result, transportMode, requestKind: arrivalTime || departureTime ? "scheduled" : "now", requestArrivalTime: arrivalTime ?? undefined, requestDepartureTime: departureTime ?? undefined,
      bufferSeconds: arrivalTime ? bufferSeconds : 0, updatedAt, expiresAt: new Date(Date.parse(updatedAt) + Math.max(0, ttl)).toISOString(), cacheStatus: "fresh",
    };
    if (payload.status === "ready" && domestic && !payload.provider.startsWith("google")) {
      routeEstimateCache.set(cacheKey, { payload, cachedAt: Date.now() });
      enforceCacheLimit(routeEstimateCache);
    }
    return payload;
  })().finally(() => pendingCacheFetches.delete(cacheKey));
  if (domestic) pendingCacheFetches.set(cacheKey, request);
  return request;
}

// Six calls total (one current + five candidates), 12s overall; Kakao accepts minute resolution.
async function estimateKakaoArrivalRoute(origin, destination, originName, destinationName, readEnvValue, arrivalTime, bufferSeconds) {
  const deadline = Date.now() + 12000;
  const limitedEnv = key => key === "WEATHER_TIMEOUT_MS" ? String(Math.max(1, Math.min(4000, deadline - Date.now()))) : readEnvValue(key);
  const query = departure => estimateKakaoRoute(origin, destination, originName, destinationName, limitedEnv, departure);
  const target = Date.parse(arrivalTime) - bufferSeconds * 1000;
  const initial = await query();
  const now = Date.parse(initial.departureAt);
  const samples = [initial];
  let candidate = Math.floor((target - initial.durationSeconds * 1000) / 60000) * 60000;
  const seen = new Set();
  let searchStatus = "budget-limited";
  let queryCount = 1;
  for (let attempt = 0; attempt < 5 && Date.now() < deadline; attempt += 1) {
    if (candidate <= Date.now()) break;
    if (seen.has(candidate)) {
      // Oscillating routes: inspect one earlier unqueried minute instead of assuming monotonicity.
      candidate = Math.min(...seen) - 60000;
    }
    if (candidate <= Date.now()) break;
    seen.add(candidate);
    let sample;
    queryCount += 1;
    try { sample = await query(new Date(candidate).toISOString()); }
    catch { searchStatus = "partial"; break; }
    samples.push(sample);
    const residual = target - Date.parse(sample.arrivalAt);
    if (residual >= 0 && residual < 60000) { searchStatus = "minute-resolution"; break; }
    candidate = Math.floor((candidate + residual) / 60000) * 60000;
  }
  const feasible = samples.filter(sample => Date.parse(sample.arrivalAt) <= target);
  const selected = feasible.sort((a, b) => Date.parse(b.departureAt) - Date.parse(a.departureAt))[0] ?? initial;
  return {
    ...selected, arrivalFeasible: feasible.length > 0, searchStatus, queryCount,
    message: `${selected.message} · 도착 목표 기준 출발 예상`,
    targetArrivalAt: arrivalTime, bufferSeconds, searchedAt: new Date(now).toISOString(),
  };
}

function shouldUseKakaoRoute(originCountryCode, destinationCountryCode) {
  return originCountryCode === "KR" && destinationCountryCode === "KR";
}

function shouldUseGoogleRoute(originCountryCode, destinationCountryCode) {
  return originCountryCode === destinationCountryCode && destinationCountryCode !== "KR";
}

// Keep the road address for display. Kakao's existing land-lot result can
// include a dong/ri the road address omits; only ship its administrative prefix.
function kakaoAdministrativeArea(address) {
  if (typeof address !== "string") return undefined;
  const parts = address.trim().split(/\s+/u);
  const first = parts[0];
  if (!/^[가-힣]+$/u.test(first)) return undefined;
  const units = [first];
  for (const part of parts.slice(1)) {
    if (!/^[가-힣]+(?:\d+(?:[·ㆍ.]\d+)*)?[가-힣]*[시군구읍면동리가]$/u.test(part)) break;
    units.push(part);
  }
  return units.length > 1 ? units.join(" ") : undefined;
}

async function searchKakaoPlaces(query, origin, readEnvValue) {
  const documents = [];
  for (let page = 1; page <= 2; page += 1) {
    const payload = await fetchKakaoPlacePage(query, origin, page, readEnvValue);
    documents.push(...(payload.documents ?? []));
    if (payload.meta?.is_end !== false) break;
  }
  return documents
    .map((item) => {
      const distanceMeters = Number(item.distance);
      const kmaAdministrativeArea = kakaoAdministrativeArea(item.address_name);
      return {
        id: `kakao-${item.id}`,
        name: item.place_name,
        address: item.road_address_name || item.address_name || "주소 정보 없음",
        ...(kmaAdministrativeArea ? { kmaAdministrativeArea } : {}),
        category: inferPlaceCategory(`${item.category_name} ${item.category_group_name} ${item.place_name}`),
        countryCode: "KR",
        coordinate: {
          latitude: Number(item.y),
          longitude: Number(item.x),
        },
        distanceMeters: Number.isFinite(distanceMeters) ? distanceMeters : undefined,
        timezone: "Asia/Seoul",
        provider: "kakao",
      };
    })
    .filter((place) => Number.isFinite(place.coordinate.latitude) && Number.isFinite(place.coordinate.longitude));
}

async function fetchKakaoPlacePage(query, origin, page, readEnvValue) {
  const url = new URL(readEnvValue("KAKAO_LOCAL_KEYWORD_URL") ?? DEFAULT_KAKAO_LOCAL_KEYWORD_URL);
  url.searchParams.set("query", query || "강릉 안목해변");
  url.searchParams.set("size", "15");
  url.searchParams.set("page", String(page));
  if (origin) {
    url.searchParams.set("x", String(origin.longitude));
    url.searchParams.set("y", String(origin.latitude));
    url.searchParams.set("sort", "distance");
  }
  return fetchJson(url, readEnvValue, {
    Authorization: `KakaoAK ${readEnvValue("KAKAO_REST_API_KEY")}`,
  });
}

async function searchGooglePlaces(query, countryCode, language, readEnvValue) {
  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", query || "Tokyo Station");
  url.searchParams.set("key", getGoogleMapsApiKey(readEnvValue));
  url.searchParams.set("language", language);
  if (countryCode === "JP" || countryCode === "KR") {
    url.searchParams.set("components", `country:${countryCode}`);
    url.searchParams.set("region", countryCode.toLowerCase());
  }
  const payload = await fetchJson(url, readEnvValue);
  if (payload.status !== "OK" && payload.status !== "ZERO_RESULTS") {
    throw new Error(`google geocoding failed: ${payload.status ?? "unknown_status"}`);
  }
  // Partial address matches can point to a city instead of the requested venue.
  return (payload.results ?? []).filter(item => !item.partial_match).slice(0, 5).map((item) => {
    const countryIsoCode = item.address_components?.find(component => component.types?.includes("country"))?.short_name;
    return {
      id: `google-${item.place_id}`,
      name: getGooglePlaceName(item, query),
      address: item.formatted_address,
      category: inferPlaceCategory(`${item.types?.join(" ")} ${item.formatted_address}`),
      countryCode: countryIsoCode === "KR" || countryIsoCode === "JP" ? countryIsoCode : "GLOBAL",
      ...(/^[A-Z]{2}$/.test(countryIsoCode) ? { countryIsoCode } : {}),
      coordinate: {
        latitude: Number(item.geometry?.location?.lat),
        longitude: Number(item.geometry?.location?.lng),
      },
      ...(countryIsoCode === "JP" ? { timezone: "Asia/Tokyo" } : countryIsoCode === "KR" ? { timezone: "Asia/Seoul" } : {}),
      provider: "google",
    };
  });
}

async function ensurePlaceTimezones(places, readEnvValue) {
  const resolvedTimezones = new Map();
  const unresolved = [];
  places.forEach((place, index) => {
    if (!Number.isFinite(place.coordinate?.latitude) || !Number.isFinite(place.coordinate?.longitude)) return;
    if (isUsablePlaceTimezone(place.timezone, place.countryCode)) {
      resolvedTimezones.set(index, place.timezone);
      return;
    }
    unresolved.push({ index, place });
  });
  if (unresolved.length > 0) {
    const url = new URL(readEnvValue("OPEN_METEO_FORECAST_URL") ?? DEFAULT_OPEN_METEO_FORECAST_URL);
    url.searchParams.set("latitude", unresolved.map(({ place }) => place.coordinate.latitude).join(","));
    url.searchParams.set("longitude", unresolved.map(({ place }) => place.coordinate.longitude).join(","));
    url.searchParams.set("timezone", "auto");
    url.searchParams.set("forecast_days", "0");
    const payload = await fetchCachedJson(
      timezoneLookupCache,
      getUrlCacheKey("timezone", url),
      readNumberEnv(readEnvValue, "TIMEZONE_CACHE_TTL_MS", DEFAULT_TIMEZONE_CACHE_TTL_MS),
      () => fetchJson(url, readEnvValue),
      () => unresolved.every(({ place }) => place.provider !== "google"),
      unresolved.every(({ place }) => place.provider !== "google"),
    );
    const results = Array.isArray(payload) ? payload : [payload];
    unresolved.forEach(({ index }, resultIndex) => {
      const timezone = results[resultIndex]?.timezone;
      if (isValidIanaTimeZone(timezone)) resolvedTimezones.set(index, timezone);
    });
  }
  return places.flatMap((place, index) => {
    const timezone = resolvedTimezones.get(index);
    return timezone ? [{ ...place, timezone }] : [];
  });
}

function isUsablePlaceTimezone(value, countryCode) {
  if (!isValidIanaTimeZone(value)) return false;
  return countryCode !== "GLOBAL" || value !== "UTC";
}

function isValidIanaTimeZone(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0);
    return true;
  } catch {
    return false;
  }
}

function getGoogleMapsApiKey(readEnvValue) {
  return readEnvValue("GOOGLE_MAPS_API_KEY") ?? readEnvValue("GOOGLE_GEOCODING_API_KEY");
}

function getGooglePlaceName(item, query) {
  const firstNamedComponent = item.address_components?.find((component) =>
    component.types?.some((type) => ["point_of_interest", "establishment", "premise"].includes(type)),
  );
  return firstNamedComponent?.long_name ?? query.trim();
}

async function estimateKakaoRoute(origin, destination, originName, destinationName, readEnvValue, departureTime) {
  // Past schedules are assessed as leaving now, never silently moved to tomorrow.
  if (departureTime && Date.parse(departureTime) <= Date.now()) departureTime = undefined;
  const departureAt = departureTime ?? new Date().toISOString();
  if (departureTime && Math.floor(Date.parse(departureTime) / 60000) * 60000 <= Date.now()) departureTime = undefined;
  const url = new URL(departureTime
    ? readEnvValue("KAKAO_FUTURE_DIRECTIONS_URL") ?? "https://apis-navi.kakaomobility.com/v1/future/directions"
    : readEnvValue("KAKAO_DIRECTIONS_URL") ?? DEFAULT_KAKAO_DIRECTIONS_URL);
  if (departureTime) {
    const koreaTime = new Date(Date.parse(departureTime) + 9 * 60 * 60 * 1000);
    url.searchParams.set("departure_time", koreaTime.toISOString().slice(0, 16).replace(/[-T:]/g, ""));
  }
  url.searchParams.set("origin", `${origin.longitude},${origin.latitude}`);
  url.searchParams.set("destination", `${destination.longitude},${destination.latitude}`);
  url.searchParams.set("priority", "TIME");
  url.searchParams.set("summary", "true");
  url.searchParams.set("alternatives", "false");
  const payload = await fetchJson(url, readEnvValue, {
    Authorization: `KakaoAK ${readEnvValue("KAKAO_REST_API_KEY")}`,
    "Content-Type": "application/json",
  });
  const summary = payload.routes?.find((route) => route?.result_code === 0)?.summary;
  const durationSeconds = summary?.duration;
  const distanceMeters = summary?.distance;
  if (!validRouteMetric(durationSeconds, 7 * 86400) || !validRouteMetric(distanceMeters, 20000000)) {
    throw new Error("kakao route response is empty");
  }
  return {
    provider: "kakao",
    status: "ready",
    durationSeconds,
    travelMinutes: Math.ceil(durationSeconds / 60),
    distanceMeters: Math.max(0, Math.round(distanceMeters)),
    timingBasis: departureTime ? "predicted" : "current",
    departureAt,
    arrivalAt: new Date(Date.parse(departureAt) + durationSeconds * 1000).toISOString(),
    message: departureTime ? "시간대 교통 예측 반영" : "현재 교통 기반",
  };
}

async function estimateKakaoTransitRoute(origin, destination, originName, destinationName, readEnvValue) {
  const url = new URL(readEnvValue("KAKAO_PUBLIC_TRANSIT_URL") ?? DEFAULT_KAKAO_PUBLIC_TRANSIT_URL);
  url.searchParams.set("start_x", String(origin.longitude));
  url.searchParams.set("start_y", String(origin.latitude));
  url.searchParams.set("s_name", originName);
  url.searchParams.set("end_x", String(destination.longitude));
  url.searchParams.set("end_y", String(destination.latitude));
  url.searchParams.set("e_name", destinationName);
  const payload = await fetchJson(url, readEnvValue, {
    Authorization: `KakaoAK ${readEnvValue("KAKAO_REST_API_KEY")}`,
  });
  if (payload.status !== "OK") {
    throw new Error(`kakao transit failed: ${payload.status}`);
  }
  const routeOptions = getKakaoTransitRouteOptions(payload);
  const route = routeOptions[0];
  const durationSeconds = Number(route?.totalTime);
  const distanceMeters = Number(route?.totalDistance);
  if (!validRouteMetric(durationSeconds, 7 * 86400) || !validRouteMetric(distanceMeters, 20000000)) {
    throw new Error("kakao transit response is empty");
  }
  return {
    provider: "kakao-transit",
    status: "ready",
    durationSeconds,
    travelMinutes: Math.ceil(durationSeconds / 60),
    distanceMeters: Math.max(0, Math.round(distanceMeters)),
    timingBasis: "route",
    message: "경로 소요시간 기준 예상 · 시간대 미반영 · 운행·대기시간 확인 필요",
    routeOptions,
  };
}

function validRouteMetric(value, max) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max;
}

async function estimateKakaoWalkRoute(origin, destination, originName, destinationName, readEnvValue) {
  const url = new URL("https://dapi.kakao.com/v2/routing/walk");
  for (const [key, value] of Object.entries({ start_x: origin.longitude, start_y: origin.latitude, end_x: destination.longitude, end_y: destination.latitude, s_name: originName, e_name: destinationName })) url.searchParams.set(key, String(value));
  const payload = await fetchJson(url, readEnvValue, { Authorization: `KakaoAK ${readEnvValue("KAKAO_REST_API_KEY")}` });
  const durationSeconds = payload.route?.properties?.totalTime;
  const distanceMeters = payload.route?.properties?.totalDistance;
  if (payload.status !== "OK" || !validRouteMetric(durationSeconds, 7 * 86400) || !validRouteMetric(distanceMeters, 20000000)) throw new Error("Kakao walking route unavailable");
  return { provider: "kakao", status: "ready", durationSeconds, travelMinutes: Math.ceil(durationSeconds / 60), distanceMeters, timingBasis: "route", message: "도보 경로 소요시간 기준 예상 · 시간대 미반영" };
}

function getKakaoTransitRouteOptions(payload) {
  const routes = Array.isArray(payload.routes) ? payload.routes : [];
  return routes
    .filter((route) => validRouteMetric(route?.properties?.totalTime, 7 * 86400) && validRouteMetric(route?.properties?.totalDistance, 20000000) && validRouteMetric(route?.properties?.transfers, 100))
    .sort((a, b) => a.properties.totalTime - b.properties.totalTime || a.properties.transfers - b.properties.transfers || a.properties.totalDistance - b.properties.totalDistance)
    .slice(0, 3)
    .map((route) => ({
      type: route.properties?.type,
      totalTime: Number(route.properties?.totalTime),
      totalDistance: Number(route.properties?.totalDistance),
      transfers: Number(route.properties?.transfers),
      fare: Number.isFinite(Number(route.properties?.fare?.value)) ? Number(route.properties.fare.value) : undefined,
      steps: (Array.isArray(route.steps) ? route.steps : []).map((step) => ({
        type: step.properties?.type,
        guidance: step.properties?.guidance,
        time: Number(step.properties?.time),
        distance: Number(step.properties?.distance),
        stops: (Array.isArray(step.properties?.stops) ? step.properties.stops : [])
          .map((stop) => stop?.name)
          .filter(Boolean),
        vehicles: (Array.isArray(step.properties?.vehicles) ? step.properties.vehicles : [])
          .map((vehicle) => [vehicle?.type, vehicle?.name].filter(Boolean).join(" "))
          .filter(Boolean),
      })),
    }));
}

async function estimateGoogleRoute(origin, destination, destinationCountryCode, transportMode, arrivalTime, departureTime, readEnvValue) {
  const url = new URL(readEnvValue("GOOGLE_DISTANCE_MATRIX_URL") ?? DEFAULT_GOOGLE_DISTANCE_MATRIX_URL);
  url.searchParams.set("origins", `${origin.latitude},${origin.longitude}`);
  url.searchParams.set("destinations", `${destination.latitude},${destination.longitude}`);
  const googleMode = transportMode === "transit" ? "transit" : transportMode === "walk" ? "walking" : "driving";
  url.searchParams.set("mode", googleMode);
  url.searchParams.set("language", getGoogleRouteLanguage(destinationCountryCode));
  url.searchParams.set("key", getGoogleMapsApiKey(readEnvValue));
  if (destinationCountryCode === "JP") url.searchParams.set("region", "jp");
  if (googleMode === "transit") {
    const arrivalSeconds = getUnixSeconds(arrivalTime);
    if (arrivalSeconds) url.searchParams.set("arrival_time", String(arrivalSeconds));
    else url.searchParams.set("departure_time", String(getUnixSeconds(departureTime) ?? "now"));
  } else if (googleMode === "driving") {
    const departureSeconds = getUnixSeconds(departureTime);
    if (departureSeconds && departureSeconds < Math.floor(Date.now() / 1000)) {
      throw new Error("Selected driving departure is in the past");
    }
    url.searchParams.set("departure_time", String(departureSeconds ?? "now"));
  }
  const payload = await fetchJson(url, readEnvValue);
  if (payload.status !== "OK") throw new Error(`google route failed: ${payload.status ?? "unknown_status"}`);
  const element = payload.rows?.[0]?.elements?.[0];
  if (!element || element.status !== "OK") {
    throw new Error(`google route element failed: ${element?.status ?? "empty"}`);
  }
  const durationSeconds = element.duration_in_traffic?.value ?? element.duration?.value;
  const distanceMeters = element.distance?.value;
  if (!validRouteMetric(durationSeconds, 7 * 86400) || !validRouteMetric(distanceMeters, 20000000)) {
    throw new Error("google route response is empty");
  }
  return {
    provider: googleMode === "transit" ? "google-transit" : "google",
    status: "ready",
    durationSeconds,
    travelMinutes: Math.ceil(durationSeconds / 60),
    distanceMeters: Math.max(0, Math.round(distanceMeters)),
    timingBasis: googleMode === "driving" && !arrivalTime ? "current" : "route",
    message: googleMode === "walking" ? "도보 경로 소요시간 기준 예상 · 시간대 미반영" : googleMode === "transit"
      ? (arrivalTime || departureTime ? "선택 시간 기준 대중교통 추정" : "현재 시간 기준 대중교통 추정") + " · 운행·대기시간 확인 필요"
      : arrivalTime ? "현재 교통 기준 추정 · 선택 도착 시간 미반영"
        : departureTime ? "선택 출발 시간 기준 교통 추정" : "현재 교통 기준 추정",
  };
}

function getGoogleRouteLanguage(countryCode) {
  if (countryCode === "JP") return "ja";
  if (countryCode === "KR") return "ko";
  return "en";
}

function estimateFallbackRoute(origin, destination, originCountryCode = "KR", destinationCountryCode = "KR") {
  const directDistanceMeters = getDistanceMeters(origin, destination);
  const sameCountry = originCountryCode === destinationCountryCode;
  const roadDistanceMeters = Math.round(directDistanceMeters * (destinationCountryCode === "KR" ? 1.35 : sameCountry ? 1.25 : 1));
  const travelMinutes = destinationCountryCode === "KR"
    ? Math.max(15, Math.ceil((roadDistanceMeters / 1000 / 32) * 60))
    : sameCountry
      ? Math.max(10, Math.ceil((roadDistanceMeters / 1000 / 28) * 60))
      : getInternationalFallbackTravelMinutes(destinationCountryCode);
  return {
    provider: "fallback",
    status: "fallback",
    travelMinutes,
    durationSeconds: travelMinutes * 60,
    timingBasis: "distance",
    distanceMeters: roadDistanceMeters,
    message: sameCountry ? "현지 좌표 거리 기반 추정" : "국가 간 경로 확인 필요",
  };
}

function getInternationalFallbackTravelMinutes(countryCode) {
  if (countryCode === "JP") return 150;
  return 180;
}

function normalizeCountryCode(value) {
  if (value === "KR" || value === "JP" || value === "GLOBAL") return value;
  return null;
}

function inferKmaLifestyleAreaNo(locationName, params) {
  if (locationName.includes("송파") || locationName.includes("잠실")) return "1171000000";
  if (locationName.includes("강릉")) return "4215000000";
  const latitude = Number(params.get("latitude"));
  const longitude = Number(params.get("longitude"));
  if (
    locationName.includes("서울") ||
    (Number.isFinite(latitude) &&
      Number.isFinite(longitude) &&
      latitude >= 37.4 &&
      latitude <= 37.72 &&
      longitude >= 126.75 &&
      longitude <= 127.2)
  ) {
    return "1100000000";
  }
  return "1100000000";
}

function inferSidoName(locationName, params) {
  if (locationName.includes("서울") || locationName.includes("성수") || locationName.includes("송파") || locationName.includes("잠실")) return "서울";
  if (locationName.includes("강릉") || locationName.includes("강원")) return "강원";
  const latitude = Number(params.get("latitude"));
  const longitude = Number(params.get("longitude"));
  if (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= 37.4 &&
    latitude <= 37.72 &&
    longitude >= 126.75 &&
    longitude <= 127.2
  ) {
    return "서울";
  }
  return "서울";
}

function selectAirKoreaStation(items, locationName) {
  const preferredTokens = getAirKoreaStationTokens(locationName);
  return items.find((item) =>
    preferredTokens.some((token) => String(item.stationName ?? "").includes(token)) &&
    (toNumberOrUndefined(item.pm10Value) !== undefined || toNumberOrUndefined(item.pm25Value) !== undefined)
  ) ?? items.find((item) =>
    toNumberOrUndefined(item.pm10Value) !== undefined || toNumberOrUndefined(item.pm25Value) !== undefined
  );
}

function getAirKoreaStationTokens(locationName) {
  if (locationName.includes("성수")) return ["성동구", "성동"];
  if (locationName.includes("송파") || locationName.includes("잠실")) return ["송파구", "송파"];
  if (locationName.includes("강릉")) return ["강릉", "옥천동"];
  const normalized = locationName.replace(/\s+/g, "");
  return normalized ? [normalized] : [];
}

function firstApiItem(payload) {
  return apiItems(payload)[0] ?? {};
}

function apiItems(payload) {
  const items = payload?.response?.body?.items?.item ?? payload?.response?.body?.items ?? payload?.items ?? [];
  if (Array.isArray(items)) return items;
  if (items && typeof items === "object") return [items];
  return [];
}

function readFirstNumber(record, keys) {
  for (const key of keys) {
    const value = toNumberOrUndefined(record?.[key]);
    if (value !== undefined) return value;
  }
  return undefined;
}

function toNumberOrUndefined(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  if (!normalized || normalized === "-" || normalized.toLowerCase() === "nan") return undefined;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function getKmaLifestyleIndexTimeKey(date = new Date()) {
  const koreaTime = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const year = koreaTime.getUTCFullYear();
  const month = String(koreaTime.getUTCMonth() + 1).padStart(2, "0");
  const day = String(koreaTime.getUTCDate()).padStart(2, "0");
  const hour = String(Math.floor(koreaTime.getUTCHours() / 3) * 3).padStart(2, "0");
  return `${year}${month}${day}${hour}`;
}

function normalizeTransportMode(value) {
  if (value === "walk" || value === "drive" || value === "transit") return value;
  if (value && value !== "auto") throw new Error("Invalid transportMode");
  return "auto";
}

function normalizeRouteTime(value) {
  if (!value) return null;
  const date = new Date(value);
  const calendarDate = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(date.getTime())) throw new Error("Invalid absolute route time");
  if (new Date(`${calendarDate}T00:00:00Z`).toISOString() !== calendarDate + "T00:00:00.000Z") throw new Error("Invalid route calendar date");
  return date.toISOString();
}

function getUnixSeconds(value) {
  if (!value) return null;
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return null;
  return Math.floor(time / 1000);
}

function inferPlaceSearchCountryCode(query) {
  const text = query.trim().toLowerCase();
  if (!text) return "KR";
  const jpKeywords = ["tokyo", "osaka", "kyoto", "sapporo", "fukuoka", "japan", "shinsaibashi", "namba", "nankai namba", "도쿄", "오사카", "교토", "삿포로", "후쿠오카", "일본", "신사이바시", "난바", "난카이난바", "東京", "大阪", "京都", "心斎橋", "難波", "なんば"];
  if (jpKeywords.some((keyword) => text.includes(keyword.toLowerCase()))) return "JP";
  const globalKeywords = ["bangkok", "paris", "london", "new york", "central park", "방콕", "파리", "런던", "뉴욕", "센트럴파크", "센트럴 파크"];
  if (globalKeywords.some((keyword) => text.includes(keyword.toLowerCase()))) return "GLOBAL";
  if (/[a-z]/.test(text) && !/[가-힣]/.test(text)) return "GLOBAL";
  return "KR";
}

function normalizeSearchLanguage(value) {
  const language = String(value || "en").split("-")[0].toLowerCase();
  if (language === "ja") return "ja";
  if (language === "en") return "en";
  return language === "ko" ? "ko" : "en";
}

function normalizeWeatherKitLanguage(value) {
  const language = String(value || "en").split("-")[0].toLowerCase();
  if (language === "ja") return "ja";
  if (language === "en") return "en";
  return language === "ko" ? "ko" : "en";
}

function normalizeWeatherKitCountryCode(value) {
  if (!value || value === "GLOBAL") return null;
  const countryCode = String(value).trim().toUpperCase();
  return /^[A-Z]{2}$/.test(countryCode) ? countryCode : null;
}

function getPlaceSearchQueryAlias(query) {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, " ");
  return placeSearchQueryAliases[normalized] ?? query;
}

// 모바일과 동일한 외부 지오코더용 검색어 별칭.
// TS(shared)와 서버(mjs)는 배포 경계(Docker가 apps/server만 복사)로 사본을 유지한다.
// 수정 시 packages/shared/src/fixtures/placeSearchAliases.ts와 함께 갱신할 것.
const placeSearchQueryAliases = {
  "seoul station": "서울역",
  "seoulstation": "서울역",
  "서울 역": "서울역",
  "잠실": "잠실야구장",
  "jamsil": "Jamsil Baseball Stadium",
  "jamsil baseball stadium": "잠실야구장",
  "도쿄": "Tokyo",
  "tokyo station": "Tokyo Station",
  "tokyostation": "Tokyo Station",
  "도쿄 역": "Tokyo Station",
  "도쿄역": "Tokyo Station",
  "東京駅": "Tokyo Station",
  "시부야": "Shibuya",
  "신주쿠": "Shinjuku",
  "오사카": "Osaka",
  "신사이바시": "Shinsaibashi Station",
  "신사이바시역": "Shinsaibashi Station",
  "shinsaibashi": "Shinsaibashi Station",
  "shinsaibashi station": "Shinsaibashi Station",
  "心斎橋": "Shinsaibashi Station",
  "心斎橋駅": "Shinsaibashi Station",
  "난바": "Namba Station",
  "난바역": "Namba Station",
  "난카이난바": "Namba Station",
  "난카이난바역": "Namba Station",
  "namba": "Namba Station",
  "namba station": "Namba Station",
  "nankai namba": "Namba Station",
  "nankai namba station": "Namba Station",
  "難波": "Namba Station",
  "難波駅": "Namba Station",
  "なんば": "Namba Station",
  "なんば駅": "Namba Station",
  "교토": "Kyoto",
  "삿포로": "Sapporo",
  "후쿠오카": "Fukuoka",
  "잠실 야구장": "잠실야구장",
  "잠실야구장": "Jamsil Baseball Stadium",
  "잠실종합운동장": "잠실야구장",
  "jamsil stadium": "Jamsil Baseball Stadium",
  "방콕": "Bangkok",
  "파리": "Paris",
  "런던": "London",
  "뉴욕": "New York",
  "센트럴파크": "Central Park",
  "센트럴 파크": "Central Park",
};

const placeSearchFixtures = [
  {
    id: "kr-gangneung-anmok-beach",
    name: "강릉 안목해변",
    address: "강원 강릉시 창해로14번길",
    category: "beach",
    countryCode: "KR",
    coordinate: { latitude: 37.7715, longitude: 128.9483 },
    timezone: "Asia/Seoul",
    provider: "fixture",
  },
  {
    id: "kr-jamsil-baseball-stadium",
    name: "잠실야구장",
    address: "서울 송파구 올림픽로 25",
    category: "sports",
    countryCode: "KR",
    coordinate: { latitude: 37.5122, longitude: 127.0719 },
    timezone: "Asia/Seoul",
    provider: "fixture",
  },
  {
    id: "jp-tokyo-station",
    name: "도쿄역",
    address: "일본 도쿄도 지요다구 마루노우치",
    category: "custom",
    countryCode: "JP",
    coordinate: { latitude: 35.6812, longitude: 139.7671 },
    timezone: "Asia/Tokyo",
    provider: "fixture",
  },
  {
    id: "jp-shinsaibashi-station",
    name: "신사이바시역",
    address: "일본 오사카부 오사카시 주오구 신사이바시스지",
    category: "custom",
    countryCode: "JP",
    coordinate: { latitude: 34.675, longitude: 135.5006 },
    timezone: "Asia/Tokyo",
    provider: "fixture",
  },
  {
    id: "jp-namba-station",
    name: "난바역",
    address: "일본 오사카부 오사카시 주오구 난바",
    category: "custom",
    countryCode: "JP",
    coordinate: { latitude: 34.6663, longitude: 135.5001 },
    timezone: "Asia/Tokyo",
    provider: "fixture",
  },
  {
    id: "global-new-york-central-park",
    name: "Central Park",
    address: "Central Park, New York",
    category: "custom",
    countryCode: "GLOBAL",
    coordinate: { latitude: 40.7829, longitude: -73.9654 },
    timezone: "America/New_York",
    provider: "fixture",
  },
];

function mergePlaceSearchResults(...groups) {
  const seen = new Set();
  return groups.flat().filter((place) => {
    const key = getPlaceIdentityKey(place);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function getPlaceIdentityKey(place) {
  const lat = Number(place.coordinate?.latitude);
  const lon = Number(place.coordinate?.longitude);
  return [
    place.countryCode,
    normalizePlaceIdentityText(place.name),
    Number.isFinite(lat) ? lat.toFixed(4) : "",
    Number.isFinite(lon) ? lon.toFixed(4) : "",
  ].join(":");
}

function normalizePlaceIdentityText(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, "");
}

function searchFixturePlaces(query) {
  const normalizedQuery = getPlaceSearchQueryAlias(query).trim().toLowerCase().replace(/\s+/g, " ");
  if (!normalizedQuery) return placeSearchFixtures.slice(0, 3);
  return placeSearchFixtures.filter((place) => {
    const haystack = `${place.name} ${place.address} ${place.category} ${place.countryCode} ${getPlaceSearchQueryAlias(place.name)}`
      .toLowerCase()
      .replace(/\s+/g, " ");
    return haystack.includes(normalizedQuery) || normalizedQuery.split(/\s+/).every((token) => haystack.includes(token));
  });
}

function localizePlaceSearchResults(places, language) {
  return places.map((place) => localizePlaceSearchResult(place, language));
}

function localizePlaceSearchResult(place, language = "en") {
  const key = getKnownStationKey(place);
  if (!key) return place;
  const label = localizedStationLabels[key][language] ?? localizedStationLabels[key].en;
  return {
    ...place,
    name: label.name,
    address: place.provider === "fixture" ? label.address : place.address,
  };
}

function getKnownStationKey(place) {
  if (Object.prototype.hasOwnProperty.call(localizedStationLabels, place.id)) return place.id;
  if (place.countryCode !== "JP") return null;
  const text = String(place.name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const compact = text.replace(/\s+/g, "");
  const stationLike = /station|stn|역|駅|nankai/.test(text);
  if ((compact === "tokyostation" || compact === "도쿄역" || compact === "東京駅") && stationLike) return "jp-tokyo-station";
  if ((compact === "shinsaibashi" || compact === "신사이바시" || compact === "心斎橋") && stationLike) return "jp-shinsaibashi-station";
  if ((compact === "nambastation" || compact === "nankainamba" || compact === "난바역" || compact === "난카이난바" || compact === "難波駅" || compact === "なんば駅") && stationLike) return "jp-namba-station";
  return null;
}

const localizedStationLabels = {
  "jp-tokyo-station": {
    ko: { name: "도쿄역", address: "일본 도쿄도 지요다구 마루노우치" },
    en: { name: "Tokyo Station", address: "Tokyo Station, Marunouchi, Tokyo" },
    ja: { name: "東京駅", address: "東京都千代田区丸の内" },
  },
  "jp-shinsaibashi-station": {
    ko: { name: "신사이바시역", address: "일본 오사카부 오사카시 주오구 신사이바시스지" },
    en: { name: "Shinsaibashi Station", address: "Shinsaibashi Station, Chuo Ward, Osaka" },
    ja: { name: "心斎橋駅", address: "大阪府大阪市中央区心斎橋筋" },
  },
  "jp-namba-station": {
    ko: { name: "난바역", address: "일본 오사카부 오사카시 주오구 난바" },
    en: { name: "Namba Station", address: "Namba Station, Chuo Ward, Osaka" },
    ja: { name: "なんば駅", address: "大阪府大阪市中央区難波" },
  },
};

function inferPlaceCategory(value) {
  const text = value.toLowerCase();
  if (text.includes("beach") || text.includes("해변") || text.includes("바다")) return "beach";
  if (text.includes("stadium") || text.includes("야구") || text.includes("sports") || text.includes("스포츠")) return "sports";
  if (text.includes("mountain") || /(?:^|[>\s])(?:산|등산)(?:$|[>\s])/.test(text)) return "mountain";
  if (text.includes("airport") || text.includes("공항")) return "airport";
  if (text.includes("hotel") || text.includes("호텔")) return "hotel";
  if (text.includes("school") || text.includes("학교")) return "school";
  return "custom";
}

function readCoordinate(params, key) {
  const value = getRequiredParam(params, key);
  const coordinateParts = value.split(",").map(part => part.trim());
  if (coordinateParts.length !== 2) throw new Error(`${key} coordinate is invalid`);
  const [latitudeText, longitudeText] = coordinateParts;
  const coordinate = {
    latitude: Number(latitudeText),
    longitude: Number(longitudeText),
  };
  if (!latitudeText || !longitudeText || !Number.isFinite(coordinate.latitude) || !Number.isFinite(coordinate.longitude) || Math.abs(coordinate.latitude) > 90 || Math.abs(coordinate.longitude) > 180) {
    throw new Error(`${key} coordinate is invalid`);
  }
  return coordinate;
}

function readOptionalSearchOrigin(params) {
  const latitudeText = params.get("latitude");
  const longitudeText = params.get("longitude");
  if (latitudeText === null || longitudeText === null) return null;
  const coordinate = { latitude: Number(latitudeText), longitude: Number(longitudeText) };
  if (
    !Number.isFinite(coordinate.latitude) ||
    !Number.isFinite(coordinate.longitude) ||
    Math.abs(coordinate.latitude) > 90 ||
    Math.abs(coordinate.longitude) > 180
  ) {
    throw new Error("place search origin coordinate is invalid");
  }
  return coordinate;
}

function sortPlacesByDistance(places, origin) {
  if (!origin) return places;
  return places
    .map((place, index) => ({ place, index, distanceMeters: getDistanceMeters(origin, place.coordinate) }))
    .sort((a, b) => a.distanceMeters - b.distanceMeters || a.index - b.index)
    .map((item) => item.place);
}

function formatCoordinateKey(coordinate) {
  return `${coordinate.latitude.toFixed(5)},${coordinate.longitude.toFixed(5)}`;
}

function getDistanceMeters(origin, destination) {
  const radiusMeters = 6371000;
  const fromLat = toRadians(origin.latitude);
  const toLat = toRadians(destination.latitude);
  const deltaLat = toRadians(destination.latitude - origin.latitude);
  const deltaLon = toRadians(destination.longitude - origin.longitude);
  const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(fromLat) * Math.cos(toLat) * Math.sin(deltaLon / 2) ** 2;
  return radiusMeters * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function toRadians(value) {
  return (value * Math.PI) / 180;
}

async function fetchJson(url, readEnvValue, headers = {}) {
  const timeoutMs = readNumberEnv(readEnvValue, "WEATHER_TIMEOUT_MS", DEFAULT_TIMEOUT_MS);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { headers, signal: controller.signal });
    const bodyText = await response.text();
    if (!response.ok) throw new Error(`upstream request failed: ${response.status} ${bodyText.slice(0, 240)}`);
    return JSON.parse(bodyText);
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchCachedJson(cache, key, ttlMs, fetcher, canCache = () => true, sharePending = true) {
  const now = Date.now();
  const cached = cache.get(key);
  if (cached && now - cached.cachedAt <= ttlMs) return cached.payload;
  const pending = sharePending && pendingCacheFetches.get(key);
  if (pending) return pending;
  const request = (async () => {
    try {
      const payload = await fetcher();
      if (canCache(payload)) {
        cache.set(key, { payload, cachedAt: Date.now() });
        enforceCacheLimit(cache);
      }
      return payload;
    } catch (error) {
      // 만료된 캐시라도 프로바이더 대체 응답(픽스처)보다는 실제 데이터가 낫다.
      if (cached) return cached.payload;
      if (error instanceof UncachedFallbackError) return error.payload;
      throw error;
    } finally {
      pendingCacheFetches.delete(key);
    }
  })();
  if (sharePending) pendingCacheFetches.set(key, request);
  return request;
}

function enforceCacheLimit(cache) {
  // Map은 삽입 순서를 유지하므로 앞에서부터 지우면 가장 오래된 항목이 제거된다.
  while (cache.size > CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

function getUrlCacheKey(prefix, url, omitParams = []) {
  const normalized = new URL(url.toString());
  for (const param of omitParams) normalized.searchParams.delete(param);
  normalized.searchParams.sort();
  return `${prefix}:${normalized.pathname}?${normalized.searchParams.toString()}`;
}

async function createWeatherKitDeveloperToken(readEnvValue) {
  const teamId = getRequiredEnv(readEnvValue, "WEATHERKIT_TEAM_ID");
  const serviceId = getRequiredEnv(readEnvValue, "WEATHERKIT_SERVICE_ID");
  const keyId = getRequiredEnv(readEnvValue, "WEATHERKIT_KEY_ID");
  const privateKey = getRequiredEnv(readEnvValue, "WEATHERKIT_PRIVATE_KEY");
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + readNumberEnv(readEnvValue, "WEATHERKIT_TOKEN_TTL_SECONDS", 1800);
  const header = {
    alg: "ES256",
    kid: keyId,
    id: `${teamId}.${serviceId}`,
  };
  const claims = {
    iss: teamId,
    iat: now,
    exp: expiresAt,
    sub: serviceId,
  };
  const signingInput = `${base64UrlJson(header)}.${base64UrlJson(claims)}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(privateKey),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${base64UrlBytes(ecdsaSignatureToJose(signature, 64))}`;
}

function getRequiredEnv(readEnvValue, key) {
  const value = readEnvValue(key);
  if (!value) throw new Error(`${key} is not configured`);
  return value;
}

function base64UrlJson(value) {
  return base64UrlBytes(new TextEncoder().encode(JSON.stringify(value)));
}

function base64UrlBytes(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (let index = 0; index < view.length; index += 0x8000) {
    binary += String.fromCharCode(...view.subarray(index, index + 0x8000));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function pemToArrayBuffer(pem) {
  const normalized = pem.replace(/\\n/g, "\n");
  const base64 = normalized
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

function ecdsaSignatureToJose(signature, size) {
  const bytes = new Uint8Array(signature);
  if (bytes.length === size) return bytes;
  if (bytes[0] !== 0x30) throw new Error("WeatherKit token signature is invalid");
  const { integer: r, offset } = readDerInteger(bytes, 2);
  const { integer: s } = readDerInteger(bytes, offset);
  return concatFixedIntegers(r, s, size / 2);
}

function readDerInteger(bytes, offset) {
  if (bytes[offset] !== 0x02) throw new Error("WeatherKit token signature is invalid");
  const length = bytes[offset + 1];
  const start = offset + 2;
  return {
    integer: bytes.slice(start, start + length),
    offset: start + length,
  };
}

function concatFixedIntegers(left, right, size) {
  const output = new Uint8Array(size * 2);
  output.set(trimDerInteger(left, size), 0);
  output.set(trimDerInteger(right, size), size);
  return output;
}

function trimDerInteger(integer, size) {
  let value = integer;
  while (value.length > size && value[0] === 0) value = value.slice(1);
  if (value.length > size) throw new Error("WeatherKit token signature is invalid");
  const output = new Uint8Array(size);
  output.set(value, size - value.length);
  return output;
}

function trimTrailingSlash(value) {
  return String(value).replace(/\/+$/, "");
}

function getRequiredParam(params, key) {
  const value = params.get(key);
  if (!value) throw new Error(`${key} is required`);
  return value;
}

function normalizeKmaServiceKey(serviceKey) {
  try {
    return serviceKey.includes("%") ? decodeURIComponent(serviceKey) : serviceKey;
  } catch {
    return serviceKey;
  }
}

function readNumberEnv(readEnvValue, key, fallback) {
  return Number(readEnvValue(key)) || fallback;
}
