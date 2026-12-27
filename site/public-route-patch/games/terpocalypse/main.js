import{TILE,MAP,PLAYER_START,WEAPONS,ENEMY_TYPES,ENEMY_SPAWNS,PICKUPS}from"./game-data.js";
const canvas=document.getElementById("game"),ctx=canvas.getContext("2d"),overlay=document.getElementById("overlay"),startButton=document.getElementById("startButton"),toast=document.getElementById("toast"),objectiveText=document.getElementById("objectiveText"),touchControls=document.getElementById("touchControls"),soundToggle=document.getElementById("soundToggle");
const pauseToggle=document.getElementById("pauseToggle"),statusOverlay=document.getElementById("statusOverlay"),statusEyebrow=document.getElementById("statusEyebrow"),statusTitle=document.getElementById("statusTitle"),statusSubtitle=document.getElementById("statusSubtitle"),statusStats=document.getElementById("statusStats"),statusHint=document.getElementById("statusHint"),resumeButton=document.getElementById("resumeButton"),restartButton=document.getElementById("restartButton"),effectsToggle=document.getElementById("effectsToggle"),labelsToggle=document.getElementById("labelsToggle");
const FOV=Math.PI/3,MAX_VIEW=TILE*14,MAP_H=MAP.length,MAP_W=MAP[0].length,keysDown=new Set(),touchState=new Set();
const reducedMotionPref=typeof matchMedia==="function"&&Boolean(matchMedia("(prefers-reduced-motion:reduce)")?.matches);
const settings={soundOn:true,effectsOn:!reducedMotionPref,showLabels:true};
let width=1,height=1,projection=1,mode="menu",lastFrame=performance.now(),simTime=0,menuTime=0,tickCount=0,toastTimer=0,fireFlashUntil=0,fireFlashColor="#fff88c",burstWaveUntil=0,doorOpen=false,doorProgress=0,soundOn=true,audioCtx=null,missionRecorded=false;
let hitmarkerUntil=0,hitmarkerKill=false,shakePower=0,weaponRecoil=0,weaponSwitchAnim=0,bobPhase=0,bobAmount=0,slashUntil=0,tracerLine=null,damageDirAngle=null,damageDirUntil=0,bestScore=0;
let zBuffer=new Float32Array(1),lastPrompt="",snapshotVersion=0;
const explored=new Set(),particles=[],ambientMotes=[],props=[];
try{bestScore=Number(localStorage.getItem("dtf-terpocalypse-best")||0)||0}catch{}
const player={x:PLAYER_START.x,y:PLAYER_START.y,angle:PLAYER_START.angle,radius:15,hp:100,maxHp:100,armor:0,maxArmor:100,special:55,score:0,keys:{green:false},ammo:{light:24,heavy:4},weapons:Object.fromEntries(Object.entries(WEAPONS).map(([id,w])=>[id,{...w}])),currentWeapon:"shears",lastShot:0,lastSpecial:0,damageFlash:0};
const enemies=ENEMY_SPAWNS.map((s,i)=>{const t=ENEMY_TYPES[s.type];return{id:`enemy-${i}`,...s,...t,hp:t.maxHp,maxHp:t.maxHp,lastAttack:0,windupUntil:0,windupFired:false,alerted:false,alertUntil:0,painUntil:0,dead:false,deathTime:0,state:"idle",strafeDir:i%2===0?1:-1,strafeTimer:0,phase:i*1.7,visible:false}});
const pickups=PICKUPS.map((p,i)=>({...p,active:true,phase:i*0.9})),projectiles=[];
const doorTile=(()=>{for(let y=0;y<MAP_H;y++)for(let x=0;x<MAP_W;x++)if(MAP[y][x]==="D")return{x,y};return{x:7,y:4}})();
const exitTile=(()=>{for(let y=0;y<MAP_H;y++)for(let x=0;x<MAP_W;x++)if(MAP[y][x]==="X")return{x,y};return{x:13,y:9}})();

// Place non-blocking environmental storytelling props safely in room corners
for(const p of [
  {kind:"tray",x:1.55*TILE,y:1.55*TILE},
  {kind:"tank",x:6.3*TILE,y:1.55*TILE},
  {kind:"tray",x:1.55*TILE,y:5.55*TILE},
  {kind:"tank",x:9.4*TILE,y:1.55*TILE},
  {kind:"tray",x:14.3*TILE,y:1.6*TILE},
  {kind:"tray",x:1.55*TILE,y:11.6*TILE},
  {kind:"tank",x:6.3*TILE,y:14.3*TILE},
  {kind:"tray",x:14.2*TILE,y:14.3*TILE},
  {kind:"beacon",x:(exitTile.x+0.5)*TILE,y:(exitTile.y+0.5)*TILE}
])props.push(p);

for(let i=0;i<26;i++)ambientMotes.push({x:((i*73)%100)/100,y:((i*41)%70)/100+0.12,s:1+(i%3)*0.65,v:0.012+(i%5)*0.004,p:i*0.8});

// Procedural 64x64 original grow-room textures (offscreen canvases, zero external files)
const TEX_SIZE=64;
const TEXTURES={};
function canMakeOffscreen(){return typeof document!=="undefined"&&typeof document.createElement==="function"&&typeof ctx?.drawImage==="function"}
function makeTex(fn){
  if(!canMakeOffscreen())return null;
  const c=document.createElement("canvas");c.width=TEX_SIZE;c.height=TEX_SIZE;
  const g=c.getContext("2d");if(!g)return null;
  fn(g,TEX_SIZE);return c;
}
function hash2(x,y){return Math.abs(((x*374761393+y*668265263)^0x5bf03635)*1274126177)>>>0}
function initTextures(){
  if(!canMakeOffscreen()||TEXTURES.mylar)return;
  TEXTURES.mylar=makeTex((g,S)=>{
    const bg=g.createLinearGradient(0,0,0,S);
    bg.addColorStop(0,"#1c3224");bg.addColorStop(0.5,"#2a4a34");bg.addColorStop(1,"#15251a");
    g.fillStyle=bg;g.fillRect(0,0,S,S);
    // Diamond quilted reflective mylar foil
    g.strokeStyle="rgba(165,235,175,0.22)";g.lineWidth=1;
    for(let i=-S;i<S*2;i+=16){
      g.beginPath();g.moveTo(i,0);g.lineTo(i+S,S);g.stroke();
      g.beginPath();g.moveTo(i+S,0);g.lineTo(i,S);g.stroke();
    }
    for(let y=0;y<S;y+=16)for(let x=0;x<S;x+=16){
      const hi=((x+y)/16)%2===0;
      g.fillStyle=hi?"rgba(195,255,205,0.08)":"rgba(12,30,18,0.16)";
      g.beginPath();g.moveTo(x+8,y+1);g.lineTo(x+15,y+8);g.lineTo(x+8,y+15);g.lineTo(x+1,y+8);g.closePath();g.fill();
    }
    // Silver seam tape & steel corner studs
    g.fillStyle="#3a4c40";g.fillRect(0,0,S,4);g.fillRect(0,S-6,S,6);
    g.fillStyle="rgba(215,245,220,0.34)";g.fillRect(0,0,4,S);g.fillRect(S-2,0,2,S);
    g.fillStyle="#0f1c13";g.fillRect(0,S-2,S,2);
    // Condensation drips
    g.fillStyle="rgba(130,230,155,0.18)";
    g.fillRect(18,12,2,14);g.fillRect(42,24,2,18);g.fillRect(28,36,2,10);
    // Top subtle green grow-light bounce
    g.fillStyle="rgba(120,255,102,0.16)";g.fillRect(6,4,S-12,2);
  });
  TEXTURES.concrete=makeTex((g,S)=>{
    g.fillStyle="#1f2922";g.fillRect(0,0,S,S);
    for(let row=0;row<4;row++){
      const y=row*16,off=(row%2)*16;
      for(let col=-1;col<3;col++){
        const x=col*32+off,v=26+((hash2(col+3,row+7)%12));
        g.fillStyle=`rgb(${v},${v+9},${v+4})`;
        g.fillRect(x+1,y+1,30,14);
        g.fillStyle="rgba(255,255,255,0.04)";g.fillRect(x+1,y+1,30,2);
        g.fillStyle="rgba(0,0,0,0.28)";g.fillRect(x+1,y+13,30,2);
      }
    }
    // Mortar lines & surface grain
    g.fillStyle="#111813";
    for(let y=0;y<S;y+=16)g.fillRect(0,y,S,1);
    for(let i=0;i<90;i++){
      const px=hash2(i,11)%S,py=hash2(i,23)%S;
      g.fillStyle=i%2?"rgba(120,255,102,0.05)":"rgba(0,0,0,0.22)";
      g.fillRect(px,py,2,2);
    }
    // Baseboard hazard band
    g.fillStyle="#141a15";g.fillRect(0,S-10,S,10);
    g.fillStyle="#8a6c22";
    for(let x=-8;x<S+8;x+=12){
      g.beginPath();g.moveTo(x,S-3);g.lineTo(x+6,S-3);g.lineTo(x+9,S-9);g.lineTo(x+3,S-9);g.closePath();g.fill();
    }
    g.fillStyle="#0d120e";g.fillRect(0,S-3,S,3);
    // Faint mildew creep near bottom
    g.fillStyle="rgba(185,220,185,0.12)";
    g.fillRect(10,S-18,12,8);g.fillRect(40,S-15,14,6);
  });
  TEXTURES.vent=makeTex((g,S)=>{
    g.fillStyle="#1e2d25";g.fillRect(0,0,S,S);
    // Bolted steel frame
    g.fillStyle="#2e3f35";g.fillRect(2,2,S-4,S-4);
    g.fillStyle="#121b15";g.fillRect(8,10,S-16,30);
    // Exhaust louver slats
    for(let y=12;y<38;y+=4){
      g.fillStyle="#35483d";g.fillRect(10,y,S-20,2);
      g.fillStyle="#0b120e";g.fillRect(10,y+2,S-20,2);
    }
    // Conduit pipes
    g.fillStyle="#4b5f52";g.fillRect(4,0,4,S);g.fillRect(S-8,0,4,S);
    g.fillStyle="#789280";g.fillRect(5,0,1,S);g.fillRect(S-7,0,1,S);
    // Rivets
    g.fillStyle="#7a9382";
    for(const [rx,ry] of [[10,6],[S-12,6],[10,44],[S-12,44],[10,S-6],[S-12,S-6]])g.fillRect(rx,ry,2,2);
    // Amber caution plate
    g.fillStyle="#c9962c";g.fillRect(18,46,28,10);
    g.fillStyle="#16140c";g.fillRect(20,48,24,6);
    g.fillStyle="#f6c65b";g.fillRect(22,50,6,2);g.fillRect(30,50,4,2);g.fillRect(36,50,6,2);
  });
  TEXTURES.growRack=makeTex((g,S)=>{
    g.fillStyle="#122118";g.fillRect(0,0,S,S);
    // Steel vertical struts
    g.fillStyle="#2a3e31";g.fillRect(0,0,6,S);g.fillRect(S-6,0,6,S);
    g.fillRect(0,0,S,5);g.fillRect(0,S-6,S,6);
    // Two backlit grow-bay shelves
    for(const sy of [10,34]){
      const gl=g.createLinearGradient(0,sy,0,sy+18);
      gl.addColorStop(0,"rgba(120,255,102,0.52)");
      gl.addColorStop(0.28,"rgba(44,120,76,0.42)");
      gl.addColorStop(1,"rgba(9,20,13,0.92)");
      g.fillStyle=gl;g.fillRect(8,sy,S-16,18);
      // Glowing LED tube bar
      g.fillStyle="#d4ffcb";g.fillRect(10,sy+1,S-20,2);
      // Stylized foliage silhouette inside bay
      g.fillStyle="#1a4727";
      for(let x=12;x<S-14;x+=10){
        g.beginPath();g.arc(x+4,sy+14,5,0,Math.PI*2);g.fill();
        g.fillStyle="#2e7a3e";g.fillRect(x+3,sy+10,2,5);g.fillStyle="#1a4727";
      }
      // Shelf lip
      g.fillStyle="#354d3e";g.fillRect(7,sy+18,S-14,3);
    }
    // Small pressure indicator dot
    g.fillStyle="#66d9ff";g.fillRect(S-11,2,3,2);
  });
  function drawDoor(g,S,unlocked){
    g.fillStyle="#1a241e";g.fillRect(0,0,S,S);
    // Ribbed blast panels
    for(let y=8;y<S-8;y+=8){
      g.fillStyle=y%16===0?"#2b3d31":"#233228";
      g.fillRect(4,y,S-8,7);
      g.fillStyle="rgba(255,255,255,0.06)";g.fillRect(4,y,S-8,1);
    }
    // Heavy outer steel frame & central seam
    g.fillStyle="#3f5246";g.fillRect(0,0,4,S);g.fillRect(S-4,0,4,S);
    g.fillStyle="#0b110d";g.fillRect(S/2-1,4,2,S-8);
    // Diagonal hazard chevrons top & bottom
    for(const by of [0,S-8]){
      g.fillStyle="#181c14";g.fillRect(4,by,S-8,8);
      g.fillStyle=unlocked?"#45cf60":"#d8a02e";
      for(let x=-8;x<S+8;x+=10){
        g.beginPath();g.moveTo(x,by+8);g.lineTo(x+5,by+8);g.lineTo(x+9,by);g.lineTo(x+4,by);g.closePath();g.fill();
      }
    }
    // Central access status panel
    g.fillStyle="#0b140e";g.fillRect(14,22,S-28,20);
    g.strokeStyle=unlocked?"#78ff66":"#ffc85d";g.lineWidth=2;g.strokeRect(15,23,S-30,18);
    g.fillStyle=unlocked?"#78ff66":"#ff6248";
    g.fillRect(19,27,S-38,4);
    g.fillStyle=unlocked?"rgba(120,255,102,0.5)":"rgba(255,180,70,0.4)";
    g.fillRect(24,34,16,4);
    // Keycard reader LED
    g.fillStyle=unlocked?"#78ff66":"#ff4d4d";g.fillRect(S-11,28,4,8);
  }
  TEXTURES.doorLocked=makeTex((g,S)=>drawDoor(g,S,false));
  TEXTURES.doorUnlocked=makeTex((g,S)=>drawDoor(g,S,true));
}

