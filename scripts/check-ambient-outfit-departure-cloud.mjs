// Synthetic state and inert callbacks around actual C1/C4/G1/filter JSX.
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';
import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),output=path.resolve(process.argv[2]||'/tmp/weatheron-outfit-departure-cloud');
const req=createRequire(root+'/package.json'),puppeteer=req('puppeteer'),{createCanvas,loadImage,GlobalFonts}=req('@napi-rs/canvas');
fs.mkdirSync(output,{recursive:true});const records=[],standard={width:390,height:844,scale:1,lang:'ko'};
const variants=[standard,{width:440,height:956,scale:1,lang:'ko'},{width:320,height:568,scale:1,lang:'ko'},{width:320,height:568,scale:1.6,lang:'en'},{width:320,height:568,scale:2,lang:'ja'}];
const server=http.createServer((request,response)=>{const url=new URL(request.url,'http://localhost'),asset=url.pathname.startsWith('/repo/'),file=asset?path.resolve(root,url.pathname.slice(6)):path.resolve(output,url.pathname==='/'?'index.html':url.pathname.slice(1));
const allowed=asset?file.startsWith(root+'/assets/')||file.startsWith(root+'/apps/mobile/assets/fonts/'):['index.html','bundle.js'].includes(path.relative(output,file));
if(!allowed){response.writeHead(403).end();return;}try{response.setHeader('Content-Type',({'.js':'text/javascript','.html':'text/html','.png':'image/png','.otf':'font/otf'})[path.extname(file)]||'application/octet-stream');response.end(fs.readFileSync(file));}catch{response.writeHead(404).end();}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const browser=await puppeteer.launch({executablePath:process.env.CHROMIUM_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : puppeteer.executablePath()),headless:true,args:['--no-sandbox']});
function build(before){const env={...process.env};if(before)env.WEATHERON_CLOUD_BASELINE='1';else delete env.WEATHERON_CLOUD_BASELINE;execFileSync(process.execPath,[root+'/scripts/build-ambient-outfit-departure-cloud.mjs',output],{cwd:root,env,stdio:'pipe'});}
async function click(page,label){const button=await page.$(`[aria-label="${label}"]`);assert.ok(button,label);await button.click();}
async function capture(stage,route,mode,variant=standard,extra={}){
const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
const name=`${stage}-${route}-${mode}-${variant.width}-${variant.scale}-${variant.lang}-${extra.scenario||'standard'}${extra.count!==undefined?'-count'+extra.count:''}${extra.long?'-long':''}${extra.reduce?'-reduced':''}${extra.active?'-active':''}`;
try{await page.setViewport({width:variant.width,height:variant.height,deviceScaleFactor:1});await page.goto(`http://127.0.0.1:${server.address().port}/?${new URLSearchParams({route,mode,scale:String(variant.scale),lang:variant.lang,...extra})}`,{waitUntil:'networkidle0'});await page.evaluate(()=>document.fonts.ready);
const g=await page.evaluate(()=>{const scroll=[...document.querySelectorAll('div')].find(e=>getComputedStyle(e).overflowY==='auto'),controls=[...document.querySelectorAll('[role=button]')].filter(e=>e.getBoundingClientRect().height>0);
return {viewport:scroll?.clientHeight,content:scroll?.scrollHeight,horizontalOverflow:scroll?scroll.scrollWidth>scroll.clientWidth+1:document.body.scrollWidth>innerWidth+1,
clippedControls:controls.filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.getAttribute('aria-label')||e.innerText),shortControls:controls.filter(e=>e.getBoundingClientRect().height<43.5).length,
textOutsideControls:controls.flatMap(e=>{const b=e.getBoundingClientRect();return [...e.querySelectorAll('*')].filter(t=>t.childNodes.length===1&&t.childNodes[0].nodeType===3).filter(t=>{const r=t.getBoundingClientRect();return r.top<b.top-1||r.bottom>b.bottom+1||r.left<b.left-1||r.right>b.right+1;}).map(t=>t.textContent);}),
loadedImages:[...document.images].every(e=>e.complete&&e.naturalWidth>0),koreanInForeignText:window.fixture.scale>1&&/[가-힣]/.test(document.body.innerText),haptics:window.haptics,
text:document.body.innerText,images:[...document.images].filter(e=>e.src.includes('/outfits/')).map(e=>({width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}))};});
await page.screenshot({path:output+'/'+name+'.png'});assert.deepEqual(errors,[],name+' runtime');assert.equal(g.loadedImages,true,name+' images');
if(stage==='after'){assert.equal(g.horizontalOverflow,false,name+' horizontal');assert.deepEqual(g.clippedControls,[],name+' control overflow');assert.equal(g.shortControls,0,name+' targets');assert.deepEqual(g.textOutsideControls,[],name+' text outside button');assert.equal(g.koreanInForeignText,false,name+' localization: '+g.text);assert.equal(g.haptics,0,name+' idle haptic');assert.ok(g.images.every(image=>image.width>0&&image.height>0),name+' collapsed outfit image');}
let lastVisible=true;
if (route !== 'filters') {
  lastVisible=await page.evaluate(()=>{
    const scroll=[...document.querySelectorAll('div')].find(e=>getComputedStyle(e).overflowY==='auto');
    const last=[...scroll.querySelectorAll('[role=button]')].at(-1);
    const viewport=scroll.getBoundingClientRect();
    // At large text sizes a destination card can exceed the entire viewport.
    last.scrollIntoView({block:'start'});
    const top=last.getBoundingClientRect().top;
    last.scrollIntoView({block:'end'});
    const bottom=last.getBoundingClientRect().bottom;
    return top>=viewport.top-1 && top<viewport.bottom && bottom<=viewport.bottom+1 && bottom>viewport.top;
  });
  if(stage==='after')assert.equal(lastVisible,true,name+' last action');
  if(g.content>g.viewport)await page.screenshot({path:output+'/'+name+'-bottom.png'});
}
if(stage==='after'&&route==='filters'){assert.equal(await page.$$eval('[role=button]',buttons=>buttons.length),3,name+' three independent filters');assert.equal(await page.$$eval('[aria-selected="true"]',markers=>markers.length),extra.active?2:0,name+' independent active selections');}
if(stage==='after'&&route==='G1'){const count=Number(extra.count??3);const cards=await page.$$('[aria-label$="목적지 상세 보기"]');if(variant.lang==='ko')assert.equal(cards.length,count,name+' all destinations');}
if(stage==='after'&&variant===standard&&mode==='light'&&!Object.keys(extra).length){
 if(route==='C1'){const label=await page.evaluate(()=>[...document.querySelectorAll('[aria-label]')].map(e=>e.getAttribute('aria-label')).find(s=>s.endsWith(' 상세 보기')&&!s.includes('조언')));await click(page,label);for(const label of ['코디 자세히 보기','우산 추천','코디 스타일 기준 수정'])await click(page,label);const wardrobe=await page.evaluate(()=>[...document.querySelectorAll('[aria-label]')].map(e=>e.getAttribute('aria-label')).find(s=>s.startsWith('내 옷장 ')));await click(page,wardrobe);assert.deepEqual(await page.evaluate(()=>window.actions),['C4','C4','H4','O4','C2']);}
 else if(route==='C4'){await click(page,'코디 저장');await page.waitForFunction(()=>window.haptics===1);assert.deepEqual(await page.evaluate(()=>window.actions),[['save-outfit','C4']]);const saved=await page.$('[aria-label="저장 완료"]');assert.ok(saved);await saved.click();assert.equal(await page.evaluate(()=>window.haptics),1);await click(page,'내 옷장 보기');await click(page,'아이템 추가');await click(page,'뒤로');assert.deepEqual(await page.evaluate(()=>window.actions),[['save-outfit','C4'],'C2','C3','C1']);}
 else if(route==='G1'){let labels=await page.evaluate(()=>[...document.querySelectorAll('[aria-label$="목적지 상세 보기"]')].map(e=>e.getAttribute('aria-label')));await page.evaluate(()=>window.fixture.now+=1000);await click(page,labels[1]);await page.waitForFunction(()=>window.haptics===1);assert.equal(await page.evaluate(()=>document.querySelectorAll('[aria-selected="true"]').length),1);await click(page,labels[1]);assert.equal(await page.evaluate(()=>window.haptics),1);assert.equal(await page.$('[aria-label="목록 하단 목적지 추가"]'),null);assert.match(g.text,/3\/3/);}
}
if(stage==='after' && route==='G1' && mode==='light' && extra.count===2){
 await click(page,'목록 하단 목적지 추가');
 assert.ok((await page.evaluate(()=>window.actions)).includes('P1'));
}
records.push({stage,route,mode,...variant,...extra,...g,lastVisible});
}finally{await page.close();}}
try{build(true);for(const route of ['C1','C4','G1'])for(const mode of ['light','dark'])await capture('before',route,mode);
if(process.argv.includes('--before-only')){fs.writeFileSync(output+'/before-results.json',JSON.stringify({records},null,2));console.log('Captured 6 actual baseline renders.');}
else{build(false);for(const route of ['C1','C4','G1'])for(const mode of ['light','dark']){for(const variant of variants)await capture('after',route,mode,variant);await capture('after',route,mode,standard,{reduce:'1'});}
for(const route of ['C1','C4'])for(const scenario of ['missing','zero','stale','no-forecast','air-only'])for(const mode of ['light','dark'])await capture('after',route,mode,scenario==='air-only'?variants[3]:standard,{scenario});
for(const count of [0,1,2,5])for(const mode of ['light','dark'])await capture('after','G1',mode,standard,{count});
await capture('after','G1','dark',variants[3],{count:5,long:'1'});for(const scenario of ['route-error','no-origin'])await capture('after','G1','light',standard,{scenario});
for(const mode of ['light','dark']){await capture('after','filters',mode,standard);await capture('after','filters',mode,standard,{active:'1'});await capture('after','filters',mode,variants[3],{active:'1'});}
GlobalFonts.registerFromPath(root+'/apps/mobile/assets/fonts/Pretendard-Regular.otf','Pretendard');
for(const route of ['C1','C4','G1'])for(const mode of ['light','dark']){const detail=route==='C4',file=detail?`WeatherON-02A-Outfit-Main-20261009/images/02-outfit-detail-ios-${mode}-v2.png`:`WeatherON-01A-Core-Weather-20261009/images/01-core-ios-${mode}-v3.png`,ref=await loadImage(root+'/docs/design/ambient-surface-pages-20261009/'+file),crop=detail?[65,67,547,1134]:route==='C1'?[410,77,348,851]:[780,77,347,851];
const canvas=createCanvas(1170,1440),ctx=canvas.getContext('2d');ctx.fillStyle='#edf2f7';ctx.fillRect(0,0,1170,1440);ctx.drawImage(ref,...crop,0,60,390,crop[3]*390/crop[2]);for(const[i,stage]of ['before','after'].entries())ctx.drawImage(await loadImage(output+`/${stage}-${route}-${mode}-390-1-ko-standard.png`),(i+1)*390,60);
ctx.fillStyle='#edf2f7';ctx.fillRect(0,0,1170,55);ctx.fillStyle='#111738';ctx.font='20px Pretendard';ctx.fillText('승인 원본 · 폭 정규화',12,32);ctx.fillText('기준 02f68c1 · Cloud',402,32);ctx.fillText('최종 · Cloud',792,32);ctx.font='18px Pretendard';ctx.fillText('합성 모델 / RN Web · UIKit Glass, iPhone, 실제 저장·햅틱 검증 아님',12,1420);fs.writeFileSync(output+`/comparison-${route}-${mode}.png`,canvas.toBuffer('image/png'));}
fs.writeFileSync(output+'/results.json',JSON.stringify({baseline:'02f68c1b5d7240b3e2b62728610c893715334edb',boundary:'Actual JSX / RN Web / synthetic weather and saved destinations, frozen fixture clock. Native Glass opaque fallback; simulated fontScale and safe area 59/88. No OS/account/persistence/device actions.',records},null,2));console.log('PASS '+records.length+' renders and inert navigation/selection/save callbacks. No iPhone claims.');}
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
