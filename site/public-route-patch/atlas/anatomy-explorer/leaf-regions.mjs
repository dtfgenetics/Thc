import {createAnnotationRegion} from './annotation-region.mjs';
const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const norm=r=>r.map(([x,y])=>[x/440,y/210]);
const stoma=Array.from({length:24},(_,i)=>[226+14*Math.cos(i*Math.PI/12),185+7*Math.sin(i*Math.PI/12)]);
const definitions=[
 ['cuticle','Cuticle','A protective surface layer that limits uncontrolled water loss.',[rect(20,20,400,10)]],
 ['upper-epidermis','Upper epidermis','The outer cell layer protects the leaf and transmits light to tissues below.',[rect(20,30,400,24)]],
 ['palisade','Palisade mesophyll','A tissue rich in chloroplasts that participates in photosynthesis.',[rect(20,55,400,60)]],
 ['spongy','Spongy mesophyll','Intercellular air spaces facilitate gas diffusion within the leaf.',[rect(20,116,400,57)]],
 ['lower-epidermis','Lower epidermis','A protective lower surface containing stomatal complexes.',[rect(20,174,400,23),stoma]],
 ['stoma','Stoma','A pore regulated by guard cells, involved in gas exchange and water-vapor loss.',[stoma]]
];
export const leafRegions=Object.freeze(definitions.map(([id,label,description,rings])=>{const normalized=Object.freeze(rings.map(r=>Object.freeze(norm(r).map(p=>Object.freeze(p)))));return Object.freeze({id,label,description,rings:normalized,region:createAnnotationRegion(normalized)});}));
export function pickLeafRegion(x,y){return leafRegions.findLast(r=>r.region.contains(x,y))||null;}
