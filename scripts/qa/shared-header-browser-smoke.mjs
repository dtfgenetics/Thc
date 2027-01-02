import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { getWordPressSitewideHeaderBlock } from '../lib/sitewide-header-template-v6.mjs';

// A generated, exact-checkout fixture. No live-site writes or external requests.
const extraStyles = ['responsive-layout-v1', 'sitewide-ux-polish-v1']
  .map(id=>`<style id="dtf-${id}">${readFileSync(new URL('../../site/wordpress/assets/'+id+'.css', import.meta.url), 'utf8')}</style>`).join('');
const fixture = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shared header test</title></head><body>${getWordPressSitewideHeaderBlock(extraStyles)}<main id="main"><h1>Local navigation fixture</h1><button id="outside">Outside navigation</button></main></body></html>`;
const readProject = path => readFileSync(new URL('../../'+path, import.meta.url), 'utf8');
const homeFixture = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>THC Lab homepage fixture</title><style>body{margin:0}</style></head><body>${getWordPressSitewideHeaderBlock(extraStyles)}${readProject('site/wordpress/pages/home.html')}</body></html>`;
const searchRoot='site/public-route-patch';
const routes = new Map([
  ['/qa-home/', ['text/html',homeFixture]],
  ['/learn/search/', ['text/html',readProject(searchRoot+'/learn/search/index.html')]],
  ['/learn/search/search-v1.mjs', ['text/javascript',readProject(searchRoot+'/learn/search/search-v1.mjs')]],
  ['/learn/search/thc-search-explain-v1.mjs', ['text/javascript',readProject(searchRoot+'/learn/search/thc-search-explain-v1.mjs')]],
  ['/assets/vendor/fuse-7.1.0.min.mjs', ['text/javascript',readProject(searchRoot+'/assets/vendor/fuse-7.1.0.min.mjs')]],
  ['/learn/search/search-index.json', ['application/json',readProject(searchRoot+'/learn/search/search-index.json')]],
  ['/learn/encyclopedia/encyclopedia-index.json', ['application/json',readProject(searchRoot+'/learn/encyclopedia/encyclopedia-index.json')]],
]);
const server = http.createServer((req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const [type,body]=routes.get(pathname)||['text/html',fixture];
  res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});
  res.end(body);
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
const groups = ['THC Lab','Academy','Tools','Atlases','Genetics','Community'];
const widths = [320,390,768,1120,1121,1259,1260,1280,1440];
const bounds = async (locator, width, label) => {
  const box=await locator.boundingBox();
  assert.ok(box && box.width>0 && box.height>0,`${label} not visible at ${width}px`);
  assert.ok(box.x>=-1 && box.x+box.width<=width+1,`${label} exceeds viewport at ${width}px: ${JSON.stringify(box)}`);
  return box;
};
const checkOverflow=async(page,width)=>{
  const size=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
  assert.ok(size.scroll<=size.client+2,`Horizontal overflow at ${width}px: ${JSON.stringify(size)}`);
};
try {
  browser=await chromium.launch({headless:true});
  for(const width of widths){
    console.log('Testing shared header at '+width+' CSS px');
    const page=await browser.newPage({viewport:{width,height:844},hasTouch:width===390});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin+'/learn/',{waitUntil:'load'});
    const nav=page.locator('#dtf-global-primary-nav');
    const menu=page.locator('.dtf-global-menu');
    const search=page.locator('.dtf-global-search>summary');
    await page.locator('[data-dtf-menu-ready="true"]').waitFor();
    if(width<=1259){
      assert.equal(await nav.isVisible(),false,'Mobile navigation must start closed');
      await menu.click();
      assert.equal(await menu.getAttribute('aria-expanded'),'true');
    }
    const top=nav.locator('a:not([data-dtf-nav-secondary])');
    assert.equal(await top.count(),9);
    for(const link of await top.all()) await bounds(link,width,'Primary link');
    await checkOverflow(page,width);
    for(const group of groups){
      const summary=nav.locator(`summary[aria-label="More ${group} destinations"]`);
      const size=await bounds(summary,width,group+' disclosure');
      assert.ok(size.width>=43.5 && size.height>=43.5,group+' touch target must be 44px');
      await summary.focus();
      await page.keyboard.press('Enter');
      const panel=summary.locator('..').locator('.dtf-global-nav-panel');
      await panel.waitFor({state:'visible'});
      await bounds(panel,width,group+' panel');
      assert.equal(await nav.locator('.dtf-global-nav-disclosure[open]').count(),1);
      const links=panel.locator('a');
      assert.ok(await links.count()>0);
      await page.keyboard.press('Tab');
      assert.ok(await links.first().evaluate(el=>document.activeElement===el),'Tab must reach first submenu destination');
      await page.keyboard.press('Escape');
      await panel.waitFor({state:'hidden'});
      assert.ok(await summary.evaluate(el=>document.activeElement===el),'Escape must restore disclosure focus');
      await checkOverflow(page,width);
    }
    const learn=nav.locator('summary[aria-label="More THC Lab destinations"]');
    const courses=nav.locator('summary[aria-label="More Academy destinations"]');
    if(width===390){await learn.tap();await courses.tap();}
    else{await learn.click();await courses.click();}
    await courses.locator('..').locator('.dtf-global-nav-panel').waitFor({state:'visible',timeout:5000});
    assert.equal(await learn.locator('..').getAttribute('open'),null,'Only one category should be open');
    await search.click();
    await page.locator('.dtf-global-search__panel').waitFor({state:'visible'});
    assert.equal(await courses.locator('..').getAttribute('open'),null,'Search must dismiss navigation dropdown');
    if(width<=1259){
      await page.waitForFunction(()=>document.querySelector('.dtf-global-menu').getAttribute('aria-expanded')==='false',{},{timeout:1500});
      assert.equal(await menu.getAttribute('aria-expanded'),'false','Search must close mobile navigation');
    }
    await bounds(page.locator('.dtf-global-search__panel'),width,'Search panel');
    await page.keyboard.press('Escape');
    assert.ok(await search.evaluate(el=>document.activeElement===el),'Search Escape must restore focus');
    if(width<=1259) await menu.click();
    await learn.click();
    await page.locator('#outside').focus();
    assert.equal(await learn.locator('..').getAttribute('open'),null,'Outside focus must dismiss dropdown');
    await checkOverflow(page,width);
    assert.deepEqual(errors,[],`Browser errors at ${width}px`);
    console.log(JSON.stringify({width,primaryLinks:9,dropdowns:6,keyboard:true,overflow:false}));
    await page.close();
  }
  // Exercise the actual canonical Home and the same search runtime/index shipped
  // by the repository, at multiple phone and desktop widths. No live writes.
  for(const width of [320,390,768,1280]){
    const page=await browser.newPage({viewport:{width,height:844}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin+'/qa-home/',{waitUntil:'load'});
    const lab=page.locator('.dtf-directory-grid').getByRole('link',{name:'THC Lab',exact:true});
    assert.ok(await lab.isVisible(),'THC Lab must be visible on Home');
    const links=page.locator('.dtf-directory-grid a');
    assert.equal(await links.count(),6);
    for(const link of await links.all()){
      const box=await bounds(link,width,'Home discovery link');
      assert.ok(box.height>=43.5,'Home discovery link must have a 44px target');
    }
    await checkOverflow(page,width);
    assert.equal(await page.locator('.release-grid,.release-card').count(),0);
    const homeSearch=page.locator('form.thc-lab-search');
    await bounds(homeSearch,width,'Home search');
    await homeSearch.locator('input[name="q"]').fill('VPD');
    await Promise.all([page.waitForURL(url=>url.pathname==='/learn/search/'&&url.searchParams.get('q')==='VPD'),homeSearch.locator('button[type="submit"]').click()]);
    const panel=page.locator('.search-recommendations');
    await panel.waitFor({state:'visible'});
    await bounds(panel,width,'Matching tools');
    assert.ok(await panel.locator('a[href="/vpd-chart/"]').count(),'VPD query must recommend the existing VPD tool');
    assert.ok(await page.locator('.search-card').count()>0,'Education search returns ranked resources');
    await page.locator('button[data-search-filter="Encyclopedia"]').click();
    assert.equal(await panel.count(),0,'Tool recommendations must not clutter the Encyclopedia-only view');
    assert.ok(await page.locator('.search-card').count()>0,'VPD must find encyclopedia entries');
    await checkOverflow(page,width);
    assert.deepEqual(errors,[],`Homepage/search browser errors at ${width}px`);
    console.log(JSON.stringify({width,homeLinks:6,query:'VPD',matchedTool:true,encyclopedia:true,overflow:false}));
    await page.close();
  }
  // Native disclosure and GET search are usable if the runtime never boots.
  const context=await browser.newContext({viewport:{width:390,height:844},javaScriptEnabled:false});
  const page=await context.newPage();
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.goto(origin+'/');
  assert.equal(await page.locator('#dtf-global-primary-nav').isVisible(),true);
  assert.equal(await page.locator('.dtf-global-menu').isVisible(),false);
  await page.locator('summary[aria-label="More THC Lab destinations"]').click();
  assert.equal(await page.locator('.dtf-global-nav-disclosure[open] a').count(),3);
  await page.locator('summary[aria-label="More THC Lab destinations"]').click();
  await page.locator('.dtf-global-search>summary').click();
  await page.locator('#dtf-global-search-query').fill('fixture search');
  await Promise.all([page.waitForURL(url=>url.searchParams.get('s')==='fixture search'),page.locator('.dtf-global-search__form button').click()]);
  await context.close();
  console.log('Native no-JavaScript navigation and GET search passed.');
} finally {
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
