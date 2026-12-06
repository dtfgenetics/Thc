import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
const dir=resolve(process.argv[2]||'');
if(!process.argv[2])throw Error('Pass a temporary fixture directory');
mkdirSync(dir,{recursive:true});
const source=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const clock=String.raw`<script>
(() => {
 let time=0,id=0;const pending=new Map();
 Object.defineProperty(performance,'now',{value:()=>time,configurable:true});
 window.requestAnimationFrame=fn=>{pending.set(++id,fn);return id};
 window.cancelAnimationFrame=key=>pending.delete(key);
 window.raceQaAdvance=ms=>{time+=ms;const callbacks=[...pending.values()];pending.clear();for(const fn of callbacks)fn(time)};
})();
</script>`;
const assertions=String.raw`<script>
(() => {
 const root=document.documentElement, $=id=>document.getElementById(id), check=(value,msg)=>{if(!value)throw Error(msg)};
 try {
  const advance=window.raceQaAdvance;
  const width=innerWidth, canvas=$('scene'), ctx=canvas.getContext('2d');
  const expectedNarrow=new URLSearchParams(location.search).get('narrow')==='1';
  check(expectedNarrow?width<=700:width>700,'unexpected viewport '+width);
  check(root.scrollWidth<=width+1,'horizontal overflow');
  check(canvas.getBoundingClientRect().width>100&&canvas.height>100,'canvas has usable size');
  check(ctx.getImageData(10,10,1,1).data[3]===255,'canvas rendered opaque scenery');
  const expectedRenderer=new URLSearchParams(location.search).get('renderer')||'webgl';
  check(canvas.getAttribute('data-character-renderer')===expectedRenderer,'unexpected renderer '+canvas.getAttribute('data-character-renderer'));
  if(expectedRenderer==='webgl'){
   const gl=duck3D.surface.getContext('webgl'),pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
   gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
   let opaque=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i]>100)opaque++;
   check(gl.getError()===gl.NO_ERROR&&opaque>500,'actual 3D mesh pixels rendered');
  }
  check($('start').disabled,'requires host preparation');
  check(document.querySelector('[data-broadcast-engine="opening-v1"]'),'broadcast engine enabled');
  $('broadcast').click();check(document.querySelector('.race').classList.contains('broadcast-mode'),'broadcast presentation enabled');
  check(root.scrollWidth<=width+1,'broadcast layout fits viewport');$('broadcast').click();
  check(document.querySelector('[data-duck-model="sculpted-v2"]'),'sculpted model active');
  check(document.querySelector('[data-finale-engine="spark-trails-v1"]'),'finale renderer enabled');
  check($('sound').getAttribute('aria-pressed')==='false'&&!soundOn&&audio===null,'sound starts muted without autoplay');
  check(document.querySelector('[data-cinematic-camera="smooth-v1"]'),'smooth camera enabled');
  check(document.querySelector('[data-holiday-production="winter-gala-v1"]'),'holiday production renderer enabled');
  if(new URLSearchParams(location.search).get('crowd')==='1'){
   const names=Array.from({length:30},(_,i)=>'Racer '+(i+1));
   $('names').value=names.join('\n');$('names').dispatchEvent(new Event('input',{bubbles:true}));$('gift').value='Racer 30';$('apply').click();
   check(ducks.length===30,'all 30 racers accepted');
   check(canvas.getAttribute('data-character-renderer')===expectedRenderer,'crowd renderer remains available');
   if(expectedRenderer==='webgl')check(duck3D.surface.getAttribute('data-mesh-detail')==='crowd','crowd mesh optimization active');
   $('arenaStart').click();advance(3000);advance(8000);advance(8000);advance(8000);advance(8000);
   check($('arenaRecipient').textContent==='Racer 30','crowd result correct');
   check(canvas.getAttribute('data-character-renderer')===expectedRenderer,'renderer survives crowd finish');
   $('reset').click();advance(6000);check(!$('arenaStart').disabled,'crowd reset works');
   root.dataset.raceQa='passed';return;
  }
  $('names').value='Demo A\nDemo B\nDemo C';
  $('names').dispatchEvent(new Event('input',{bubbles:true}));
  $('gift').value='Demo B';$('apply').click();
  check(!$('arenaStart').disabled,'prepare enables start');
  const before=canvas.toDataURL();$('arenaStart').click();
  check($('countdown').textContent==='3','countdown starts');check(!$('openingTitle').hidden,'opening title visible');
  advance(3000);check($('openingTitle').hidden,'opening title clears at race start');advance(8000);
  check(canvas.toDataURL()!==before,'animated scene changes');
  check(document.querySelector('[data-duck-animation="paddle-rig-v1"]'),'articulated character renderer enabled');
  const poseA=duckPose(.1,1,true),poseB=duckPose(.3,1,true);
  check(poseA.wing!==poseB.wing&&poseA.left!==poseB.left,'character limbs move independently');
  const frozen=duckPose(.3,1,false);
  check(frozen.wing===0&&frozen.left===0&&frozen.roll===0&&frozen.blink===1,'reduced-motion pose is static');
  check($('sector').textContent==='Frost bridge','sector changes');
  if(new URLSearchParams(location.search).get('capture')==='1'){const arena=document.querySelector('.race');document.body.replaceChildren(arena);document.body.style.cssText='margin:0;padding:16px;background:#081526';arena.style.cssText='max-width:1200px;margin:0 auto';render(elapsed/duration,finished?2.5:0);root.dataset.raceQa='passed';return;}
  $('arenaPause').click();const clock=$('clock').textContent;advance(4000);
  check($('clock').textContent===clock,'pause freezes clock');
  $('arenaPause').click();advance(24000);
  check($('arenaRecipient').textContent==='Demo B'&&!$('arenaResult').hidden,'scripted exhibition result visible');
  check(root.scrollWidth<=width+1,'finish layout overflow');
  const card=$('arenaResult').getBoundingClientRect(),scene=canvas.getBoundingClientRect();
  check(card.width<scene.width&&card.height<scene.height,'finish card leaves race visible');
  check(card.top>=scene.top-1&&card.bottom<=scene.bottom+1,'finish card stays within arena');
  if(new URLSearchParams(location.search).get('capture')==='finish'){advance(2500);const arena=document.querySelector('.race');document.body.replaceChildren(arena);document.body.style.cssText='margin:0;padding:16px;background:#081526';arena.style.cssText='max-width:1200px;margin:0 auto';render(elapsed/duration,finished?2.5:0);root.dataset.raceQa='passed';return;}
  advance(2500);$('dismissResult').click();$('reset').click();advance(6000);
  check($('arenaResult').hidden&&!$('arenaStart').disabled,'reset restores controls');
  check(document.querySelector('.exhibition-label').textContent.includes('preselected recipient'),'disclosure persists');
  root.dataset.raceQa='passed';
 }catch(error){root.dataset.raceQa='failed';root.dataset.raceQaError=String(error);console.error(error)}
})();
</script>`;
if(!source.includes('<script>')||!source.includes('</body>'))throw Error('Expected fixture anchors missing');
writeFileSync(resolve(dir,'index.html'),source.replace('<script>',clock+'<script>').replace('</body>',assertions+'</body>'));
