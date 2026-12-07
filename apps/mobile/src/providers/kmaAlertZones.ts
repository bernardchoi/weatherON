import { mountainousUnits, municipalities, subdivisions } from "./kmaAlertZoneDirectory";

export const administrativeSuffix = /(?:특별자치도|특별자치시|통합특별시|특별시|광역시|자치도|[도시군구])$/u;
const provinceAliases: Readonly<Record<string, string>> = {
  충북: "충청북", 충남: "충청남", 전라북: "전북",
  전남: "전라남", 경북: "경상북", 경남: "경상남",
  // Short form in KMA bulletins; administrative addresses use the longer name.
  전남광주통합시: "전남광주",
};
export const provinces = new Set(["경기", "강원", "충청북", "충청남", "전북", "전라남", "경상북", "경상남", "제주"]);
const metros = ["서울", "부산", "울산", "대구", "대전", "광주", "인천", "세종", "전남광주"];
const upperAreas = new Set([...provinces, ...metros]);
const townsByCity = new Map<string, string[]>();
for (const [upper, list] of Object.entries(municipalities)) {
  for (const city of list.split(" ")) townsByCity.set(city, [...townsByCity.get(city) ?? [], upper]);
}
// "제주시" is the municipality; "제주" and "제주도" are the province.

export function canonicalRegion(value: string): string {
  const trimmed = value.trim();
  if (Object.hasOwn(provinceAliases, trimmed)) return provinceAliases[trimmed];
  if (upperAreas.has(trimmed) || (trimmed !== "제주시" && townsByCity.has(trimmed))) return trimmed;
  const stripped = trimmed.replace(administrativeSuffix, "");
  const name = trimmed === stripped + "도" && !provinces.has(stripped) && !Object.hasOwn(provinceAliases, stripped)
    ? trimmed : stripped;
  return Object.hasOwn(provinceAliases, name) ? provinceAliases[name] : name;
}

export function canonicalKmaAddressToken(token: string): string {
  // Distinguish these municipalities from the homonymous metropolitan/province names.
  return token === "제주시" ? "제주시" : canonicalRegion(token);
}
function words(value: string): string[] { return value.split(" "); }
const dong = /^[가-힣]+(?:\d+(?:[·ㆍ.]\d+)*)?(?:동|가)$/u;
const unit = /^[가-힣]+(?:\d+(?:[·ㆍ.]\d+)*)?[가-힣]*[시군구읍면동리]$/u;
const addressUnit = (value: string) => unit.test(value) || dong.test(value);

// Only a leading administrative path, never a road, building number or a trailing POI.
export function readKmaAdministrativeArea(value: string): string | undefined {
  const input = value.trim().replace(/^대한민국(?:[ ,]+|$)/u, "");
  const result: string[] = [];
  for (const token of input.split(/[\s,]+/u)) {
    const upper = upperAreas.has(canonicalRegion(token)) && !/[시군구]$/u.test(token.replace(/(?:특별자치시|통합특별시|특별시|광역시)$/u, ""));
    if ((!result.length && !upper && !/^[가-힣]+[시군]$/u.test(token)) || (!addressUnit(token) && !upper && !(result.at(-1) === "서도면" && token === "우도"))) break;
    if (result.at(-1) !== token) result.push(token);
  }
  return result.length ? result.join(" ") : undefined;
}

