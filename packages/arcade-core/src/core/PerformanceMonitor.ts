/** Passive, bounded statistics for actual rendered intervals and fixed updates. */
import type { Quality } from './types.js';
export type QualityMode = Quality;
export type EffectiveQuality = Exclude<QualityMode, 'auto'>;
export interface FrameReport {
  readonly intervalMs: number;
  readonly simulationSteps?: number;
  readonly droppedSimulationMs?: number;
}
export interface PerformanceMonitorOptions {
  readonly windowSize?: number; readonly warmupFrames?: number;
  readonly degradeFps?: number; readonly recoverFps?: number;
  readonly degradeCooldownMs?: number; readonly recoverCooldownMs?: number;
  readonly hysteresisFrames?: number; readonly longFrameThresholdMs?: number;
  /** Actual intentional render cap. Zero means uncapped (40/55 FPS thresholds). */
  readonly targetFps?: number;
  readonly initialQuality?: EffectiveQuality;
  readonly now?: () => number;
  readonly onQualityChange?: (quality: EffectiveQuality) => void;
}
export interface PerformanceSnapshot {
  readonly sampleCount: number; readonly warmupComplete: boolean;
  /** Provisional statistics are available during warmup; adaptation is not. */
  readonly fps: number; readonly avgFrameMs: number; readonly medianFrameMs: number;
  readonly p95FrameMs: number; readonly p99FrameMs: number; readonly variance: number;
  readonly jitter: number; readonly longFrameCount: number; readonly longFrameThresholdMs: number;
  readonly simulationStepsInWindow: number; readonly simulationHz: number;
  readonly droppedSimulationMsTotal: number; readonly droppedSimulationMsInWindow: number;
  /** Estimated missed target-cadence opportunities in the rolling window; null when uncapped. */
  readonly estimatedMissedRenderOpportunities: number | null;
  readonly targetFps: number; readonly mode: QualityMode; readonly effectiveQuality: EffectiveQuality;
  readonly lastDowngradeAt: number | null; readonly lastUpgradeAt: number | null;
}
const levels = ['low','medium','high'] as const;
const validTier = (v:unknown):v is EffectiveQuality => levels.some(q=>q===v);
function bounded(n:number|undefined,fallback:number,min:number,max:number){
  return typeof n==='number'&&Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback;
}
function percentile(sorted:number[],p:number){
  if(!sorted.length)return 0;
  const i=(sorted.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);
  return sorted[lo]+(sorted[hi]-sorted[lo])*(i-lo);
}
interface Sample {interval:number;steps:number;dropped:number}
export class PerformanceMonitor {
  private readonly samples: Sample[]=[];
  private cursor=0;
  private paused=false;
  private disposed=false;
  private intervalSum=0; private stepSum=0; private droppedSum=0; private totalDropped=0;
  private readonly capacity:number; private readonly warmup:number; private readonly target:number;
  private readonly degrade:number; private readonly recover:number; private readonly downWait:number; private readonly upWait:number;
  private readonly streakLimit:number;private readonly longMs:number;private readonly clock:()=>number;
  private readonly callback?: (quality:EffectiveQuality)=>void;
  private mode:QualityMode='auto';private effective:EffectiveQuality;
  private down=0;private up=0;private lastChange:number|null=null;
  private lastDown:number|null=null;private lastUp:number|null=null;
  private lastClock=0;
  private cached:PerformanceSnapshot|null=null;
  constructor(options:PerformanceMonitorOptions={}){
    this.capacity=Math.floor(bounded(options.windowSize,120,30,600));
    this.warmup=Math.floor(bounded(options.warmupFrames,Math.min(30,this.capacity),1,this.capacity));
    this.target=Math.floor(bounded(options.targetFps,60,0,240));
    const reference=this.target||60;
    this.degrade=bounded(options.degradeFps,reference*40/60,0.1,1000);
    // Inconsistent custom thresholds must not overlap.
    this.recover=Math.max(this.degrade+0.1,bounded(options.recoverFps,reference*55/60,0.1,1001));
    this.downWait=bounded(options.degradeCooldownMs,4000,0,3600000);
    this.upWait=bounded(options.recoverCooldownMs,8000,0,3600000);
    this.streakLimit=Math.floor(bounded(options.hysteresisFrames,8,1,600));
    this.longMs=bounded(options.longFrameThresholdMs,Math.max(33.34,2000/reference),1,60000);
    this.clock=options.now??(()=>performance.now()); this.callback=options.onQualityChange;
    this.effective=validTier(options.initialQuality)?options.initialQuality:'high';
  }
  recordFrame(report:FrameReport):void {
    if(this.paused||this.disposed)return;
    const interval=report.intervalMs;
    // Reject nonsensical intervals instead of treating them as measurements.
    if(!Number.isFinite(interval)||interval<0.001||interval>Number.MAX_SAFE_INTEGER)return;
    const steps=Math.floor(bounded(report.simulationSteps,0,0,Number.MAX_SAFE_INTEGER));
    const dropped=bounded(report.droppedSimulationMs,0,0,Number.MAX_SAFE_INTEGER);
    let sample:Sample;
    if(this.samples.length===this.capacity){
      const old=this.samples[this.cursor];
      this.intervalSum-=old.interval;this.stepSum-=old.steps;this.droppedSum-=old.dropped;
      sample=old;
      sample.interval=interval;sample.steps=steps;sample.dropped=dropped;
    }else {sample={interval,steps,dropped};this.samples.push(sample);}
    this.cursor=(this.cursor+1)%this.capacity;
    this.intervalSum+=interval;this.stepSum+=steps;this.droppedSum+=dropped;
    this.totalDropped=Math.min(Number.MAX_SAFE_INTEGER,this.totalDropped+dropped);
    this.cached=null;this.adapt(sample);
  }
  private timestamp():number {
    try{const t=this.clock();if(Number.isFinite(t))this.lastClock=Math.max(this.lastClock,t);}catch{/* hold monotonic previous time */}
    return this.lastClock;
  }
  private notify(){this.cached=null;try{this.callback?.(this.effective);}catch{/* external observers cannot break simulation */}}
  private adapt(sample:Sample){
    if(this.mode!=='auto'||this.samples.length<this.warmup)return;
    const fps=this.samples.length*1000/this.intervalSum, instant=1000/sample.interval;
    const overloaded=this.droppedSum/this.intervalSum>=0.05;
    // Require both a sustained rolling signal and a current bad frame; one
    // long stall cannot keep advancing the streak on otherwise healthy frames.
    const bad=(fps<this.degrade&&instant<this.degrade)||(overloaded&&sample.dropped/sample.interval>=0.05);
    const good=fps>this.recover&&instant>this.recover&&this.droppedSum/this.intervalSum<0.01&&sample.dropped===0;
    this.down=bad?Math.min(this.streakLimit,this.down+1):0;
    this.up=good?Math.min(this.streakLimit,this.up+1):0;
    const level=levels.indexOf(this.effective),now=this.timestamp();
    if(this.down>=this.streakLimit&&level>0&&(this.lastChange===null||now-this.lastChange>=this.downWait)){
      this.effective=levels[level-1];this.lastDown=this.lastChange=now;
    }else if(this.up>=this.streakLimit&&level<2&&(this.lastChange===null||now-this.lastChange>=this.upWait)){
      this.effective=levels[level+1];this.lastUp=this.lastChange=now;
    }else return;
    this.down=this.up=0;this.notify();
  }
  setMode(mode:QualityMode):void {
    if(this.disposed||(mode!=='auto'&&!validTier(mode))||this.mode===mode)return;
    this.mode=mode;this.cached=null;this.down=this.up=0;
    // Resume auto from selected tier, without counting time in manual mode as cooldown.
    this.lastChange=this.timestamp();
    if(mode!=='auto'&&mode!==this.effective){this.effective=mode;this.notify();}
  }
  getMode(){return this.mode;}
  getEffectiveQuality(){return this.effective;}
  /** Ignore samples during suspension and restart adaptation after resume. */
  pause():void {if(this.disposed||this.paused)return;this.paused=true;this.down=this.up=0;}
  resume():void {if(this.disposed||!this.paused)return;this.paused=false;this.down=this.up=0;this.lastChange=this.timestamp();}
  /** Terminal lifecycle operation; subsequent samples and mode changes are ignored. */
  dispose():void {if(this.disposed)return;this.reset();this.disposed=true;}
  reset(){
    this.samples.length=0;this.cursor=0;this.intervalSum=this.stepSum=this.droppedSum=this.totalDropped=0;
    this.down=this.up=0;this.lastDown=this.lastUp=this.lastChange=null;this.cached=null;
  }
  getSnapshot():PerformanceSnapshot {
    if(this.cached)return this.cached;
    const n=this.samples.length, sorted=this.samples.map(s=>s.interval).sort((a,b)=>a-b);
    const avg=n?this.intervalSum/n:0;
    const variance=n?sorted.reduce((sum,v)=>sum+(v-avg)**2,0)/n:0;
    return this.cached=Object.freeze({
      sampleCount:n,warmupComplete:n>=this.warmup,fps:n?1000/avg:0,avgFrameMs:avg,
      medianFrameMs:percentile(sorted,.5),p95FrameMs:percentile(sorted,.95),p99FrameMs:percentile(sorted,.99),
      variance,jitter:Math.sqrt(variance),longFrameCount:sorted.filter(v=>v>this.longMs).length,longFrameThresholdMs:this.longMs,
      simulationStepsInWindow:Math.max(0,this.stepSum),simulationHz:n?Math.max(0,this.stepSum)*1000/this.intervalSum:0,
      droppedSimulationMsTotal:this.totalDropped,droppedSimulationMsInWindow:Math.max(0,this.droppedSum),
      estimatedMissedRenderOpportunities:this.target===0?null:sorted.reduce((sum,ms)=>Math.min(Number.MAX_SAFE_INTEGER,sum+Math.max(0,Math.round(ms*this.target/1000)-1)),0),
      targetFps:this.target,mode:this.mode,effectiveQuality:this.effective,lastDowngradeAt:this.lastDown,lastUpgradeAt:this.lastUp
    });
  }
}
