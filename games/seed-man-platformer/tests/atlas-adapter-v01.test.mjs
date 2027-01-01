import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptAtlas,drawAtlasFrame} from '../runtime/atlas-adapter-v01.mjs';
import {createAnimationController} from '../runtime/animation-controller-v01.mjs';
const manifest={engine_contract:{atlas_size:[1600,640]},frames:Array.from({length:10},(_,index)=>({index,cell_rect:[index%5*320,Math.floor(index/5)*320,320,320],anchor_normalized:[.5,1]})),clips:{idle:{frames:[0,1],fps:3,loop:true},run:{frames:[2,3,4,5],fps:10,loop:true}}};
test('movement layout and timing',()=>{const a=adaptAtlas(manifest);const c=createAnimationController(a.clips,'run');assert.deepEqual(c.advance(300).frame.rect,[0,320,320,320]);});
test('reject missing and out of bounds frames',()=>{const m=structuredClone(manifest);m.frames[0].cell_rect[0]=1600;assert.throws(()=>adaptAtlas(m));const n=structuredClone(manifest);n.clips.run.frames=[99];assert.throws(()=>adaptAtlas(n));});
test('bottom anchor drawing',()=>{let args;const ctx={save(){},restore(){},translate(){},scale(){},drawImage(...a){args=a;}};const image={naturalWidth:1600,naturalHeight:640};drawAtlasFrame(ctx,image,adaptAtlas(manifest).clips.idle.frames[0],{x:0,y:0,height:100});assert.deepEqual(args,[image,0,0,320,320,-50,-100,100,100]);});