export type KmaAreaScope = "in" | "out" | "unknown";
const invert = (value: KmaAreaScope): KmaAreaScope => value === "unknown" ? value : value === "in" ? "out" : "in";
type Area = { upper?: string; city?: string; units: string[] };
type Rule = { city: string; upper?: string; match: (units: string[]) => KmaAreaScope };
function readArea(address: string[]): Area {
  const [head, first, ...tail] = address;
  const upper = canonicalRegion(head ?? "");
  if (head && upperAreas.has(upper) && head !== "제주시" && head !== "광주시") {
    if (upper === "전남광주") {
      if (first === "광주" || first === "광주광역시") return { upper, city: "광주", units: tail };
      if (first && /구$/u.test(first)) return { upper, city: "광주", units: [first, ...tail] };
    }
    if (provinces.has(upper) || upper === "전남광주" ||
        (upper === "대구" && first && ["군위", "달성"].includes(canonicalRegion(first))) ||
        (upper === "인천" && first && ["강화", "옹진"].includes(canonicalRegion(first)))) {
      return { upper, city: first && /[시군]$/u.test(first) ? canonicalKmaAddressToken(first) : undefined, units: tail };
    }
    return { upper, city: upper, units: first ? [first, ...tail] : [] };
  }
  return { city: head && /[시군]$/u.test(head) ? canonicalKmaAddressToken(head) : undefined, units: first ? [first, ...tail] : [] };
}
function upperMatches(expected: string, actual: string, city?: string): boolean {
  if (expected === actual) return true;
  if (actual === "전남광주") return expected === (city === "광주" ? "광주" : "전라남");
  return expected === "전남광주" && (actual === "전라남" || actual === "광주");
}
function cityScope(area: Area, city: string, upper?: string): KmaAreaScope {
  if (upper && area.upper && !upperMatches(upper, area.upper, area.city)) return "out";
  if (area.city !== city) return area.city ? "out" : "unknown";
  if (!upper || area.upper) return "in";
  if (townsByCity.get(city)?.length !== 1) return "unknown";
  return "in";
}

const rules = new Map<string, Rule[]>();
function add(label: string, city: string, match: Rule["match"], upper?: string) {
  const parent = upper ?? townsByCity.get(city)?.[0] ?? city;
  rules.set(label, [...rules.get(label) ?? [], { city, upper: parent, match }]);
}
function anyMember(value: string | undefined, list: string[]): boolean {
  return Boolean(value && (list.includes(value) || (list.includes("@동") && dong.test(value))));
}
function member(value: string | undefined, included: string[], known?: string[]): KmaAreaScope {
  if (anyMember(value, included)) return "in";
  return value && addressUnit(value) && (!known || anyMember(value, known)) ? "out" : "unknown";
}

for (const [city, groups] of Object.entries(subdivisions)) {
  if (city === "대구") continue; // Whole core has separately administered counties.
  const all = Object.values(groups).flatMap(words);
  for (const [label, members] of Object.entries(groups)) {
    add(label, city, ([first]) => member(first, words(members), all), city === "광주" ? "광주" : undefined);
  }
}
for (const [city, mountain] of Object.entries(mountainousUnits)) {
  const zone = ([first]: string[]) => member(first, words(mountain));
  const upper = city === "고성" ? "강원" : undefined;
  add(city + "산지", city, zone, upper);
  add(city + "평지", city, units => invert(zone(units)), upper);
}

const yonginEast = words("포곡읍 모현읍 양지면 @동");
const yonginSouth = words("이동읍 남사읍 원삼면 백암면");
for (const [label, part] of [["용인동북부", yonginEast], ["용인남부", yonginSouth]] as const) {
  add(label, "용인", ([first, second]) => {
    if (first === "기흥구" || first === "수지구") return "out";
    if (first === "처인구") return member(second, part, [...yonginEast, ...yonginSouth]);
    // If the district is omitted, an explicit 읍·면 suffices, but not a generic 동.
    return dong.test(first ?? "") ? "unknown" : member(first, part, [...yonginEast, ...yonginSouth]);
  });
}
add("용인서북부", "용인", ([district]) => member(district, ["기흥구", "수지구"], ["기흥구", "수지구", "처인구", ...yonginEast.filter(x => x !== "@동"), ...yonginSouth]));
const cheongjuEast = words("낭성면 미원면 가덕면 남일면 문의면");
for (const [label, west] of [["청주동부", false], ["청주서부", true]] as const) {
  add(label, "청주", ([district, town]) => {
    if (["청원구", "흥덕구", "서원구"].includes(district)) return west ? "in" : "out";
    if (cheongjuEast.includes(district)) return west ? "out" : "in";
    if (district !== "상당구") return "unknown";
    const east = member(town, cheongjuEast, [...cheongjuEast, "@동"]);
    return west ? invert(east) : east;
  });
}
const coreDaegu = words(subdivisions.대구.대구중부);
add("대구중부", "대구", ([district]) => member(district, coreDaegu, coreDaegu));