function tone(freq=220,duration=.055,volume=.025,type="square"){if(!soundOn)return;try{audioCtx||=new(window.AudioContext||window.webkitAudioContext)();if(audioCtx.state==="suspended")audioCtx.resume().catch(()=>{});const o=audioCtx.createOscillator(),g=audioCtx.createGain(),now=audioCtx.currentTime;o.type=type;o.frequency.setValueAtTime(freq,now);g.gain.setValueAtTime(volume,now);g.gain.exponentialRampToValueAtTime(.0001,now+duration);o.connect(g).connect(audioCtx.destination);o.start(now);o.stop(now+duration)}catch{}}
function resize(){width=Math.max(320,innerWidth);height=Math.max(240,innerHeight);canvas.width=width;canvas.height=height;projection=width/2/Math.tan(FOV/2);zBuffer=new Float32Array(width+2)}
function showToast(m){toast.textContent=m;toast.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove("show"),1650)}
function objective(){const alive=enemies.filter(e=>!e.dead).length;if(!player.keys.green)return`Find the Green Keycard · ${alive} threats active`;if(!doorOpen)return`Unlock containment · ${alive} threats active`;return alive?`Clear remaining threats · ${alive} active`:"Reach extraction"}
function refreshObjective(){objectiveText.textContent=objective()}
function normalizeAngle(a){while(a< -Math.PI)a+=Math.PI*2;while(a>Math.PI)a-=Math.PI*2;return a}
function distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}
function mapCharAt(tx,ty){if(ty<0||ty>=MAP_H||tx<0||tx>=MAP_W)return"#";return MAP[ty][tx]}
function worldCharAt(x,y){return mapCharAt(Math.floor(x/TILE),Math.floor(y/TILE))}
function blocksMovement(x,y){const t=worldCharAt(x,y);return t==="#"||(t==="D"&&doorProgress<0.85)}
function canStandAt(x,y,r=player.radius){
  return!(blocksMovement(x-r,y-r)||blocksMovement(x+r,y-r)||blocksMovement(x-r,y+r)||blocksMovement(x+r,y+r)||blocksMovement(x,y-r)||blocksMovement(x,y+r)||blocksMovement(x-r,y)||blocksMovement(x+r,y));
}
function moveEntity(e,dx,dy,r=e.radius||14){const nx=e.x+dx,ny=e.y+dy;if(canStandAt(nx,e.y,r))e.x=nx;if(canStandAt(e.x,ny,r))e.y=ny}
function markExplored(x,y){const tx=Math.floor(x/TILE),ty=Math.floor(y/TILE);for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const cx=tx+dx,cy=ty+dy;if(cx>=0&&cy>=0&&cx<MAP_W&&cy<MAP_H&&dx*dx+dy*dy<=5)explored.add(`${cx},${cy}`)}}

// Exact DDA grid raycaster: crisp corners, zero fisheye, N/S vs E/W shading, accurate wall UV
function castRay(angle,maxDistance=MAX_VIEW,origin=player){
  const dx=Math.cos(angle),dy=Math.sin(angle);
  let mapX=Math.floor(origin.x/TILE),mapY=Math.floor(origin.y/TILE);
  const deltaDistX=dx===0?1e9:Math.abs(TILE/dx);
  const deltaDistY=dy===0?1e9:Math.abs(TILE/dy);
  const stepX=dx<0?-1:1,stepY=dy<0?-1:1;
  let sideDistX=dx<0?(origin.x-mapX*TILE)/Math.abs(dx):((mapX+1)*TILE-origin.x)/Math.abs(dx||1e-9);
  let sideDistY=dy<0?(origin.y-mapY*TILE)/Math.abs(dy):((mapY+1)*TILE-origin.y)/Math.abs(dy||1e-9);
  let side=0,dist=0,tile=".";
  for(let i=0;i<36;i++){
    if(sideDistX<sideDistY){dist=sideDistX;sideDistX+=deltaDistX;mapX+=stepX;side=0}
    else{dist=sideDistY;sideDistY+=deltaDistY;mapY+=stepY;side=1}
    if(dist>maxDistance)return{distance:maxDistance,tile:".",x:origin.x+dx*maxDistance,y:origin.y+dy*maxDistance,side,mapX,mapY,texX:0};
    tile=mapCharAt(mapX,mapY);
    if(tile==="#"||(tile==="D"&&doorProgress<0.98)){
      const hx=origin.x+dx*dist,hy=origin.y+dy*dist;
      let texX=side===0?(hy%TILE)/TILE:(hx%TILE)/TILE;
      if(texX<0)texX+=1;
      if(tile==="D"){
        // Sliding door panel offset
        const shifted=texX+doorProgress;
        if(shifted>1)continue;
        texX=shifted;
      }
      if((side===0&&dx>0)||(side===1&&dy<0))texX=1-texX;
      return{distance:dist,tile,x:hx,y:hy,side,mapX,mapY,texX};
    }
  }
  return{distance:maxDistance,tile:".",x:origin.x+dx*maxDistance,y:origin.y+dy*maxDistance,side,mapX,mapY,texX:0};
}
function hasLineOfSight(a,b){
  const ang=Math.atan2(b.y-a.y,b.x-a.x),limit=Math.hypot(b.x-a.x,b.y-a.y);
  const hit=castRay(ang,limit,a);
  return hit.distance>=limit-10;
}
function wallTextureFor(hit){
  if(hit.tile==="D")return player.keys.green||doorOpen?TEXTURES.doorUnlocked:TEXTURES.doorLocked;
  const h=hash2(hit.mapX,hit.mapY)%10;
  // Neighbor-aware variety: lab racks near interior rooms, vents & concrete on perimeter
  const edge=hit.mapX===0||hit.mapY===0||hit.mapX===MAP_W-1||hit.mapY===MAP_H-1;
  if(hit.mapX===doorTile.x&&Math.abs(hit.mapY-doorTile.y)===1)return TEXTURES.vent;
  if(edge)return h<4?TEXTURES.mylar:(h<7?TEXTURES.concrete:TEXTURES.vent);
  return h<3?TEXTURES.growRack:(h<6?TEXTURES.mylar:(h<8?TEXTURES.concrete:TEXTURES.vent));
}
function tileColor(tile,dist,side=0){
  const sideMul=side===1?0.78:1;
  const shade=Math.max(.18,1-dist/MAX_VIEW)*sideMul,colors={"#":[34,76,47],D:[60,158,76],X:[196,140,42]},[r,g,b]=colors[tile]||colors["#"];
  return`rgb(${Math.floor(r*shade)},${Math.floor(g*shade)},${Math.floor(b*shade)})`;
}

function spawnParticles(x,y,color,count=8,speed=85,life=0.45){
  if(!settings.effectsOn&&count>3)count=3;
  for(let i=0;i<count;i++){
    const a=Math.random()*Math.PI*2,sp=speed*(0.35+Math.random()*0.75);
    particles.push({x,y,z:(Math.random()-0.45)*0.45,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,vz:(Math.random()-0.3)*0.6,life,maxLife:life,color,size:2+Math.random()*2.8});
  }
}

function cameraPose(){
  if(mode==="menu"){
    const sway=Math.sin(menuTime*0.42)*0.34;
    return{x:PLAYER_START.x+Math.sin(menuTime*0.26)*14,y:PLAYER_START.y+Math.cos(menuTime*0.21)*10,angle:0.06+sway,bobY:0};
  }
  const bobY=Math.sin(bobPhase*2)*bobAmount*4.5;
  return{x:player.x,y:player.y,angle:player.angle,bobY};
}

