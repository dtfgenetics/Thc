import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { chromium } from 'playwright';

// Exact candidates: these are source-fixture checks, not live route or runtime proof.
const refs = {
  "contact": "7c3d5165c20aeeaa75ec668631499ec881a59467",
  "support": "8e8bbeb7981c67811a0f277c715f62a7d1efc12d",
  "editorial": "b1dd1a79970ec2b56cbbbdeecca92caebd52c7ea",
  "projects": "d688b700da464d3dcfab4346009784607b4f0c36"
};
const readCandidate = (ref,path) => execFileSync('git',['show',ref+':'+path],{encoding:'utf8',maxBuffer:8*1024*1024});
for (const ref of Object.values(refs)) {
  assert.match(ref,/^[0-9a-f]{40}$/);
  execFileSync('git',['fetch','--no-tags','--depth=1','origin',ref],{stdio:['ignore','inherit','inherit']});
  assert.equal(execFileSync('git',['rev-parse',ref+'^{commit}'],{encoding:'utf8'}).trim(),ref);
}
const visual = readFileSync('site/design-system/dtf-visual-v1.css','utf8');
const shared = ['responsive-layout-v1','sitewide-ux-polish-v1'].map(id=>readFileSync('site/wordpress/assets/'+id+'.css','utf8')).join('\n');
const style = '<style>'+visual+'\n'+shared+'</style>';
const wrap = source => '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+style+'</head><body>'+source+'</body></html>';
const fixture = mkdtempSync(join(tmpdir(),'dtf-candidate-ux-'));
let browser;
try {
  // Use the committed Gallery regression’s isolated in-memory WordPress fixture, with no external traffic.
  for (const path of ['scripts/test-support-page-usability.mjs','scripts/finalize-wordpress-gallery-visual-v3.mjs','site/wordpress/visual-quality-policy.json','site/wordpress/pages/about.html','site/wordpress/pages/gallery.html']) {
    const target=join(fixture,path);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,readCandidate(refs.support,path));
  }
  for (const args of [[],['--empty']]) execFileSync(process.execPath,['scripts/test-support-page-usability.mjs',...args],{cwd:fixture,env:{PATH:process.env.PATH,SUPPORT_FIXTURE_DIR:fixture},stdio:'inherit'});
  const projects = readCandidate(refs.projects,'site/public-route-patch/projects/index.html')
    .replace(/<link rel='stylesheet'[^>]+>/,"<style>"+readCandidate(refs.projects,'site/public-route-patch/projects/projects.css')+"</style>");
  const cases = [
    {name:'contact',sha:refs.contact,html:wrap(readCandidate(refs.contact,'site/wordpress/pages/contact.html')),root:'main',count:7,links:['/community/','/seeds/','/learn/','/games/','/tools/']},
    {name:'about',sha:refs.support,html:wrap(readCandidate(refs.support,'site/wordpress/pages/about.html')),root:'main',count:5,links:['/seeds/','/learn/','/tools/','/games/','/gallery/','/community/']},
    {name:'gallery',sha:refs.support,html:wrap(readFileSync(join(fixture,'gallery.html'),'utf8')),root:'.dtf-gallery-v3',count:1,links:['#dtf-genetics-gallery','#thc-visual-gallery','/learn/infographics/','/seeds/','/learn/','/growlens/','/games/']},
    {name:'gallery-empty',sha:refs.support,html:wrap(readFileSync(join(fixture,'gallery-empty.html'),'utf8')),root:'.dtf-gallery-v3',count:0,links:['/learn/','/learn/infographics/']},
    {name:'journal',sha:refs.editorial,html:wrap(readCandidate(refs.editorial,'site/wordpress/pages/journal.html')),root:'main',count:1,links:['/seeds/','/learn/','/courses/','/tools/','/games/','/community/','/learn/sources/']},
    {name:'blog',sha:refs.editorial,html:wrap(readCandidate(refs.editorial,'site/wordpress/pages/blog.html')),root:'.dtf-blog',count:1,links:['/learn/','/seeds/','/tools/','/games/','/projects/','/community/','/gallery/','/contact/']},
    {name:'projects',sha:refs.projects,html:projects,root:'main',count:7,links:['#platform','#live-games','#multiplayer','#development','/games/']}
  ];
  browser=await chromium.launch({headless:true});
  const output=[];
  const failures=[];
  mkdirSync('.artifacts/candidate-ux',{recursive:true});
  const persist=()=>writeFileSync('.artifacts/candidate-ux/results.json',JSON.stringify({passed:output,failed:failures},null,2)+'\n');
  for (const width of [320,390,768,1024,1440]) for (const item of cases) {
    const context=await browser.newContext({viewport:{width,height:900},hasTouch:width===390,javaScriptEnabled:false});
    try {
      const page=await context.newPage();
      await page.route('**/*',route=>route.abort());
      await page.setContent(item.html,{waitUntil:'domcontentloaded'});
      const root=page.locator(item.root);
      assert.equal(await root.count(),1,item.name+' root');
      assert.equal(await root.locator('h1').count(),1,item.name+' H1');
      const overflow=async(label)=>{
        const size=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
        assert.ok(size.scroll<=size.client+2,item.name+' '+width+' '+label+' horizontal overflow '+JSON.stringify(size));
      };
      await overflow('initial');
      for (const href of item.links) {
        const links=root.locator('a').filter({visible:true});
        const candidates=await links.evaluateAll((nodes,href)=>nodes.filter(n=>n.getAttribute('href')===href && !n.closest('details:not([open])')).length,href);
        assert.ok(candidates>0,item.name+' '+width+' missing direct visible route '+href);
      }
      const summaries=root.locator('details>summary');
      assert.equal(await summaries.count(),item.count,item.name+' summary count');
      for (const summary of await summaries.all()) {
        const state=summary.locator('..');
        assert.equal(await state.getAttribute('open'),null);
        const box=await summary.boundingBox();
        assert.ok(box&&box.height>=43.5&&box.width>=43.5,item.name+' '+width+' summary target '+JSON.stringify(box));
        assert.ok(box.x>=-1&&box.x+box.width<=width+1,item.name+' '+width+' summary clipped');
        await summary.focus();
        await page.keyboard.press('Enter');
        assert.notEqual(await state.getAttribute('open'),null,item.name+' keyboard expand');
        await overflow('expanded');
        await page.keyboard.press('Space');
        assert.equal(await state.getAttribute('open'),null,item.name+' keyboard collapse');
        if(width===390){await summary.tap({timeout:8000});assert.notEqual(await state.getAttribute('open'),null,item.name+' touch expand');await summary.tap({timeout:8000});assert.equal(await state.getAttribute('open'),null);}
      }
      const result={page:item.name,sha:item.sha,width,disclosures:item.count,primaryDestinations:item.links.length,keyboard:true,noJavaScript:true,overflow:false};
      output.push(result);console.log(JSON.stringify(result));
    } catch (error) {
      const result={page:item.name,sha:item.sha,width,error:String(error)};
      failures.push(result);console.error(JSON.stringify(result));
    } finally {await context.close();persist();}
  }
  persist();
  assert.equal(output.length+failures.length,35);
  assert.deepEqual(failures,[],'One or more candidate viewport tests failed');
} finally {await browser?.close();rmSync(fixture,{recursive:true,force:true});}