const incheonNorth = words("서구 서해구 검단구 부평구 계양구");
const incheonSouth = words("제물포구 동구 미추홀구 연수구 남동구");
// Former Jung-gu: include both administrative and legal island dong names.
const yeongjong = words("영종동 영종1동 영종2동 운서동 운서1동 운서2동 용유동 중산동 운남동 운북동 을왕동 남북동 덕교동 무의동");
const formerJungMainland = words("신포동 연안동 신흥동 신흥동1가 신흥동2가 신흥동3가 도원동 율목동 동인천동 개항동 중앙동1가 중앙동2가 중앙동3가 중앙동4가 관동1가 관동2가 관동3가 항동1가 항동2가 항동3가 항동4가 항동5가 항동6가 항동7가 해안동1가 해안동2가 해안동3가 해안동4가 송학동1가 송학동2가 송학동3가 사동 신생동 답동 북성동1가 북성동2가 북성동3가 선린동 송월동1가 송월동2가 송월동3가 인현동 전동 내동 경동 용동 유동 선화동");
for (const label of ["인천영종", "인천북부", "인천남부"]) {
  add(label, "인천", ([district, town]) => {
    let matched: string | undefined;
    if (incheonNorth.includes(district)) matched = "인천북부";
    if (incheonSouth.includes(district)) matched = "인천남부";
    if (district === "영종구") matched = "인천영종";
    if (district === "중구") {
      if (label === "인천북부") return "out";
      if (yeongjong.includes(town)) matched = "인천영종";
      if (formerJungMainland.includes(town)) matched = "인천남부";
    }
    return matched ? matched === label ? "in" : "out" : "unknown";
  });
}

function townAndVillage(town: string, villages: string, [actualTown, village]: string[], allTowns?: string[]): KmaAreaScope {
  const scope = member(actualTown, [town], allTowns);
  return scope !== "in" ? scope : village?.endsWith("리") ? member(village, words(villages)) : "unknown";
}
const wandoTowns = words("완도읍 금일읍 노화읍 군외면 신지면 고금면 약산면 청산면 소안면 금당면 보길면 생일면");
add("완도여서도", "완도", units => townAndVillage("청산면", "여서리", units, wandoTowns));
add("보령도서", "보령", units => townAndVillage("오천면", "외연도리 녹도리 삽시도리 원산도리 효자도리", units));
add("군산어청도", "군산", units => townAndVillage("옥도면", "어청도리", units));
add("군산옥도면", "군산", ([town]) => member(town, ["옥도면"]));
add("군산옥도면(어청도제외)", "군산", units => units[0] === "옥도면" ? invert(townAndVillage("옥도면", "어청도리", units)) : units[0] ? "out" : "unknown");
add("부안위도면", "부안", ([town]) => member(town, ["위도면"]));
add("영광낙월면", "영광", ([town]) => member(town, ["낙월면"]));
add("흑산도.홍도", "신안", ([town]) => member(town, ["흑산면"]));
add("거문도.초도", "여수", ([town]) => member(town, ["삼산면"]));
add("울릉도.독도", "울릉", () => "in");
add("홍도", "신안", units => townAndVillage("흑산면", "홍도리", units));
add("초도", "여수", units => townAndVillage("삼산면", "초도리", units));
add("추자도", "제주시", ([town]) => member(town, ["추자면"]));

const ganghwaUdo: Rule["match"] = ([town, island]) => town === "서도면"
  ? island === "우도" ? "in" : ["볼음도리", "주문도리", "아차도리", "말도리"].includes(island) ? "out" : "unknown"
  : member(town, ["서도면"]);
