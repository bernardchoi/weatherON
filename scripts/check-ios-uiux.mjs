import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {buildSync} from 'esbuild';
import worker from '../apps/server/src/worker.mjs';
import {sortPlaceSearchResults} from '../apps/mobile/src/utils/placeSearchRanking.ts';
const base={id:'exact',name:'서울역',address:'서울',category:'custom',countryCode:'KR',timezone:'Asia/Seoul',coordinate:{latitude:37.55,longitude:126.97},distanceMeters:1000};
const near={...base,id:'near',name:'서울역 인근 업체',distanceMeters:10};
assert.equal(sortPlaceSearchResults([near,base],'서울역',{coordinate:base.coordinate},true)[0].id,'exact');
assert.equal(sortPlaceSearchResults([near,base],'서울역',{coordinate:base.coordinate})[0].id,'near');
const original=globalThis.fetch;const calls=[];
globalThis.fetch=async input=>{const url=new URL(String(input));calls.push(url);return new Response(JSON.stringify({documents:[{id:'audit',place_name:'여행사',category_name:'서비스,산업 > 여행사',category_group_name:'',road_address_name:'서울',x:'126.97',y:'37.55',distance:'10'}],meta:{is_end:true}}));};
try {
 const env={KAKAO_REST_API_KEY:'test',KAKAO_LOCAL_KEYWORD_URL:'https://kakao.test/places'};
 for(const sort of ['distance','accuracy']) {
  const res=await worker.fetch(new Request(`https://test/places/search?q=감사검색&latitude=37.55&longitude=126.97&sort=${sort}`),env);
  assert.equal(res.status,200);const body=await res.json();assert.notEqual(body[0].category,'mountain');
 }
 assert.equal(calls.length,2,'sort modes must not share cached candidates');
 assert.equal(calls[0].searchParams.get('sort'),'distance');
 assert.notEqual(calls[1].searchParams.get('sort'),'distance');
}finally{globalThis.fetch=original;}
const m={exports:{}};new Function('module','exports',buildSync({entryPoints:['packages/shared/src/index.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text)(m,m.exports);
const weather=m.exports.normalizeWeatherKitWeather({currentWeather:{asOf:'2026-10-17T03:00:00Z'}},{locationId:'audit',locationName:'서울',countryCode:'KR',timezone:'Asia/Seoul'});
assert.equal(weather.current.tempAvailable,false);assert.equal(weather.current.humidityAvailable,false);assert.equal(weather.current.rainProbabilityAvailable,false);
const file='apps/mobile/src/screens/WeatherDetailScreen.tsx';const ast=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const helper=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='getHourlyForecast');
const getHourly=new Function('Platform',ts.transpile(helper.getText(ast))+';return getHourlyForecast;')({OS:'ios'});
assert.deepEqual(getHourly(weather),[],'no observation card posing as forecast');
console.log('PASS iOS relevance, legacy distance, server cache separation/category, missing field presence and empty forecast');
const outing={exports:{}};new Function('module','exports',buildSync({entryPoints:['apps/mobile/src/utils/homeOuting.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text)(outing,outing.exports);
const listFile='apps/mobile/src/screens/DestinationListScreen.tsx';const listAst=ts.createSourceFile(listFile,fs.readFileSync(listFile,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const model=listAst.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='buildDestinationCards');
const target=new Date(Date.now()+3600000).toISOString();
const bindings={...outing.exports,Platform:{OS:'ios'},getTravelMinutesForTransport:()=>30,getRouteArrivalTimeIso:()=>target,getDestinationTiming:()=>({arrivalAt:target}),buildDestinationWarning:()=>'',getDestinationSchedule:()=>({}),recommendOutfit:()=>({items:{}}),getDestinationWeatherPresentation:()=>({}),getAreaLabel:()=>'',formatTemperature:(v,u,{suffix}={})=>v+'°'+(suffix?'C':''),formatTemperatureDelta:String,getRepeatLabel:()=>'',getOutfitVariantLabel:()=>''};
const cards=new Function(...Object.keys(bindings),ts.transpile(model.getText(listAst))+';return buildDestinationCards;')(...Object.values(bindings));
const w={...weather,locationId:base.id,source:'openmeteo',observedAt:new Date().toISOString(),current:{...weather.current,tempC:23},hourly:[{time:target,tempC:23,windMs:2,rainProbabilityPct:51,precipitationMm:0,condition:'cloud'},{time:new Date(Date.parse(target)+3600000).toISOString(),tempC:23,windMs:2,rainProbabilityPct:82,precipitationMm:0,condition:'rain'}]};
const d={place:base,travelEstimate:{provider:"fallback"},schedulePreference:{timeBasis:'arrival',targetArrivalTime:'10:00',repeatEnabled:false,repeatDays:[]},alertCondition:{rainThresholdPct:50,windThresholdMs:8}};
for (const os of ['ios','android']) {
bindings.Platform.OS=os;
for (const [probability, expectedEvidence] of [
  [0, /기온 23°C/],
  [49, /기온 23°C/],
  [50, /강수확률 50%/],
  [51, /강수확률 51%/],
  [61, /강수확률 61%/],
]) {
  const destinationWeather = {
    ...w,
    hourly: [{ ...w.hourly[0], rainProbabilityPct: probability }, w.hourly[1]],
  };
  const [card] = cards([d], { originWeather: w, destinationWeather }, { [base.id]: destinationWeather }, 'c', [], {}, true);
  assert.equal(card.rainPct, `${probability}%`);
  assert.match(card.actionText, expectedEvidence);
  assert.doesNotMatch(card.actionText, /82%/);
}
assert.match(cards([d],{originWeather:w,destinationWeather:w},{},'c',[],{},true)[0].actionText,/확인 필요/);
for(const invalid of [
  {...w,locationId:'other'}, {...w,stale:true}, {...w,source:'fallback'},
  ...[{wind:false},{rainProbability:false}].map(available=>({...w,hourly:[{...w.hourly[0],available}]}))
]) {
  const [card] = cards([d], {originWeather:w,destinationWeather:w}, {[base.id]:invalid}, 'c', [], {}, true);
  assert.equal(card.rainPct,'—');
  assert.match(card.actionText,/확인 필요/);
}
}
console.log('PASS iOS and Android destination models use arrival probability, distinguish zero from missing and reject other locations');
const zero=m.exports.normalizeWeatherKitWeather({currentWeather:{asOf:new Date().toISOString(),temperature:0,temperatureApparent:0,humidity:0,windSpeed:0},forecastHourly:{hours:[{forecastStart:new Date().toISOString(),temperature:0,precipitationChance:0,precipitationAmount:0,windSpeed:0,conditionCode:'Clear'}]}},{locationId:'audit',locationName:'서울',countryCode:'KR',timezone:'Asia/Seoul'});
assert.equal(zero.current.tempAvailable,true);assert.equal(zero.current.tempC,0);assert.equal(zero.current.humidityAvailable,true);assert.equal(zero.current.humidityPct,0);assert.equal(zero.current.rainProbabilityAvailable,true);
console.log('PASS genuine zero temperature, humidity and probability remain available');
const screen=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='WeatherDetailScreen');
const presentStatement=screen.body.statements.find(n=>ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>d.name.getText(ast)==='present'));
const presence=weather=>new Function('weather',ts.transpile(presentStatement.getText(ast))+';return present;')(weather);
assert.equal(presence(weather)(0,weather.current.tempAvailable),false);
assert.equal(presence(zero)(0,zero.current.tempAvailable),true);
assert.equal(presence({...zero,source:'fallback'})(0,true),false);
console.log('PASS actual detail presence predicate hides missing/fallback zero and preserves real zero');
const zoned = await import('../apps/mobile/src/utils/zonedDateTime.ts');
const helpersFile='apps/mobile/src/state/appStateHelpers.ts';
const helpersAst=ts.createSourceFile(helpersFile,fs.readFileSync(helpersFile,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
const helperSource=['getRouteArrivalTimeIso','isValidTimeText'].map(name=>helpersAst.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name).getText(helpersAst)).join('\n').replaceAll('export ','');
const routeArrival=new Function(...Object.keys(zoned),ts.transpile(helperSource)+';return getRouteArrivalTimeIso;')(...Object.values(zoned));
const careFile='apps/mobile/src/screens/DestinationCareScreen.tsx';const careAst=ts.createSourceFile(careFile,fs.readFileSync(careFile,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const careFn=careAst.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='DestinationCareScreen');
const timeReadyStatement=careFn.body.statements.find(n=>ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>d.name.getText(careAst)==='targetTimeReady'));
const timeReady=(departure,time,routeReady=false)=>new Function('selectedDestinationDepartureAt','selectedTargetTime','routeTimingReady','timeBasis','selectedDestinationPlace','selectedDestinationSchedulePreference','getRouteArrivalTimeIso','Date',ts.transpile(timeReadyStatement.getText(careAst))+';return targetTimeReady;')(departure,time,routeReady,'arrival',{timezone:'Europe/Paris'},{repeatEnabled:false,repeatDays:[]},routeArrival,class extends Date{static now(){return Date.parse('2026-10-17T04:00:00Z');}});
assert.equal(timeReady(undefined,'10:05'),true,'future Paris arrival remains valid when international route is unavailable');
assert.equal(timeReady(undefined,'05:00'),false,'past Paris target still needs changing');
assert.equal(timeReady('2026-10-17T03:30:00Z','10:05',true),false,'known departure in the past must remain invalid');
console.log('PASS actual iOS care target distinguishes unavailable route from past destination-local time');
const {execFileSync}=await import('node:child_process');
const constantsScript=fs.readFileSync('node_modules/expo-constants/scripts/get-app-config-ios.sh','utf8');
const basenameLine=constantsScript.split('\n').find(line=>line.startsWith('PROJECT_DIR_BASENAME='));
assert.ok(basenameLine);
assert.equal(execFileSync('/bin/bash',['-c',basenameLine+'; printf %s "$PROJECT_DIR_BASENAME"'],{env:{...process.env,PROJECT_DIR:process.cwd()+'/apps/mobile/ios/Pods'}}).toString(),'Pods');
console.log('PASS native Constants config generation accepts the actual project path with spaces');
const {applyLocalNotificationPolicy}=await import('../apps/mobile/src/providers/notificationPolicy.ts');
const shouldScheduleSource=helpersAst.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='shouldScheduleLocalNotification').getText(helpersAst).replace('export ','');
const shouldSchedule=new Function(ts.transpile(shouldScheduleSource)+';return shouldScheduleLocalNotification;')();
const centerFile='apps/mobile/src/screens/NotificationCenterScreen.tsx';const centerAst=ts.createSourceFile(centerFile,fs.readFileSync(centerFile,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const centerFn=centerAst.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='NotificationCenterScreen');
const scheduledStatement=centerFn.body.statements.find(n=>ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>d.name.getText(centerAst)==='scheduled'));
const future=new Date(Date.now()+86400000);future.setHours(12,0,0,0);const quiet=new Date(future);quiet.setHours(4);
const planned=[{id:'routine',type:'routine',active:true,requiresPushPermission:true,scheduledAt:future.toISOString()},{id:'bedtime',type:'bedtime',active:true,requiresPushPermission:true,scheduledAt:quiet.toISOString()}];
const centerScheduled=permissionReady=>new Function('state','permissionReady','smartCareEnabled','alertPreferences','applyLocalNotificationPolicy','shouldScheduleLocalNotification',ts.transpile(scheduledStatement.getText(centerAst))+';return scheduled;')({notifications:planned},permissionReady,true,{quietHours:true,routine:true,bedtime:true},applyLocalNotificationPolicy,shouldSchedule);
assert.deepEqual(centerScheduled(true).map(x=>x.id),['routine'],'notification center must apply the same quiet-hours policy as native scheduling');
assert.equal(centerScheduled(false).length,0,'no permission means no scheduled notifications');
console.log('PASS actual notification center respects native delivery preferences, quiet hours and permission');
const travel={exports:{}};new Function('module','exports',buildSync({entryPoints:['apps/mobile/src/utils/travelEstimate.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text)(travel,travel.exports);
const {getTravelMinutesForTransport}=travel.exports;
const overseasFallback={travelMinutes:180,distanceMeters:6000000,provider:'fallback',status:'fallback'};
assert.equal(getTravelMinutesForTransport(overseasFallback,'auto','GLOBAL','GLOBAL'),undefined,'GLOBAL must not prove that two places are in the same country');
assert.equal(getTravelMinutesForTransport({...overseasFallback,travelMinutes:29,distanceMeters:4500,provider:'google-transit',status:'ready'},'transit','GLOBAL','GLOBAL'),29);
console.log('PASS overseas fallback cannot fabricate travel time or departure timing from GLOBAL country grouping');
