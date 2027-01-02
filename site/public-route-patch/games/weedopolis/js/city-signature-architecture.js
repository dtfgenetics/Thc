// Original miniature architecture; visual fiction, not strain-origin claims.
// Detail geometry stays within a single 3.2-unit board plot.
export const signatureStyles=Object.freeze({
 'Acapulco Gold':'hacienda','Maui Wowie':'island-deck','Northern Lights':'aurora-dome','Jack Herer':'archive','Durban Poison':'sunset-spire','White Widow':'web-conservatory','Blueberry':'berry-stalls','Granddaddy Purple':'royal-palace','Green Crack':'arcade','Pineapple Express':'rail-platform','Blue Dream':'cloud-garden','GSC':'cookie-club','Cookies & Cream':'cream-lounge','Gelato':'chill-bar','Wedding Cake':'tiered-pavilion','Runtz':'candy-market','Zkittlez':'spectrum-tower','Chemdawg':'research-lab','Sour Diesel':'garage','GG4':'resin-workshop','OG Kush':'mountain-lodge','Permanent Marker':'art-studio',
 'Start Session':'gateway','Trim Jail / Just Visiting':'security-court','Smoke Break':'park','Compliance Check':'inspection-gate','Indica':'indica-platform','Sativa':'sativa-platform','Hybrid':'hybrid-platform','Autoflower':'auto-platform','Grow Lights':'light-array','Water Works':'water-tanks','High Chance':'chance-club','Community Stash':'community-vault','420 Tax':'tax-office','Lab Testing Fee':'testing-station'
});
export function buildSignatureArchitecture(T,root,name,color,accent){
 const style=signatureStyles[name];if(!style)return null;
 const group=new T.Group();group.name='architecture:'+style;group.userData.signatureStyle=style;root.add(group);
 const mats=new Map(),geos=new Map();
 function add(type,dims,c,x,y,z){
  const key=type+':'+dims.join(',');if(!geos.has(key)){const C={box:T.BoxGeometry,cylinder:T.CylinderGeometry,cone:T.ConeGeometry,sphere:T.SphereGeometry,ring:T.TorusGeometry}[type];geos.set(key,new C(...dims));}
  if(!mats.has(c))mats.set(c,new T.MeshStandardMaterial({color:c,roughness:.7}));
  const m=new T.Mesh(geos.get(key),mats.get(c));m.position.set(x,y,z);group.add(m);return m;
 }
 const b=(w,h,d,c,x,y,z)=>add('box',[w,h,d],c,x,y,z);
 const cy=(r,h,c,x,y,z)=>add('cylinder',[r,r,h,10],c,x,y,z);
 const co=(r,h,c,x,y,z)=>add('cone',[r,h,8],c,x,y,z);
 const sp=(r,c,x,y,z)=>add('sphere',[r,10,6],c,x,y,z);
 const ring=(r,c,x,y,z)=>add('ring',[r,.025,5,16],c,x,y,z);
 const dark=0x253d36,glass=0xa5dfde,wood=0x98714d,cream=0xf6dfb1;
 const steps=(c=cream)=>{for(let i=0;i<3;i++)b(1.15-i*.18,.07,.13,c,0,.35+i*.07,.86-i*.11);};
 const planter=(x,z,c=0x5b9d59)=>{cy(.13,.18,wood,x,.38,z);sp(.16,c,x,.56,z);};
 const canopy=(w,c,z=.86)=>{b(w,.07,.36,c,0,1.04,z);for(const x of [-w*.43,w*.43])b(.055,.7,.055,dark,x,.68,z+.12);};
 const stripe=(c,y,z=.59)=>b(1.16,.06,.045,c,0,y,z);
 const platform=(c)=>{b(1.8,.07,.42,c,0,.35,.88);for(const x of [-.68,.68])b(.055,.76,.055,dark,x,.75,.98);b(1.65,.08,.43,accent,0,1.16,.95);};
 switch(style){
 case 'hacienda':steps();for(const x of [-.7,.7]){cy(.11,.76,cream,x,.75,.8);co(.18,.24,accent,x,1.26,.8);}b(.4,.57,.07,wood,0,.62,.6);planter(-.87,.35);planter(.87,.35);break;
 case 'island-deck':b(1.8,.09,1.65,wood,0,.34,0);for(let i=0;i<5;i++)b(.025,.015,1.55,cream,-.72+i*.36,.39,0);for(const x of [-.87,.87]){cy(.07,.7,wood,x,.72,.66);for(let i=0;i<4;i++)co(.15,.42,0x55a66c,x,.99,.66).rotation.z=(i-1.5)*.8;}break;
 case 'aurora-dome':for(let i=0;i<3;i++){const r=ring(.48+i*.13,[0x73dfc9,0x759be8,0xc08be9][i],0,1.48,0);r.rotation.set(.35+i*.25,0,.25);}steps(accent);break;
 case 'archive':steps();for(let i=0;i<5;i++)b(.12,.46,.08,[accent,cream,0x9f6250][i%3],-.54+i*.27,.74,.65);b(1.6,.09,.38,accent,0,1.1,.76);break;
 case 'sunset-spire':for(let i=0;i<4;i++)stripe([0xd4864c,0xe7ad60,0xefc581,cream][i],.6+i*.28,.54);cy(.06,.35,dark,0,1.99,0);sp(.14,accent,0,2.2,0);break;
 case 'web-conservatory':for(let i=0;i<5;i++){const r=ring(.11+i*.105,accent,0,.88,.6);r.scale.y=.8;}for(let i=0;i<6;i++)b(.02,.99,.02,cream,0,.88,.62).rotation.z=i*Math.PI/6;break;
 case 'berry-stalls':canopy(1.6,accent);for(const x of [-.53,0,.53]){b(.38,.28,.32,wood,x,.48,.85);for(let i=0;i<3;i++)sp(.075,color,x+(i-1)*.11,.67,.85);}break;
 case 'royal-palace':for(const x of [-.76,.76]){cy(.19,.99,color,x,.84,0);co(.26,.43,accent,x,1.53,0);}steps(accent);b(.42,.55,.08,accent,0,.66,.62);break;
 case 'arcade':canopy(1.55,dark);for(let i=0;i<4;i++){b(.22,.43,.22,dark,-.54+i*.36,.59,.8);b(.17,.17,.025,accent,-.54+i*.36,.69,.93);}break;
 case 'rail-platform':platform(wood);for(const z of [.94,1.14])b(1.8,.025,.035,dark,0,.39,z);for(let i=0;i<6;i++)b(.05,.025,.26,cream,-.75+i*.3,.38,1.04);break;
 case 'cloud-garden':for(const x of [-.68,.68]){planter(x,.72,accent);sp(.22,0xe8f6f5,x,1.48,0);}sp(.28,0xe8f6f5,0,1.57,0);break;
 case 'cookie-club':canopy(1.55,cream);for(const x of [-.58,.58]){cy(.19,.11,accent,x,.54,.9);cy(.045,.28,dark,x,.38,.9);}stripe(cream,.93);break;
 case 'cream-lounge':for(const x of [-.63,.63]){b(.38,.18,.28,accent,x,.47,.81);b(.38,.29,.09,cream,x,.65,.7);}b(.4,.06,.35,wood,0,.58,.84);stripe(cream,1.15);break;
 case 'chill-bar':canopy(1.65,accent);b(1.25,.28,.26,color,0,.53,.87);for(const x of [-.43,0,.43]){cy(.12,.06,cream,x,.54,1.1);cy(.035,.2,dark,x,.41,1.1);}break;
 case 'tiered-pavilion':for(let i=0;i<3;i++){cy(.52-i*.12,.12,i%2?cream:accent,0,1.46+i*.12,0);}steps(cream);for(const x of [-.78,.78])planter(x,.63,0xe8b6c5);break;
 case 'candy-market':canopy(1.6,accent);for(let i=0;i<5;i++){cy(.06,.43,cream,-.66+i*.33,.58,.91);sp(.12,[0xea769a,0x6ac6dd,0xf5d96c,0xa5cd79,0xc49fe9][i],-.66+i*.33,.82,.91);}break;
 case 'spectrum-tower':for(let i=0;i<6;i++)stripe([0xf17994,0xf6bd59,0xf6dc75,0x7cc99d,0x72b8dd,0xbc90e5][i],.45+i*.24,.53);break;
 case 'research-lab':for(const x of [-.79,.79]){cy(.17,.55,glass,x,.62,0);cy(.19,.08,dark,x,.92,0);}b(.9,.07,.12,accent,0,1.22,.59);break;
 case 'garage':b(1.18,.65,.055,dark,0,.7,.58);for(let i=0;i<5;i++)stripe(accent,.45+i*.11,.62);for(const x of [-.8,.8])cy(.12,.38,accent,x,.52,.72);break;
 case 'resin-workshop':for(const x of [-.7,.7]){cy(.19,.39,dark,x,.55,.67);sp(.18,accent,x,.82,.67);}b(.75,.09,.32,wood,0,.55,.83);break;
 case 'mountain-lodge':for(const x of [-.78,.78]){co(.21,.73,0x426a43,x,.7,-.4);co(.17,.47,0x63945a,x,.98,-.4);}b(1.3,.09,.4,wood,0,.37,.82);steps(wood);break;
 case 'art-studio':for(let i=0;i<4;i++)b(.23,.5,.055,[0xd17fb0,0x7eb5d8,0xe5c46e,0x8ebf94][i],-.42+i*.28,.79,.61).rotation.z=(i-1.5)*.1;b(.8,.08,.3,accent,0,.45,.81);break;
 case 'gateway':steps();for(const x of [-.78,.78])b(.18,.98,.18,accent,x,.83,.8);b(1.78,.16,.18,color,0,1.4,.8);break;
 case 'security-court':for(let i=0;i<7;i++)b(.045,.78,.045,dark,-.72+i*.24,.72,.91);b(1.55,.07,.07,accent,0,1.12,.91);break;
 case 'park':for(const x of [-.72,.72]){planter(x,.8);b(.44,.09,.23,wood,x,.48,-.72);}cy(.35,.06,glass,0,.39,.82);break;
 case 'inspection-gate':for(const x of [-.7,.7])b(.1,.8,.12,dark,x,.75,.89);b(1.5,.1,.14,accent,0,1.18,.89);b(.9,.08,.08,0xefdc73,.1,.66,.94);break;
 case 'indica-platform':case 'sativa-platform':case 'hybrid-platform':case 'auto-platform':platform(color);for(let i=0;i<3;i++)b(.34,.29,.23,[color,accent,dark][i],-.5+i*.5,.54,.85);break;
 case 'light-array':for(const x of [-.55,.55]){b(.08,.7,.08,dark,x,.7,.72);b(.48,.06,.36,accent,x,1.05,.72);}break;
 case 'water-tanks':for(const x of [-.62,.62]){cy(.22,.64,glass,x,.68,.68);sp(.22,accent,x,1,.68);}break;
 case 'chance-club':canopy(1.5,accent);for(const x of [-.5,.5]){b(.31,.31,.31,cream,x,.55,.82);sp(.045,dark,x,.55,1);}break;
 case 'community-vault':b(.64,.64,.08,dark,0,.72,.58);ring(.22,accent,0,.72,.64);b(.4,.045,.045,accent,0,.72,.66);break;
 case 'tax-office':steps();for(const x of [-.56,.56])cy(.075,.62,cream,x,.68,.72);stripe(accent,1.12);break;
 case 'testing-station':for(const x of [-.52,0,.52]){cy(.09,.37,glass,x,.55,.75);sp(.1,accent,x,.79,.75);}break;
 }
 return group;
}