const yeonpyeong: Rule["match"] = ([town]) => member(town, ["연평면"]);
const baengnyeong: Rule["match"] = ([town]) => member(town, ["백령면", "대청면"]);
const westSeaIslands: Rule["match"] = ([town]) => member(town, ["백령면", "대청면", "연평면"]);
add("연평도.우도", "옹진", yeonpyeong);
add("연평도.우도", "강화", ganghwaUdo);
add("백령도.대청도", "옹진", baengnyeong);
add("서해5도", "옹진", westSeaIslands);
add("서해5도", "강화", ganghwaUdo);
add("강화", "강화", units => invert(ganghwaUdo(units)));
add("옹진", "옹진", units => invert(westSeaIslands(units)));
add("신안", "신안", ([town]) => invert(member(town, ["흑산면"])));

const guryePlain = words("구례읍 문척면 간전면 용방면");
add("구례산간", "구례", ([town]) => guryePlain.includes(town) ? "out" : "unknown");
add("구례평지", "구례", ([town]) => guryePlain.includes(town) ? "in" : "unknown");

// These boundaries depend on elevation, which is not reliable/available for
// both device and searched/saved locations. Exclude proven nonmembers; never
// turn an unresolved elevation into an active alert or a confirmed clear.
const islandTowns = words("추자면 우도면");
const jejuWest = words("한림읍 한경면");
const jejuEast = words("구좌읍 우도면");
const seogwipoWest = ["대정읍"], seogwipoEast = words("성산읍 표선면");
const jejuNorth = words("애월읍 조천읍 @동");
const seogwipoSouth = words("남원읍 안덕면 @동");
function coastal(wanted: string[], opposite: string[]): Rule["match"] {
  return ([town]) => {
    if (town === "우도면" && wanted.includes(town)) return "in";
    if (anyMember(town, opposite) || town === "추자면") return "out";
    return "unknown";
  };
}
add("제주도산지", "제주시", ([town]) => islandTowns.includes(town) ? "out" : "unknown");
add("제주도산지", "서귀포", () => "unknown");
add("제주시(산지제외)", "제주시", ([town]) => islandTowns.includes(town) ? "in" : "unknown");
add("서귀포시(산지제외)", "서귀포", () => "unknown");
add("제주시중산간", "제주시", ([town]) => islandTowns.includes(town) ? "out" : "unknown");
add("서귀포시중산간", "서귀포", () => "unknown");
add("제주시서부", "제주시", coastal(jejuWest, [...jejuEast, ...jejuNorth]));
add("제주시동부", "제주시", coastal(jejuEast, [...jejuWest, ...jejuNorth]));
add("제주시북부", "제주시", coastal(jejuNorth, [...jejuWest, ...jejuEast]));
add("서귀포시서부", "서귀포", coastal(seogwipoWest, [...seogwipoEast, ...seogwipoSouth]));
add("서귀포시동부", "서귀포", coastal(seogwipoEast, [...seogwipoWest, ...seogwipoSouth]));
add("서귀포시남부", "서귀포", coastal(seogwipoSouth, [...seogwipoWest, ...seogwipoEast]));

function labelKey(raw: string): string {
  const compact = raw.replace(/\s+/gu, "").replace(/[·ㆍ]/gu, ".");
  if (rules.has(compact)) return compact;
  const converted = compact.replace(/([시군])(?=평지$|산지$|산간$)/u, "");
  if (rules.has(converted)) return converted;
  switch (compact) {
    // Detailed status uses these exact expanded names. Do not strip an
    // arbitrary city/county suffix from every directional warning label.
    case "하동군남부": return "하동남부";
    case "거창군북부": return "거창북부";
    // The official grouped island names are sometimes printed without a dot.
    case "울릉도독도": return "울릉도.독도";
    case "흑산도홍도": return "흑산도.홍도";
    case "강화군": return "강화";
    case "옹진군": return "옹진";
    case "신안군": return "신안";
    case "제주도북부중산간": return "제주시중산간";
    case "제주도북부": case "제주도서부": case "제주도동부": case "제주도중산간":
      return compact.replace("제주도", "제주시");
    case "제주도남부": return "서귀포시남부";
    case "제주도남부중산간": return "서귀포시중산간";
    case "제주도남동부": return "서귀포시동부";
    default: return compact;
  }
}
export function matchKmaNamedZone(label: string, address: string[], outer?: string): KmaAreaScope | undefined {
  const key = labelKey(label);
  const ambiguous = outer && /^(?:동남권|동북권|서남권|서북권|동부|중부|서부)$/u.test(key) && ["서울", "부산", "광주", "울산", "대구"].includes(outer);
  const found = rules.get(ambiguous ? outer + key : key);
  if (!found) return undefined;
  const area = readArea(address);
  let unknown = false;
  for (const { city, upper, match } of found) {
    if (outer && outer !== city && outer !== upper && (!upper || !upperMatches(outer, upper, city))) continue;
    const scope = cityScope(area, city, upper);
    const result = scope === "in" ? match(area.units) : scope;
    if (result === "in") return result;
    if (result === "unknown") unknown = true;
  }
  return unknown ? "unknown" : "out";
}

