// Chrome exercises the real packaged routes over loopback with no module or JSON responses.
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,extname,sep} from 'node:path';
import {once} from 'node:events';
import {ids} from '../../scripts/build-arcade.mjs';

async function exercise(games) {
  const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
  const failures = [];
  for (const width of [360,1280]) {
    for(const game of ['',...games,'seed-man-platformer']) {
      const frame=document.createElement('iframe');
      frame.width=width;
      frame.height=800;
      try {
        const loaded=new Promise(resolve=>frame.onload=resolve);
        frame.src='/games/'+(game ? game+'/' : '');
        document.body.append(frame);
        await loaded;
        const doc=frame.contentDocument;
        const get=s=>doc.querySelector(s);
        const number=s=>parseInt(get(s).textContent,10);
        const check=(ok,msg)=>{if(!ok) throw Error(msg)};
        const click=s=>{
          const b=get(s);
          check(b && !b.disabled && b.getClientRects().length, 'Missing or inactive '+s+' '+get('#load-status')?.textContent+' '+frame.contentWindow.testErrors.join(' '));
          b.click();
        };
        const settle=async predicate=>{
          for(let i=0;i<60;i++){ if(predicate()) return; await wait(80); }
          throw Error('Timed out: '+predicate+' '+get('#load-status')?.textContent);
        };
        if(game && game!=='seed-man-platformer') check(get('.arcade-mission'),'Missing mission');
        check(doc.documentElement.scrollWidth<=width+1,'Overflow '+doc.documentElement.scrollWidth);
        switch(game) {
          case '': {
            // Hub guide inventory is separate from the canonical release navigation.
            // Require each established guide, not merely an aggregate button count.
            const expected = ['high-iq','high-land','seed-man-platformer','crossword','who-took-it',
              'grower-conversations','terpocalypse','high-life','chess-checkers','weedopolis',
              'strain-showdown','phenoquest','strain-match','grow-room-bingo','lost-in-the-terps',
              'mystery-strain','spin-the-strain','grow-room-defense','harvest-hustle','trichome-trials',
              'pheno-hunter','pheno-draft','high-lines','bud-or-bluff','protect-the-plants'];
            const guideRoutes = Array.from(doc.querySelectorAll('.pin-game'), button =>
              button.closest('article')?.querySelector('a[href^="/games/"]')?.pathname.split('/')[2]);
            check(new Set(guideRoutes).size===guideRoutes.length,'Duplicate game guides');
            check(expected.every(id=>guideRoutes.includes(id)), 'Missing guides: '+expected.filter(id=>!guideRoutes.includes(id)).join(', '));
            const chessCard = page => page.querySelector('a[href="/games/chess-checkers/"]')?.closest('article');
            const filterButton = (page,label) => Array.from(page.querySelectorAll('#gameFilters button')).find(button=>button.textContent===label);
            const chess = chessCard(doc);
            check(chess?.querySelector('.guide')?.textContent.includes('Win a game of chess or checkers'), 'Missing chess guide');
            check(chess.dataset.kind==='Strategy','Chess guide category');
            filterButton(doc,'Strategy').click();
            const pin = chess.querySelector('.pin-game');
            check(!chess.hidden && pin.getClientRects().length,'Chess missing from Strategy');
            check(pin.getAttribute('aria-pressed')==='false','Chess unexpectedly saved before test');
            pin.click();
            check(pin.getAttribute('aria-pressed')==='true','Chess Save did not update');
            filterButton(doc,'Saved').click();
            check(!chess.hidden && doc.querySelectorAll('article:not([hidden]) .pin-game').length===1,'Saved filter did not isolate chess');
            check(JSON.stringify(JSON.parse(frame.contentWindow.localStorage.getItem('dtf-game-favorites-v1')))==='["chess-checkers"]','Saved chess route mismatch');
            const reloaded = new Promise(resolve=>frame.onload=resolve);
            frame.contentWindow.location.reload();
            await reloaded;
            const restoredDoc=frame.contentDocument;
            const restored=chessCard(restoredDoc);
            const restoredPin=restored?.querySelector('.pin-game');
            check(restoredPin?.getAttribute('aria-pressed')==='true','Chess Save lost after reload');
            filterButton(restoredDoc,'Saved').click();
            check(!restored.hidden && restoredPin.getClientRects().length,'Saved chess missing after reload');
            restoredPin.click();
            check(restored.hidden && restoredPin.getAttribute('aria-pressed')==='false','Removing chess Save failed');
            check(JSON.stringify(JSON.parse(frame.contentWindow.localStorage.getItem('dtf-game-favorites-v1')))==='[]','Save cleanup failed');
            restoredDoc.querySelector('#gameFinderClear').click();
            check(!restored.hidden && filterButton(restoredDoc,'All').getAttribute('aria-pressed')==='true','Clear did not reset filters');
            break;
          }
          case 'grow-room-defense':
            click('[data-tool]'); click('button[data-instance]');
            check(number('#round-stat')===2,'Deploy did not advance the round'); break;
          case 'harvest-hustle':
            click('#start-shift'); click('.next-station'); click('#start-shift');
            check(number('#score-stat')>0,'Station did not score');break;
          case 'high-life':
            click('#start-game');
            for(let n=0;n<18;n++) {click('.action-card.available'); click('#continue-button');}
            check(get('.arcade-mission').textContent.includes('CLEARED'),'Career incomplete');break;
          case 'mystery-strain':
            click('#start-game'); click('[data-question]');
            check(number('#candidates-left')<20,'Question did not eliminate anyone');break;
          case 'pheno-draft':
            for(let n=0;n<12;n++) click('[data-choice]');
            check(get('#phase-state').textContent==='COMPLETE','Draft incomplete');break;
          case 'pheno-hunter':
            click('[data-scout]'); check(number('#token-stat')===9,'Scout was not charged');break;
          case 'root-cause':
            click('.inspection-button'); check(number('#inspection-stat')===1,'Inspection did not register');break;
          case 'high-lines':
            await settle(()=>get('#art-mount [data-region]'));
            click('[data-color]');
            get('#art-mount [data-region]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
            check(number('#colored-stat')===1,'Paint did not stick');break;
          case 'spin-the-strain':
            click('#spin'); await settle(()=>!get('#spin').disabled);
            check(number('#spin-count')===1,'No spin result');break;
          case 'trichome-trials':
            click('[data-score-step="1"]');check(number('#scorecard-progress')===1,'Score did not register');break;
          case 'seed-man-platformer': {
            await settle(()=>get('#seed-man-level-select')?.options.length===20);
            const select=get('#seed-man-level-select');
            select.selectedIndex=19;
            select.dispatchEvent(new Event('change',{bubbles:true}));
            check(get('#load-status').textContent.includes('20/20'),'Final level did not load');break;
          }
        }
        await wait(80);
        check(!frame.contentWindow.testErrors.length,frame.contentWindow.testErrors.join('; '));
      } catch(error) {failures.push([game||'hub',width,String(error)]);}
      finally {frame.remove();}
    }
  }
  await fetch('/results',{method:'POST',body:JSON.stringify(failures)});
}

const root=resolve('site/public-route-patch');
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png'};
const profile=mkdtempSync(tmpdir()+'/arcade-');
let finish;
const results=new Promise(resolve=>{finish=resolve;});
const server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname==='/results' && req.method==='POST') {
    let body='';
    for await(const chunk of req) body+=chunk;
    res.end('ok'); finish(body);return;
  }
  if(pathname==='/') {
    res.setHeader('Content-Type','text/html');
    res.end('<body><script>('+exercise.toString()+')('+JSON.stringify(ids)+')</script>');return;
  }
  const file=resolve(root,'.'+pathname+(pathname.endsWith('/')?'index.html':''));
  const type=mime[extname(file)];
  if(!file.startsWith(root+sep)||!type){res.writeHead(404).end();return;}
  try {
    const content=readFileSync(file);
    res.setHeader('Content-Type',type+'; charset=utf-8');
    if(type==='text/html') res.end(content.toString().replace(/<head>/i,
      '<head><script>window.testErrors=[];console.error=(...a)=>testErrors.push(a.join(" "));onerror=m=>{testErrors.push(m)};onunhandledrejection=e=>testErrors.push(String(e.reason));</script>'));
    else res.end(content);
  } catch {res.writeHead(404).end();}
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const child=spawn(process.env.CHROME_BIN||'google-chrome',['--headless','--disable-dev-shm-usage','--no-first-run',
  '--disable-background-networking','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'});
const timer=setTimeout(()=>finish(null),100000);
child.on('error',()=>finish(null));
child.on('exit',()=>finish(null));
try {
  const body=await results;
  if(!body) throw Error('Chrome unavailable or browser timed out');
  const failures=JSON.parse(body);
  if(failures.length) { console.error(JSON.stringify(failures)); throw Error('Browser checks failed'); }
  console.log('Hub + 11 games passed at 360 and 1280 px without external modules or JSON.');
} finally {
  clearTimeout(timer);
  server.close();
  if(child.pid && child.exitCode===null) {child.kill();await once(child,'exit').catch(()=>{});}
  try { rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:250}); }
  catch(error) { console.warn('Temporary browser profile cleanup:',error.code); }
}
