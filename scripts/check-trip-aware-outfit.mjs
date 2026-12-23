import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSync } from "esbuild";
function bundle(path) {
  const module = { exports: {} };
  new Function("module", "exports", buildSync({ entryPoints: [path], bundle: true, platform: "node", format: "cjs", write: false }).outputFiles[0].text)(module, module.exports);
  return module.exports;
}
const { resolveOutfitOrigin, resolveOutfitJourney, makeOutfitReference, referenceForOutfitJourney } = bundle("apps/mobile/src/utils/tripOutfit.ts");
const { recommendOutfit, defaultPreferenceProfile } = bundle("packages/shared/src/index.ts");
const { buildTodayOutfit } = bundle("apps/mobile/src/utils/todayOutfit.ts");
const now = Date.parse("2026-12-23T14:00:00+09:00"), timezone = "Asia/Seoul";
const coords = { home: {latitude:37.65, longitude:126.89}, work: {latitude:37.53, longitude:126.96}, hotel:{latitude:37.51,longitude:127.02}, school:{latitude:37.60,longitude:126.96}, unknown:{latitude:37.54,longitude:126.98} };
const place = (id, category, coordinate, label = null) => ({ place: { id, name: id, category, coordinate, timezone, countryCode:"KR" }, label, careEnabled:true });
const home = place("home", "residential", coords.home, "home"), work = place("work", "work", coords.work, "work"), hotel = place("hotel","hotel",coords.hotel), school = place("school","school",coords.school);
const airport = place("airport","airport",{latitude:37.46,longitude:126.44}), mountain = place("mountain","mountain",{latitude:37.7,longitude:127.0});
const dining = place("restaurant","dining",{latitude:37.56,longitude:126.95}), sports = place("sports","sports",{latitude:37.54,longitude:127.07});
const otherResidence = place("guest-home","residential",{latitude:37.57,longitude:126.99});
const medical = place("medical","medical",{latitude:37.56,longitude:126.94}), religious=place("religious","religious",{latitude:37.55,longitude:126.91});
const saved=[home,work,hotel,school,airport,mountain,dining,sports,otherResidence,medical,religious];
const device = (coordinate, patch={}) => ({status:"granted",location:{coordinate,timezone},positionEvidence:{accuracyMeters:15,observedAtMs:now},...patch});
const origin = (id, mode="auto", patch={}) => resolveOutfitOrigin(mode,device(coords[id],patch),saved,now);
assert.equal(origin("home").kind,"home");
assert.equal(origin("work").kind,"work");
assert.equal(origin("hotel").kind,"hotel");
assert.equal(origin("unknown").kind,"away");
assert.equal(origin("home","manual"),undefined);
assert.equal(origin("home","auto",{status:"denied"}),undefined);
assert.equal(origin("home","auto",{positionEvidence:undefined}),undefined);
assert.equal(origin("home","auto",{positionEvidence:{accuracyMeters:3000,observedAtMs:now}}),undefined);
assert.equal(origin("home","auto",{positionEvidence:{accuracyMeters:15,observedAtMs:now-16*60_000}}),undefined);
const overlaps=resolveOutfitOrigin("auto",device(coords.home),[home,place("second","work",coords.home,"work")],now);
assert.equal(overlaps.kind,"unknown","coincident saved places are ambiguous");
const later="2026-12-23T18:00:00+09:00";
const common={explicitWeatherChoice:false,targetAt:later,departureAt:"2026-12-23T17:00:00+09:00",arrivalAt:later,now,scenario:"outing"};
const journey = (from,destination,patch={}) => resolveOutfitJourney({...common,origin:from,destination,...patch});
for (const [destination,purpose] of [[work,"commute"],[school,"school"],[airport,"travel"],[mountain,"outdoor"],[dining,"daily"],[otherResidence,"daily"]]) {
  const result=journey(origin("home"),destination);
  assert.equal(result.stage,"prepare",destination.place.id);assert.equal(result.purpose,purpose,destination.place.id);
}
const returning=journey(origin("work"),home);
assert.equal(returning.stage,"return-home");assert.equal(returning.purpose,undefined);assert.equal(returning.canChoosePurpose,false);
assert.equal(journey(origin("unknown"),home).stage,"return-home","explicit home label plus verified distance, not inferred residence");
assert.equal(journey(origin("home"),home).stage,"arrived");
assert.equal(journey(origin("work"),work).stage,"arrived");
assert.equal(journey(origin("work"),dining).stage,"away");
assert.equal(journey(origin("work"),dining).purpose,undefined,"do not re-dress a person already out");
assert.equal(journey(origin("hotel"),airport,{scenario:"travel"}).purpose,"travel");
assert.equal(journey(origin("unknown"),hotel,{scenario:"travel",previouslyVisitedHotelId:"hotel"}).stage,"return-lodging");
assert.equal(journey(origin("unknown"),hotel,{scenario:"travel"}).stage,"away","do not assume a hotel is their accommodation");
for (const venue of [sports,medical,religious]) {
  const ambiguous=journey(origin("home"),venue);assert.equal(ambiguous.autoPurpose,undefined);assert.equal(ambiguous.canChoosePurpose,true);
}
const sport=journey(origin("home"),sports);
assert.equal(journey(origin("home"),sports,{choice:{key:sport.key,purpose:"outdoor"}}).purpose,"outdoor");
assert.equal(journey(origin("home"),sports,{choice:{key:sport.key,purpose:"daily"}}).purpose,"daily");
assert.equal(journey(origin("home"),dining,{choice:{key:sport.key,purpose:"outdoor"}}).purpose,"daily","do not leak a purpose across places");
assert.equal(journey(origin("work"),home,{choice:{key:returning.key,purpose:"daily"}}).purpose,undefined,"no automatic homewear or forced override on return");
assert.equal(journey(undefined,work).stage,"unknown");
assert.equal(journey(undefined,work).purpose,undefined,"manual or uncertain location cannot trigger automatic purpose");
const userChoice=journey(undefined,work);
assert.equal(journey(undefined,work,{choice:{key:userChoice.key,purpose:"formal"}}).purpose,"formal");
assert.equal(journey(origin("home"),work,{targetAt:"2026-12-24T09:00:00+09:00",departureAt:undefined,arrivalAt:undefined}),undefined,"future plan not applied");
assert.equal(journey(origin("home"),work,{targetAt:"2026-12-23T08:00:00+09:00",departureAt:"2026-12-23T07:00:00+09:00",arrivalAt:"2026-12-23T08:00:00+09:00"}),undefined,"expired plan");
assert.equal(journey(origin("home"),undefined),undefined);
assert.equal(journey(origin("home"),work,{targetAt:undefined,departureAt:undefined,arrivalAt:undefined}),undefined);
assert.equal(journey(origin("home"),work,{explicitWeatherChoice:true,targetAt:undefined,departureAt:undefined,arrivalAt:undefined}).stage,"unknown","destination weather alone is not a departure");
assert.equal(journey(origin("work"),home,{explicitTripChoice:true,targetAt:undefined,departureAt:undefined,arrivalAt:undefined}).stage,"return-home","recent direct Home pick can guide return without inventing time");
assert.equal(journey(origin("work"),home,{explicitTripChoice:true,targetAt:"2026-12-24T09:00:00+09:00",departureAt:undefined,arrivalAt:undefined}).stage,"unknown","future direct pick must not change current outfit");
assert.equal(journey(origin("work"),dining,{explicitTripChoice:true,targetAt:undefined,departureAt:undefined,arrivalAt:undefined}).purpose,undefined,"do not infer other visit purpose from choice alone");

