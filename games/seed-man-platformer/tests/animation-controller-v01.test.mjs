import test from 'node:test';
import assert from 'node:assert/strict';
import {createAnimationController} from '../runtime/animation-controller-v01.mjs';
const clips={idle:{loop:true,frames:[{durationMs:100},{durationMs:100}]},attack:{loop:false,frames:[{durationMs:50},{durationMs:50,event:'projectile-release'},{durationMs:50}]}};
test('loop and remainder',()=>{const a=createAnimationController(clips,'idle');assert.equal(a.advance(250).index,0);assert.equal(a.snapshot().elapsed,50);});
test('attack emits release once and holds last frame',()=>{const events=[];const a=createAnimationController(clips,'attack',e=>events.push(e));a.advance(49);assert.deepEqual(events,[]);a.advance(1);assert.deepEqual(events,['projectile-release']);a.advance(200);a.advance(100);assert.equal(a.snapshot().finished,true);assert.equal(a.snapshot().index,2);assert.equal(events.length,1);});
test('same state does not restart unless requested',()=>{const a=createAnimationController(clips,'idle');a.advance(120);a.play('idle');assert.equal(a.snapshot().index,1);a.play('idle',true);assert.equal(a.snapshot().index,0);});
test('invalid input fails',()=>{assert.throws(()=>createAnimationController({bad:{frames:[{durationMs:0}]}},'bad'));const a=createAnimationController(clips,'idle');assert.throws(()=>a.advance(-1));assert.throws(()=>a.play('missing'));});
