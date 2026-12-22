import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AudioManager} from '../dist/core/AudioManager.js';
const buffer=()=>({duration:1});
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
class Param {
  value=1; calls=[];
  setValueAtTime(v,t){this.value=v;this.calls.push(['set',v,t])}
  linearRampToValueAtTime(v,t){this.calls.push(['ramp',v,t])}
  cancelScheduledValues(t){this.calls.push(['cancel',t])}
}
class Node {
  links=[]; disconnected=false;
  connect(node){this.links.push(node);return node}
  disconnect(){this.disconnected=true;this.links=[]}
}
class Gain extends Node {gain=new Param()}
class Source extends Node {
  playbackRate=new Param(); onended=null; loop=false; started=false; stopped=false;
  start(t=0){if(this.failStart)throw Error('start');this.started=true;this.startTime=t}
  stop(t=0){this.stopped=true;this.stopTime=t}
  end(){this.onended?.()}
}
class Context {
  state='suspended'; currentTime=0; sampleRate=48000; destination=new Node();
  gains=[];sources=[];resumes=0;suspends=0;closes=0;
  createGain(){const g=new Gain();this.gains.push(g);return g}
  createBufferSource(){const s=new Source();this.sources.push(s);return s}
  async resume(){this.resumes++;this.state='running'}
  async suspend(){this.suspends++;this.state='suspended'}
  async close(){this.closes++;this.state='closed'}
  async decodeAudioData(){return buffer()}
}
function fixture(t, opts={}, Base=Context) {
  let ctx;
  class Local extends Base {constructor(){super();ctx=this}}
  const audio=new AudioManager({...opts,environment:{AudioContextClass:Local}});
  t.after(()=>audio.dispose());return {audio,ctx:()=>ctx};
}
test('lazy context creation, explicit unsupported environment and default volumes',async t=>{
  const {audio,ctx}=fixture(t);
  assert.equal(ctx(),undefined);assert.equal(audio.isSupported(),true);assert.equal(audio.isUnlocked(),false);
  assert.equal(audio.getMasterVolume(),.7);assert.equal(audio.getMusicVolume(),.6);assert.equal(audio.getSfxVolume(),.8);
  const unsupported=new AudioManager({environment:{AudioContextClass:null}});
  assert.equal(unsupported.isSupported(),false);assert.equal(await unsupported.unlock(),false);unsupported.dispose();
});
test('pre-unlock volume, clamping, mute and independent buses',async t=>{
  const {audio,ctx}=fixture(t,{masterVolume:2,musicVolume:-1,sfxVolume:.4,muted:true});
  assert.equal(audio.getMasterVolume(),1);assert.equal(audio.getMusicVolume(),0);
  audio.setMasterVolume(.3);audio.setMusicVolume(.2);audio.setSfxVolume(.9);
  assert.equal(await audio.unlock(),true);assert.deepEqual(ctx().gains.map(g=>g.gain.value),[0,.2,.9]);
  audio.setMuted(false);assert.equal(ctx().gains[0].gain.value,.3);
  audio.setMasterVolume(NaN);assert.equal(ctx().gains[0].gain.value,0);
});
test('concurrent unlock shares one resume and later unlock is idempotent',async t=>{
  const {audio,ctx}=fixture(t);
  assert.deepEqual(await Promise.all([audio.unlock(),audio.unlock(),audio.unlock()]),[true,true,true]);
  assert.equal(await audio.unlock(),true);assert.equal(ctx().resumes,1);
});
test('constructor and partial graph failures fail quietly and close context',async t=>{
  const broken=new AudioManager({environment:{AudioContextClass:class{constructor(){throw Error('broken')}}}});
  assert.equal(await broken.unlock(),false);
  class Partial extends Context {createGain(){if(this.gains.length)throw Error('gain');return super.createGain()}}
  const {audio,ctx}=fixture(t,{},Partial);
  assert.equal(await audio.unlock(),false);assert.equal(ctx().closes,1);assert.equal(ctx().gains[0].disconnected,true);
});
test('resume rejection and synchronous throw permit gesture retry',async t=>{
  class Retry extends Context {resume(){if(this.resumes++===0)throw Error('sync failure');this.state='running';return Promise.resolve()}}
  const {audio}=fixture(t,{},Retry);
  assert.equal(await audio.unlock(),false);assert.equal(await audio.unlock(),true);
});
test('resume success without running state is not an unlock',async t=>{
  class Blocked extends Context {async resume(){this.resumes++}}
  const {audio}=fixture(t,{},Blocked);assert.equal(await audio.unlock(),false);assert.equal(audio.isUnlocked(),false);
});
test('dispose during pending unlock cannot resurrect audio',async t=>{
  const wait=deferred();
  class Delayed extends Context {async resume(){await wait.promise;this.state='running'}}
  const {audio,ctx}=fixture(t,{},Delayed);
  const pending=audio.unlock();audio.dispose();wait.resolve();
  assert.equal(await pending,false);assert.equal(audio.isUnlocked(),false);assert.equal(ctx().closes,1);
  assert.equal(await audio.unlock(),false);
});
test('pause during pending unlock gates output and suspends when it settles',async t=>{
  const wait=deferred();
  class Delayed extends Context {async resume(){await wait.promise;this.state='running'}}
  const {audio,ctx}=fixture(t,{},Delayed);
  const p=audio.unlock();audio.pauseAll();wait.resolve();assert.equal(await p,false);
  assert.equal(ctx().state,'suspended');assert.equal(ctx().gains[0].gain.value,0);
  audio.resumeAll();await flush();assert.equal(ctx().state,'running');assert.equal(ctx().gains[0].gain.value,.7);
});
test('pause/resume while suspension pending reconciles most recent intent',async t=>{
  const wait=deferred();
  class Delayed extends Context {async suspend(){this.suspends++;await wait.promise;this.state='suspended'}}
  const {audio,ctx}=fixture(t,{},Delayed);await audio.unlock();
  audio.pauseAll();audio.resumeAll();wait.resolve();await flush();
  assert.equal(ctx().state,'running');assert.equal(ctx().suspends,1);assert.equal(ctx().resumes,2);
});
test('suspension failure remains muted and resume restores volume',async t=>{
  class Fail extends Context {suspend(){throw Error('blocked')}}
  const {audio,ctx}=fixture(t,{},Fail);await audio.unlock();
  audio.pauseAll();await flush();assert.equal(ctx().gains[0].gain.value,0);
  audio.resumeAll();await flush();assert.equal(ctx().gains[0].gain.value,.7);
});
test('buffers can register before unlock; decode requires unlock and copies input',async t=>{
  const {audio,ctx}=fixture(t);audio.registerBuffer('x',buffer());
  assert.equal(audio.hasBuffer('x'),true);assert.equal(await audio.decodeAudioData('y',new ArrayBuffer(4)),null);
  await audio.unlock();const data=new ArrayBuffer(4);ctx().decodeAudioData=async input=>{assert.notEqual(input,data);return buffer()};
  assert.ok(await audio.decodeAudioData('y',data));audio.unregisterBuffer('x');assert.equal(audio.hasBuffer('x'),false);
});
test('decode rejection and stale completion cannot overwrite new registrations',async t=>{
  const {audio,ctx}=fixture(t);await audio.unlock();
  ctx().decodeAudioData=async()=>{throw Error('decode')};assert.equal(await audio.decodeAudioData('x',new ArrayBuffer(2)),null);
  const d=deferred();ctx().decodeAudioData=()=>d.promise;
  const old=audio.decodeAudioData('x',new ArrayBuffer(2));audio.unregisterBuffer('x');d.resolve(buffer());
  assert.equal(await old,null);assert.equal(audio.hasBuffer('x'),false);
});
test('decode after disposal cannot register a buffer',async t=>{
  const {audio,ctx}=fixture(t);await audio.unlock();const d=deferred();ctx().decodeAudioData=()=>d.promise;
  const pending=audio.decodeAudioData('x',new ArrayBuffer(2));audio.dispose();d.resolve(buffer());
  assert.equal(await pending,null);assert.equal(audio.hasBuffer('x'),false);
});
test('music starts only unlocked, with explicit loop and ramp',async t=>{
  const {audio,ctx}=fixture(t);audio.registerBuffer('music',buffer());
  assert.equal(await audio.playMusic('music'),false);await audio.unlock();
  assert.equal(await audio.playMusic('missing'),false);assert.equal(await audio.playMusic('music',{loop:true,fadeInMs:200,volume:.8}),true);
  const s=ctx().sources[0];assert.equal(s.loop,true);assert.deepEqual(s.links[0].gain.calls,[['set',0,0],['ramp',.8,.2]]);
  assert.equal(audio.getCurrentMusic(),'music');s.end();assert.equal(audio.isMusicPlaying(),false);assert.equal(s.disconnected,true);
});
test('crossfade uses actual in-progress ramp level; late end preserves new track',async t=>{
  const {audio,ctx}=fixture(t);await audio.unlock();audio.registerBuffer('a',buffer());audio.registerBuffer('b',buffer());
  await audio.playMusic('a',{fadeInMs:1000});const a=ctx().sources[0],g=a.links[0];ctx().currentTime=.25;
  assert.equal(await audio.crossfadeMusic('b',{fadeInMs:400,fadeOutMs:400}),true);
  assert.deepEqual(g.gain.calls.slice(-3),[['cancel',.25],['set',.25,.25],['ramp',0,.65]]);
  a.end();assert.equal(audio.getCurrentMusic(),'b');assert.equal(g.disconnected,true);
});
test('failed replacement preserves old music and disconnects failed voice',async t=>{
  const {audio,ctx}=fixture(t);await audio.unlock();audio.registerBuffer('a',buffer());audio.registerBuffer('b',buffer());
  await audio.playMusic('a',{fadeInMs:0});assert.equal(await audio.crossfadeMusic('missing'),false);
  const original=ctx().createBufferSource.bind(ctx());ctx().createBufferSource=()=>{const s=original();s.failStart=true;return s};
  assert.equal(await audio.crossfadeMusic('b'),false);assert.equal(audio.getCurrentMusic(),'a');assert.equal(ctx().sources[0].stopped,false);
  assert.equal(ctx().sources[1].disconnected,true);assert.equal(ctx().gains.at(-1).disconnected,true);
});
test('rapid crossfades bound live music voices and hard stop cleans all',async t=>{
  const {audio,ctx}=fixture(t);await audio.unlock();audio.registerBuffer('a',buffer());
  for(let i=0;i<40;i++)await audio.crossfadeMusic('a');
  assert.ok(audio.getStats().liveSourceCount<=2);await audio.stopMusic({fadeOutMs:0});
  assert.equal(audio.getStats().liveSourceCount,0);assert.ok(ctx().sources.every(s=>s.disconnected));
});
test('SFX limits normalize invalid options and oldest voices are released immediately',async t=>{
  const {audio,ctx}=fixture(t,{maxSfxInstances:3});audio.registerBuffer('x',buffer());
  assert.equal(audio.playSfx('x'),false);await audio.unlock();
  for(let i=0;i<25;i++)assert.equal(audio.playSfx('x',{volume:.4,playbackRate:1.5,when:2}),true);
  assert.equal(audio.getActiveSfxCount(),3);assert.equal(audio.getStats().liveSourceCount,3);
  assert.equal(ctx().sources[0].disconnected,true);assert.equal(ctx().sources.at(-1).playbackRate.value,1.5);
  assert.equal(ctx().sources.at(-1).startTime,2);assert.equal(ctx().sources.at(-1).links[0].gain.value,.4);
  audio.stopAllSfx();assert.equal(audio.getStats().liveSourceCount,0);
});
test('failed SFX is not counted and does not evict healthy sounds',async t=>{
  const {audio,ctx}=fixture(t,{maxSfxInstances:1});await audio.unlock();audio.registerBuffer('x',buffer());audio.playSfx('x');
  const orig=ctx().createBufferSource.bind(ctx());ctx().createBufferSource=()=>{const s=orig();s.failStart=true;return s};
  assert.equal(audio.playSfx('x'),false);assert.equal(audio.getActiveSfxCount(),1);assert.equal(ctx().sources[0].stopped,false);
  ctx().sources[0].end();assert.equal(audio.getActiveSfxCount(),0);
});
test('pause prevents new playback and preserves already playing voice',async t=>{
  const {audio,ctx}=fixture(t);await audio.unlock();audio.registerBuffer('x',buffer());await audio.playMusic('x');
  audio.pauseAll();audio.pauseAll();await flush();assert.equal(ctx().suspends,1);
  assert.equal(audio.playSfx('x'),false);assert.equal(await audio.playMusic('x'),false);
  audio.resumeAll();await flush();assert.equal(audio.getCurrentMusic(),'x');assert.equal(ctx().sources[0].stopped,false);
});
test('dispose is idempotent and releases all sources, gains and buffers despite close rejection',async t=>{
  class Fail extends Context {close(){this.closes++;throw Error('close')}}
  const {audio,ctx}=fixture(t,{},Fail);await audio.unlock();audio.registerBuffer('x',buffer());await audio.playMusic('x');audio.playSfx('x');
  audio.dispose();audio.dispose();assert.equal(ctx().closes,1);assert.ok(ctx().gains.every(g=>g.disconnected));
  assert.ok(ctx().sources.every(s=>s.disconnected));assert.equal(audio.getStats().bufferCount,0);
  assert.equal(audio.getStats().liveSourceCount,0);assert.ok(Object.isFrozen(audio.getStats()));
});
test('two managers have independent audio graphs',async t=>{
  const a=fixture(t),b=fixture(t);await a.audio.unlock();await b.audio.unlock();
  assert.notEqual(a.ctx(),b.ctx());a.audio.registerBuffer('x',buffer());a.audio.playSfx('x');
  a.audio.setMuted(true);a.audio.dispose();assert.equal(b.audio.isUnlocked(),true);assert.equal(b.ctx().gains[0].gain.value,.7);
});
test('pause before first gesture blocks unlock until resumed',async t=>{
  const {audio,ctx}=fixture(t);audio.pauseAll();assert.equal(await audio.unlock(),false);assert.equal(ctx(),undefined);
  audio.resumeAll();assert.equal(ctx(),undefined);assert.equal(await audio.unlock(),true);
});
