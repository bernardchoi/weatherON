import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const exp={}; new Function('exports',ts.transpileModule(readFileSync('apps/mobile/src/utils/mascotOutfit.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(exp);
const {resolveMascotClothing:r,withMascotClothing:w}=exp;
const context={reliable:true,currentAvailable:true,pending:false,weatherSnapshotId:'destination-today'};
const outfit={weatherSnapshotId:'destination-today',items:{top:{weatherTags:[]}},variant:'default'};
assert.equal(r(outfit,context),'light');
for(const [tags,expected] of [[[],'outer'],[['rain'],'raincoat'],[['cold'],'winter'],[['cold','rain'],'winter']]) assert.equal(r({...outfit,items:{...outfit.items,outer:{weatherTags:tags}}},context),expected);
for(const change of [{reliable:false},{pending:true},{currentAvailable:false},{weatherSnapshotId:'origin-today'}]) assert.equal(r(outfit,{...context,...change}),'none');
assert.equal(r({...outfit,items:{}},context),'none');
assert.equal(r({...outfit,variant:'cold'},context),'light'); // selected items win over generic variant
assert.equal(r({...outfit,items:{outer:{source:'photo',weatherTags:[]}}},context),'outer'); // no photo inference
assert.equal(w({asset:'cold',weather:'snow'},'winter').asset,'base');
assert.equal(w({asset:'rain',weather:'rain'},'winter').asset,'rain');
assert.equal(w({asset:'heat',weather:'clear'},'light').asset,'heat');
assert.equal(w({asset:'cold',weather:'snow'},'none').asset,'base');
const home=readFileSync('apps/mobile/src/screens/HomeScreen.tsx','utf8');
assert.ok(home.includes('const outfitAttributionWeather = state.outfitContext?.weather ?? state.weather;'));
assert.ok(home.includes('const mascotWeather = currentWeather;'));
assert.ok(home.includes('resolveMascotClothing(state.outfit,'));
assert.ok(home.includes('homeMascotWind(mascotCurrent.windMs'));
for(const name of ['Rain','Fan']) {const s=readFileSync(`apps/mobile/src/components/HomeMascot${name}Rig.tsx`,'utf8'); assert.ok(s.indexOf('<HomeMascotClothing')<s.indexOf(name==='Rain'?'<Animated.View testID="home-mascot-umbrella-part"':'<Animated.Image testID="home-mascot-fan-part"'));}
console.log('PASS outfit mapping, reliable/matching basis, photo non-inference, independent props and layer ordering (21 assertions).');

// Execute the production Home scene state against conflicting origin and
// destination observations, including independent refresh and unavailable data.
const mascotModule = {};
new Function('exports', ts.transpileModule(readFileSync('apps/mobile/src/utils/homeMascotState.ts','utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(mascotModule);
const start = home.indexOf('const mascotWeather =');
const end = home.indexOf('// Share the full weather summary',start);
assert.ok(start >= 0 && end > start);
const derive = new Function('currentWeather','outfitAttributionWeather','state','reliableWeather','currentWeatherPending','ambientDaylight','resolveMascotClothing','resolveHomeMascotState','withMascotClothing','homeMascotWind',
  home.slice(start,end) + '\nreturn { ...mascotState, wind: homeMascotWind(mascotCurrent.windMs, mascotState.weather !== "neutral" && mascotCurrent.windAvailable !== false) };');
const snapshot = (id, condition, windMs, tempC = 18) => ({locationId:id,id:id+'-now',source:'weatherkit',current:{condition,tempC,windMs,tempAvailable:true,windAvailable:true}});
const clear = snapshot('origin','clear',3), rain = snapshot('destination','rain',12), snow = snapshot('destination','snow',9,0);
const recommendation = (weather, tags=['rain']) => ({weatherSnapshotId:weather.id,items:{outer:{weatherTags:tags}}});
function scene(origin, selected, options={}) {
  const {pending=false,reliable=true,phase='night',contextReliable=true,contextAvailable=true,outfit=recommendation(selected)}=options;
  return derive(origin, selected, {outfit,outfitContext:{weather:selected,reliable:contextReliable,currentAvailable:contextAvailable}},
    reliable,pending,{phase},r,mascotModule.resolveHomeMascotState,w,mascotModule.homeMascotWind);
}
const expectedClear = {weather:'clear',thermal:'normal',daylight:'night',asset:'base',clothing:'none',wind:.25};
assert.deepEqual(scene(clear,rain),expectedClear);
assert.deepEqual(scene(clear,snow),expectedClear);
assert.deepEqual(scene(clear,rain,{contextReliable:false,contextAvailable:false}),expectedClear);
assert.deepEqual(scene(clear,{...rain,id:clear.id},{outfit:recommendation(clear)}),expectedClear,'a different place cannot borrow clothing even with equal snapshot IDs');
assert.deepEqual(scene(rain,clear,{phase:'day'}),{weather:'rain',thermal:'normal',daylight:'day',asset:'rain',clothing:'none',wind:1});
assert.equal(scene(clear,clear,{outfit:recommendation(clear,[])}).clothing,'outer');
assert.equal(scene(clear,{...clear,id:'older-origin'},{outfit:{...recommendation(clear),weatherSnapshotId:'older-origin'}}).clothing,'none');
assert.equal(scene(clear,clear,{contextReliable:false}).clothing,'none');
assert.equal(scene(clear,clear,{contextAvailable:false}).clothing,'none');
const neutral={weather:'neutral',thermal:'normal',daylight:'unknown',asset:'base',clothing:'none',wind:0};
assert.deepEqual(scene(clear,rain,{pending:true}),neutral);
assert.deepEqual(scene(clear,rain,{reliable:false}),neutral);
assert.deepEqual(scene({...clear,locationUnverified:true},rain),neutral);
assert.deepEqual(scene({...clear,source:'fallback'},rain),neutral);
assert.deepEqual(scene({...clear,current:{...clear.current,atmosphere:{kind:'rain',conditionAvailable:false}}},rain),neutral);
assert.equal(scene({...clear,current:{...clear.current,windAvailable:false}},rain).wind,0);
assert.equal(scene({...clear,current:{...clear.current,tempC:38,tempAvailable:false}},rain).asset,'base');
assert.match(home, /<HomeWeatherScene[^>]*weather=\{mascotState.weather\}[^>]*daylight=\{mascotState.daylight\}/);
assert.match(home, /<HomeWeatherMascot state=\{mascotState\}/);
console.log('PASS: current-location scene, props and clothing scope, with conflicting destination forecasts, refresh, missing data and day/night.');