export function matchKmaWholeArea(label: string, address: string[], outer?: string, grouped = false): KmaAreaScope {
  const area = readArea(address);
  const key = canonicalKmaAddressToken(label);
  if (key === "전국") return outer ? "out" : "in";
  if (!address.length && (upperAreas.has(key) || townsByCity.has(key))) return "unknown";
  if ((key === "광주" && outer === "경기") || (label === "광주시" && !outer)) return cityScope(area, "광주", "경기");
  if (key === "광주") {
    if (label === "광주시") return "out";
    if (outer && !["광주", "전남광주"].includes(outer)) return "out";
    return (area.upper === "광주" || area.upper === "전남광주") && area.city === "광주"
      && anyMember(area.units[0], words("동구 서구 남구 북구 광산구")) ? "in" : "out";
  }
  if (key === "인천" && !outer) {
    if (area.upper !== "인천") return "out";
    return grouped || !["강화", "옹진"].includes(area.city ?? "") ? "in" : "out";
  }
  if (upperAreas.has(key)) {
    if (outer && outer !== key) return "out";
    return area.upper ? upperMatches(key, area.upper, area.city) ? "in" : "out" : "out";
  }
  if (outer && area.upper && !upperMatches(outer, area.upper, area.city) &&
      (upperAreas.has(outer) || outer === "제주시")) return "out";
  if (outer === area.city && area.units[0] === label && /구$/u.test(label)) return "in";
  const parents = townsByCity.get(key);
  if (!parents) return "out";
  const compatible = outer ? parents.filter(p => outer === key || upperMatches(outer, p, key)) : parents;
  if (!compatible.length) return "out";
  if (!area.upper && parents.length > 1) return "out";
  return compatible.some(upper => cityScope(area, key, upper) === "in") ? "in" : "out";
}

const exclusions: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  완도: { 여서도: "완도여서도", 완도여서도: "완도여서도", 완도군여서도: "완도여서도", 청산면여서리: "완도여서도" },
  영광: { 낙월면: "영광낙월면", 영광군낙월면: "영광낙월면" },
  신안: { 흑산면: "흑산도.홍도", 흑산도홍도: "흑산도.홍도" },
  보령: { 도서: "보령도서", 보령도서: "보령도서" },
  부안: { 위도면: "부안위도면", 부안군위도면: "부안위도면" },
  군산: { 옥도면: "군산옥도면", 군산시옥도면: "군산옥도면" },
  옹진: { 서해5도: "서해5도" },
  제주: { 서귀포시남부: "서귀포시남부" },
};
export function matchKmaExcludedZone(outer: string, excluded: string, address: string[]): KmaAreaScope {
  const key = excluded.replace(/\s+/gu, "");
  const coverage = matchKmaWholeArea(outer, address);
  if (coverage !== "in") return coverage;
  const named = exclusions[outer]?.[key] ?? key;
  const label = /^(?:동남권|동북권|서남권|서북권|동부|중부|서부)$/u.test(named) ? outer + named : named;
  // A named rule must actually partition the entire outer's municipality.
  // For example, "경기(파주남부 제외)" is not a documented complement.
  if (!exclusions[outer]?.[key] && !rules.get(labelKey(label))?.some(rule => rule.city === outer)) return "out";
  return invert(matchKmaNamedZone(label, address, outer) ?? "unknown");
}
