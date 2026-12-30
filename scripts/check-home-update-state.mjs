import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { buildSync } from 'esbuild';
function load(file) { const m={exports:{}};new Function('module','exports',buildSync({entryPoints:[file],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text)(m,m.exports);return m.exports; }
const model=load('apps/mobile/src/utils/homeUpdateState.ts');
const origin={locationId:'gps',locationName:'고양시 덕양구 예시로 123',countryCode:'KR',coordinate:{latitude:37.65,longitude:126.89}};
const place={id:'poi',address:'고양시 덕양구 예시로 123',countryCode:'KR',coordinate:{latitude:37.6504,longitude:126.89}};
assert.equal(model.homeDestinationMatchesOrigin(origin,place),true,'matching full address allows bounded GPS drift');
assert.equal(model.homeDestinationMatchesOrigin(origin,{...place,address:'other building'}),false,'distance alone cannot erase actual routing');
assert.equal(model.homeDestinationMatchesOrigin(origin,{...place,coordinate:{...place.coordinate,latitude:37.66}}),false,'same address at distant coordinates is not enough');
assert.equal(model.homeDestinationMatchesOrigin(origin,{...place,address:'',coordinate:{...origin.coordinate}}),true);
assert.equal(model.homeDestinationMatchesOrigin(origin,{...place,id:'gps',address:''}),true);
assert.equal(model.homeDestinationMatchesOrigin(origin,{...place,id:'gps',countryCode:'JP'}),false);
assert.equal(model.homeDestinationMatchesOrigin(origin,{...place,id:'gps',coordinate:{latitude:NaN,longitude:126.89}}),false);
assert.equal(model.homeDestinationMatchesOrigin(null,place),false);
// An iOS reverse-geocoder label can duplicate a neighborhood and omit a district.
const lotOrigin={...origin,locationName:'서울특별시 예시로3가 예시로3가 51-7'};
const lotPlace={...place,address:'서울 용산구 예시로3가 51-7',coordinate:{latitude:37.6502,longitude:126.89}};
assert.equal(model.homeDestinationMatchesOrigin(lotOrigin,lotPlace),true);
for(const address of ['서울 용산구 예시로3가 51-8','부산 용산구 예시로3가 51-7','서울 용산구 예시로2가 51-7','서울 용산구 예시로3가','Office']) {
  assert.equal(model.homeDestinationMatchesOrigin(lotOrigin,{...lotPlace,address}),false,address);
}
assert.equal(model.homeDestinationMatchesOrigin(lotOrigin,{...lotPlace,address:'서울 용산구 예시로3가 51-8',coordinate:lotOrigin.coordinate}),false,'Conflicting numbered premises override coincident geocoder points');
assert.equal(model.homeDestinationMatchesOrigin({...lotOrigin,locationName:'서울특별시 마포구 예시로3가 51-7'},lotPlace),false,'Conflicting explicit districts must not match');
assert.equal(model.homeDestinationMatchesOrigin(lotOrigin,{...lotPlace,coordinate:{latitude:37.6505,longitude:126.89}}),false,'Numbered alias alone does not extend the GPS drift cap');
const helpers=load('apps/mobile/src/state/appStateHelpers.ts');
const travel=load('apps/mobile/src/utils/travelEstimate.ts');
const key = (id,time='09:00',mode='drive')=>model.homeRouteRequestKey({locationId:'origin'},{id},{timeBasis:'arrival',targetArrivalTime:time,transportMode:mode},'2090-01-01T00:00:00Z');
assert.notEqual(key('A'),key('B'));assert.notEqual(key('A'),key('A','10:00'));assert.notEqual(key('A'),key('A','09:00','walk'));
const a=key('A'), b=key('B');let work={[a]:1};work={...work,[b]:2,[a]:3};
assert.equal(model.finishHomeRouteRequest(work,a,1),work,'A->B->A old completion cannot clear new A');
work=model.finishHomeRouteRequest(work,b,2);assert.equal(work[a],3);work=model.finishHomeRouteRequest(work,a,3);assert.deepEqual(work,{});
const now=Date.parse('2090-01-01T07:00:00+09:00');
const estimate={status:'ready',provider:'kakao',timingBasis:'predicted',transportMode:'drive',originPlaceId:'origin',travelMinutes:40,durationSeconds:2400,distanceMeters:1000,requestArrivalTime:'2090-01-01T00:00:00.000Z',updatedAt:new Date(now).toISOString(),expiresAt:new Date(now+600000).toISOString()};
const schedule={timeBasis:'arrival',targetArrivalTime:'09:00',transportMode:'drive',repeatEnabled:false,repeatDays:[]};
const state=fs.readFileSync('apps/mobile/src/state/useWeatherOnAppState.ts','utf8');const ast=ts.createSourceFile('state.ts',state,ts.ScriptTarget.Latest,true);
let selected,requestEffect,selectPlace;
function walk(n){if(ts.isVariableDeclaration(n)&&n.name.getText(ast)==='selectDestinationPlace')selectPlace=n.initializer.arguments[0].getText(ast);if(ts.isVariableDeclaration(n)&&n.name.getText(ast)==='selectedDestinationTravelEstimate') selected=n.initializer.getText(ast);if(ts.isCallExpression(n)&&n.expression.getText(ast)==='useEffect'&&n.arguments[0]?.getText(ast).includes('runtimeTravelEstimateClient.estimateRoute')) requestEffect=n.arguments[0].getText(ast);ts.forEachChild(n,walk);}walk(ast);
function project(changes={}){const scope={Date:class extends Date { static now(){return now;} },placeSearchOrigin:{locationId:'origin',countryCode:'KR'},storedDestinationTravelEstimate:estimate,destinationTravelEstimateRequestStatus:'loading',nowMinuteTick:now,selectedDestinationSchedulePreference:schedule,selectedDestinationPlace:{timezone:'Asia/Seoul',countryCode:'KR'},...travel,...helpers,...changes};return new Function(...Object.keys(scope),ts.transpileModule(`const value = ${selected};`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText + ';return value;' )(...Object.values(scope));}
let preview;
const selectScope={selectedDestinationPlaceIdRef:{current:'A'},normalizePlaceSearchResultCategory:x=>x,setSelectedDestinationPlace(){},setPreviewDestinationTravelEstimate:x=>{preview=x;},createDefaultTravelEstimate:helpers.createDefaultTravelEstimate,placeSearchOrigin:{locationId:'origin'},seongsuWeatherLocation:{locationId:'origin'},setPreviewDestinationSchedulePreference(){},getDefaultDestinationSchedulePreference:()=>schedule,setDestinationSelectionReady(){},setPreviewDestinationCareEnabled(){},setUseDestinationWeather(){}};
const selectCallback=new Function(...Object.keys(selectScope),ts.transpileModule(`const select = ${selectPlace};`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+';return select;')(...Object.values(selectScope));
for(const id of ['B','A']){selectCallback({id,name:id});assert.equal(preview.destinationPlaceId,id);assert.equal(preview.status,'loading','New destination immediately invalidates old preview ETA before async effects');}
assert.equal(project(),estimate,'A fresh same-request result remains readable during actual request state');
const completedAt=now+2500;
const completedEstimate={...estimate,updatedAt:new Date(completedAt).toISOString(),expiresAt:new Date(completedAt+60000).toISOString()};
const DecisionDate=class extends Date { static now(){return completedAt;} };
assert.equal(project({storedDestinationTravelEstimate:completedEstimate,Date:DecisionDate}),completedEstimate,'A completed response newer than the tick is immediately readable');
assert.equal(project({storedDestinationTravelEstimate:{...completedEstimate,updatedAt:new Date(completedAt+1).toISOString()},Date:DecisionDate}).status,'loading','Truly future data at the decision clock stays unverified');
const notificationClocks=[];
function visitClocks(node){if(ts.isPropertyAssignment(node)&&node.name.getText(ast)==='notificationNow')notificationClocks.push(node.initializer.getText(ast));ts.forEachChild(node,visitClocks);}visitClocks(ast);
assert.equal(notificationClocks.length,2,'Selected and committed Home models both carry an automation clock');
const demoAst=ts.createSourceFile('demo.ts',fs.readFileSync('apps/mobile/src/data/demoState.ts','utf8'),ts.ScriptTarget.Latest,true);
const notificationTiming=demoAst.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='getDestinationNotificationTiming').getText(demoAst);
const notificationBindings={...travel,...helpers,...load("apps/mobile/src/utils/googleMapsContent.ts"),isValidTimeText:value=>/^\d{2}:\d{2}$/.test(value),getWeatherAtDeparture:weather=>weather};
const getNotificationTiming=new Function(...Object.keys(notificationBindings),ts.transpileModule(notificationTiming,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+';return getDestinationNotificationTiming;')(...Object.values(notificationBindings));
for(const expression of notificationClocks){
 const clock=new Function('Date','nowMinuteTick',`return (${expression});`)(DecisionDate,now);
 const destination={place:{id:'D',countryCode:'KR',timezone:'Asia/Seoul'},schedulePreference:schedule,travelEstimate:completedEstimate,alertCondition:{leadTimeMinutes:20}};
 const weather={source:'weatherkit',stale:false};
 const timing=getNotificationTiming(destination,weather,{locationId:'origin',countryCode:'KR'},clock);
 assert.ok(timing,'A just-completed route can schedule a notification before the next tick');
 assert.equal(timing.departureAt.getTime(),Date.parse('2090-01-01T08:20:00+09:00'));
 assert.equal(getNotificationTiming({...destination,travelEstimate:{...completedEstimate,expiresAt:new Date(completedAt).toISOString()}},weather,{locationId:'origin',countryCode:'KR'},clock),null,'Actually expired routes cannot schedule');
}
for(const changed of [{...schedule,targetArrivalTime:'10:00'},{...schedule,timeBasis:'departure'},{...schedule,transportMode:'walk'}]) assert.equal(helpers.getDestinationTiming(project({selectedDestinationSchedulePreference:changed}),changed,'Asia/Seoul',now,'KR','KR','origin'),undefined,'Changed request must not show old ETA');
assert.equal(project({storedDestinationTravelEstimate:{...estimate,originPlaceId:'B'}}).status,'loading');
assert.equal(project({storedDestinationTravelEstimate:{...estimate,expiresAt:new Date(now-1).toISOString()}}).status,'loading');
assert.match(model.homeRouteStatus(estimate,false,true,'07:00',now),/조회한 경로 기준/);
assert.match(model.homeRouteStatus({...estimate,expiresAt:new Date(now-1).toISOString()},false,true,'07:00',now),/이전 조회 기준/);
assert.match(model.homeRouteStatus({...estimate,cacheStatus:'stale'},false,true,'07:00',now),/다시 확인 필요/);
assert.match(model.homeRouteStatus({...estimate,status:'error'},false,false),/실패/);
assert.match(model.homeRouteStatus(estimate,true,false),/새 일정/);
assert.match(model.homeRouteStatus(estimate,true,true),/이전 조회 기준/);
// Run the actual component with deterministic hooks/timers and native boundaries.
const source=fs.readFileSync('apps/mobile/src/components/HomeUpdateStatus.tsx','utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,target:ts.ScriptTarget.ES2022}}).outputText;
let cursor=0,reduced=false,loops=0,clock=0;const slots=[],effects=[],timers=new Map();let nextTimer=1;
const React={createElement:(type,props,...children)=>({type,props,children}),useRef:v=>{const i=cursor++;return slots[i]??(slots[i]={current:v});},useState:v=>{const i=cursor++;if(!(i in slots))slots[i]=v;return[slots[i],x=>{slots[i]=x;}];},useEffect:(cb,deps)=>{const i=cursor++;const old=effects[i];if(!old||deps.some((d,j)=>d!==old.deps[j])){old?.cleanup?.();effects[i]={deps,cleanup:cb()};}}};
let appStateListener;
const native={AppState:{currentState:'active',addEventListener(_,cb){appStateListener=cb;return{remove(){}};}},Platform:{OS:'ios'},Text:'Text',Pressable:'Pressable',View:'View',Animated:{View:'AnimatedView',Value:class{constructor(v){this.value=v}stopAnimation(){}setValue(v){this.value=v}},timing:()=>({}),sequence:()=>({}),loop:()=>({start(){loops++},stop(){}})},Easing:{inOut:x=>x,quad:0}};
const component={};new Function('exports','require','setTimeout','clearTimeout',code)(component,name=>name.includes('ambientMotion')?load('apps/mobile/src/theme/ambientMotion.ts'):name==='react'?{...React,default:React,__esModule:true}:name.includes('useReducedMotion')?{useReducedMotion:()=>reduced}:native,(cb,ms)=>{const id=nextTimer++;timers.set(id,{at:clock+ms,cb});return id;},id=>timers.delete(id));
const render=(pending,label='조회한 경로 기준',extra={})=>{cursor=0;return component.HomeUpdateStatus({pending,label,color:'#777',...extra});};
function advance(ms){clock+=ms;for(const[id,t]of [...timers])if(t.at<=clock){timers.delete(id);t.cb();}}
let tree=render(false);const stable=JSON.stringify(tree.props.style);
render(true);advance(100);render(false);advance(500);render(false);assert.equal(loops,0,'Fast cached response never starts busy motion');
render(true);advance(249);render(true);assert.equal(loops,0);advance(1);tree=render(true);assert.equal(loops,1,'Only actual pending over 250ms moves');
assert.equal(tree.props.accessibilityState.busy,true);assert.equal(JSON.stringify(tree.props.style),stable,'Pending keeps container geometry');
reduced=true;render(true);advance(1000);render(true);assert.equal(loops,1,'Reduce Motion is static');
reduced=false;render(true,'pending',{active:false});advance(500);render(true,'pending',{active:false});const inactiveLoops=loops;appStateListener('background');render(true,'pending',{active:true});advance(500);render(true,'pending',{active:true});assert.equal(loops,inactiveLoops,'Hidden Home/background must not run a pulse');appStateListener('active');
tree=render(false,'경로 확인 실패 · 다시 시도해 주세요');assert.equal(tree.props.accessibilityState.busy,false);assert.equal(tree.children[1].children[0],'경로 확인 실패 · 다시 시도해 주세요');
assert.equal(tree.children[1].props.numberOfLines,undefined,'Large text wraps instead of truncating');assert.equal(tree.props.style.height,undefined,'No clipping height');assert.equal(tree.props.accessibilityLiveRegion,undefined,'No repeated partial-response announcements');
let retries=0;tree=render(false,'경로 확인 실패',{onRetry:()=>retries++});assert.equal(tree.children[1].props.accessibilityRole,'button');assert.equal(retries,0);tree.children[1].props.onPress();assert.equal(retries,1,'Retry reuses explicit user action, never a new automatic request');
assert.equal(tree.props.style.alignItems,'center','Center the dot against the full retry button');
assert.equal(tree.children[0].props.style.marginTop,0);
assert.ok(tree.children[1].props.style.minHeight>=44);
assert.equal(tree.children[1].props.style.justifyContent,'center');
for(const e of effects)e?.cleanup?.();assert.equal(timers.size,0);
const home=fs.readFileSync('apps/mobile/src/screens/HomeScreen.tsx','utf8');assert.match(home,/changeKey=\{`\$\{selectedDestination\?\.place\.id\}:\$\{departureSummary\.value\}`\}/);assert.ok(!home.includes('outputRange: [3, 0]'),'Result transition never translates the control');
assert.match(home,/active=\{homeMotionActive && !lowPowerMode\}/);
assert.match(state,/homeRouteRequests\[homeLeavingNowKey/);
assert.match(state,/leavingNowRoute: homeLeavingNowKey \? \{ key: homeLeavingNowKey, state: leavingNowRoutes\[homeLeavingNowKey\] \}/);
assert.match(home,/sameHomePremise && placeSearchOrigin && homeSamePremiseCanHideRoute/);assert.match(state,/result.pendingLocationIds \?\? \[\]/);


const roadPlace = {...lotPlace, provider:'kakao', address:'서울 용산구 예시로 123'};
assert.equal(model.needsHomePremiseLookup(lotOrigin,roadPlace),true);
assert.equal(model.homePremiseMatchesAlias(lotOrigin.locationName,[lotPlace.address]),true);
assert.equal(model.homePremiseMatchesAlias(lotOrigin.locationName,['서울 용산구 예시로3가 51-8']),false);
assert.equal(model.needsHomePremiseLookup(lotOrigin,{...roadPlace,coordinate:{latitude:37.7,longitude:126.89}}),false);
assert.equal(model.needsHomePremiseLookup(lotOrigin,{...roadPlace,address:'서울 용산구 예시로3가 51-8'}),false);

const displayedTarget = '2090-01-01T00:00:00.000Z';
const scheduledTrip = {...estimate, originPlaceId: lotOrigin.locationId, destinationPlaceId: roadPlace.id};
const nowKey = travel.getLeavingNowRouteKey(lotOrigin,roadPlace,schedule.transportMode);
const hides = (route = scheduledTrip, active, destination = roadPlace, preference = schedule, pointKey = nowKey) =>
  model.homeSamePremiseCanHideRoute(lotOrigin, destination, preference, route, displayedTarget, active, pointKey, now);
assert.equal(hides(),false,'a fresh exact scheduled route wins over alias-level matching');
assert.equal(hides(scheduledTrip,undefined,{...roadPlace,coordinate:lotOrigin.coordinate}),true,'a true same point stays compact');
for (const [label, changed] of Object.entries({
  expired:{expiresAt:new Date(now).toISOString()},
  fallback:{status:'fallback',provider:'fallback'},
  stale:{cacheStatus:'stale'},
  wrongDestination:{destinationPlaceId:'previous-selection'},
  wrongOrigin:{originPlaceId:'old-origin'},
  wrongMode:{transportMode:'transit'},
  wrongTarget:{requestArrivalTime:'2090-01-02T00:00:00.000Z'},
  noTargetEcho:{requestArrivalTime:undefined},
  unscheduled:{requestKind:'now'},
  noMovement:{durationSeconds:0},
  noDistance:{distanceMeters:0},
  noRouteBasis:{timingBasis:undefined},
})) assert.equal(hides({...scheduledTrip,...changed}),true,label);
const nearNewOrigin = {...lotOrigin,coordinate:{...lotOrigin.coordinate,latitude:lotOrigin.coordinate.latitude+0.0001}};
assert.equal(model.homeSamePremiseCanHideRoute(nearNewOrigin,roadPlace,schedule,scheduledTrip,displayedTarget,undefined,nowKey,now),true,'a rounded origin ID is not proof of the same request coordinates');
assert.equal(hides(scheduledTrip,undefined,roadPlace,schedule,''),true,'legacy persisted route without point provenance cannot override');
const departing = {...schedule,timeBasis:'departure'};
assert.equal(hides({...scheduledTrip,requestArrivalTime:undefined,requestDepartureTime:displayedTarget},undefined,roadPlace,departing),false);
assert.equal(hides(scheduledTrip,undefined,roadPlace,departing),true,'arrival lookup cannot override a departure schedule');
const nowTrip = {...scheduledTrip,requestKind:'now',requestArrivalTime:undefined,timingBasis:'current'};
const live = {key:nowKey,state:{status:'ready',result:nowTrip}};
assert.equal(hides(scheduledTrip,live),false,'a fresh leaving-now route can keep the itinerary visible');
assert.equal(hides(scheduledTrip,{key:nowKey}),true,'a pending now lookup cannot fall back to the scheduled route');
assert.equal(hides(scheduledTrip,{...live,key:travel.getLeavingNowRouteKey(lotOrigin,{...roadPlace,id:'previous-selection'},schedule.transportMode)}),true,'late response cannot override the new destination');
assert.equal(hides(scheduledTrip,{...live,state:{...live.state,status:'offline'}}),true,'offline route is a reference only');
assert.equal(hides(scheduledTrip,{...live,state:{...live.state,result:{...nowTrip,expiresAt:new Date(now).toISOString()}}}),true,'expired now-route is a reference only');
console.log('PASS Home update-state: actual estimate projection, request-key/ownership races, TTL/offline/failure basis, actual busy component fast/slow timers, stable slot, Reduce Motion, wrapping and privacy. Native/device layout remains unverified.');

assert.match(home, /const canComparePlaces = \(Platform\.OS === "ios" \|\| Platform\.OS === "android"\) && destinationReady && locationReady/);
assert.match(home, /!nativeHome && !compactSameDestination/);
assert.match(home, /const outingWeather = destinationReady && !useOriginForSamePlace \? state\.destinationCare\.destinationWeather : currentWeather/);
assert.match(home, /nativeHome \? <AmbientChange[^>]*home-outing-check[\s\S]*?onOpenRainForecast\?\.\(rainContext\)/);
assert.match(home, /\(Platform\.OS === "ios" \|\| androidHome\) && placeSearchOrigin\?\.countryCode === "JP" && state\.japanWeatherAlerts[\s\S]*?locationId === placeSearchOrigin\.locationId/);
const care = fs.readFileSync("apps/mobile/src/screens/DestinationCareScreen.tsx", "utf8");
assert.match(care, /\(ios \|\| android\) && selectedDestinationPlace\.countryCode !== "KR"[\s\S]*?시간은 목적지 현지 시각 기준이에요/);
