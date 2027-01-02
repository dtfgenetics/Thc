// Original 3D development models, driven only by authoritative upgrade counts.
export function createDevelopment(THREE,root){
 const group=new THREE.Group();root.add(group);
 const add=(parent,geometry,color,x,y,z)=>{const m=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.7}));m.position.set(x,y,z);parent.add(m);return m;};
 const pieces=[];
 for(let i=0;i<4;i++){
  const tent=new THREE.Group();tent.position.set(-.99+i*.66,.22,-1.05);group.add(tent);
  add(tent,new THREE.BoxGeometry(.47,.47,.48),0x53855e,0,.24,0);
  const roof=add(tent,new THREE.ConeGeometry(.35,.26,4),0xc3d8b1,0,.60,0);roof.rotation.y=Math.PI/4;
  add(tent,new THREE.BoxGeometry(.19,.29,.015),0x254c40,0,.22,.248);pieces.push(tent);
 }
 const shop=new THREE.Group();shop.position.set(0,.22,-.95);group.add(shop);
 add(shop,new THREE.BoxGeometry(2.12,.87,.77),0xc2a563,0,.44,0);
 add(shop,new THREE.BoxGeometry(2.24,.13,.9),0x315a42,0,.93,0);
 for(const x of [-.7,.7])add(shop,new THREE.BoxGeometry(.46,.48,.02),0xb5dfd7,x,.51,.39);
 add(shop,new THREE.BoxGeometry(.34,.64,.025),0x315a42,0,.32,.4);
 add(shop,new THREE.BoxGeometry(1.44,.18,.04),0xf4d78b,0,.79,.42);pieces.push(shop);
 let level=null,started=0;
 function visible(i,n){return n===5?i===4:i<n;}
 function sync(n,now,reduce){
  n=Math.max(0,Math.min(5,Number(n)||0));
  if(n===level)return;
  const before=level;level=n;started=now;
  pieces.forEach((p,i)=>{p.visible=visible(i,n);p.userData.building=p.visible&&before!==null&&n>before&&!visible(i,before)&&!reduce;p.scale.set(1,p.userData.building?.03:1,1);});
 }
 function update(now,reduce){for(const p of pieces){if(!p.userData.building)continue;const t=reduce?1:Math.min(1,(now-started)/600);p.scale.y=.03+.97*(1-Math.pow(1-t,3));if(t===1)p.userData.building=false;}}
 return {group,sync,update};
}
