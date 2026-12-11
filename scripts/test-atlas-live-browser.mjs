// Read-only production browser acceptance. No request interception or local asset substitutes.
// Browser emulation is not physical-device certification.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {importUrl,verifyAsset} from './verify-atlas-runtime-live.mjs';

const origin='https://dtfseeds.com';
const runtimeUrl=(parent,target)=>{
 const url=new URL(importUrl(readFileSync('site/public-route-patch/'+parent,'utf8'),parent,target,origin+'/'));
 return url.pathname+url.search;
};
const bootstrap=runtimeUrl('atlas/index.html','atlas/atlas-3d-bootstrap.js');
const flower=runtimeUrl('atlas/atlas-3d-v4.js','atlas/atlas-flower-geometry.mjs');
// This mode runs in PR CI without contacting production or installing Chromium.
if(process.argv.includes('--source-contract')){
 const html=readFileSync('site/public-route-patch/atlas/index.html','utf8');
 const explorer=readFileSync('site/public-route-patch/atlas/anatomy-explorer/index.html','utf8');
 for(const selector of ['data-plant-3d','data-plant-reset','data-plant-anatomy-label','flower-anatomy','trichomes-resin','root-system']) assert.ok(html.includes(selector),'Missing whole-plant markup: '+selector);
 for(const selector of ['leaf-tissue-controls','leaf-3d-launch','leaf-3d-host','cell-parts','cell-3d-launch','cell-3d-host']) assert.ok(explorer.includes(selector),'Missing explorer markup: '+selector);
 assert.ok(bootstrap.startsWith('/atlas/atlas-3d-bootstrap.js?'));
 assert.ok(flower.startsWith('/atlas/atlas-flower-geometry.mjs?'));
 console.log('PASS hosted browser acceptance source contract',bootstrap,flower);
 process.exit(0);
}
const {default:puppeteer}=await import('puppeteer-core');
const browser=await puppeteer.launch({
 executablePath:process.env.CHROME_PATH, headless:true,
 args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
async function tap(page,selector,mobile){
 const element=await page.waitForSelector(selector,{visible:true,timeout:15000});
 await element.evaluate(el=>el.scrollIntoView({block:'center',inline:'center',behavior:'instant'}));
 const hit=await element.evaluate(el=>{
  const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,target=document.elementFromPoint(x,y);
  return {x,y,width:r.width,height:r.height,reachable:el===target||el.contains(target),cover:target?.tagName};
 });
 assert.ok(hit.reachable,'Obscured control '+selector+': '+JSON.stringify(hit));
 if(mobile) await page.touchscreen.tap(hit.x,hit.y);
 else await page.mouse.click(hit.x,hit.y);
 return hit;
}
const failures=[];
try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const mobile=viewport.width<500,context=await browser.createBrowserContext();
  const page=await context.newPage(),errors=[],responses=new Map();
  try{
   await page.setViewport({...viewport,hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1});
   await page.setCacheEnabled(false);
   await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
   page.on('pageerror',e=>errors.push(e.message));
   page.on('response',r=>{const url=new URL(r.url());if(url.origin===origin&&url.pathname.startsWith('/atlas/'))responses.set(url.pathname+url.search,r);});
   const response=await page.goto(origin+'/atlas/?atlas3d=1',{waitUntil:'domcontentloaded',timeout:45000});
   assert.equal(response.status(),200);
   assert.equal(new URL(page.url()).origin,origin);
   assert.equal(new URL(page.url()).pathname,'/atlas/');
   await page.waitForFunction(()=>{const host=document.querySelector('[data-plant-3d]');return host?.dataset.renderState==='ready'&&host.dataset.controlsReady==='true';},{timeout:60000});
   const state=await page.$eval('[data-plant-3d]',host=>({generation:host.dataset.rendererGeneration,mode:host.dataset.modelMode,width:host.querySelector('canvas')?.width,height:host.querySelector('canvas')?.height}));
   assert.equal(state.generation,'v4');
   assert.equal(state.mode,'procedural-pbr');
   assert.ok(state.width>0&&state.height>0);
   for(const [path,source] of [[bootstrap,'atlas/atlas-3d-bootstrap.js'],[flower,'atlas/atlas-flower-geometry.mjs']]){
    const result=responses.get(path);
    assert.ok(result,'Missing real Chromium HTTP module: '+path);
    // Fresh contexts and disabled cache require 200, not an unverifiable 304.
    // Reuse the release verifier's exact URL, MIME and bounded byte contract.
    await verifyAsset(origin+path,readFileSync('site/public-route-patch/'+source),async()=>({
     url:result.url(),status:result.status(),
     headers:{get:name=>result.headers()[name.toLowerCase()]??null},
     body:[await result.buffer()]
    }));
   }
   for(const id of ['flower-anatomy','trichomes-resin','root-system']){
    await tap(page,'[data-plant-focus="'+id+'"]',mobile);
    await page.waitForFunction(value=>document.querySelector('[data-plant-3d]').dataset.plantInspection===value,{timeout:15000},id);
   }
   const reset=await tap(page,'[data-plant-reset]',mobile);
   assert.ok(reset.height>=44);
   await page.waitForFunction(()=>document.querySelector('[data-plant-3d]').dataset.plantInspection==='whole',{timeout:15000});
   assert.equal(await page.$eval('[data-plant-3d]',host=>host.dataset.isolation),'off');
   assert.equal(await page.$eval('[data-plant-anatomy-label]',label=>label.hidden),true);
   const anatomy=await page.goto(origin+'/atlas/anatomy-explorer/',{waitUntil:'domcontentloaded',timeout:45000});
   assert.equal(anatomy.status(),200);
   await tap(page,'#leaf-tissue-controls button[data-tissue="palisade"]',mobile);
   assert.match(await page.$eval('#leaf-tissue-status',e=>e.textContent),/Palisade mesophyll/);
   await tap(page,'#leaf-3d-launch',mobile);
   await page.waitForSelector('#leaf-3d-host canvas',{visible:true,timeout:45000});
   await tap(page,'#cell-parts button[data-part="nucleus"]',mobile);
   await tap(page,'#cell-3d-launch',mobile);
   await page.waitForSelector('#cell-3d-host canvas',{visible:true,timeout:45000});
   assert.equal(await page.$eval('#cell-parts button[data-part="nucleus"]',e=>e.getAttribute('aria-pressed')),'true');
   assert.deepEqual(errors,[],'Uncaught browser errors');
   console.log('PASS live Atlas V4.2.3 whole plant, reset, leaf and cell at '+viewport.width+'x'+viewport.height);
  }catch(error){failures.push(viewport.width+'x'+viewport.height+': '+error.message);console.error(failures.at(-1));}
  finally{await context.close();}
 }
}finally{await browser.close();}
assert.deepEqual(failures,[],'Live Atlas browser acceptance failed');
