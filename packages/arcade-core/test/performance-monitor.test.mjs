import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PerformanceMonitor} from '../dist/core/PerformanceMonitor.js';
const feed=(m,n,ms,steps=0,dropped=0)=>{for(let i=0;i<n;i++)m.recordFrame({intervalMs:ms,simulationSteps:steps,droppedSimulationMs:dropped});};
test('empty and provisional warmup statistics are distinct',()=>{
  const m=new PerformanceMonitor({warmupFrames:5});
  const s=m.getSnapshot();assert.equal(s.fps,0);assert.equal(s.warmupComplete,false);
  feed(m,3,1000/60);assert.equal(m.getSnapshot().warmupComplete,false);assert.ok(Math.abs(m.getSnapshot().fps-60)<1e-8);
  feed(m,2,1000/60);assert.equal(m.getSnapshot().warmupComplete,true);
});
test('distribution, variance, rolling capacity and simulation totals',()=>{
  const m=new PerformanceMonitor({windowSize:30,warmupFrames:1});
  feed(m,20,16,1,5);feed(m,20,50,2,0);
  const s=m.getSnapshot();assert.equal(s.sampleCount,30);assert.equal(s.medianFrameMs,50);assert.equal(s.p95FrameMs,50);assert.equal(s.p99FrameMs,50);
  assert.equal(s.longFrameCount,20);assert.equal(s.simulationStepsInWindow,50);
  assert.equal(s.droppedSimulationMsInWindow,50);assert.equal(s.droppedSimulationMsTotal,100);
  assert.ok(Math.abs(s.simulationHz-50000/1160)<1e-8);assert.equal(s.jitter,Math.sqrt(s.variance));assert.ok(s.variance>0);
});
test('invalid reports and configuration never poison measurements',()=>{
  const m=new PerformanceMonitor({windowSize:NaN,warmupFrames:Infinity,targetFps:NaN,hysteresisFrames:NaN});
  for(const v of [NaN,Infinity,-1,0])feed(m,1,v);
  assert.equal(m.getSnapshot().sampleCount,0);
  feed(m,150,16,NaN,Infinity);const s=m.getSnapshot();
  assert.equal(s.sampleCount,120);assert.equal(s.simulationHz,0);assert.equal(s.droppedSimulationMsTotal,0);assert.ok(Number.isFinite(s.fps));
});
test('30 FPS cap scales thresholds once and uncapped uses absolute thresholds',()=>{
  const make=targetFps=>new PerformanceMonitor({targetFps,warmupFrames:3,hysteresisFrames:2,degradeCooldownMs:0});
  const m=make(30);feed(m,60,1000/30);assert.equal(m.getEffectiveQuality(),'high');
  feed(m,150,1000/15);assert.equal(m.getEffectiveQuality(),'low');
  const u=make(0);feed(u,60,1000/30);assert.equal(u.getEffectiveQuality(),'low');
});
test('isolated stall does not trigger adaptation',()=>{
  const m=new PerformanceMonitor({warmupFrames:5,hysteresisFrames:4,degradeCooldownMs:0});
  feed(m,10,16);feed(m,1,500);feed(m,10,16);assert.equal(m.getEffectiveQuality(),'high');
});
test('sustained overload degrades even on healthy render cadence',()=>{
  const m=new PerformanceMonitor({warmupFrames:3,hysteresisFrames:2,degradeCooldownMs:0});
  feed(m,10,16,1,8);assert.equal(m.getEffectiveQuality(),'low');
});
test('downgrade and recovery cooldowns prevent rapid reversal',()=>{
  let now=0;const changes=[];
  const m=new PerformanceMonitor({windowSize:30,warmupFrames:2,hysteresisFrames:2,degradeCooldownMs:4000,recoverCooldownMs:8000,now:()=>now,onQualityChange:q=>changes.push(q)});
  feed(m,30,50);assert.equal(m.getEffectiveQuality(),'medium');
  now=3999;feed(m,30,50);assert.equal(m.getEffectiveQuality(),'medium');
  now=4000;feed(m,30,50);assert.equal(m.getEffectiveQuality(),'low');
  now=11999;feed(m,40,16);assert.equal(m.getEffectiveQuality(),'low');
  now=12000;feed(m,1,16);assert.equal(m.getEffectiveQuality(),'medium');
  now=20000;feed(m,3,16);assert.equal(m.getEffectiveQuality(),'high');
  assert.deepEqual(changes,['medium','low','medium','high']);
});
test('manual mode invalidates snapshot even if tier unchanged; reset preserves mode and tier',()=>{
  const m=new PerformanceMonitor({initialQuality:'medium',warmupFrames:1,hysteresisFrames:1,degradeCooldownMs:0,onQualityChange(){throw Error('observer')}});
  const old=m.getSnapshot();assert.ok(Object.isFrozen(old));m.setMode('medium');
  assert.notEqual(m.getSnapshot(),old);assert.equal(m.getSnapshot().mode,'medium');
  feed(m,30,50);assert.equal(m.getEffectiveQuality(),'medium');m.reset();
  assert.equal(m.getSnapshot().sampleCount,0);assert.equal(m.getEffectiveQuality(),'medium');
  m.setMode('auto');feed(m,5,50);assert.equal(m.getEffectiveQuality(),'low');
});

