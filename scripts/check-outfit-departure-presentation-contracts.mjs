// Preserve the weather/schedule policy while polishing these three reading screens.
import fs from 'node:fs';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import ts from 'typescript';
// Pin the revisions that intentionally changed these contracts after the presentation-only PR.
const revisions = {
  'OutfitDetailScreen.tsx': 'b179cd72', // Weather evidence and Android availability.
  'DestinationListScreen.tsx': '3b76c0dd', // Destination-specific forecast and attribution.
  'todayOutfit.ts': 'fadfc12a', // Updated snapshot time and day boundaries.
  'homeOuting.ts': 'fadfc12a', // Observation timezone and DST-aware coverage.
  'confirmedInteractionFeedback.ts': '02f68c1b',
  'WardrobeFilterControls.tsx': '36e94575', // Preset category picker.
  'HomePlanMaterial.tsx': 'cde6163f', // Native glass boundaries.
  'routes.ts': '17feaa5d', // Outfit onboarding route.
};
const old=file=>execFileSync('git',['show',revisions[file.split('/').at(-1)]+':'+file],{encoding:'utf8'});
const current=file=>fs.readFileSync(file,'utf8');
function functions(source,names){const ast=ts.createSourceFile('fixture.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);return ast.statements.filter(n=>ts.isFunctionDeclaration(n)&&names.includes(n.name?.text)).map(n=>n.getText(ast));}
for(const [file,names] of [
 ['apps/mobile/src/screens/OutfitDetailScreen.tsx',['buildWeatherReasons','getRainSignalPct','formatAdviceTime','getTimeAdvicePresentation','formatWindSpeed']],
 ['apps/mobile/src/screens/DestinationListScreen.tsx',['buildDestinationWarning','getDestinationResultBanner','getAreaLabel','getGlobalAreaLabel','getCountryCityLabel','isAdministrativeNoise','trimAdministrativeSuffix','getDestinationActionText','getDestinationSchedule','getRepeatLabel','getAlertPillLabel','getStatusColor']],
])assert.deepEqual(functions(current(file),names),functions(old(file),names),file+' policy helpers changed');
// The native card model now applies the same arrival window on both platforms.
// Exercise the actual model, including missing fields and another location's forecast.
await import('./check-ios-uiux.mjs');
const outing='apps/mobile/src/utils/homeOuting.ts';
const stripRevisedForecastFunctions=source=>{
 const file=ts.createSourceFile('outing.ts',source,ts.ScriptTarget.Latest,true);
 return file.statements.filter(n=>!ts.isFunctionDeclaration(n)||!['snapshotReliable','buildRainForecast'].includes(n.name.text)).map(n=>n.getText(file));
};
assert.deepEqual(stripRevisedForecastFunctions(current(outing)),stripRevisedForecastFunctions(old(outing)));
await import('./check-home-outing.mjs');
const filters='apps/mobile/src/components/WardrobeFilterControls.tsx';
const labels=['getCategoryFilterLabel','getSeasonFilterLabel','getPurposeFilterLabel','getFilterConfig'];
assert.deepEqual(functions(current(filters),labels),functions(old(filters),labels));
const selectorLogic=source=>source.slice(source.indexOf('export function WardrobeFilterControls'),source.indexOf('return (',source.indexOf('const selectFilterValue')));
assert.equal(selectorLogic(current(filters)),selectorLogic(old(filters)));
for(const file of ['apps/mobile/src/utils/todayOutfit.ts','apps/mobile/src/utils/confirmedInteractionFeedback.ts','apps/mobile/src/components/HomePlanMaterial.tsx','apps/mobile/src/navigation/routes.ts'])assert.equal(current(file),old(file),file+' must retain baseline policy/hidden routes/material/filter');
for(const file of ['apps/mobile/src/screens/OutfitDetailScreen.tsx','apps/mobile/src/screens/DestinationListScreen.tsx']){
 const effects=source=>{const ast=ts.createSourceFile('fixture.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);const found=[];function visit(node){if(ts.isCallExpression(node)&&node.expression.getText(ast)==='React.useEffect')found.push(node.getText(ast));ts.forEachChild(node,visit);}visit(ast);return found;};
 assert.deepEqual(effects(current(file)),effects(old(file)),file+' confirmed feedback effect changed');
}
console.log('PASS unchanged weather reasons/date/schedule/temperature/action helpers; today scope/presence/stale, confirmed haptic effects, approved independent filters/native material and hidden routes retain exact baseline policy.');

// The sole allowed card extension presents only this destination's own weather.
const helper=functions(current('apps/mobile/src/screens/DestinationListScreen.tsx'),['getDestinationWeatherPresentation'])[0];
const evaluate=new Function(ts.transpileModule(helper,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+';return getDestinationWeatherPresentation;')();
const adviceSource=functions(current('apps/mobile/src/screens/OutfitDetailScreen.tsx'),['getTimeAdvicePresentation'])[0];
const advice=new Function('uiIconAssets',ts.transpile(adviceSource)+';return getTimeAdvicePresentation;')({rain:'rain',shirt:'shirt',check:'check'});
assert.equal(advice(60,17,{}).icon,'rain');
assert.equal(advice(59,17,{}).icon,'shirt');
assert.equal(advice(59,18,{}).icon,'check');
const fresh={source:'weatherkit',current:{tempC:20,condition:'clear'},hourly:[{time:new Date(Date.now()+86400000).toISOString()}]};
assert.deepEqual(evaluate(fresh),{weatherCondition:'clear',weatherAvailable:true,weatherNotice:null});
for(const value of [undefined,{...fresh,source:'fallback'},{...fresh,locationUnverified:true},{...fresh,current:{...fresh.current,tempAvailable:false}},{...fresh,current:{...fresh.current,tempC:NaN}}])assert.equal(evaluate(value).weatherAvailable,false);
assert.equal(evaluate({...fresh,stale:true}).weatherNotice,'이전 날씨 · 업데이트 필요');
assert.equal(evaluate({...fresh,hourly:[]}).weatherNotice,'시간대별 예보 확인 중');
console.log('PASS destination-only weather presence, fallback, stale and missing forecast presentation.');