function drawWorld(cam){
  if(!ctx?.createLinearGradient||!ctx?.fillRect)return;
  const horizon=height/2+cam.bobY;
  // Bunker ceiling with soft recessed grow-light glow gradient
  const ceil=ctx.createLinearGradient(0,0,0,Math.max(1,horizon));
  ceil.addColorStop(0,"#050c08");
  ceil.addColorStop(0.62,"#0c1a11");
  ceil.addColorStop(1,"#182d1d");
  ctx.fillStyle=ceil;ctx.fillRect(0,0,width,Math.max(0,horizon));

  // Textured concrete floor perspective gradient + subtle expansion joint depth lines
  const floorH=Math.max(1,height-horizon);
  const floor=ctx.createLinearGradient(0,horizon,0,height);
  floor.addColorStop(0,"#0d1510");
  floor.addColorStop(0.22,"#1e3125");
  floor.addColorStop(0.68,"#15221a");
  floor.addColorStop(1,"#0a110c");
  ctx.fillStyle=floor;ctx.fillRect(0,horizon,width,floorH);

  // Perspective floor tile grid hints (cheap high-craft depth cue)
  const cosA=Math.cos(cam.angle),sinA=Math.sin(cam.angle);
  const planeX=-sinA*Math.tan(FOV/2),planeY=cosA*Math.tan(FOV/2);
  const stripStep=width>1000?3:2;
  ctx.fillStyle="rgba(120,255,102,0.035)";
  for(let row=1;row<=9;row++){
    const frac=Math.pow(row/9,2.1);
    const sy=horizon+frac*floorH;
    const bandH=Math.max(1,frac*2.2);
    ctx.fillStyle=row%2===0?"rgba(120,255,102,0.045)":"rgba(0,0,0,0.18)";
    ctx.fillRect(0,sy,width,bandH);
  }
  // Subtle perspective wet floor reflection bands along center
  ctx.save();
  ctx.fillStyle="rgba(86,210,104,0.04)";
  for(let i=0;i<5;i++){
    const phase=((cam.x+cam.y)*0.015+i*1.2)%5;
    const t=phase/5;
    const sy=horizon+t*t*floorH;
    const rw=width*(0.06+t*0.28);
    ctx.fillRect(width/2-rw/2,sy,rw,1+t*2);
  }
  ctx.restore();

  // Ceiling recessed LED grow-light strips for instant Veg Lab atmosphere
  const pulse=settings.effectsOn?0.85+Math.sin(simTime*2.1)*0.12:0.9;
  for(let i=0;i<4;i++){
    const f=(i+0.55)/4.4;
    const sy=horizon*(1-f*f*0.92);
    const lw=Math.max(18,(1-f)*width*0.22);
    const lh=Math.max(2,(1-f)*7);
    ctx.fillStyle=`rgba(128,255,112,${(0.18*(1-f*0.6)*pulse).toFixed(3)})`;
    ctx.fillRect(width/2-lw*0.85,sy-lh*0.8,lw*1.7,lh*3.4);
    ctx.fillStyle=`rgba(225,255,220,${(0.62*(1-f*0.45)*pulse).toFixed(3)})`;
    ctx.fillRect(width/2-lw/2,sy,lw,Math.max(1.5,lh*0.6));
  }

  // DDA textured wall raycasting with per-column Z-buffer
  const useTex=Boolean(TEXTURES.mylar&&ctx.drawImage);
  if(ctx.imageSmoothingEnabled!==undefined)ctx.imageSmoothingEnabled=false;
  const colW=stripStep;
  for(let x=0;x<width;x+=colW){
    const cameraX=2*x/width-1;
    const rdx=cosA+planeX*cameraX,rdy=sinA+planeY*cameraX;
    const rayAng=Math.atan2(rdy,rdx);
    const hit=castRay(rayAng,MAX_VIEW,cam);
    const perp=Math.max(4,hit.distance*Math.cos(rayAng-cam.angle));
    for(let k=0;k<colW&&x+k<width;k++)zBuffer[x+k]=perp;
    if(hit.tile===".")continue;
    const wallH=Math.min(height*2.2,TILE*projection/perp);
    const top=horizon-wallH/2;
    if(useTex){
      const tex=wallTextureFor(hit);
      if(tex){
        const sx=Math.max(0,Math.min(TEX_SIZE-1,Math.floor(hit.texX*TEX_SIZE)));
        ctx.drawImage(tex,sx,0,1,TEX_SIZE,x,top,colW+0.5,wallH);
        // Directional N/S vs E/W shading + deep bunker distance fog
        const fog=Math.min(0.84,Math.pow(perp/MAX_VIEW,1.15)*0.86+(hit.side===1?0.22:0));
        if(fog>0.02){
          ctx.fillStyle=`rgba(4,10,6,${fog.toFixed(3)})`;
          ctx.fillRect(x,top,colW+0.5,wallH);
        }
        // Subtle green glow strip on unlocked doors / amber warning pulse on locked doors
        if(hit.tile==="D"){
          const doorGlow=player.keys.green||doorOpen?`rgba(120,255,102,${(0.22*pulse).toFixed(2)})`:`rgba(255,176,58,${(0.22*pulse).toFixed(2)})`;
          ctx.fillStyle=doorGlow;
          ctx.fillRect(x,top+wallH*0.37,colW+0.5,wallH*0.14);
        }
        continue;
      }
    }
    ctx.fillStyle=tileColor(hit.tile,perp,hit.side);
    ctx.fillRect(x,top,colW+0.5,wallH);
  }
}

function tinyLabel(text,x,y,color){
  if(!settings.showLabels||!ctx?.fillText)return;
  ctx.font="700 11px system-ui,-apple-system,sans-serif";ctx.textAlign="center";ctx.textBaseline="bottom";
  const w=ctx.measureText(text).width+12;
  ctx.fillStyle="rgba(4,10,6,.82)";ctx.strokeStyle="rgba(255,255,255,.16)";ctx.lineWidth=1;
  ctx.fillRect(x-w/2,y-17,w,17);ctx.strokeRect(x-w/2,y-17,w,17);
  ctx.fillStyle=color;ctx.fillText(text,x,y-3);
}

