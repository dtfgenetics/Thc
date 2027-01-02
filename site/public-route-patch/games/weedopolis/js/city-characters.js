// Original adult city characters. Procedural meshes, no third-party character assets.
export const characterNames=['The Budtender','The Breeder','The Terp Collector','The Glass Artist','The Greenhouse Keeper','The Festival Regular','The Seed Archivist','The Chill Lounge Host'];
export function createCharacter(THREE,scene,player,color){
 const id=Number(player.id)||0,style=Number.isInteger(player.characterStyle)&&player.characterStyle>=0&&player.characterStyle<8?player.characterStyle:id%8;
 const root=new THREE.Group(),body=new THREE.Group();root.add(body);root.name=characterNames[style];
 const skin=[0xc58e62,0x8c5639,0xe2b38c,0xa66e4a,0xf0c7a1,0x79513d,0xb87c53,0xd6a47c][style];
 const dark=0x263934;
 const materials=new Map();
 const add=(parent,geo,c,x,y,z)=>{if(!materials.has(c))materials.set(c,new THREE.MeshStandardMaterial({color:c,roughness:.78}));const m=new THREE.Mesh(geo,materials.get(c));m.position.set(x,y,z);parent.add(m);return m;};
 const sphere=(parent,r,c,x,y,z)=>add(parent,new THREE.SphereGeometry(r,12,8),c,x,y,z);
 const box=(parent,w,h,d,c,x,y,z)=>add(parent,new THREE.BoxGeometry(w,h,d),c,x,y,z);
 const cylinder=(parent,a,b,h,c,x,y,z)=>add(parent,new THREE.CylinderGeometry(a,b,h,10),c,x,y,z);
 const torso=add(body,new THREE.CapsuleGeometry(.25,.32,4,10),color,0,.89,0);torso.scale.z=.72;
 box(body,.46,.12,.34,dark,0,.57,0);
 cylinder(body,.09,.1,.14,skin,0,1.22,0);
 const head=sphere(body,.245,skin,0,1.43,0);head.scale.set(.94,1.08,.91);
 for(const x of [-.24,.24])sphere(body,.065,skin,x,1.43,0);
 for(const x of [-.085,.085])sphere(body,.027,dark,x,1.48,.211);
 sphere(body,.05,skin,0,1.42,.22);box(body,.09,.018,.015,0x754b40,0,1.34,.21);
 const hair=add(body,new THREE.SphereGeometry(.25,12,8,0,Math.PI*2,0,Math.PI*.53),style%2?0x3c2921:0x544537,0,1.53,0);
 if(style===0||style===2||style===5){cylinder(body,.258,.258,.1,color,0,1.64,0);box(body,.37,.045,.27,color,0,1.61,.21);}
 if(style===1||style===4){cylinder(body,.27,.32,.18,dark,0,1.63,0);cylinder(body,.36,.36,.045,color,0,1.54,0);}
 if(style===3||style===7){for(const x of [-.087,.087])box(body,.14,.085,.03,dark,x,1.48,.225);box(body,.07,.025,.03,dark,0,1.48,.23);}
 if(style===6){box(body,.36,.45,.18,0x9d7950,0,.94,-.25);}
 // Original botanical chest emblem: seven radial leaflets.
 for(let i=-3;i<=3;i++){const l=sphere(body,.035,0xe9d792,Math.sin(i*.46)*.065,.93+Math.cos(i*.46)*.035,.184);l.scale.set(.6,1.7,.22);l.rotation.z=-i*.46;}
 // Distinct occupational accessories in addition to each character's outfit.
 const gear=new THREE.Group();gear.name='character-gear-'+style;body.add(gear);
 switch(style){
 case 0:box(gear,.26,.32,.045,0xe9d4a2,0,.83,.20);box(gear,.12,.07,.02,dark,.12,1.02,.22);break;
 case 1:box(gear,.31,.36,.08,0x839d65,0,.82,-.22);for(const x of [-.13,.13])box(gear,.045,.47,.025,0xd9bf84,x,.91,.19);break;
 case 2:for(let i=0;i<3;i++)cylinder(gear,.045,.045,.13,[0xe6ad51,0x8bc2b0,0xb391d4][i],-.12+i*.12,.72,.22);break;
 case 3:box(gear,.32,.29,.045,0x695a4b,0,.78,.2);box(gear,.19,.045,.04,0xc3ab87,0,.81,.24);break;
 case 4:for(const x of [-.15,.15])box(gear,.065,.47,.045,0xe5c46d,x,.91,.2);box(gear,.34,.18,.04,0x63895b,0,.73,.21);break;
 case 5:for(let i=0;i<5;i++)sphere(gear,.043,[0xe8bd59,0xd57ca6,0x7abbd9,0x99c47a,0xb599d8][i],-.14+i*.07,1.1-Math.sin(i*Math.PI/4)*.07,.18);break;
 case 6:box(gear,.24,.27,.08,0xd6bd80,.13,.83,.22);box(gear,.17,.035,.025,0x725c43,.13,.88,.27);break;
 case 7:box(gear,.24,.105,.04,0xeee3be,0,1.12,.20);box(gear,.14,.055,.03,0x786090,.10,.95,.22);break;
 }
 const legs=[],arms=[],knees=[],elbows=[];
 for(const side of [-1,1]){
  const leg=new THREE.Group();leg.position.set(side*.135,.56,0);body.add(leg);
  cylinder(leg,.105,.09,.23,dark,0,-.115,0);
  const knee=new THREE.Group();knee.position.y=-.23;leg.add(knee);
  cylinder(knee,.09,.077,.20,dark,0,-.10,0);box(knee,.22,.12,.32,0xe9d9b3,0,-.20,.055);legs.push(leg);knees.push(knee);
  const arm=new THREE.Group();arm.position.set(side*.30,1.07,0);body.add(arm);
  cylinder(arm,.105,.09,.24,color,0,-.12,0);
  const elbow=new THREE.Group();elbow.position.y=-.24;arm.add(elbow);
  cylinder(elbow,.075,.07,.18,skin,0,-.09,0);sphere(elbow,.077,skin,0,-.19,0);arms.push(arm);elbows.push(elbow);
 }
 const halo=add(root,new THREE.TorusGeometry(.46,.035,6,24),color,0,.025,0);halo.rotation.x=-Math.PI/2;
 scene.add(root);return {root,body,legs,arms,knees,elbows,halo,style};
}