test('pause and resume exclude suspended samples and restart adaptation cooldown',()=>{
  let now=0;
  const m=new PerformanceMonitor({warmupFrames:1,hysteresisFrames:1,degradeCooldownMs:1000,now:()=>now});
  feed(m,1,16);m.pause();m.pause();now=5000;feed(m,30,100);
  assert.equal(m.getSnapshot().sampleCount,1);
  m.resume();m.resume();feed(m,30,100);
  assert.equal(m.getEffectiveQuality(),'high');
  now=6000;feed(m,1,100);assert.equal(m.getEffectiveQuality(),'medium');
});
test('dispose is terminal and idempotent',()=>{
  const m=new PerformanceMonitor();feed(m,10,16);m.dispose();m.dispose();
  m.resume();m.setMode('low');feed(m,10,50);
  assert.equal(m.getSnapshot().sampleCount,0);assert.equal(m.getMode(),'auto');
  assert.equal(m.getEffectiveQuality(),'high');
});
test('rolling sample reuse preserves previously published snapshots',()=>{
  const m=new PerformanceMonitor({windowSize:30});feed(m,30,16,1,2);
  const old=m.getSnapshot();feed(m,30,32,2,0);
  assert.equal(old.avgFrameMs,16);assert.equal(old.droppedSimulationMsInWindow,60);
  const next=m.getSnapshot();assert.equal(next.avgFrameMs,32);
  assert.equal(next.simulationStepsInWindow,60);assert.equal(next.droppedSimulationMsInWindow,0);
});

test('missed render estimates respect configured cadence and remain separate from simulation drops',()=>{
  const m=new PerformanceMonitor({targetFps:60,windowSize:30});
  feed(m,29,1000/60);feed(m,1,50,0,7);
  assert.equal(m.getSnapshot().estimatedMissedRenderOpportunities,2);
  assert.equal(m.getSnapshot().droppedSimulationMsTotal,7);
  feed(m,30,1000/60);
  assert.equal(m.getSnapshot().estimatedMissedRenderOpportunities,0);
  assert.equal(m.getSnapshot().droppedSimulationMsTotal,7);
  const capped=new PerformanceMonitor({targetFps:30});
  feed(capped,10,1000/30);assert.equal(capped.getSnapshot().estimatedMissedRenderOpportunities,0);
  const uncapped=new PerformanceMonitor({targetFps:0});
  feed(uncapped,1,100);assert.equal(uncapped.getSnapshot().estimatedMissedRenderOpportunities,null);
});
