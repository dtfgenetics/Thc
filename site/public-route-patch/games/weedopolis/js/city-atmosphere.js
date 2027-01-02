// Cosmetic environment only: no effect on dice, movement, economics or game time.
export const weatherModes=Object.freeze(['clear','mist','rain']);
export const qualityModes=Object.freeze(['auto','low','medium','high']);
export function resolveQuality(mode,width,dpr){
 const actual=mode==='auto'?(width<=600?'low':'medium'):qualityModes.includes(mode)?mode:'medium';
 const q={low:[1,80,8,120],medium:[1.35,180,16,66],high:[1.75,360,24,33]}[actual]||[1.35,180,16,66];
 return {mode:actual,pixelRatio:Math.max(.5,Math.min(q[0],Number.isFinite(dpr)&&dpr>0?dpr:1)),particles:q[1],pedestrians:q[2],labelInterval:q[3]};
}
export function pedestrianPoint(index,time){
 // Inner park loop, separated from the player-token route at +/-16 units.
 const length=80, distance=((index*17.37+time*.00065)%length+length)%length;
 const edge=Math.floor(distance/20),along=distance%20;
 return edge===0?[-10+along,-10,Math.PI/2]:edge===1?[10,-10+along,0]:edge===2?[10-along,10,-Math.PI/2]:[-10,10-along,Math.PI];
}
export function createCityAtmosphere(T,scene){
 const root=new T.Group();root.name='Decorative city atmosphere';scene.add(root);
 const maxPeople=24,maxRain=360;
 const people=new T.InstancedMesh(new T.CapsuleGeometry(.10,.26,3,6),new T.MeshStandardMaterial({color:0xffffff,roughness:.85}),maxPeople);
 const heads=new T.InstancedMesh(new T.SphereGeometry(.087,6,5),new T.MeshStandardMaterial({color:0xd6a47d}),maxPeople);
 root.add(people,heads);
 const matrix=new T.Matrix4(),position=new T.Vector3(),rotation=new T.Quaternion(),scale=new T.Vector3(1,1,1),axis=new T.Vector3(0,1,0);
 const palette=[0xb9a35a,0x639986,0xa979b9,0x719dca,0xa97359];
 for(let i=0;i<maxPeople;i++)people.setColorAt(i,new T.Color(palette[i%palette.length]));
 people.instanceColor.needsUpdate=true;
 const positions=new Float32Array(maxRain*6),rainGeo=new T.BufferGeometry();rainGeo.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
 const rain=new T.LineSegments(rainGeo,new T.LineBasicMaterial({color:0x9bb8ce,transparent:true,opacity:.55,depthWrite:false}));rain.frustumCulled=false;root.add(rain);
 people.frustumCulled=false;heads.frustumCulled=false;
 let weather='clear',quality=resolveQuality('medium',900,1);
 function setWeather(mode){if(!weatherModes.includes(mode))return false;weather=mode;rain.visible=weather==='rain';return true;}
 function setQuality(q){quality=q;people.count=heads.count=q.pedestrians;rainGeo.setDrawRange(0,q.particles*2);}
 function update(now,reduced=false){
  const t=reduced?0:now;
  for(let i=0;i<quality.pedestrians;i++){
   const [x,z,yaw]=pedestrianPoint(i,t);rotation.setFromAxisAngle(axis,yaw);position.set(x,.39,z);matrix.compose(position,rotation,scale);people.setMatrixAt(i,matrix);position.y=.69;matrix.compose(position,rotation,scale);heads.setMatrixAt(i,matrix);
  }
  people.instanceMatrix.needsUpdate=heads.instanceMatrix.needsUpdate=true;
  rain.visible=weather==='rain'&&!reduced;
  if(rain.visible){for(let i=0;i<quality.particles;i++){const j=i*6,x=Math.sin(i*127.1)*17,z=Math.cos(i*83.7)*17,y=8-((i*.371+t*.008)%8);positions[j]=x;positions[j+1]=y;positions[j+2]=z;positions[j+3]=x+.07;positions[j+4]=y-.38;positions[j+5]=z+.035;}rainGeo.attributes.position.needsUpdate=true;}
 }
 setQuality(quality);setWeather('clear');update(0);
 return {root,setWeather,setQuality,update,get weather(){return weather;}};
}