// Original detailed pixel-art/vector pickup sprites (grounded, properly scaled)
function drawPickupGraphic(p,sx,cy,size,bob){
  const y=cy+bob;
  // Soft floor contact shadow
  ctx.fillStyle="rgba(0,0,0,0.42)";
  ctx.beginPath();ctx.ellipse(sx,cy+size*0.42,size*0.34,size*0.09,0,0,Math.PI*2);ctx.fill();
  // Subtle colored halo
  const halo=ctx.createRadialGradient(sx,y,size*0.06,sx,y,size*0.56);
  halo.addColorStop(0,p.color+"55");halo.addColorStop(1,"rgba(0,0,0,0)");
  ctx.fillStyle=halo;ctx.beginPath();ctx.arc(sx,y,size*0.56,0,Math.PI*2);ctx.fill();

  ctx.save();ctx.translate(sx,y);
  const u=size/32;
  ctx.lineWidth=Math.max(1.2,u*1.2);ctx.strokeStyle="#08110b";
  if(p.id==="greenKey"){
    ctx.rotate(-0.18);
    ctx.fillStyle="#5ef250";ctx.fillRect(-13*u,-8*u,26*u,16*u);ctx.strokeRect(-13*u,-8*u,26*u,16*u);
    ctx.fillStyle="#0d2912";ctx.fillRect(-13*u,-2*u,26*u,4*u);
    ctx.fillStyle="#d8ffd1";ctx.fillRect(-10*u,-6*u,8*u,2.5*u);
    ctx.fillStyle="#ffc85d";ctx.fillRect(5*u,3.5*u,5*u,3*u);
  }else if(p.id==="health"){
    // Cure Jar Health: glass mason jar + coral-green cross + lid
    ctx.fillStyle="rgba(220,248,232,0.88)";ctx.fillRect(-8*u,-8*u,16*u,19*u);ctx.strokeRect(-8*u,-8*u,16*u,19*u);
    ctx.fillStyle="#ff5f7e";ctx.fillRect(-6.5*u,-1*u,13*u,10.5*u);
    ctx.fillStyle="#fff";ctx.fillRect(-1.8*u,1*u,3.6*u,7*u);ctx.fillRect(-3.6*u,2.8*u,7.2*u,3.4*u);
    ctx.fillStyle="#4b5e51";ctx.fillRect(-9*u,-12*u,18*u,4.5*u);ctx.strokeRect(-9*u,-12*u,18*u,4.5*u);
  }else if(p.id==="armor"){
    // Kief Armor: hexagonal golden resin shield
    ctx.fillStyle="#ffc857";
    ctx.beginPath();ctx.moveTo(0,-12*u);ctx.lineTo(11*u,-6*u);ctx.lineTo(9*u,7*u);ctx.lineTo(0,12*u);ctx.lineTo(-9*u,7*u);ctx.lineTo(-11*u,-6*u);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle="#fff3bd";ctx.fillRect(-2*u,-6*u,4*u,12*u);
    ctx.fillStyle="#9b6f17";ctx.fillRect(-6*u,-2*u,12*u,4*u);
  }else if(p.type==="weapon"&&p.weapon==="phBlaster"){
    // pH Blaster sidearm pickup
    ctx.fillStyle="#243a44";ctx.fillRect(-12*u,-4*u,24*u,8*u);ctx.strokeRect(-12*u,-4*u,24*u,8*u);
    ctx.fillStyle="#66d9ff";ctx.fillRect(-6*u,-8*u,13*u,5*u);
    ctx.fillStyle="#c9f5ff";ctx.fillRect(10*u,-2.5*u,5*u,3.5*u);
    ctx.fillStyle="#162229";ctx.fillRect(-7*u,4*u,6*u,8*u);
  }else if(p.type==="weapon"&&p.weapon==="neemCannon"){
    // Neem Cannon pressurized sprayer pickup
    ctx.fillStyle="#283c24";ctx.fillRect(-15*u,-5*u,30*u,9*u);ctx.strokeRect(-15*u,-5*u,30*u,9*u);
    ctx.fillStyle="#9cff6e";ctx.fillRect(-8*u,-11*u,15*u,6*u);
    ctx.fillStyle="#ffc85d";ctx.fillRect(9*u,-3*u,7*u,5*u);
    ctx.fillStyle="#1a2417";ctx.fillRect(-9*u,4*u,6*u,8*u);
  }else if(p.type==="ammo"){
    ctx.fillStyle=p.color;ctx.fillRect(-11*u,-8*u,22*u,16*u);ctx.strokeRect(-11*u,-8*u,22*u,16*u);
    ctx.fillStyle="#0d1812";ctx.fillRect(-9*u,-2*u,18*u,3*u);
    ctx.fillStyle="#fff";
    for(let i=-1;i<=1;i++)ctx.fillRect((i*6-1.5)*u,-6*u,3*u,12*u);
  }else{
    // Grow Light Overdrive core
    ctx.fillStyle="#eefaff";ctx.beginPath();ctx.arc(0,0,9*u,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.strokeStyle="#bf82ff";ctx.lineWidth=Math.max(1.5,u*2);
    ctx.beginPath();ctx.arc(0,0,12*u,0,Math.PI*2);ctx.stroke();
  }
  ctx.restore();
}

// Original animated enemies with distinct silhouettes, windup telegraph, pain flash & collapse
function drawEnemyGraphic(e,sx,bottom,size,now){
  const u=size/48;
  const deadFade=e.dead?Math.max(0,1-(now-e.deathTime)/550):1;
  if(deadFade<=0.02)return;
  const isPain=e.painUntil>now;
  const isWindup=!e.dead&&e.windupUntil>now;
  const animT=now*0.008+e.phase;
  const sway=e.state==="chase"||e.state==="windup"?Math.sin(animT*2.2)*2.2*u:Math.sin(animT)*0.9*u;
  const squat=e.dead?(0.28+0.72*deadFade):(isWindup?1.08:1);

  ctx.save();
  ctx.globalAlpha=deadFade;
  ctx.translate(sx+sway,bottom);
  ctx.scale(1,squat);

  // Ground shadow
  ctx.fillStyle="rgba(0,0,0,0.48)";
  ctx.beginPath();ctx.ellipse(0,-2*u,17*u,4.5*u,0,0,Math.PI*2);ctx.fill();

  if(isWindup){
    const wg=ctx.createRadialGradient(0,-22*u,4*u,0,-22*u,26*u);
    wg.addColorStop(0,e.type==="nuteImp"?"rgba(255,215,90,0.55)":"rgba(255,100,80,0.38)");
    wg.addColorStop(1,"rgba(0,0,0,0)");
    ctx.fillStyle=wg;ctx.beginPath();ctx.arc(0,-22*u,26*u,0,Math.PI*2);ctx.fill();
  }

  ctx.lineWidth=Math.max(1.4,1.6*u);ctx.strokeStyle="#0a100c";

  if(e.type==="spiderMite"){
    const scuttle=Math.sin(animT*4.5)*3*u;
    // 8 articulated scuttling legs
    ctx.strokeStyle=isPain?"#fff":"#4a1710";ctx.lineWidth=Math.max(2,2.4*u);
    for(const side of [-1,1]){
      for(let i=0;i<4;i++){
        const ly=-16*u+i*5*u;
        const kick=(i%2===0?scuttle:-scuttle);
        ctx.beginPath();ctx.moveTo(side*7*u,ly);ctx.lineTo(side*16*u,ly-6*u+kick);ctx.lineTo(side*21*u,-2*u+i*1.8*u-kick*0.5);ctx.stroke();
      }
    }
    ctx.strokeStyle="#0b0807";ctx.lineWidth=Math.max(1.4,1.4*u);
    // Abdomen & carapace
    ctx.fillStyle=isPain?"#fff":"#b93221";
    ctx.beginPath();ctx.ellipse(0,-17*u,12.5*u,10.5*u,0,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle=isPain?"#fff":"#e65a35";
    ctx.beginPath();ctx.ellipse(0,-21*u,8.5*u,6.5*u,0,0,Math.PI*2);ctx.fill();
    // Compound amber eyes
    ctx.fillStyle=isWindup?"#fff":"#ffe45c";
    ctx.fillRect(-6*u,-22*u,3.8*u,3.2*u);ctx.fillRect(2.2*u,-22*u,3.8*u,3.2*u);
    ctx.fillRect(-2*u,-24*u,1.6*u,1.6*u);ctx.fillRect(0.6*u,-24*u,1.6*u,1.6*u);
    // Mandibles
    ctx.fillStyle="#ffd8a8";
    ctx.fillRect(-4*u,-13*u,2.4*u,4*u);ctx.fillRect(1.6*u,-13*u,2.4*u,4*u);
  }else if(e.type==="mildewGhoul"){
    // Floating powdery spore halo
    ctx.fillStyle="rgba(223,238,224,0.22)";
    for(let i=0;i<7;i++){
      const a=animT*0.6+i*0.9;
      ctx.beginPath();ctx.arc(Math.cos(a)*18*u,-24*u+Math.sin(a*1.3)*14*u,3.2*u,0,Math.PI*2);ctx.fill();
    }
    // Looming ragged fungal cloak body
    ctx.fillStyle=isPain?"#fff":"#d3ded4";
    ctx.beginPath();
    ctx.moveTo(-15*u,-2*u);ctx.lineTo(-14*u,-26*u);ctx.quadraticCurveTo(0,-48*u,14*u,-26*u);ctx.lineTo(15*u,-2*u);
    ctx.lineTo(9*u,-7*u);ctx.lineTo(3*u,-1*u);ctx.lineTo(-4*u,-7*u);ctx.lineTo(-10*u,-2*u);ctx.closePath();ctx.fill();ctx.stroke();
    // Mold cap shading & spots
    ctx.fillStyle=isPain?"#fff":"#9ab8a0";
    ctx.beginPath();ctx.ellipse(0,-33*u,12*u,7*u,0,Math.PI,0);ctx.fill();
    ctx.fillStyle="#78ff9b";
    ctx.beginPath();ctx.arc(-5*u,-35*u,2.2*u,0,Math.PI*2);ctx.arc(6*u,-31*u,2.5*u,0,Math.PI*2);ctx.fill();
    // Hollow glowing eyes & maw
    ctx.fillStyle=isWindup?"#ff99ff":"#5a2278";
    ctx.fillRect(-7.5*u,-27*u,5*u,4*u);ctx.fillRect(2.5*u,-27*u,5*u,4*u);
    ctx.fillStyle="#a8ffbe";
    ctx.fillRect(-6*u,-26*u,2*u,2*u);ctx.fillRect(4*u,-26*u,2*u,2*u);
    ctx.fillStyle="#1a261d";ctx.fillRect(-5*u,-19*u,10*u,4.5*u);
  }else{
    // Nute Burn Imp: charred nutrient-tank gremlin with glowing acid nozzle arm
    ctx.fillStyle=isPain?"#fff":"#542d1a";
    ctx.fillRect(-13*u,-34*u,26*u,26*u);ctx.strokeRect(-13*u,-34*u,26*u,26*u);
    // Tank top dome & legs
    ctx.fillStyle=isPain?"#fff":"#753e22";
    ctx.beginPath();ctx.ellipse(0,-34*u,13*u,6*u,0,Math.PI,0);ctx.fill();ctx.stroke();
    ctx.fillStyle="#331c10";ctx.fillRect(-10*u,-8*u,7*u,8*u);ctx.fillRect(3*u,-8*u,7*u,8*u);
    // Cracked glowing nutrient core
    ctx.fillStyle=isPain?"#fff":"#ff8c2f";
    ctx.fillRect(-9*u,-27*u,18*u,14*u);
    ctx.fillStyle=isWindup?"#fff":"#fffb8c";
    ctx.fillRect(-6*u,-23*u,12*u,5*u);
    // Nozzle cannon arm & charge orb
    ctx.fillStyle="#394c38";ctx.fillRect(11*u,-26*u,12*u,5*u);ctx.strokeRect(11*u,-26*u,12*u,5*u);
    ctx.fillStyle=isWindup?"#fffb8c":"#9cff6e";
    ctx.beginPath();ctx.arc(23*u,-23.5*u,(isWindup?6.2:3.2)*u,0,Math.PI*2);ctx.fill();
    // Eyes
    ctx.fillStyle="#fffb8c";
    ctx.fillRect(-7*u,-33*u,4*u,3*u);ctx.fillRect(3*u,-33*u,4*u,3*u);
  }
  ctx.restore();

  // Alert indicator & health bar (only while alive)
  if(!e.dead){
    const bw=Math.max(28,size*0.76),bh=Math.max(4,size*0.085),hp=Math.max(0,e.hp/e.maxHp);
    const barY=bottom-size-bh-4;
    if(hp<1||distance(player,e)<280){
      ctx.fillStyle="rgba(0,0,0,0.82)";ctx.fillRect(sx-bw/2-1,barY-1,bw+2,bh+2);
      ctx.fillStyle=hp>0.45?"#78ff66":(hp>0.2?"#ffc85d":"#ff5c5c");
      ctx.fillRect(sx-bw/2,barY,bw*hp,bh);
    }
    if(e.alertUntil>now){
      ctx.font="900 14px system-ui";ctx.textAlign="center";ctx.fillStyle="#ffc85d";
      ctx.fillText("!",sx,barY-5);
    }
    if(distance(player,e)<260&&settings.showLabels)tinyLabel(e.name,sx,barY-6,e.accent);
  }
}

function drawProp(prop,sx,bottom,size,now){
  const u=size/42;
  ctx.save();ctx.translate(sx,bottom);
  if(prop.kind==="beacon"){
    // Glowing extraction airlock column
    const pulse=settings.effectsOn?0.7+Math.sin(now*0.006)*0.25:0.85;
    const ready=!enemies.some(e=>!e.dead)&&doorOpen;
    const col=ready?"120,255,102":"255,200,93";
    const g=ctx.createLinearGradient(0,-size*2.2,0,0);
    g.addColorStop(0,`rgba(${col},0)`);g.addColorStop(0.7,`rgba(${col},${(0.18*pulse).toFixed(2)})`);g.addColorStop(1,`rgba(${col},${(0.45*pulse).toFixed(2)})`);
    ctx.fillStyle=g;ctx.fillRect(-16*u,-size*2.2,32*u,size*2.2);
    ctx.fillStyle=`rgba(${col},0.9)`;
    ctx.beginPath();ctx.ellipse(0,-2*u,18*u,5*u,0,0,Math.PI*2);ctx.fill();
    ctx.font="800 11px system-ui";ctx.textAlign="center";ctx.fillStyle=ready?"#78ff66":"#ffc85d";
    ctx.fillText("EXIT",0,-size*0.95);
  }else if(prop.kind==="tray"){
    // Veg Lab clone tray on legs with little green seedlings
    ctx.fillStyle="rgba(0,0,0,0.38)";ctx.beginPath();ctx.ellipse(0,-1*u,17*u,4*u,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#2b3d30";ctx.fillRect(-13*u,-11*u,2*u,10*u);ctx.fillRect(11*u,-11*u,2*u,10*u);
    ctx.fillStyle="#354d3c";ctx.fillRect(-16*u,-15*u,32*u,5*u);
    ctx.fillStyle="#1f2e24";ctx.fillRect(-14*u,-14*u,28*u,3*u);
    for(const lx of [-9,0,9]){
      ctx.fillStyle="#45b855";ctx.beginPath();ctx.arc(lx*u,-18*u,4*u,0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#78ff66";ctx.fillRect((lx-1)*u,-20*u,2*u,3*u);
    }
  }else{
    // Industrial nutrient reservoir tank
    ctx.fillStyle="rgba(0,0,0,0.4)";ctx.beginPath();ctx.ellipse(0,-1*u,12*u,3.5*u,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#294032";ctx.fillRect(-10*u,-26*u,20*u,25*u);
    ctx.fillStyle="#3d5e49";ctx.fillRect(-10*u,-26*u,5*u,25*u);
    ctx.fillStyle="#15241b";ctx.fillRect(-11*u,-28*u,22*u,4*u);
    ctx.fillStyle="#66d9ff";ctx.fillRect(-6*u,-21*u,3*u,15*u);
    ctx.fillStyle="#ffc85d";ctx.fillRect(2*u,-22*u,5*u,4*u);
  }
  ctx.restore();
}

function weaponAnchor(){
  const mobile=touchMode(),hudH=mobile?88:74;
  const w=player.weapons[player.currentWeapon];
  const scale=Math.max(0.62,Math.min(1.12,Math.min(width,height)/660));
  const swX=Math.cos(bobPhase)*bobAmount*10;
  const swY=Math.abs(Math.sin(bobPhase))*bobAmount*8;
  const recoilY=weaponRecoil*26;
  const recoilX=weaponRecoil*10;
  const dropY=weaponSwitchAnim*85;
  const offsetX=(w.id==="shears"||(mobile&&(width<520||height<520)))?0:width*0.14;
  return{
    w,mobile,hudH,scale,
    cx:width/2+offsetX+swX+recoilX,
    baseY:height-hudH-2+swY+recoilY+dropY
  };
}
function weaponBounds(){
  const {w,hudH,scale,cx,baseY}=weaponAnchor();
  const halfW=(w.id==="neemCannon"?88:68)*scale;
  const topH=(w.id==="neemCannon"?178:174)*scale;
  return{left:cx-halfW-8,right:cx+halfW+8,top:baseY-topH-6,bottom:height,hudTop:height-hudH};
}
function labelHitsWeaponOrHud(text,x,y,wBox){
  if(mode==="menu")return true;
  if(y>wBox.hudTop-4||y<20)return true;
  const labelW=(ctx?.measureText?ctx.measureText(text).width:text.length*6.5)+12;
  const lLeft=x-labelW/2,lRight=x+labelW/2,lTop=y-17,lBottom=y;
  return lRight>wBox.left&&lLeft<wBox.right&&lBottom>wBox.top&&lTop<wBox.bottom;
}

function drawSprites(cam){
  if(!ctx?.fillRect)return;
  const now=performance.now(),all=[],horizon=height/2+cam.bobY;
  const wBox=weaponBounds();
  for(const pr of props)all.push({...pr,renderType:"prop",dist:distance(cam,pr)});
  for(const p of pickups)if(p.active)all.push({...p,renderType:"pickup",dist:distance(cam,p)});
  for(const e of enemies){
    e.visible=false;
    if(!e.dead||now-e.deathTime<550)all.push({...e,renderType:"enemy",dist:distance(cam,e),ref:e});
  }
  for(const p of projectiles)all.push({...p,renderType:"projectile",dist:distance(cam,p)});
  for(const pt of particles)all.push({...pt,renderType:"particle",dist:distance(cam,pt)});
  all.sort((a,b)=>b.dist-a.dist);

  for(const o of all){
    const dx=o.x-cam.x,dy=o.y-cam.y,dist=o.dist;
    if(dist<8)continue;
    const ang=Math.atan2(dy,dx),diff=normalizeAngle(ang-cam.angle);
    if(Math.abs(diff)>FOV*0.68)continue;
    const sx=width/2+Math.tan(diff)*projection;
    const col=Math.floor(sx);
    if(col<0||col>=width)continue;
    const perp=Math.max(6,dist*Math.cos(diff));
    // Accurate Z-buffer occlusion against walls!
    if(zBuffer[col]<perp-6)continue;

    if(o.ref&&!o.ref.dead)o.ref.visible=true;

    const base=TILE*projection/perp;
    const scaleRef=Math.min(width*0.92,height*0.88);
    if(o.renderType==="pickup"){
      const size=Math.max(14,Math.min(scaleRef*0.24,118,base*0.36));
      const floorY=horizon+base*0.44;
      const bob=settings.effectsOn?Math.sin(now*0.0045+(o.phase||0))*Math.min(6,size*0.09):0;
      drawPickupGraphic(o,sx,floorY-size*0.48,size,bob);
      const labelY=floorY-size*1.08+bob;
      if(dist<185&&!labelHitsWeaponOrHud(o.label,sx,labelY,wBox))tinyLabel(o.label,sx,labelY,o.color);
    }else if(o.renderType==="projectile"){
      const r=Math.max(4,Math.min(28,base*0.14));
      const py=horizon+base*0.02;
      const g=ctx.createRadialGradient(sx,py,r*0.2,sx,py,r*2.1);
      g.addColorStop(0,"#ffffff");g.addColorStop(0.35,"#fffb8c");g.addColorStop(0.7,"rgba(255,140,40,0.45)");g.addColorStop(1,"rgba(0,0,0,0)");
      ctx.fillStyle=g;ctx.beginPath();ctx.arc(sx,py,r*2.1,0,Math.PI*2);ctx.fill();
    }else if(o.renderType==="particle"){
      const alpha=Math.max(0,o.life/o.maxLife);
      const r=Math.max(1.5,o.size*(base/220));
      ctx.save();ctx.globalAlpha=alpha;ctx.fillStyle=o.color;
      ctx.fillRect(sx-r/2,horizon+o.z*base-r/2,r,r);ctx.restore();
    }else if(o.renderType==="prop"){
      const size=Math.max(10,Math.min(scaleRef*0.62,base*0.6));
      drawProp(o,sx,horizon+base*0.46,size,now);
    }else{
      const size=Math.max(16,Math.min(scaleRef*0.78,base*0.92));
      drawEnemyGraphic(o,sx,horizon+base*0.48,size,now);
    }
  }
}

function drawWeapon(){
  if(mode==="menu"||!ctx?.fillRect)return;
  const {w,cx,baseY,scale}=weaponAnchor();
  const now=performance.now();

  ctx.save();
  ctx.translate(cx,baseY);
  ctx.scale(scale,scale);
  ctx.lineWidth=3;ctx.strokeStyle="#07100a";

  // Brief muzzle light bloom on screen
  const flashing=now<fireFlashUntil;
  if(w.id==="shears"){
    const snip=Math.max(0,Math.min(1,(slashUntil-now)/180));
    const spread=0.22-snip*0.24;
    // Left blade & emerald ergonomic grip
    ctx.save();ctx.translate(-11,-46);ctx.rotate(-spread);
    ctx.fillStyle="#cfd9d0";ctx.beginPath();ctx.moveTo(-6,0);ctx.lineTo(-10,-122);ctx.lineTo(12,-88);ctx.lineTo(10,0);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle="#f1fff1";ctx.fillRect(-5,-106,4,94);
    ctx.fillStyle="#246e36";ctx.beginPath();ctx.roundRect(-23,-4,24,42,10);ctx.fill();ctx.stroke();
    ctx.fillStyle="#78ff66";ctx.fillRect(-15,6,7,20);
    ctx.restore();
    // Right blade & grip
    ctx.save();ctx.translate(11,-46);ctx.rotate(spread);
    ctx.fillStyle="#b8c4b9";ctx.beginPath();ctx.moveTo(6,0);ctx.lineTo(10,-122);ctx.lineTo(-12,-88);ctx.lineTo(-10,0);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle="#e8f7e9";ctx.fillRect(2,-106,3,94);
    ctx.fillStyle="#246e36";ctx.beginPath();ctx.roundRect(-1,-4,24,42,10);ctx.fill();ctx.stroke();
    ctx.fillStyle="#78ff66";ctx.fillRect(8,6,7,20);
    ctx.restore();
    // Brass pivot bolt
    ctx.fillStyle="#ffc85d";ctx.beginPath();ctx.arc(0,-46,11,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle="#8a5f14";ctx.beginPath();ctx.arc(0,-46,4,0,Math.PI*2);ctx.fill();
  }else if(w.id==="phBlaster"){
    // Angled ergonomic pistol grip
    ctx.fillStyle="#152329";ctx.beginPath();ctx.moveTo(-18,0);ctx.lineTo(-8,-54);ctx.lineTo(28,-54);ctx.lineTo(20,0);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle="#27404a";ctx.beginPath();ctx.roundRect(-42,-112,96,62,10);ctx.fill();ctx.stroke();
    // Sleek angled top rail & cooling vents
    ctx.fillStyle="#3e616e";ctx.beginPath();ctx.moveTo(-34,-112);ctx.lineTo(-22,-130);ctx.lineTo(36,-130);ctx.lineTo(44,-112);ctx.closePath();ctx.fill();ctx.stroke();
    // Glowing cyan glass pH reagent cylinder
    ctx.fillStyle="#0b1f29";ctx.beginPath();ctx.roundRect(-24,-96,56,22,5);ctx.fill();ctx.stroke();
    ctx.fillStyle=flashing?"#dff9ff":"#49cfff";ctx.beginPath();ctx.roundRect(-20,-92,48,14,3);ctx.fill();
    ctx.fillStyle="rgba(255,255,255,0.62)";ctx.fillRect(-15,-90,34,3);
    // pH calibration LEDs
    ctx.fillStyle="#78ff66";ctx.fillRect(-35,-92,5,5);
    ctx.fillStyle="#ffc85d";ctx.fillRect(-35,-82,5,5);
    // Brass emitter barrel & glowing tip
    ctx.fillStyle="#c9963b";ctx.beginPath();ctx.moveTo(-10,-130);ctx.lineTo(-4,-162);ctx.lineTo(18,-162);ctx.lineTo(24,-130);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle="#182a33";ctx.fillRect(-1,-162,16,5);
    ctx.fillStyle="#66e0ff";ctx.beginPath();ctx.arc(7,-164,6,0,Math.PI*2);ctx.fill();
    if(flashing){
      const fg=ctx.createRadialGradient(7,-166,6,7,-166,58);
      fg.addColorStop(0,"#ffffff");fg.addColorStop(0.35,"#66e0ff");fg.addColorStop(1,"rgba(66,190,255,0)");
      ctx.fillStyle=fg;ctx.beginPath();ctx.arc(7,-166,58,0,Math.PI*2);ctx.fill();
    }
  }else{
    // Heavy Neem Cannon pressurized tank sprayer
    ctx.fillStyle="#1a2617";ctx.beginPath();ctx.moveTo(-30,0);ctx.lineTo(-22,-46);ctx.lineTo(22,-46);ctx.lineTo(30,0);ctx.closePath();ctx.fill();ctx.stroke();
    // Olive body
    ctx.fillStyle="#2e4229";ctx.beginPath();ctx.roundRect(-78,-108,156,66,14);ctx.fill();ctx.stroke();
    ctx.fillStyle="#45613d";ctx.fillRect(-68,-102,136,12);
    // Glowing toxic-lime neem reservoir
    ctx.fillStyle="#0d210f";ctx.beginPath();ctx.roundRect(-54,-92,86,28,5);ctx.fill();ctx.stroke();
    ctx.fillStyle=flashing?"#eaffd4":"#85ff5c";ctx.beginPath();ctx.roundRect(-50,-88,78,20,3);ctx.fill();
    // Amber pressure gauge
    ctx.fillStyle="#d8a238";ctx.beginPath();ctx.arc(52,-76,15,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle="#141812";ctx.beginPath();ctx.arc(52,-76,10,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle="#ff6248";ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(52,-76);ctx.lineTo(58,-82);ctx.stroke();
    // Flared brass mist nozzle
    ctx.strokeStyle="#07100a";ctx.lineWidth=3;
    ctx.fillStyle="#a87f32";ctx.beginPath();ctx.moveTo(-24,-108);ctx.lineTo(-36,-156);ctx.lineTo(36,-156);ctx.lineTo(24,-108);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle="#1b2615";ctx.fillRect(-28,-154,56,8);
    if(flashing){
      const fg=ctx.createRadialGradient(0,-168,10,0,-168,86);
      fg.addColorStop(0,"#fffff0");fg.addColorStop(0.35,"#aaff68");fg.addColorStop(1,"rgba(120,255,90,0)");
      ctx.fillStyle=fg;ctx.beginPath();ctx.arc(0,-168,86,0,Math.PI*2);ctx.fill();
    }
  }
  ctx.restore();

  // Trim Shears slash arc & pH Blaster tracer beam in screen space
  if(slashUntil>now){
    const t=1-(slashUntil-now)/180;
    ctx.save();ctx.strokeStyle=`rgba(198,255,180,${(1-t)*0.9})`;ctx.lineWidth=Math.max(2,8*(1-t));
    ctx.beginPath();ctx.arc(width/2,height/2,64+t*26,-Math.PI*0.78,-Math.PI*0.18);ctx.stroke();ctx.restore();
  }
  if(tracerLine&&tracerLine.until>now){
    const t=(tracerLine.until-now)/110;
    ctx.save();ctx.strokeStyle=`rgba(110,232,255,${t*0.85})`;ctx.lineWidth=2.5;
    ctx.beginPath();ctx.moveTo(cx,baseY-100*scale);ctx.lineTo(width/2+tracerLine.ox,height/2+tracerLine.oy);ctx.stroke();ctx.restore();
  }
  if(burstWaveUntil>now){
    const t=1-(burstWaveUntil-now)/420;
    ctx.save();
    ctx.strokeStyle=`rgba(191,130,255,${(1-t)*0.85})`;ctx.lineWidth=Math.max(2,18*(1-t));
    ctx.beginPath();ctx.arc(width/2,height/2,30+t*Math.max(width,height)*0.55,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle=`rgba(120,255,102,${(1-t)*0.16})`;ctx.fillRect(0,0,width,height);
    ctx.restore();
  }
}

function drawAmbientMotes(){
  if(!settings.effectsOn||!ctx?.fillRect)return;
  ctx.save();
  for(const m of ambientMotes){
    const x=((m.x+simTime*m.v*0.4)%1)*width;
    const y=(m.y+Math.sin(simTime*0.8+m.p)*0.02)*height;
    ctx.fillStyle="rgba(160,255,148,0.18)";
    ctx.fillRect(x,y,m.s,m.s);
  }
  ctx.restore();
}

function drawMinimap(){
  if(mode==="menu"||!ctx?.fillRect)return;
  const mobile=touchMode();
  if(mobile&&(width<520||height<520))return; // keep phone portrait & landscape clear of touch buttons
  const cell=mobile?5:7;
  const mw=MAP_W*cell,mh=MAP_H*cell;
  const mx=width-mw-14,my=mobile?104:64;
  ctx.save();
  ctx.fillStyle="rgba(3,9,5,0.74)";ctx.strokeStyle="rgba(120,255,102,0.3)";ctx.lineWidth=1;
  ctx.fillRect(mx-5,my-5,mw+10,mh+10);ctx.strokeRect(mx-5,my-5,mw+10,mh+10);
  for(let y=0;y<MAP_H;y++)for(let x=0;x<MAP_W;x++){
    const id=`${x},${y}`;
    if(!explored.has(id))continue;
    const ch=MAP[y][x];
    if(ch==="#"){ctx.fillStyle="#2b4834";ctx.fillRect(mx+x*cell,my+y*cell,cell,cell)}
    else if(ch==="D"){ctx.fillStyle=doorOpen?"#78ff66":"#ffc85d";ctx.fillRect(mx+x*cell,my+y*cell,cell,cell)}
    else if(ch==="X"){ctx.fillStyle="#ffc85d";ctx.fillRect(mx+x*cell,my+y*cell,cell,cell)}
    else{ctx.fillStyle="rgba(16,32,20,0.85)";ctx.fillRect(mx+x*cell,my+y*cell,cell,cell)}
  }
  // Pickups (subtle emerald dot for keycard)
  for(const p of pickups){
    if(!p.active||!explored.has(`${Math.floor(p.x/TILE)},${Math.floor(p.y/TILE)}`))continue;
    ctx.fillStyle=p.id==="greenKey"?"#78ff66":"rgba(255,255,255,0.5)";
    ctx.fillRect(mx+(p.x/TILE)*cell-1.5,my+(p.y/TILE)*cell-1.5,3,3);
  }
  // Visible or explored-room enemies
  for(const e of enemies){
    if(e.dead||(!e.visible&&!explored.has(`${Math.floor(e.x/TILE)},${Math.floor(e.y/TILE)}`)))continue;
    ctx.fillStyle="#ff5c5c";ctx.fillRect(mx+(e.x/TILE)*cell-2,my+(e.y/TILE)*cell-2,4,4);
  }
  // Player arrow
  const px=mx+(player.x/TILE)*cell,py=my+(player.y/TILE)*cell;
  ctx.translate(px,py);ctx.rotate(player.angle);
  ctx.fillStyle="#eaffea";ctx.beginPath();ctx.moveTo(4,0);ctx.lineTo(-3,-3);ctx.lineTo(-2,0);ctx.lineTo(-3,3);ctx.closePath();ctx.fill();
  ctx.restore();
}

function contextPrompt(){
  if(mode!=="running")return"";
  const fx=player.x+Math.cos(player.angle)*48,fy=player.y+Math.sin(player.angle)*48,tile=worldCharAt(fx,fy);
  if(tile==="D"&&!doorOpen)return player.keys.green?"[E] Unlock Containment":"Green Keycard Required";
  if(tile==="X"||worldCharAt(player.x,player.y)==="X")return enemies.some(e=>!e.dead)?"Clear remaining threats to extract":"[E] Extract";
  return"";
}

function hudText(text,x,y,color,size=16){ctx.font=`800 ${size}px ui-monospace,SFMono-Regular,Menlo,monospace`;ctx.textAlign="left";ctx.fillStyle=color;ctx.fillText(text,x,y)}
function drawBar(x,y,w,h,ratio,fill,bg="rgba(255,255,255,0.1)"){
  ctx.fillStyle=bg;ctx.fillRect(x,y,w,h);
  ctx.fillStyle=fill;ctx.fillRect(x,y,w*Math.max(0,Math.min(1,ratio)),h);
}
function drawHud(){
  if(mode==="menu"||!ctx?.fillRect)return;
  const w=player.weapons[player.currentWeapon],ammo=w.ammoType?player.ammo[w.ammoType]:"∞",mobile=touchMode(),h=mobile?88:74,now=performance.now();
  const top=height-h;
  // Industrial HUD rail
  ctx.fillStyle="rgba(4,10,6,0.9)";ctx.fillRect(0,top,width,h);
  ctx.fillStyle="rgba(120,255,102,0.42)";ctx.fillRect(0,top,width,1.5);
  const compact=width<650;
  if(compact){
    const mobileKey=player.keys.green?"GREEN":"---";
    hudText(`HP ${Math.ceil(player.hp)}`,12,height-h+24,player.hp<30?"#ff5c5c":"#78ff66",14);
    drawBar(12,height-h+28,68,4,player.hp/100,player.hp<30?"#ff5c5c":"#78ff66");
    hudText(`ARM ${Math.ceil(player.armor)}`,92,height-h+24,"#ffc85d",14);
    drawBar(92,height-h+28,74,4,player.armor/100,"#ffc85d");
    hudText(`AMMO ${ammo}`,184,height-h+24,"#70c7ff",14);
    hudText(w.name,12,height-h+48,"#eefbee",13);
    hudText(`KEY ${mobileKey}`,135,height-h+48,player.keys.green?"#78ff66":"#8fa092",12);
    hudText(`BURST ${Math.floor(player.special)}%`,12,height-h+69,"#bf82ff",12);
    drawBar(12,height-h+74,98,4,player.special/100,player.special>=50?"#d6a3ff":"#7b53a6");
    hudText(`SCORE ${player.score}`,135,height-h+69,"#ffc85d",12);
  }else if(width<1020){
    // Crisp balanced mid-width / phone-landscape tactical HUD (zero overlap at 768-1000px)
    const pad=16,alive=enemies.filter(e=>!e.dead).length;
    // Zone 1: Vitals
    hudText("HP",pad,top+22,"#9ab59e",10);
    hudText(`${Math.ceil(player.hp)}`,pad+20,top+23,player.hp<30?"#ff5c5c":"#78ff66",17);
    drawBar(pad,top+31,86,5,player.hp/100,player.hp<30?"#ff5c5c":"#78ff66");
    hudText("ARM",pad,top+54,"#9ab59e",10);
    hudText(`${Math.ceil(player.armor)}`,pad+26,top+55,"#ffc85d",14);
    drawBar(pad,top+62,86,4,player.armor/100,"#ffc85d");
    // Zone 2: Weapon & ammo
    const wx=Math.round(width*0.20);
    hudText(w.name.toUpperCase(),wx,top+24,"#f0fff0",13);
    hudText(`AMMO ${ammo}`,wx,top+46,"#70c7ff",14);
    hudText("BURST",wx,top+67,"#9ab59e",10);
    drawBar(wx+42,top+61,72,5,player.special/100,player.special>=50?"#c991ff":"#6a478f");
    hudText(`${Math.floor(player.special)}%`,wx+120,top+67,player.special>=50?"#e2bdff":"#a37ac9",11);
    // Zone 3: Access, Threats, Score (evenly spaced on right half)
    const kx=Math.round(width*0.58);
    hudText("KEY",kx,top+22,"#9ab59e",10);
    hudText(player.keys.green?"GREEN":"---",kx,top+46,player.keys.green?"#78ff66":"#8fa092",14);
    const tx=Math.round(width*0.73);
    hudText("THREATS",tx,top+22,"#9ab59e",10);
    hudText(`${alive}/${enemies.length}`,tx,top+46,alive?"#ff8570":"#78ff66",15);
    const scx=Math.round(width*0.86);
    hudText("SCORE",scx,top+22,"#9ab59e",10);
    hudText(`${player.score}`,scx,top+46,"#ffc85d",15);
  }else{
    // Balanced full-width desktop tactical HUD
    const pad=Math.max(20,width*0.025);
    // Zone 1: Vitals
    hudText("HP",pad,top+24,"#9ab59e",11);
    hudText(`${Math.ceil(player.hp)}`,pad+24,top+26,player.hp<30?"#ff5c5c":"#78ff66",20);
    drawBar(pad,top+36,118,6,player.hp/100,player.hp<30?"#ff5c5c":"#78ff66");
    hudText("ARM",pad+138,top+24,"#9ab59e",11);
    hudText(`${Math.ceil(player.armor)}`,pad+168,top+26,"#ffc85d",20);
    drawBar(pad+138,top+36,104,6,player.armor/100,"#ffc85d");
    // Zone 2: Weapon & slots
    const wx=Math.max(pad+272,width*0.28);
    const order=["shears","phBlaster","neemCannon"];
    for(let i=0;i<order.length;i++){
      const id=order[i],wp=player.weapons[id],active=player.currentWeapon===id;
      const bx=wx+i*28,by=top+14;
      ctx.fillStyle=active?"rgba(120,255,102,0.22)":(wp.unlocked?"rgba(255,255,255,0.06)":"rgba(255,255,255,0.02)");
      ctx.strokeStyle=active?"#78ff66":(wp.unlocked?"rgba(255,255,255,0.22)":"rgba(255,255,255,0.08)");
      ctx.lineWidth=1;ctx.fillRect(bx,by,22,20);ctx.strokeRect(bx,by,22,20);
      hudText(`${i+1}`,bx+7,by+14,active?"#78ff66":(wp.unlocked?"#d5e8d7":"#5a6d5d"),12);
    }
    hudText(w.name.toUpperCase(),wx,top+55,"#f0fff0",14);
    const ax=wx+166;
    hudText("AMMO",ax,top+24,"#9ab59e",11);
    hudText(`${ammo}`,ax,top+52,"#70c7ff",22);
    // Zone 3: Special burst & Keycard
    const sx=Math.max(ax+96,width*0.56);
    hudText("BURST",sx,top+24,"#9ab59e",11);
    hudText(`${Math.floor(player.special)}%`,sx+48,top+25,player.special>=50?"#e2bdff":"#a37ac9",15);
    drawBar(sx,top+34,116,6,player.special/100,player.special>=50?"#c991ff":"#6a478f");
    hudText(player.special>=50?"READY [Q]":"CHARGING",sx,top+57,player.special>=50?"#d6a3ff":"#7b8f7f",10);
    const kx=sx+136;
    hudText("ACCESS",kx,top+24,"#9ab59e",11);
    ctx.fillStyle=player.keys.green?"rgba(120,255,102,0.18)":"rgba(255,255,255,0.04)";
    ctx.strokeStyle=player.keys.green?"#78ff66":"rgba(255,255,255,0.16)";
    ctx.fillRect(kx,top+32,82,22);ctx.strokeRect(kx,top+32,82,22);
    hudText(player.keys.green?"GREEN":"---",kx+14,top+47,player.keys.green?"#78ff66":"#7d8c7f",12);
    // Zone 4: Threats & Score
    const rx=width-pad-186;
    const alive=enemies.filter(e=>!e.dead).length;
    hudText("THREATS",rx,top+24,"#9ab59e",11);
    hudText(`${alive}/${enemies.length}`,rx,top+50,alive?"#ff8570":"#78ff66",19);
    hudText("SCORE",rx+94,top+24,"#9ab59e",11);
    hudText(`${player.score}`,rx+94,top+50,"#ffc85d",19);
  }

  // Crisp crosshair + dynamic hitmarker
  const chx=width/2,chy=height/2;
  ctx.strokeStyle="rgba(235,255,235,0.85)";ctx.lineWidth=1.8;
  const gap=5+weaponRecoil*6,len=6;
  ctx.beginPath();
  ctx.moveTo(chx-gap-len,chy);ctx.lineTo(chx-gap,chy);
  ctx.moveTo(chx+gap,chy);ctx.lineTo(chx+gap+len,chy);
  ctx.moveTo(chx,chy-gap-len);ctx.lineTo(chx,chy-gap);
  ctx.moveTo(chx,chy+gap);ctx.lineTo(chx,chy+gap+len);
  ctx.stroke();
  if(hitmarkerUntil>now){
    ctx.strokeStyle=hitmarkerKill?"#ffc85d":"#78ff66";ctx.lineWidth=2.4;
    ctx.beginPath();
    ctx.moveTo(chx-11,chy-11);ctx.lineTo(chx-4,chy-4);
    ctx.moveTo(chx+11,chy-11);ctx.lineTo(chx+4,chy-4);
    ctx.moveTo(chx-11,chy+11);ctx.lineTo(chx-4,chy+4);
    ctx.moveTo(chx+11,chy+11);ctx.lineTo(chx+4,chy+4);
    ctx.stroke();
  }

  // Subtle contextual interact prompt right beneath crosshair
  const prompt=contextPrompt();
  if(prompt){
    ctx.font="700 12px system-ui,-apple-system,sans-serif";ctx.textAlign="center";
    const pw=ctx.measureText(prompt).width+18;
    ctx.fillStyle="rgba(4,10,6,0.84)";ctx.strokeStyle="rgba(255,200,93,0.45)";ctx.lineWidth=1;
    ctx.fillRect(chx-pw/2,chy+28,pw,22);ctx.strokeRect(chx-pw/2,chy+28,pw,22);
    ctx.fillStyle="#fff2c2";ctx.fillText(prompt,chx,chy+43);
  }

  // Damage flash vignette + directional hit arc
  if(player.damageFlash>now&&settings.effectsOn){
    const a=Math.min(0.28,(player.damageFlash-now)/130*0.26);
    const vg=ctx.createRadialGradient(chx,chy,Math.min(width,height)*0.22,chx,chy,Math.max(width,height)*0.65);
    vg.addColorStop(0,"rgba(255,0,0,0)");vg.addColorStop(1,`rgba(255,36,36,${a.toFixed(3)})`);
    ctx.fillStyle=vg;ctx.fillRect(0,0,width,height);
  }
  if(damageDirUntil>now&&damageDirAngle!==null&&settings.effectsOn){
    const rel=normalizeAngle(damageDirAngle-player.angle);
    ctx.save();ctx.strokeStyle=`rgba(255,82,82,${Math.min(0.9,(damageDirUntil-now)/420)})`;ctx.lineWidth=5;
    ctx.beginPath();ctx.arc(chx,chy,44,rel-0.42-Math.PI/2,rel+0.42-Math.PI/2);ctx.stroke();ctx.restore();
  }
}

function syncStatusOverlay(){
  if(!statusOverlay)return;
  if(mode==="menu"||mode==="running"){statusOverlay.hidden=true;return}
  statusOverlay.hidden=false;
  const card=statusOverlay.querySelector?.(".status-card");
  if(card?.classList){card.classList.toggle("danger",mode==="dead");card.classList.toggle("victory",mode==="win")}
  const alive=enemies.filter(e=>!e.dead).length;
  if(mode==="paused"){
    if(statusEyebrow)statusEyebrow.textContent="LEVEL 01 · THE VEG LAB";
    if(statusTitle)statusTitle.textContent="PAUSED";
    if(statusSubtitle)statusSubtitle.textContent="Your run is paused";
    if(statusHint)statusHint.textContent="Press Esc, click canvas, or tap FIRE to resume";
    if(resumeButton){resumeButton.textContent="Resume";resumeButton.hidden=false}
    if(statusStats)statusStats.hidden=true;
  }else if(mode==="dead"){
    if(statusEyebrow)statusEyebrow.textContent="MISSION FAILED";
    if(statusTitle)statusTitle.textContent="OVERRUN";
    if(statusSubtitle)statusSubtitle.textContent="The Veg Lab swallowed you whole";
    if(statusHint)statusHint.textContent="Press Enter or tap FIRE to restart";
    if(resumeButton)resumeButton.hidden=true;
    if(statusStats){statusStats.hidden=false;statusStats.innerHTML=`<div><b>${player.score}</b><span>Score</span></div><div><b>${enemies.length-alive}/${enemies.length}</b><span>Cleared</span></div><div><b>${bestScore}</b><span>Best</span></div>`}
  }else if(mode==="win"){
    if(statusEyebrow)statusEyebrow.textContent="EXTRACTION COMPLETE";
    if(statusTitle)statusTitle.textContent="MISSION COMPLETE";
    if(statusSubtitle)statusSubtitle.textContent=`The Veg Lab is secure · Score ${player.score}`;
    if(statusHint)statusHint.textContent="Press Enter or tap FIRE to play again";
    if(resumeButton)resumeButton.hidden=true;
    if(statusStats){statusStats.hidden=false;statusStats.innerHTML=`<div><b>${player.score}</b><span>Score</span></div><div><b>${bestScore}</b><span>Best</span></div><div><b>${Math.round(simTime)}s</b><span>Time</span></div>`}
  }
}

function applyDamage(amount,sourceAngle=null){
  const block=Math.min(player.armor,amount*.55);player.armor-=block;player.hp-=amount-block;
  player.damageFlash=performance.now()+150;
  if(settings.effectsOn)shakePower=Math.max(shakePower,4.5);
  if(sourceAngle!==null){damageDirAngle=sourceAngle;damageDirUntil=performance.now()+420}
  tone(90,.08,.03,"sawtooth");
  if(player.hp<=0){player.hp=0;mode="dead";showToast("You were overrun in The Veg Lab");syncStatusOverlay();updateSnapshot()}
}
function damageEnemy(e,amount){
  if(!e||e.dead)return;
  const now=performance.now();
  e.hp-=amount;e.painUntil=now+120;e.alerted=true;
  spawnParticles(e.x,e.y,e.accent||"#78ff66",e.hp<=0?14:6,e.hp<=0?120:70,0.42);
  hitmarkerUntil=now+120;hitmarkerKill=e.hp<=0;
  if(e.hp<=0){
    e.dead=true;e.deathTime=now;e.state="dead";player.score+=e.score;player.special=Math.min(100,player.special+12);
    tone(120,.09,.028,"sawtooth");showToast(`${e.name} cleared`);refreshObjective();
  }
}
function findEnemyHit(angle,range){
  let best=null,bestDist=Infinity;
  for(const e of enemies){
    if(e.dead)continue;
    const dx=e.x-player.x,dy=e.y-player.y,dist=Math.hypot(dx,dy);
    if(dist>range)continue;
    const diff=Math.abs(normalizeAngle(Math.atan2(dy,dx)-angle)),window=Math.atan2(e.radius+9,Math.max(12,dist));
    if(diff<=window&&dist<bestDist&&hasLineOfSight(player,e)){best=e;bestDist=dist}
  }
  return best;
}
function shoot(){
  if(mode==="dead"||mode==="win"){location.reload();return}
  if(mode!=="running")return;
  const now=performance.now(),w=player.weapons[player.currentWeapon];
  if(now-player.lastShot<w.cooldown)return;
  if(w.ammoType&&player.ammo[w.ammoType]<=0){player.lastShot=now;showToast("No ammo · switch weapon [1-3]");tone(80,.04,.02);return}
  player.lastShot=now;fireFlashUntil=now+(w.id==="neemCannon"?120:85);
  weaponRecoil=Math.min(1,weaponRecoil+(w.id==="neemCannon"?0.95:(w.id==="phBlaster"?0.55:0.4)));
  if(settings.effectsOn&&w.id==="neemCannon")shakePower=Math.max(shakePower,3.6);
  if(w.id==="shears")slashUntil=now+180;
  if(w.ammoType)player.ammo[w.ammoType]-=1;
  tone(w.id==="neemCannon"?105:w.id==="phBlaster"?250:180,.055,.022,w.id==="shears"?"triangle":"square");
  // Alert nearby enemies with line of sight when firing
  for(const e of enemies)if(!e.dead&&distance(player,e)<TILE*7&&hasLineOfSight(player,e)&&!e.alerted){e.alerted=true;e.alertUntil=now+650}
  let hit=false;
  for(let i=0;i<w.pellets;i++){
    const off=w.pellets===1?0:(Math.random()-.5)*w.spread,aim=player.angle+off+(Math.random()-.5)*w.spread*.22,e=findEnemyHit(aim,w.range);
    if(e){hit=true;damageEnemy(e,w.damage)}
    else if(w.type!=="melee"&&i===0){
      const wh=castRay(aim,w.range,player);
      if(wh.tile!=="."&&wh.distance<w.range)spawnParticles(wh.x-Math.cos(aim)*4,wh.y-Math.sin(aim)*4,w.id==="neemCannon"?"#9cff6e":"#9ce8ff",4,65,0.28);
    }
  }
  if(w.id==="phBlaster")tracerLine={ox:(Math.random()-0.5)*10,oy:(Math.random()-0.5)*8,until:now+110};
  if(!hit&&w.type==="melee")showToast("Too far");
}
function special(){
  if(mode!=="running")return;
  const now=performance.now();if(now-player.lastSpecial<900)return;
  if(player.special<50){showToast("Trichome Burst not charged");return}
  player.lastSpecial=now;player.special-=50;burstWaveUntil=now+420;
  if(settings.effectsOn)shakePower=Math.max(shakePower,5.5);
  let hits=0;
  for(const e of enemies)if(!e.dead&&distance(player,e)<205&&hasLineOfSight(player,e)){damageEnemy(e,70);hits++}
  fireFlashUntil=now+200;tone(520,.14,.035,"sine");
  showToast(hits?`Trichome Burst hit ${hits}`:"Trichome Burst fired");
}
function interact(){
  if(mode!=="running")return;
  const fx=player.x+Math.cos(player.angle)*48,fy=player.y+Math.sin(player.angle)*48,tile=worldCharAt(fx,fy);
  if(tile==="D"){
    if(player.keys.green){doorOpen=true;tone(410,.12,.028,"sine");showToast("Containment unlocked");refreshObjective()}
    else{tone(120,.08,.02,"sawtooth");showToast("Green keycard required")}
  }else if(tile==="X"||worldCharAt(player.x,player.y)==="X"){
    if(enemies.some(e=>!e.dead)){showToast("Clear the remaining threats first");return}
    finishMission();
  }else showToast("Nothing to use here");
}
function finishMission(){
  mode="win";
  if(!missionRecorded){
    missionRecorded=true;
    if(player.score>bestScore)bestScore=player.score;
    try{const best=Number(localStorage.getItem("dtf-terpocalypse-best")||0);if(player.score>best)localStorage.setItem("dtf-terpocalypse-best",String(player.score))}catch{}
  }
  tone(660,.2,.04,"sine");showToast("The Veg Lab secured");syncStatusOverlay();updateSnapshot();
}
function collect(){
  for(const p of pickups){
    if(!p.active||distance(player,p)>30)continue;
    p.active=false;
    if(p.type==="weapon"){player.weapons[p.weapon].unlocked=true;player.currentWeapon=p.weapon;weaponSwitchAnim=0.9}
    if(p.type==="health")player.hp=Math.min(100,player.hp+p.amount);
    if(p.type==="armor")player.armor=Math.min(100,player.armor+p.amount);
    if(p.type==="ammo")player.ammo[p.ammoType]+=p.amount;
    if(p.type==="key")player.keys[p.key]=true;
    if(p.type==="special")player.special=Math.min(100,player.special+p.amount);
    spawnParticles(p.x,p.y,p.color,7,55,0.32);
    tone(470,.06,.022,"sine");showToast(`Picked up ${p.label}`);refreshObjective();
  }
}
function held(name,code){return touchState.has(name)||keysDown.has(code)}
function updatePlayer(dt){
  let mx=0,my=0;
  const speed=(keysDown.has("ShiftLeft")||keysDown.has("ShiftRight")?195:140)*dt,fx=Math.cos(player.angle),fy=Math.sin(player.angle),rx=Math.cos(player.angle+Math.PI/2),ry=Math.sin(player.angle+Math.PI/2);
  if(held("forward","KeyW")||keysDown.has("ArrowUp")){mx+=fx*speed;my+=fy*speed}
  if(held("back","KeyS")||keysDown.has("ArrowDown")){mx-=fx*speed;my-=fy*speed}
  if(held("left","KeyA")){mx-=rx*speed;my-=ry*speed}
  if(held("right","KeyD")){mx+=rx*speed;my+=ry*speed}
  if(keysDown.has("ArrowLeft")||touchState.has("turnLeft"))player.angle-=2.35*dt;
  if(keysDown.has("ArrowRight")||touchState.has("turnRight"))player.angle+=2.35*dt;
  const moving=Math.hypot(mx,my)>0.01;
  if(moving){bobPhase+=dt*9.5;bobAmount=Math.min(1,bobAmount+dt*6)}else bobAmount=Math.max(0,bobAmount-dt*7);
  moveEntity(player,mx,my,player.radius);
  markExplored(player.x,player.y);
  if(keysDown.has("Space"))shoot();
  collect();
  if(worldCharAt(player.x,player.y)==="X"&&!enemies.some(e=>!e.dead))finishMission();
}
function separateEnemy(e,all,dt){
  // Prevent enemies from stacking into one blob or walking inside player camera
  for(const other of all){
    if(other===e||other.dead)continue;
    const dx=e.x-other.x,dy=e.y-other.y,d=Math.hypot(dx,dy),minD=e.radius+other.radius+6;
    if(d>0.1&&d<minD){const push=((minD-d)/minD)*64*dt;moveEntity(e,(dx/d)*push,(dy/d)*push,e.radius)}
  }
  const pdx=e.x-player.x,pdy=e.y-player.y,pd=Math.hypot(pdx,pdy),pMin=e.radius+player.radius+4;
  if(pd>0.1&&pd<pMin){const push=((pMin-pd)/pMin)*90*dt;moveEntity(e,(pdx/pd)*push,(pdy/pd)*push,e.radius)}
}
function updateEnemies(dt){
  const now=performance.now();
  for(const e of enemies){
    if(e.dead){e.state="dead";continue}
    const dist=distance(e,player),los=hasLineOfSight(e,player),ang=Math.atan2(player.y-e.y,player.x-e.x);
    if(los&&dist<TILE*6.5&&!e.alerted){e.alerted=true;e.alertUntil=now+650;tone(e.type==="spiderMite"?320:150,.06,.012,"triangle")}
    if(e.painUntil>now){e.state="pain";separateEnemy(e,enemies,dt);continue}
    if(e.windupUntil>0){
      e.state="windup";
      if(now>=e.windupUntil){
        e.windupUntil=0;e.lastAttack=now;e.state="attack";
        if(e.ranged){
          projectiles.push({x:e.x+Math.cos(ang)*14,y:e.y+Math.sin(ang)*14,angle:ang,speed:e.projectileSpeed,damage:e.damage,radius:7,color:"#fffb8c",owner:e.id});
          spawnParticles(e.x+Math.cos(ang)*14,e.y+Math.sin(ang)*14,"#ffc85d",5,60,0.28);
          tone(280,.07,.018,"sawtooth");
        }else if(dist<e.attackRange+16&&los){
          applyDamage(e.damage,Math.atan2(e.y-player.y,e.x-player.x));
          showToast(`${e.name} hit you`);
        }
      }
      separateEnemy(e,enemies,dt);continue;
    }
    if(!e.alerted&&!los){e.state="idle";continue}
    if(e.ranged&&los&&dist<e.attackRange){
      e.strafeTimer-=dt;if(e.strafeTimer<=0){e.strafeDir*=-1;e.strafeTimer=1.2+Math.random()*0.9}
      // Subtle lateral strafe so ranged imps feel alive
      const sa=ang+Math.PI/2*e.strafeDir;
      moveEntity(e,Math.cos(sa)*e.speed*0.65*dt,Math.sin(sa)*e.speed*0.65*dt,e.radius);
      e.state="chase";
      if(now-e.lastAttack>e.cooldown){e.windupUntil=now+360;tone(420,.08,.015,"sine")}
    }else if(dist>e.attackRange*0.78&&(los||e.alerted)){
      // Spider Mites weave rapidly while rushing; Ghouls march steadily
      const weave=e.type==="spiderMite"?Math.sin(now*0.01+e.phase)*0.36:0;
      moveEntity(e,Math.cos(ang+weave)*e.speed*dt,Math.sin(ang+weave)*e.speed*dt,e.radius);
      e.state="chase";
    }
    if(!e.ranged&&dist<e.attackRange&&los&&now-e.lastAttack>e.cooldown){
      e.windupUntil=now+(e.type==="spiderMite"?190:320);
      e.state="windup";
    }
    separateEnemy(e,enemies,dt);
  }
}
function updateProjectiles(dt){
  for(let i=projectiles.length-1;i>=0;i--){
    const p=projectiles[i];p.x+=Math.cos(p.angle)*p.speed*dt;p.y+=Math.sin(p.angle)*p.speed*dt;
    if(blocksMovement(p.x,p.y)){spawnParticles(p.x,p.y,"#ffc85d",5,60,0.28);projectiles.splice(i,1);continue}
    if(distance(player,p)<player.radius+p.radius){applyDamage(p.damage,Math.atan2(p.y-player.y,p.x-player.x));projectiles.splice(i,1)}
  }
}
function updateParticles(dt){
  for(let i=particles.length-1;i>=0;i--){
    const pt=particles[i];pt.life-=dt;
    if(pt.life<=0){particles.splice(i,1);continue}
    pt.x+=pt.vx*dt;pt.y+=pt.vy*dt;pt.z+=pt.vz*dt;pt.vz+=1.2*dt;
  }
}
function update(dt){
  if(mode==="menu"){menuTime+=dt;return}
  if(mode!=="running")return;
  simTime+=dt;tickCount+=1;
  if(doorOpen&&doorProgress<1)doorProgress=Math.min(1,doorProgress+dt*1.9);
  weaponRecoil=Math.max(0,weaponRecoil-dt*4.5);
  weaponSwitchAnim=Math.max(0,weaponSwitchAnim-dt*5.5);
  shakePower=Math.max(0,shakePower-dt*18);
  updatePlayer(dt);updateEnemies(dt);updateProjectiles(dt);updateParticles(dt);
  player.special=Math.min(100,player.special+dt*1.6);
  if(tickCount%6===0)updateSnapshot();
}

function deepFreeze(obj){
  if(!obj||typeof obj!=="object"||Object.isFrozen(obj))return obj;
  Object.freeze(obj);
  for(const k of Object.keys(obj))deepFreeze(obj[k]);
  return obj;
}
function buildSnapshot(){
  const alive=enemies.filter(e=>!e.dead).length;
  const lifecycle=mode==="menu"?"menu":(mode==="running"?"playing":(mode==="paused"?"paused":(mode==="win"?"victory":"defeat")));
  return deepFreeze({
    schemaVersion:1,
    gameId:"terpocalypse",
    levelId:"level_01_the_veg_lab",
    readOnly:true,
    lifecycle,
    tick:tickCount,
    elapsedSeconds:Number(simTime.toFixed(2)),
    player:{
      x:Number(player.x.toFixed(1)),y:Number(player.y.toFixed(1)),
      tileX:Math.floor(player.x/TILE),tileY:Math.floor(player.y/TILE),
      angle:Number(player.angle.toFixed(3)),
      hp:Math.ceil(player.hp),maxHp:player.maxHp,
      armor:Math.ceil(player.armor),maxArmor:player.maxArmor,
      special:Math.floor(player.special),score:player.score,bestScore,
      weapon:player.currentWeapon,
      ammo:{light:player.ammo.light,heavy:player.ammo.heavy},
      unlockedWeapons:Object.keys(player.weapons).filter(id=>player.weapons[id].unlocked),
      keys:{green:Boolean(player.keys.green)}
    },
    door:{open:doorOpen,progress:Number(doorProgress.toFixed(2)),x:doorTile.x,y:doorTile.y},
    objective:{
      text:objective(),threatsRemaining:alive,threatsTotal:enemies.length,
      keyCollected:Boolean(player.keys.green),doorUnlocked:doorOpen,
      extractionReady:doorOpen&&alive===0
    },
    enemies:enemies.map(e=>({
      id:e.id,type:e.type,name:e.name,state:e.state,
      hp:Math.max(0,Math.ceil(e.hp)),maxHp:e.maxHp,dead:e.dead,
      x:Number(e.x.toFixed(1)),y:Number(e.y.toFixed(1)),
      distance:Number(distance(player,e).toFixed(1)),visible:Boolean(e.visible)
    })),
    pickups:pickups.map(p=>({id:p.id,type:p.type,label:p.label,active:p.active,x:Number(p.x.toFixed(1)),y:Number(p.y.toFixed(1))})),
    projectilesActive:projectiles.length,
    settings:{soundOn,effectsOn:settings.effectsOn,showLabels:settings.showLabels}
  });
}
function updateSnapshot(){
  snapshotVersion+=1;
  try{
    const snap=buildSnapshot();
    if(typeof window!=="undefined")window.__DTF_TERPOCALYPSE_STATE__=snap;
  }catch{}
}
if(typeof window!=="undefined"){
  try{window.getTerpocalypseStateSnapshot=buildSnapshot}catch{}
}

function render(){
  initTextures();
  const cam=cameraPose();
  if(ctx?.save&&shakePower>0.08&&settings.effectsOn){
    ctx.save();
    ctx.translate((Math.random()-0.5)*shakePower*2,(Math.random()-0.5)*shakePower*1.6);
    drawWorld(cam);drawAmbientMotes();drawSprites(cam);drawWeapon();ctx.restore();
  }else{
    drawWorld(cam);drawAmbientMotes();drawSprites(cam);drawWeapon();
  }
  drawMinimap();
  drawHud();
}
function loop(now){const dt=Math.min(.05,Math.max(0,(now-lastFrame)/1000));lastFrame=now;update(dt);render();requestAnimationFrame(loop)}
function touchMode(){return matchMedia("(pointer:coarse)").matches||innerWidth<760}
function aimFallback(){if(mode==="running")showToast("Mouse aim unavailable · use Left / Right arrow keys")}
function requestAimLock(){
  if(touchMode()||document.pointerLockElement===canvas)return;
  if(typeof canvas.requestPointerLock!=="function"){aimFallback();return}
  try{const result=canvas.requestPointerLock();if(result&&typeof result.catch==="function")result.catch(aimFallback)}catch{aimFallback()}
}
function pauseGame(){
  if(mode!=="running")return;
  mode="paused";keysDown.clear();touchState.clear();
  document.querySelectorAll("[data-hold].active").forEach(button=>button.classList.remove("active"));
  syncStatusOverlay();updateSnapshot();
}
function resumeGame(){
  if(mode!=="paused"||document.hidden)return;
  mode="running";syncStatusOverlay();updateSnapshot();requestAimLock();
}
let aimWasLocked=false;
document.addEventListener("pointerlockchange",()=>{
  const locked=document.pointerLockElement===canvas;
  if(aimWasLocked&&!locked)pauseGame();
  aimWasLocked=locked;
});
document.addEventListener("pointerlockerror",aimFallback);
function startGame(){
  if(mode!=="menu")return;
  mode="running";overlay.classList.add("hidden");touchControls.hidden=!touchMode();
  if(pauseToggle)pauseToggle.hidden=false;
  markExplored(player.x,player.y);refreshObjective();syncStatusOverlay();updateSnapshot();
  tone(330,.09,.022,"sine");showToast("Secure The Veg Lab");requestAimLock();
}
function cycleWeapon(){
  const order=["shears","phBlaster","neemCannon"],start=order.indexOf(player.currentWeapon);
  for(let i=1;i<=order.length;i++){
    const id=order[(start+i)%order.length];
    if(player.weapons[id].unlocked){player.currentWeapon=id;weaponSwitchAnim=0.8;showToast(player.weapons[id].name);updateSnapshot();return}
  }
}
// Interruption requests may repeat or arrive after the player paused manually.
// They must never toggle a paused game back into running in the background.
addEventListener("terpocalypse:pause",pauseGame);
addEventListener("resize",resize);addEventListener("keydown",e=>{keysDown.add(e.code);if(e.repeat)return;if(e.code==="Digit1"){player.currentWeapon="shears";weaponSwitchAnim=0.7}if(e.code==="Digit2"&&player.weapons.phBlaster.unlocked){player.currentWeapon="phBlaster";weaponSwitchAnim=0.7}if(e.code==="Digit3"&&player.weapons.neemCannon.unlocked){player.currentWeapon="neemCannon";weaponSwitchAnim=0.7}if(e.code==="KeyE")interact();if(e.code==="KeyQ")special();if(e.code==="Enter"&&(mode==="dead"||mode==="win"))location.reload();if(e.code==="Escape"){if(mode==="running")pauseGame();else if(mode==="paused"&&!document.hidden){mode="running";syncStatusOverlay();updateSnapshot()}}});addEventListener("keyup",e=>keysDown.delete(e.code));canvas.addEventListener("mousedown",e=>{if(e.button!==0||document.hidden||mode==="menu")return;if(mode==="paused"){mode="running";syncStatusOverlay();updateSnapshot();requestAimLock();return}if(mode==="dead"||mode==="win"){location.reload();return}if(mode==="running"){shoot();requestAimLock()}});document.addEventListener("mousemove",e=>{if(document.pointerLockElement===canvas&&mode==="running")player.angle+=e.movementX*.0024});startButton.addEventListener("click",startGame);soundToggle.addEventListener("click",()=>{soundOn=!soundOn;settings.soundOn=soundOn;soundToggle.textContent=`Sound ${soundOn?"On":"Off"}`;soundToggle.setAttribute("aria-pressed",String(soundOn));if(soundOn)tone(360,.05,.02);updateSnapshot()});
if(pauseToggle)pauseToggle.addEventListener("click",()=>{if(mode==="running")pauseGame();else if(mode==="paused")resumeGame()});
if(resumeButton)resumeButton.addEventListener("click",resumeGame);
if(restartButton)restartButton.addEventListener("click",()=>location.reload());
if(effectsToggle)effectsToggle.addEventListener("click",()=>{settings.effectsOn=!settings.effectsOn;effectsToggle.textContent=`FX & Shake: ${settings.effectsOn?"On":"Off"}`;effectsToggle.setAttribute("aria-pressed",String(settings.effectsOn));updateSnapshot()});
if(labelsToggle)labelsToggle.addEventListener("click",()=>{settings.showLabels=!settings.showLabels;labelsToggle.textContent=`Item Labels: ${settings.showLabels?"On":"Off"}`;labelsToggle.setAttribute("aria-pressed",String(settings.showLabels));updateSnapshot()});
document.querySelectorAll("[data-hold]").forEach(b=>{const name=b.dataset.hold,start=e=>{e.preventDefault();touchState.add(name);b.classList.add("active")},stop=e=>{e.preventDefault();touchState.delete(name);b.classList.remove("active")};b.addEventListener("pointerdown",start);b.addEventListener("pointerup",stop);b.addEventListener("pointercancel",stop);b.addEventListener("pointerleave",stop)});document.getElementById("touchFire").addEventListener("pointerdown",e=>{e.preventDefault();if(document.hidden)return;if(mode==="paused"){mode="running";syncStatusOverlay();updateSnapshot();return}shoot()});document.getElementById("touchUse").addEventListener("pointerdown",e=>{e.preventDefault();interact()});document.getElementById("touchBurst").addEventListener("pointerdown",e=>{e.preventDefault();special()});document.getElementById("touchWeapon").addEventListener("pointerdown",e=>{e.preventDefault();cycleWeapon()});
resize();markExplored(player.x,player.y);refreshObjective();syncStatusOverlay();updateSnapshot();requestAnimationFrame(loop);
