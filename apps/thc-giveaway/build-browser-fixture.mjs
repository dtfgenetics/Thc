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
  check($('start').disabled,'requires host preparation');
  $('names').value='Demo A\nDemo B\nDemo C';
  $('names').dispatchEvent(new Event('input',{bubbles:true}));
  $('gift').value='Demo B';$('apply').click();
  check(!$('arenaStart').disabled,'prepare enables start');
  const before=canvas.toDataURL();$('arenaStart').click();
  check($('countdown').textContent==='3','countdown starts');
  advance(3000);advance(8000);
  check(canvas.toDataURL()!==before,'animated scene changes');
  check(document.querySelector('[data-duck-animation="paddle-rig-v1"]'),'articulated character renderer enabled');
  const poseA=duckPose(.1,1,true),poseB=duckPose(.3,1,true);
  check(poseA.wing!==poseB.wing&&poseA.left!==poseB.left,'character limbs move independently');
  const frozen=duckPose(.3,1,false);
  check(frozen.wing===0&&frozen.left===0&&frozen.roll===0&&frozen.blink===1,'reduced-motion pose is static');
  check($('sector').textContent==='Frost bridge','sector changes');
  $('arenaPause').click();const clock=$('clock').textContent;advance(4000);
  check($('clock').textContent===clock,'pause freezes clock');
  $('arenaPause').click();advance(24000);
  check($('arenaRecipient').textContent==='Demo B'&&!$('arenaResult').hidden,'scripted exhibition result visible');
  check(root.scrollWidth<=width+1,'finish layout overflow');
  const card=$('arenaResult').getBoundingClientRect(),scene=canvas.getBoundingClientRect();
  check(card.width<scene.width&&card.height<scene.height,'finish card leaves race visible');
  check(card.top>=scene.top-1&&card.bottom<=scene.bottom+1,'finish card stays within arena');
  advance(2500);$('dismissResult').click();$('reset').click();advance(6000);
  check($('arenaResult').hidden&&!$('arenaStart').disabled,'reset restores controls');
  check(document.querySelector('.exhibition-label').textContent.includes('preselected recipient'),'disclosure persists');
  root.dataset.raceQa='passed';
 }catch(error){root.dataset.raceQa='failed';root.dataset.raceQaError=String(error);console.error(error)}
})();
</script>`;
if(!source.includes('<script>')||!source.includes('</body>'))throw Error('Expected fixture anchors missing');
writeFileSync(resolve(dir,'index.html'),source.replace('<script>',clock+'<script>').replace('</body>',assertions+'</body>'));
