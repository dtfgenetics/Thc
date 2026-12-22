import {buildBrowserLuxProfile,estimateBrowserLuxPpfd,eventStamp} from './thc-light-lab-browser-calibration-v1.mjs?v=bfcd577a2e53afed';
function sessionModule(buildProfile,estimate){
 const KEY='thc-light-lab-lux-calibration-archive-v1',LIMIT=500000;
 const fields=['localDeviceId','sensorId','browserBuild','diffuserId','spectrumId','geometryId','referenceInstrument','referenceCalibrationId'];
 const label=x=>typeof x==='string'&&x.trim().length>0&&x.length<=160;
 const contextOf=c=>c&&c.method==='ambient-lux@1'&&fields.every(k=>label(c[k]))?Object.fromEntries([...fields,'method'].map(k=>[k,c[k]])):null;
 const copy=x=>JSON.parse(JSON.stringify(x));
 const failure=reason=>({ok:false,reason});
 const stable=s=>{
  if(s.length<5||s.length>30||s.at(-1).timeMs-s[0].timeMs<1000||s.at(-1).timeMs-s[0].timeMs>30000)return false;
  const mean=s.reduce((a,x)=>a+x.lux,0)/s.length;
  return Math.sqrt(s.reduce((a,x)=>a+(x.lux-mean)**2,0)/(s.length-1))/mean<=.03;
 };
 function createSession(context,{clock,id}={}){
  const ctx=contextOf(context);
  if(!ctx||typeof clock!=='function'||typeof id!=='function')return null;
  const ids=new Set();
  function unique(){const value=id();if(!label(value)||ids.has(value))return null;ids.add(value);return value}
  let phase='fit',session=unique(),capture=null,rows=[],last=-1,lastEvent=null;
  if(!session)return null;
  const corpus=()=>({schema:'thc-browser-lux-corpus@1',context:copy(ctx),eventEvidenceRequired:true,captures:copy(rows)});
  function state(){const p=phase==='ready'?buildProfile(corpus()):null;return {phase,fitCount:rows.filter(r=>r.phase==='fit').length,holdoutCount:rows.filter(r=>r.phase==='holdout').length,collecting:!!capture,sampleCount:capture?.samples.length||0,profile:p?copy(p):null}}
  function start({reference=null,sameSetupConfirmed=false}={}){
   if(capture||sameSetupConfirmed!==true)return failure('capture-or-setup');
   if(phase!=='ready'&&(!Number.isFinite(reference)||reference<=0||reference>3000||rows.length>=80))return failure('reference-required');
   const token=unique();if(!token)return failure('id-unavailable');
   capture={id:token,session,context:copy(ctx),sameSetupConfirmed:true,phase,reference,samples:[]};
   return {ok:true,token};
  }
  function append(token,lux,evidence){
   if(!capture||token!==capture.id)return failure('stale-capture');
   const timeMs=Math.floor(clock()),prev=capture.samples.at(-1)?.timeMs??last;
   if(!Number.isSafeInteger(timeMs)||timeMs<0||timeMs<=prev||!Number.isFinite(lux)||lux<=0||lux>200000||capture.samples.length>=30||(capture.samples.length&&(timeMs-prev>1500||timeMs-capture.samples[0].timeMs>30000))){capture=null;return failure('invalid-sensor-window')}
   const current=eventStamp(evidence);
   if(!current||(lastEvent&&(current.kind!==lastEvent.kind||current.value<=lastEvent.value))){
    capture=null;return failure('duplicate-or-invalid-sensor-event');
   }
   lastEvent=current;
   capture.samples.push({timeMs,lux,evidence:{kind:evidence.kind,timestamp:evidence.timestamp}});return {ok:true,count:capture.samples.length};
  }
  function cancel(){capture=null;return state()}
  function finish(token){
   if(!capture||token!==capture.id)return failure('stale-capture');
   const c=capture;capture=null;
   if(!stable(c.samples))return failure('unstable-or-incomplete-window');
   const now=Math.floor(clock());
   if(!Number.isSafeInteger(now)||now<c.samples.at(-1).timeMs||now-c.samples.at(-1).timeMs>1500)return failure('stale-sensor-window');
   last=c.samples.at(-1).timeMs;
   if(phase==='ready'){const result=estimate(corpus(),c);return result?{ok:true,result}:failure('outside-validated-range')}
   rows.push(c);return {ok:true,state:state()};
  }
  function beginHoldout(){
   if(capture||phase!=='fit'||rows.length<3)return failure('fit-not-complete');
   const next=unique();if(!next)return failure('id-unavailable');
   phase='holdout';session=next;return {ok:true,state:state()};
  }
  function validate(){
   if(capture||phase!=='holdout')return failure('holdout-not-ready');
   const p=buildProfile(corpus());
   if(!p?.screeningPassed)return {ok:false,reason:'screening-failed',profile:p?copy(p):null};
   const next=unique();if(!next)return failure('id-unavailable');
   phase='ready';session=next;return {ok:true,state:state()};
  }
  return {state,start,append,cancel,finish,beginHoldout,validate,exportEvidence:()=>phase==='ready'?corpus():null};
 }
 function saveArchive(storage,corpus){
  try{
   const json=JSON.stringify(corpus);
   if(typeof json!=='string'||json.length>LIMIT||!buildProfile(JSON.parse(json))?.screeningPassed)return failure('invalid-evidence');
   storage.setItem(KEY,json);return {ok:true};
  }catch{return failure('storage-unavailable')}
 }
 function readArchive(storage){
  try{
   const raw=storage.getItem(KEY);
   if(raw===null)return {ok:true,archive:null};
   if(typeof raw!=='string'||raw.length>LIMIT)return failure('invalid-archive');
   const corpus=JSON.parse(raw),profile=buildProfile(corpus);
   if(!profile?.screeningPassed)return failure('invalid-archive');
   return {ok:true,archive:{corpus,profile,status:'archived-evidence-not-live-calibration'}};
  }catch{return failure('storage-or-archive-invalid')}
 }
 function clearArchive(storage){try{storage.removeItem(KEY);return {ok:true}}catch{return failure('storage-unavailable')}}
 return {createSession,saveArchive,readArchive,clearArchive};
}
const api=sessionModule(buildBrowserLuxProfile,estimateBrowserLuxPpfd);
export const {createSession,saveArchive,readArchive,clearArchive}=api;
