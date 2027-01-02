import * as THREE from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { boardPoint, routePoints, sampleRoute } from './city-layout.js';
import { cameraBlend, frameDelta } from './city-camera-timing.js';
import { buildLocation } from './city-buildings.js';
import { makeDice } from './city-dice.js';
import { buildCityEnvironment } from './city-environment.js';
import { createDevelopment } from './city-development.js';
import { decorateLandmark, landmarks } from './city-landmarks.js';
import { createCharacter, characterNames ,poseCharacter} from './city-characters.js';
import { createCityEffects } from './city-effects.js';
import { describeCityEvent } from './city-events.js';
import { createCityLighting, cityLightingModes } from './city-lighting.js';
import { chooseLabels } from './city-label-layout.js';
import { buildFestival } from './city-festival.js';
import {createCityAtmosphere,resolveQuality,qualityModes,weatherModes} from './city-atmosphere.js';
// OrbitControls setup adapted from Bizangel/MonopolyClone CameraController.tsx.
// Copyright (c) 2022 Luis De Ávila; see licenses/monopolyclone-MIT.txt.
const Game=window.WeedopolisGame, DATA=window.WEEDOPOLIS_EDITION;
const host=document.getElementById('cityViewport'),toggle=document.getElementById('cityToggle');
const title=document.getElementById('cityLocation'),overview=document.getElementById('cityOverview');
const follow=document.getElementById('cityFollow'),labels=document.getElementById('cityLabels');
let scene,renderer,camera,controls,observer,dice,environment,effects,lighting,festival,frame=0,active=false,following=true,previousRoll=0;
let lastFrameAt=null;
let atmosphere,qualityMode='auto',weatherMode='clear',quality=resolveQuality('auto',window.innerWidth,window.devicePixelRatio),lastLabelAt=-Infinity;
let lastState=null,previousMovement=null,walk=null,arrival=null,selectedIndex=null,cinematicUntil=0;
const busy=()=>active&&!reduced()&&!document.hidden&&performance.now()<cinematicUntil;
Game.cityPresentationBusy=busy;
function refreshLock(){const locked=busy();host.dataset.cinematic=locked?'playing':'idle';for(const id of ['cityPropertyInfo','cityTurnActions','cityTradeDesk','cityTradeToggle','cityDetails'])document.getElementById(id).inert=locked;}
function finishCinematic(){cinematicUntil=0;refreshLock();}
const plots=[],actors=new Map(),palette=[0xe9b749,0xe45d53,0x42a1d3,0x9b69d4,0x65c889,0xf4a263,0xeeeeee,0xd472ae];
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const mesh=(geometry,color)=>new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.7}));
const box=(w,h,d,color,x,y,z,parent)=>{const m=mesh(new THREE.BoxGeometry(w,h,d),color);m.position.set(x,y,z);parent.add(m);return m;};
function actor(player){return createCharacter(THREE,scene,player,palette[(Number(player.id)||0)%8]);}
function positionActor(a,p){const pt=boardPoint(p.position);a.root.position.set(pt.x+(p.id%3-1)*.55,.23,pt.z+(Math.floor(p.id/3)-1)*.48);}
function createPlot(space){
 const pt=boardPoint(space.index),root=new THREE.Group();root.position.set(pt.x,0,pt.z);scene.add(root);
 const base=box(3.05,.22,3.05,0xc9c2a2,0,.1,0,root);
 const inward=new THREE.Vector3(-pt.x,0,-pt.z);
 if(Math.abs(pt.x)>Math.abs(pt.z))inward.z=0;else inward.x=0;
 inward.normalize();
 const building=new THREE.Group();building.position.copy(inward.multiplyScalar(.72));root.add(building);
 building.rotation.y=Math.atan2(-inward.x,-inward.z);
 const kind=buildLocation(THREE,building,space);
 const landmark=decorateLandmark(THREE,building,space);lighting.register(landmark.neon);
 const developments=createDevelopment(THREE,root);
 developments.sync(0,0,true);
 const label=document.createElement('button');label.type='button';label.className='city-label';label.dataset.cityIndex=String(space.index);label.dataset.architecture=kind;label.dataset.landmark=landmark.name;label.dataset.motif=landmark.motif;label.textContent=space.name+(space.price?' · '+space.price+' BB':'');label.addEventListener('click',()=>{focusPlot(space.index);});labels.append(label);
 return {root,base,building,developments,label,space,landmark};
}
const money=n=>Number(n).toLocaleString('en-US')+' BB';
function updateHud(state,index){
 const current=state?.players[state.turn],space=state?.spaces[index??current?.position]||DATA.spaces[index??0];
 const panel=document.getElementById('cityPropertyInfo'),balances=document.getElementById('cityBalances'),actions=document.getElementById('cityTurnActions');
 panel.replaceChildren();balances.replaceChildren();actions.replaceChildren();
 const heading=document.createElement('strong');heading.textContent=space.name;panel.append(heading);
 const landmarkName=document.createElement('small');landmarkName.className='city-landmark-name';landmarkName.textContent=landmarks[space.name]?.[0]||space.name;panel.append(landmarkName);
 const info=document.createElement('p');
 info.textContent=space.price?('Price '+money(space.price)+' · '+(space.type==='property'?'Base rent '+money(space.rent[0])+' · Upgrade '+money(space.upgradeCost):space.type==='category'?'Premium Line':'Utility')+' · '+(space.owner==null?'Available':state?.players.find(p=>p.id===space.owner)?.name||'Owned')+(space.mortgaged?' · Mortgaged':'')):space.notes;
 panel.append(info);
 if(Game.isOwnable(space)){
   const details=document.createElement('details');details.className='city-deed';
   const summary=document.createElement('summary');summary.textContent='Rent and development prices';details.append(summary);
   const rows=[['Purchase',money(space.price)],['Mortgage',money(space.mortgageValue)],['Redeem',money(Math.ceil(space.mortgageValue*1.1))]];
   if(space.type==='property'){
     rows.push(['Base rent',money(space.rent[0])],['Complete group',money(space.rent[0]*2)]);
     for(let i=1;i<=4;i++)rows.push([i+' Grow Tent'+(i===1?'':'s'),money(space.rent[i])]);
     rows.push(['Dispensary',money(space.rent[5])],['Each upgrade',money(space.upgradeCost)]);
   }else if(space.type==='category'){DATA.categoryRent.forEach((v,i)=>rows.push([(i+1)+' Premium Line'+(i?'s':''),money(v)]));}
   else{rows.push(['One utility',DATA.utilityMultipliers.one+' × roll basis'],['Both utilities',DATA.utilityMultipliers.both+' × roll basis'],['Roll basis','Greater of dice total or 7']);}
   const list=document.createElement('dl');for(const [k,v] of rows){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dd.textContent=v;list.append(dt,dd);}details.append(list);panel.append(details);
 }
 if(current&&(!Game.onlineActive?.()||Game.onlineCanAct())&&!current.computer&&!current.bankrupt&&!state.humanTrade&&['roll','end'].includes(state.phase)){
   const owned=state.spaces.filter(s=>s.owner===current.id);
   if(owned.length){
     const select=document.createElement('select');select.setAttribute('aria-label','Manage owned property');
     const empty=document.createElement('option');empty.value='';empty.textContent='Manage owned property';select.append(empty);
     for(const s of owned){const option=document.createElement('option');option.value=String(s.index);option.textContent=s.name+(s.mortgaged?' · Mortgaged':'');select.append(option);}
     select.value=space.owner===current.id?String(space.index):'';
     select.addEventListener('change',()=>{if(select.value!=='')focusPlot(Number(select.value));});panel.append(select);
   }
   if(space.owner===current.id){
     const group=document.createElement('div');group.className='city-manage-actions';
     const turn=state.turn,phase=state.phase;
     const control=(label,disabled,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=disabled;b.addEventListener('click',()=>{if(!busy()&&Game.state===state&&state.turn===turn&&state.phase===phase&&!state.humanTrade&&space.owner===current.id&&!b.disabled)fn();});group.append(b);};
     if(space.type==='property'&&!space.mortgaged&&space.upgrades<5)control((space.upgrades===4?'Build Dispensary':'Add Grow Tent')+' · '+money(space.upgradeCost),!Game.canUpgrade(space.index),()=>Game.upgrade(space.index));
     if(space.mortgaged)control('Redeem · '+money(Math.ceil(space.mortgageValue*1.1)),current.money<Math.ceil(space.mortgageValue*1.1),()=>Game.unmortgage(space.index));
     else control('Mortgage · '+money(space.mortgageValue),space.upgrades>0,()=>Game.mortgage(space.index));
     panel.append(group);
   }
 }

 for(const p of state?.players||[]){
 const item=document.createElement('span');item.className='city-balance'+(p.id===current?.id?' current':'');item.title=characterNames[Number.isInteger(p.characterStyle)&&p.characterStyle>=0&&p.characterStyle<8?p.characterStyle:p.id%8];item.textContent=p.name+' · '+money(p.money)+(p.bankrupt?' · Out':'');balances.append(item);
 }
 // Reuse the actual game controls (not cloned controls) so auction and trade
 // event handlers, validation, consent, and accessibility remain intact.
 if(state?.humanTrade){
   const offer=state.humanTrade;
   const give=[offer.offerSpaceIndex==null?null:state.spaces[offer.offerSpaceIndex]?.name,offer.offerCash?money(offer.offerCash):null].filter(Boolean).join(' + ')||'Nothing';
   const receive=[offer.requestSpaceIndex==null?null:state.spaces[offer.requestSpaceIndex]?.name,offer.requestCash?money(offer.requestCash):null].filter(Boolean).join(' + ')||'Nothing';
   const message=document.createElement('p');message.textContent=current.name+' offers '+give+' for '+receive+'.';actions.append(message);
 }
 if(Game.onlineSpecial?.(actions))return;
 if(state?.phase==='auction'&&state.pending?.type==='buy'){
   const lot=state.spaces[state.pending.spaceIndex];
   const heading=document.createElement('strong');heading.textContent='Auction · '+lot.name+' · '+money(lot.price);actions.append(heading);
   const fields=document.createElement('div');fields.className='city-auction-fields';
   const inputs=[];
   for(const p of state.players.filter(p=>!p.bankrupt)){
     const label=document.createElement('label');label.textContent=p.name+' · '+money(p.money);
     if(p.computer){const text=document.createElement('span');text.textContent='Automatic bid';label.append(text);}
     else{const input=document.createElement('input');input.type='number';input.min='0';input.max=String(Math.max(0,p.money));input.step='1';input.value='0';input.inputMode='numeric';input.setAttribute('aria-label',p.name+' city auction bid');label.append(input);inputs.push([p,input]);}
     fields.append(label);
   }
   actions.append(fields);
   const submit=document.createElement('button');submit.type='button';submit.className='primary';submit.textContent='Resolve Auction';
   const status=document.createElement('p');status.setAttribute('role','status');
   submit.addEventListener('click',()=>{
     if(busy()||Game.state!==state||state.phase!=='auction'||state.pending?.spaceIndex!==lot.index)return;
     const bids={};
     for(const [p,input] of inputs){const n=Number(input.value);if(!Number.isSafeInteger(n)||n<0||n>p.money){status.textContent='Enter a whole-number bid within each balance.';input.focus();return;}bids[p.id]=n;}
     for(const p of state.players.filter(p=>p.computer&&!p.bankrupt))bids[p.id]=Game.computerBid(p,lot);
     Game.auctionCurrent(bids);
   });actions.append(submit,status);
 }
 // Module listeners may run before the DOMContentLoaded flat-board listener.
 // Derive controls from the current engine state, never from stale DOM.
 const action=(label,fn,disabled=false,primary=false)=>{
   const button=document.createElement('button');button.type='button';button.textContent=label;button.disabled=disabled;if(primary)button.className='primary';
   const phase=state.phase,turn=state.turn,pending=state.pending,offer=state.humanTrade;
   button.addEventListener('click',()=>{if(!busy()&&Game.state===state&&state.phase===phase&&state.turn===turn&&state.pending===pending&&state.humanTrade===offer&&!button.disabled)fn();});actions.append(button);
 };
 if(state&&current){
   if(state.humanTrade){action('Accept Offer',()=>Game.respondHumanTrade(true),false,true);action('Decline Offer',()=>Game.respondHumanTrade(false));}
   else if(!current.computer&&!current.bankrupt){
     if(state.phase==='roll'){action('Roll Dice',()=>Game.rollDice(),false,true);if(current.inJail)action(current.jailFreeCards>0?'Use Trim Jail Card':'Pay 50 BB to Leave',()=>Game.payToLeaveJail());}
     else if(state.phase==='action'&&state.pending?.type==='buy'){const lot=state.spaces[state.pending.spaceIndex];action('Buy '+lot.name,()=>Game.buyCurrent(),current.money<lot.price,true);action('Send to Auction',()=>Game.declineCurrent());}
     else if(state.phase==='end')action(Game.grantDoublesRoll?.(current)?'Roll Again':'End Turn',()=>Game.nextTurn(),false,true);
   }
 }
 const cardList=state?.turnCards?.length?state.turnCards:state?.pending?.card?[state.pending.card]:[];
 for(const card of cardList){const message=document.createElement('p');message.className='city-card-notice';message.textContent=card.deck+' · '+card.text;actions.prepend(message);}
 if(state?.phase==='finished'){const winner=document.createElement('strong');winner.textContent=(Game.activePlayers()[0]?.name||'No player')+' wins Weedopolis.';actions.append(winner);}

}
function focusPlot(index){
 if(!camera)return;following=false;selectedIndex=index;document.getElementById('cityLocationPicker').value=String(index);
 const p=boardPoint(index),out=new THREE.Vector3(p.x,0,p.z).normalize();
 arrival={index,start:performance.now(),duration:reduced()?0:650,from:camera.position.clone(),targetFrom:controls.target.clone(),to:new THREE.Vector3(p.x+out.x*8,9,p.z+out.z*8),targetTo:new THREE.Vector3(p.x,1,p.z)};
 const space=lastState?.spaces[index]||DATA.spaces[index];
 title.textContent=space.name+(space.price?' · '+space.price+' BB':'');
 document.querySelector('#board [data-space-index="'+index+'"]')?.click();updateHud(lastState,index);
}
function resetCamera(){if(!camera)return;following=false;arrival=null;selectedIndex=null;document.getElementById('cityLocationPicker').value='';controls.target.set(0,0,0);camera.position.set(36,48,38);controls.update();}
function sync(state){
 lastState=state;if(!active)return;
 const events=effects.sync(state,boardPoint,performance.now(),reduced());
 const notice=document.getElementById('cityTransaction');
 if(events.length){const ordered=[...events].sort((a,b)=>Number(b.win)-Number(a.win));notice.textContent=ordered.slice(0,5).map(e=>describeCityEvent(e,state.players.find(p=>p.id===e.player)?.name||'Player',money)).join(' · ');notice.dataset.expires=String(performance.now()+4500);}

 const movement=state?.lastMovement;
 const roll=state?.rollSequence||0;
 if(roll!==previousRoll&&state?.lastDiceTotal){const pos=movement?.from??state.players[state.turn].position;dice.roll(state.dice,boardPoint(pos),reduced());if(!reduced())cinematicUntil=performance.now()+700;}
 previousRoll=roll;
 if(movement&&movement!==previousMovement&&actors.has(movement.playerId)&&!reduced()){
   const points=routePoints(movement);
   if(points.length>1&&state.players.find(p=>p.id===movement.playerId)?.position===movement.to){arrival=null;selectedIndex=null;walk={id:movement.playerId,points,start:performance.now()+(dice.rolling?650:0),duration:Math.min(1700,points.length*130),destination:movement.to};cinematicUntil=walk.start+walk.duration+700;following=true;}
 }
 previousMovement=movement;
 for(const p of state?.players||[]){
   const desired=Number.isInteger(p.characterStyle)&&p.characterStyle>=0&&p.characterStyle<8?p.characterStyle:p.id%8;
   if(actors.has(p.id)&&actors.get(p.id).style!==desired){const old=actors.get(p.id);scene.remove(old.root);const geometries=new Set(),materials=new Set();old.root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)materials.add(o.material);});for(const g of geometries)g.dispose();for(const m of materials)m.dispose();actors.delete(p.id);}
   if(!actors.has(p.id))actors.set(p.id,actor(p));
   const a=actors.get(p.id);a.root.visible=!p.bankrupt;
   if(walk?.id!==p.id)positionActor(a,p);
 }
 for(const [id,a] of actors)if(!state?.players.some(p=>p.id===id))a.root.visible=false;
 for(const plot of plots){
   const s=state?.spaces[plot.space.index]||plot.space;
   plot.base.material.color.set(s.owner==null?0xc9c2a2:palette[s.owner%8]);
   plot.developments.sync(s.upgrades,performance.now(),reduced());
   plot.label.dataset.upgrades=String(s.upgrades||0);
   plot.label.dataset.mortgaged=String(Boolean(s.mortgaged));
 }
 const current=state?.players[state.turn],space=current&&state.spaces[current.position];
 updateHud(state,selectedIndex);refreshLock();
 title.textContent=space?current.name+' · '+space.name+(space.price?' · '+space.price+' BB':''):'Strain City · 40 locations';
}
function resize(){if(!renderer)return;const w=host.clientWidth,h=host.clientHeight;if(w&&h){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}}
function applyGraphics(){
 quality=resolveQuality(qualityMode,host.clientWidth||window.innerWidth,window.devicePixelRatio);
 if(renderer){renderer.setPixelRatio(quality.pixelRatio);resize();}
 atmosphere?.setQuality(quality);lastLabelAt=-Infinity;
 host.dataset.quality=quality.mode;host.dataset.qualityPreference=qualityMode;
 document.getElementById('cityQuality').textContent='Graphics: '+qualityMode;
}
function applyWeather(){
 atmosphere?.setWeather(weatherMode);lighting?.setWeather(weatherMode);
 host.dataset.weather=weatherMode;document.getElementById('cityWeather').textContent='Weather: '+weatherMode;
}
function tick(now){
 if(!active)return;frame=requestAnimationFrame(tick);
 if(document.hidden){lastFrameAt=null;return;}
 const dt=frameDelta(lastFrameAt,now);lastFrameAt=now;
 refreshLock();dice.update(now);effects.update(now);
 const notice=document.getElementById('cityTransaction');if(Number(notice.dataset.expires||0)<now&&notice.textContent)notice.textContent='';
 environment?.update(now,reduced());festival?.update(now,reduced());atmosphere?.update(now,reduced());
 for(const plot of plots){plot.developments.update(now,reduced());plot.landmark.update(now,plot.space.index===selectedIndex,reduced());}
 if(walk&&now>=walk.start){
   dice.hide();
   const a=actors.get(walk.id),t=Math.min(1,(now-walk.start)/walk.duration),p=sampleRoute(walk.points,t);
   a.root.position.set(p.x,.23,p.z);a.root.rotation.y=p.yaw;poseCharacter(a,'walk',now-walk.start,reduced());
   if(following){const target=new THREE.Vector3(p.x,1,p.z);const delta=target.clone().sub(controls.target).multiplyScalar(cameraBlend(dt,reduced()));controls.target.add(delta);camera.position.add(delta);}
   if(t===1){const destination=walk.destination;poseCharacter(a,'idle',0,true);walk=null;sync(lastState);if(following)focusPlot(destination);else finishCinematic();}
 }
 for(const [id,a] of actors){if(!a.root.visible||walk?.id===id)continue;poseCharacter(a,lastState?.phase==='finished'?'victory':'idle',now+id*170,reduced());}
 if(arrival&&!walk){
   const t=arrival.duration===0?1:Math.min(1,(now-arrival.start)/arrival.duration),e=t*t*(3-2*t);
   camera.position.lerpVectors(arrival.from,arrival.to,e);controls.target.lerpVectors(arrival.targetFrom,arrival.targetTo,e);
   if(t===1){arrival=null;if(!walk)finishCinematic();}
 }
 for(const plot of plots){const highlight=plot.space.index===selectedIndex;plot.base.material.emissive.setHex(highlight?0x68521a:0);plot.base.material.emissiveIntensity=highlight?(reduced()?.5:.45+.2*Math.sin(now*.006)):0;plot.label.classList.toggle('city-label-selected',highlight);}
 controls.update(dt);camera.updateMatrixWorld();
 if(now-lastLabelAt>=quality.labelInterval){lastLabelAt=now;
 const w=host.clientWidth,h=host.clientHeight,point=new THREE.Vector3();
 const current=lastState?.players[lastState.turn]?.position;
 const candidates=[];
 for(const p of plots){
   point.set(p.root.position.x,2.1,p.root.position.z).project(camera);
   const x=(point.x+1)*w/2,y=(1-point.y)*h/2;
   if(point.z>1||point.z< -1||Math.abs(point.x)>1||Math.abs(point.y)>1)continue;
   const priority=p.space.index===selectedIndex?3:p.space.index===current?2:p.space.price?1:0;
   const width=w<600?100:145,height=30;
   if(x<width/2||x>w-width/2||y<Math.min(160,h*.25)||y>h*.69)continue;
   candidates.push({index:p.space.index,x,y,width,height,depth:point.z,priority});
 }
 const shown=chooseLabels(candidates,w<600?8:18);
 for(const p of plots){const c=candidates.find(c=>c.index===p.space.index);p.label.hidden=!shown.has(p.space.index);if(c&&shown.has(p.space.index))p.label.style.transform='translate('+c.x+'px,'+c.y+'px) translate(-50%,-50%)';}
 }
 renderer.render(scene,camera);
}
function open(){
 if(!renderer){
   renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(quality.pixelRatio);renderer.outputColorSpace=THREE.SRGBColorSpace;
   renderer.domElement.setAttribute('aria-label','Interactive 3D Strain City');host.prepend(renderer.domElement);
   scene=new THREE.Scene();dice=makeDice(THREE,scene);effects=createCityEffects(THREE,scene);scene.background=new THREE.Color(0xc4dccc);
   camera=new THREE.PerspectiveCamera(45,1,.1,180);
   controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.minDistance=5;controls.maxDistance=90;controls.maxPolarAngle=Math.PI*.47;controls.screenSpacePanning=false;controls.addEventListener('start',()=>{arrival=null;following=false;if(!walk)finishCinematic();});
   lighting=createCityLighting(THREE,scene,renderer);
   box(36,.5,36,0x395944,0,-.25,0,scene);box(28,.1,28,0x708c68,0,.02,0,scene);
   environment=buildCityEnvironment(THREE,scene);atmosphere=createCityAtmosphere(THREE,scene);
   festival=buildFestival(THREE,scene);host.dataset.festival='ready';
   for(const space of DATA.spaces)plots.push(createPlot(space));
   renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();close();toggle.textContent='3D unavailable';toggle.disabled=true;});
   observer=new ResizeObserver(()=>{const next=resolveQuality(qualityMode,host.clientWidth||window.innerWidth,window.devicePixelRatio);if(next.mode!==quality.mode||next.pixelRatio!==quality.pixelRatio)applyGraphics();else resize();});observer.observe(host);
 }
 host.hidden=false;applyGraphics();applyWeather();host.dataset.lighting=lighting.mode;document.body.classList.add('city-open');active=true;lastFrameAt=null;toggle.textContent='Exit 3D';toggle.setAttribute('aria-pressed','true');resetCamera();previousMovement=lastState?.lastMovement;previousRoll=Game.state?.rollSequence||0;sync(Game.state);resize();frame=requestAnimationFrame(tick);
}
function close(){active=false;lastFrameAt=null;finishCinematic();cancelAnimationFrame(frame);walk=null;arrival=null;for(const a of actors.values())poseCharacter(a,'idle',0,true);dice?.hide();effects?.clear();document.getElementById('cityTransaction').textContent='';host.hidden=true;document.body.classList.remove('city-open');toggle.textContent='3D City';toggle.setAttribute('aria-pressed','false');}
toggle.addEventListener('click',()=>{if(active){close();return;}try{open();}catch(error){close();title.textContent='3D is unavailable on this device';toggle.textContent='3D unavailable';toggle.disabled=true;console.warn('3D renderer unavailable',error);}});
document.addEventListener('visibilitychange',()=>{lastFrameAt=null;if(document.hidden){finishCinematic();walk=null;arrival=null;dice?.hide();}else if(active)sync(Game.state);});
document.getElementById('cityLighting').addEventListener('click',()=>{if(!lighting)return;const next=cityLightingModes[(cityLightingModes.indexOf(lighting.mode)+1)%cityLightingModes.length];lighting.apply(next);host.dataset.lighting=next;document.getElementById('cityLighting').textContent='Lighting: '+next;});
document.getElementById('cityQuality').addEventListener('click',()=>{qualityMode=qualityModes[(qualityModes.indexOf(qualityMode)+1)%qualityModes.length];applyGraphics();});
document.getElementById('cityWeather').addEventListener('click',()=>{weatherMode=weatherModes[(weatherModes.indexOf(weatherMode)+1)%weatherModes.length];applyWeather();});
const locationPicker=document.getElementById('cityLocationPicker');
for(const space of DATA.spaces){const option=document.createElement('option');option.value=String(space.index);option.textContent=space.name+(space.price?' · '+money(space.price):'');locationPicker.append(option);}
locationPicker.addEventListener('change',()=>{if(locationPicker.value!=='')focusPlot(Number(locationPicker.value));});
document.getElementById('cityExit').addEventListener('click',close);
document.getElementById('cityDetails').addEventListener('click',()=>{const details=document.querySelector('.city-deed');if(details)details.open=!details.open;});
overview.addEventListener('click',()=>{resetCamera();updateHud(lastState);});follow.addEventListener('click',()=>{const p=Game.state?.players[Game.state.turn];if(p){focusPlot(p.position);following=true;}});
Game.onChange(sync);lastState=Game.state;
