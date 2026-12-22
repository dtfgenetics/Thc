export class RetryableError extends Error {}
export class UncertainOutcomeError extends Error {}
export const HARD_MAX_ATTEMPTS = 3;
export interface RetryPolicy { maxAttempts: number; baseDelayMs: number; maxDelayMs: number; maxElapsedMs: number; attemptTimeoutMs: number; operationSafety: 'read-only' | 'remote-write'; }
export type RetryOutcome<T> = {ok:true;value:T;attempts:number} | {ok:false;error:unknown;attempts:number;reason:'cancelled'|'timeout'|'uncertain-outcome'|'non-retriable-error'|'max-attempts'|'max-elapsed'};
export class RetryExecutor {
 private readonly policy: Readonly<RetryPolicy>;
 constructor({policy}: {policy:RetryPolicy}) {
  const p={...policy};
  if(!Number.isSafeInteger(p.maxAttempts)||p.maxAttempts<1||p.maxAttempts>3) throw new RangeError('attempt ceiling');
  for(const n of [p.baseDelayMs,p.maxDelayMs,p.maxElapsedMs,p.attemptTimeoutMs]) if(!Number.isSafeInteger(n)||n<0||n>2147483647) throw new RangeError('invalid timer');
  if(!p.maxElapsedMs||!p.attemptTimeoutMs||!['read-only','remote-write'].includes(p.operationSafety)) throw new RangeError('invalid policy');
  this.policy=Object.freeze(p);
 }
 async execute<T>(operation:(attempt:number,signal:AbortSignal)=>Promise<T>, signal?:AbortSignal):Promise<RetryOutcome<T>> {
  const p=this.policy,start=performance.now(); let attempts=0;
  const fail=(reason:Extract<RetryOutcome<T>,{ok:false}>['reason'],error:unknown):RetryOutcome<T>=>({ok:false,reason,error,attempts});
  while(attempts<p.maxAttempts){
   if(signal?.aborted)return fail('cancelled',signal.reason);
   const remaining=p.maxElapsedMs-(performance.now()-start); if(remaining<=0)return fail('max-elapsed',new Error('budget exhausted'));
   const controller=new AbortController(); let timer:ReturnType<typeof setTimeout>|undefined; let interrupted=false;
   const abort=()=>{interrupted=true;controller.abort(signal?.reason);};
   signal?.addEventListener('abort',abort,{once:true});
   const stop=new Promise<never>((_,reject)=>{controller.signal.addEventListener('abort',()=>reject(controller.signal.reason),{once:true});timer=setTimeout(()=>{interrupted=true;controller.abort(new Error('deadline exceeded'));},Math.min(remaining,p.attemptTimeoutMs));});
   attempts++;
   let error:unknown;
   try {const value=await Promise.race([stop,Promise.resolve().then(()=>{controller.signal.throwIfAborted();return operation(attempts,controller.signal);})]); if(!interrupted)return {ok:true,value,attempts}; error=controller.signal.reason;}
   catch(e){error=e;} finally {clearTimeout(timer);signal?.removeEventListener('abort',abort);}
   if(error instanceof UncertainOutcomeError || (interrupted&&p.operationSafety==='remote-write'))return fail('uncertain-outcome',error);
   if(signal?.aborted)return fail('cancelled',signal.reason);
   if(interrupted)return fail('timeout',error);
   if(!(error instanceof RetryableError))return fail('non-retriable-error',error);
   if(attempts===p.maxAttempts)return fail('max-attempts',error);
   const delay=Math.min(p.maxDelayMs,p.baseDelayMs*2**(attempts-1));
   if(performance.now()-start+delay>=p.maxElapsedMs)return fail('max-elapsed',error);
   await new Promise<void>(resolve=>{const done=()=>{clearTimeout(t);signal?.removeEventListener('abort',done);resolve();};const t=setTimeout(done,delay);signal?.addEventListener('abort',done,{once:true});if(signal?.aborted)done();});
  }
  return fail('max-attempts',new Error('exhausted'));
 }
}