assert.equal(journey(origin("home"),work,{departureAt:"2026-12-23T13:00:00+09:00"}).stage,"prepare","actual near-home position wins over scheduled departure that slipped");
const midnight=Date.parse("2026-12-23T23:30:00+09:00");
assert.equal(journey(origin("home"),work,{now:midnight,targetAt:"2026-12-24T04:00:00+09:00",departureAt:"2026-12-24T03:00:00+09:00",arrivalAt:"2026-12-24T04:00:00+09:00"}),undefined);
assert.equal(journey(origin("home"),airport,{now:midnight,targetAt:"2026-12-24T01:00:00+09:00",departureAt:"2026-12-23T23:45:00+09:00",arrivalAt:"2026-12-24T01:00:00+09:00"}).purpose,"travel");
console.log("PASS trip stage: verified home/work/hotel, arrival, commuting/return/away, ambiguous choice, multiple places, denied/manual/coarse/stale and midnight.");

const item=(id,category,purposes,weatherTags=["dry"],seasons=["spring","summer","fall","winter"],owned=true,more={})=>({id,name:id,source:"preset",category,purposes,weatherTags,seasons,owned,imageUrl:"",...more});
const wardrobe=[
 item("daily-top","top",["daily"]), item("work-top","top",["commute"]), item("travel-top","top",["travel"]), item("formal-top","top",["formal"]), item("outdoor-top","top",["outdoor"]),
 item("daily-bottom","bottom",["daily"]), item("work-bottom","bottom",["commute"]), item("travel-bottom","bottom",["travel"]),
 item("dry-shoes","shoes",["daily","commute"]), item("wet-shoes","shoes",["outdoor"],["rain"],undefined,false),
 item("outer-repellent","outer",["commute"],["rain","wind"],undefined,true,{outerwearRainProtection:"water-repellent"}),
 item("outer-waterproof","outer",["outdoor"],["rain","wind"],undefined,false,{outerwearRainProtection:"waterproof"}),
 item("cold-top","top",["daily"],["cold"],["winter"]), item("cold-bottom","bottom",["daily"],["cold"],["winter"]),
];
const profile={...defaultPreferenceProfile,routine:"free",fit:"standard"};
const weather={id:"dry",locationId:"home",locationName:"Home",countryCode:"KR",timezone,source:"kma",observedAt:"2026-12-23T14:00:00+09:00",stale:false,
 current:{condition:"clear",tempC:18,feelsLikeC:18,tempAvailable:true,feelsLikeAvailable:true,rainProbabilityAvailable:true,windAvailable:true,precipitationAvailable:true,rainProbabilityPct:0,precipitationMm:0,windMs:1},
 hourly:[{time:"2026-12-23T14:00:00",tempC:18,condition:"clear",rainProbabilityPct:0,precipitationMm:0,windMs:1,available:{temp:true,rainProbability:true,precipitation:true,wind:true,condition:true}}]};