/** Shared, deterministic skeletal posing for idle, walk and victory. */
export function poseCharacter(actor,mode,elapsed=0,reduced=false){
 const {body,legs,arms,knees,elbows,halo}=actor;
 const t=Number.isFinite(elapsed)?Math.max(0,elapsed):0;
 const moving=mode==='walk'&&!reduced,winning=mode==='victory'&&!reduced;
 const phase=t*.012;
 body.position.y=moving?Math.abs(Math.sin(phase))*.038:winning?Math.abs(Math.sin(t*.006))*.10:reduced?0:Math.sin(t*.002)*.009;
 body.rotation.z=moving?Math.sin(phase)*.035:0;
 for(let i=0;i<2;i++){
  const side=i?1:-1,cycle=Math.sin(phase+(i?Math.PI:0));
  legs[i].rotation.x=moving?cycle*.54:0;
  knees[i].rotation.x=moving?Math.max(0,-cycle)*.65:0;
  arms[i].rotation.x=moving?-cycle*.42:winning?-1.5+Math.sin(t*.008+i)*.22:0;
  arms[i].rotation.z=winning?side*.5:0;
  elbows[i].rotation.x=moving?-.18-Math.max(0,cycle)*.22:winning?-.65:0;
 }
 halo.scale.setScalar(winning?1+Math.sin(t*.006)*.08:1);
}
