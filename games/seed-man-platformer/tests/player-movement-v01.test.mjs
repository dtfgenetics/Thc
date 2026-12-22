import test from 'node:test';
import assert from 'node:assert/strict';
import {createMovementRenderer} from '../runtime/player-movement-v01.mjs';
const manifest={engine_contract:{atlas_size:[1600,640]},frames:Array.from({length:10},(_,index)=>({index,cell_rect:[index%5*320,Math.floor(index/5)*320,320,320],anchor_normalized:[.5,1]})),clips:Object.fromEntries(Object.entries({idle:[0,1],run:[2,3,4,5],jump_rise:[7],jump_fall:[8],celebrate:[9]}).map(([k,frames])=>[k,{frames,fps:10,loop:frames.length>1}]))};
const image={naturalWidth:1600,naturalHeight:640};
test('movement renders and attack delegates',()=>{const render=createMovementRenderer(manifest,image);let draws=0,fallbacks=0;const ctx={save(){},restore(){},translate(){},scale(){},drawImage(){draws++;}};const p={x:0,y:0,width:34,height:46,vx:20,vy:0,grounded:true};assert.equal(render(ctx,p,{dtMs:16}),true);assert.equal(draws,1);assert.equal(render(ctx,{...p,state:'attack'},{dtMs:16,fallback:()=>fallbacks++}),false);assert.equal(fallbacks,1);});
test('wrong atlas dimensions rejected',()=>assert.throws(()=>createMovementRenderer(manifest,{naturalWidth:1,naturalHeight:1})));