const recommend=(w,option={})=>recommendOutfit(w,profile,wardrobe,{temperature:{value:w.current.tempC,basis:"air"},...option});
const ordinary=recommend(weather), commute=recommend(weather,{purpose:"commute"}), travel=recommend(weather,{purpose:"travel"});
assert.equal(ordinary.items.top.id,"daily-top");assert.equal(commute.items.top.id,"work-top");assert.equal(commute.items.bottom.id,"work-bottom");assert.equal(travel.items.top.id,"travel-top");
assert.equal(recommend(weather,{purpose:"formal"}).items.top.id,"formal-top");
const ref=makeOutfitReference(commute,timezone,now-3*hourMs());
function hourMs(){return 3_600_000;}
assert.ok(ref);assert.equal(referenceForOutfitJourney(returning,ref,null,timezone,now).top,"work-top");
assert.equal(referenceForOutfitJourney(returning,null,{savedAt:new Date(now-1*hourMs()).toISOString(),outfit:commute},timezone,now).top,"work-top");
assert.equal(referenceForOutfitJourney(returning,null,{savedAt:new Date(now-25*hourMs()).toISOString(),outfit:commute},timezone,now),undefined);
assert.equal(referenceForOutfitJourney(returning,{...ref,localDay:"2026-12-22"},null,timezone,now),undefined);
assert.equal(referenceForOutfitJourney(sport,ref,null,timezone,now),undefined,"no reference override for departure");
assert.equal(recommend(weather,{referenceItems:ref.items}).items.top.id,"work-top","retains existing safe reference when returning");
const cold={...weather,current:{...weather.current,tempC:-8,feelsLikeC:-8},hourly:weather.hourly.map(h=>({...h,tempC:-8}))};
assert.equal(recommend(cold,{purpose:"commute",referenceItems:ref.items}).items.top.id,"cold-top","cold safety wins over purpose and reference");
const rain={...weather,current:{...weather.current,condition:"rain",rainProbabilityPct:90,precipitationMm:10,windMs:9},hourly:weather.hourly.map(h=>({...h,condition:"rain",rainProbabilityPct:90,precipitationMm:10,windMs:9}))};
const wet=recommend(rain,{purpose:"commute",referenceItems:{outer:"outer-repellent",shoes:"dry-shoes"}});
assert.equal(wet.items.outer.id,"outer-waterproof","strong-rain protection before ownership, visit purpose or old coat");assert.equal(wet.items.shoes.id,"wet-shoes");
const scoped=buildTodayOutfit(weather,profile,wardrobe,now,{journey:journey(origin("home"),work)});
assert.equal(scoped.outfit.items.top.id,"work-top");assert.equal(scoped.outfitContext.journey.purpose,"commute");
const returningScoped=buildTodayOutfit(weather,profile,wardrobe,now,{journey:returning,referenceItems:ref.items});
assert.equal(returningScoped.outfit.items.top.id,"work-top");assert.equal(returningScoped.outfitContext.journey.referenceApplied,true);
const stale=buildTodayOutfit({...weather,stale:true},profile,wardrobe,now,{journey:journey(origin("home"),work)});
assert.notEqual(stale.outfit.items.top?.id,"work-top","stale weather cannot use purpose as new authoritative recommendation");
const code=readFileSync("apps/mobile/src/state/useWeatherOnAppState.ts","utf8");
assert.match(code,/const explicitWeatherChoice = useDestinationWeather && Boolean\(selectedSavedDestination\)/);
assert.match(code,/savedDestinations\.find\(item => item\.place\.id === committedDepartureDestinationId && item\.careEnabled\)/);
assert.match(code,/setOutfitHomeChoice\(\{ id: savedDestination\.place\.id, pickedAt: Date\.now\(\) \}\)/);
assert.match(code,/base\.weather\.locationId === outfitTripOptions\.journey\?\.destinationId/,"apply context only to its weather location");
assert.match(code,/\{ \.\.\.base, outfit: state\.outfit, outfitContext: state\.outfitContext \}/,"Home and outfit use the single canonical outfit despite editor preview");
console.log("PASS shared purpose ranking and reference continuity, weather/ownership constraints, stale safety, canonical active-trip integration.");
