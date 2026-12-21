import { mkdir, open, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import { RetryExecutor } from './retry-executor.js';
import { atomicReplace, readOptional, revision } from './atomic-manifest-store.js';

export interface PublishingLease {
 readonly fence:number;
 verify():Promise<boolean>;
 release():Promise<void>;
 /** Must serialize durable local commit with release; a provider that can expire
  * mid-commit is not compatible with file-backed manifest/journal stores. */
 runExclusive<T>(work:()=>Promise<T>):Promise<T>;
}
export interface PublishingLeaseProvider {acquire():Promise<PublishingLease>}
export interface LockInspection {readonly state:"idle"|"uninitialized"|"active"|"dead-owner"|"foreign-owner"|"recovery-active"|"invalid"|"unknown";readonly revision:string|null;readonly epochPresent:boolean}
interface LockRecord {token:string;pid:number;host:string;boot:string}
async function bootId(){return (await readFile('/proc/sys/kernel/random/boot_id','utf8')).trim();}
async function syncDir(path:string){const f=await open(path,'r');try{await f.sync();}finally{await f.close();}}
function parse(raw:string):LockRecord{
 const r=JSON.parse(raw) as LockRecord;
 if(!r||typeof r.token!=='string'||!Number.isSafeInteger(r.pid)||r.pid<1||typeof r.host!=='string'||typeof r.boot!=='string')throw Error('invalid lock record');
 return r;
}
/** Same-host Linux, trusted durable directory, shared PID namespace.
 * No TTL stealing; malformed or foreign locks require offline maintenance. */
export class PublishingLock implements PublishingLeaseProvider {
 constructor(private readonly directory:string) {}
 /** Read-only observation; never acquires, releases or steals a lock. */
 async inspect():Promise<LockInspection>{
  try{
   const raw=await readOptional(join(this.directory,'publisher.lock'));
   const epoch=await readOptional(join(this.directory,'publisher.epoch'));
   const gate=await readOptional(join(this.directory,'publisher.recovery'));
   const rev=revision(JSON.stringify([raw,epoch,gate]));
   const answer=(state:LockInspection['state']):LockInspection=>({state,revision:rev,epochPresent:epoch!==null});
   if(epoch!==null&&(!/^[1-9][0-9]*$/.test(epoch)||!Number.isSafeInteger(Number(epoch))))return answer('invalid');
   if(gate!==null)return answer('recovery-active');
   if(raw===null)return answer(epoch===null?'uninitialized':'idle');
   let record:LockRecord;try{record=parse(raw);}catch{return answer('invalid');}
   if(record.host!==hostname()||record.boot!==await bootId())return answer('foreign-owner');
   try{process.kill(record.pid,0);return answer('active');}
   catch(e){return answer((e as NodeJS.ErrnoException).code==='ESRCH'?'dead-owner':'unknown');}
  }catch{return {state:'unknown',revision:null,epochPresent:false};}
 }
 async acquire():Promise<LockHandle>{
  await mkdir(this.directory,{recursive:true,mode:0o700});
  const path=join(this.directory,'publisher.lock'),gate=join(this.directory,'publisher.recovery');
  if(await readOptional(gate)!==null)throw Error('publisher recovery gate active');
  const record:LockRecord={token:randomUUID(),pid:process.pid,host:hostname(),boot:await bootId()};
  const raw=JSON.stringify(record);
  const file=await open(path,'wx',0o600);
  try { await file.writeFile(raw); await file.sync(); } finally { await file.close(); }
  await syncDir(this.directory);
  // Recheck after acquiring the lock: recovery may have opened its gate
  // between our first check and exclusive creation. A live owner cannot
  // be removed by recoverDeadOwner; remove only our own unused lock.
  const rejectRecoveryGate=async()=>{
   if(await readOptional(gate)===null)return;
   if(await readOptional(path)!==raw)throw Error('lock ownership lost');
   await unlink(path);await syncDir(this.directory);
   throw Error('publisher recovery gate active');
  };
  await rejectRecoveryGate();
  // Allocate only while owning publisher.lock. If initialization crashes, keep lock
  // and recover explicitly; skipped fence numbers are harmless.
  const counter=join(this.directory,'publisher.epoch');
  const old=await readOptional(counter);
  if(old!==null&&!/^[1-9][0-9]*$/.test(old))throw Error('invalid fencing counter');
  const fence=old===null?1:Number(old)+1;
  if(!Number.isSafeInteger(fence)||fence<1)throw Error('fencing counter exhausted');
  const ownership={verify:async()=>await readOptional(path)===raw};
  await atomicReplace(counter,String(fence),ownership,revision(old));
  await rejectRecoveryGate();
  return new LockHandle(path,raw,fence,this.directory);
 }
 /** Explicit recovery of a dead publisher in the same Linux PID namespace.
  * A separate exclusive recovery gate serializes recoverers. A crashed recovery
  * gate is deliberately never stolen automatically. Quiescence must include
  * outstanding remote writes, not merely absence of the local PID. */
 async recoverDeadOwner(assertQuiescent:()=>Promise<boolean>,timeoutMs=15000):Promise<boolean>{
  const path=join(this.directory,'publisher.lock'),gate=join(this.directory,'publisher.recovery');
  await mkdir(this.directory,{recursive:true,mode:0o700});
  const f=await open(gate,'wx',0o600);
  try{
   try{await f.sync();}finally{await f.close();}
   await syncDir(this.directory);
   const raw=await readOptional(path);if(raw===null)return false;
   const r=parse(raw);
   if(r.host!==hostname()||r.boot!==await bootId())throw Error('foreign or previous-boot lock requires offline recovery');
   try{process.kill(r.pid,0);throw Error('publisher still alive');}
   catch(e){if((e as NodeJS.ErrnoException).code!=='ESRCH')throw e;}
   const executor=new RetryExecutor({policy:{operationSafety:'read-only',maxAttempts:1,baseDelayMs:0,maxDelayMs:0,maxElapsedMs:timeoutMs,attemptTimeoutMs:timeoutMs}});
   const quiet=await executor.execute(async()=>assertQuiescent());
   if(!quiet.ok||quiet.value!==true)throw Error('remote quiescence not established');
   if(await readOptional(path)!==raw)throw Error('lock changed during recovery');
   await unlink(path);await syncDir(this.directory);return true;
  }finally{await unlink(gate);await syncDir(this.directory);}
 }
}
export class LockHandle implements PublishingLease {
 private released=false;
 private tail:Promise<void>=Promise.resolve();
 constructor(private readonly path:string,private readonly raw:string,readonly fence:number,private readonly directory:string){}
 async verify():Promise<boolean>{if(this.released)return false;try{return await readFile(this.path,'utf8')===this.raw;}catch{return false;}}
 private async serial<T>(work:()=>Promise<T>):Promise<T>{
  const previous=this.tail;let done!:()=>void;this.tail=new Promise<void>(resolve=>{done=resolve;});
  await previous;try{return await work();}finally{done();}
 }
 async runExclusive<T>(work:()=>Promise<T>):Promise<T>{return this.serial(async()=>{if(!await this.verify())throw Error('lock ownership lost');return work();});}
 async release():Promise<void>{return this.serial(async()=>{if(!await this.verify())throw Error('lock ownership lost');await unlink(this.path);this.released=true;await syncDir(this.directory);});}
}
