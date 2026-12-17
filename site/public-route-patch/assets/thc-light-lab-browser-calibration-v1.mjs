// Browser ambient-light reference fitting. Camera imagery is intentionally excluded.
// Acquisition evidence is separate from browser receipt time. Legacy archives
// can still be inspected, but new sessions require source event timestamps.
export function eventStamp(evidence){
 if(evidence?.kind==='android-hardware-event'&&typeof evidence.timestamp==='string'&&
    /^(0|[1-9][0-9]{0,18})$/.test(evidence.timestamp)){
  const value=BigInt(evidence.timestamp);
  return value<=9223372036854775807n?{kind:evidence.kind,value}:null;
 }
 if(evidence?.kind==='browser-sensor-event'&&Number.isFinite(evidence.timestamp)&&evidence.timestamp>=0)
  return {kind:evidence.kind,value:evidence.timestamp};
 return null;
}
function browserLuxCalibration(){
 const keys=['localDeviceId','sensorId','browserBuild','diffuserId','spectrumId','geometryId','referenceInstrument','referenceCalibrationId'];
 const label=x=>typeof x==='string'&&x.trim().length>0&&x.length<=160;
 const validContext=c=>c&&keys.every(k=>label(c[k]))&&c.method==='ambient-lux@1';
 const same=(a,b)=>validContext(a)&&validContext(b)&&[...keys,'method'].every(k=>a[k]===b[k]);
 function derive(capture,context){
  if(!capture||!same(context,capture.context)||capture.sameSetupConfirmed!==true||!label(capture.id)||!label(capture.session)||!Array.isArray(capture.samples)||capture.samples.length<5||capture.samples.length>30)return null;
  let prior=-1;
  const values=[];
  for(const s of capture.samples){
   if(!s||!Number.isSafeInteger(s.timeMs)||s.timeMs<0||s.timeMs<=prior||(prior>=0&&s.timeMs-prior>1500)||!Number.isFinite(s.lux)||s.lux<=0||s.lux>200000)return null;
   prior=s.timeMs;values.push(s.lux);
  }
  const duration=prior-capture.samples[0].timeMs;
  if(duration<1000||duration>30000)return null;
  const mean=values.reduce((a,b)=>a+b,0)/values.length;
  const cv=Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/(values.length-1))/mean;
  if(!Number.isFinite(cv)||cv>.03)return null;
  return {id:capture.id,session:capture.session,signal:mean,cv,start:capture.samples[0].timeMs,end:prior};
 }
 function interpolate(points,x){
  if(x<points[0].signal||x>points.at(-1).signal)return null;
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i];
   if(x<=b.signal)return a.reference+(b.reference-a.reference)*(x-a.signal)/(b.signal-a.signal);
  }
  return null;
 }
 function build(corpus){
  if(!corpus||corpus.schema!=='thc-browser-lux-corpus@1'||!validContext(corpus.context)||!Array.isArray(corpus.captures)||corpus.captures.length<8||corpus.captures.length>80)return null;
  const fit=[],holdout=[],ids=new Set();let last=-1,lastEvent=null;
  for(const c of corpus.captures){
   const r=derive(c,corpus.context);
   if(!r||ids.has(r.id)||r.start<=last||!['fit','holdout'].includes(c.phase)||!Number.isFinite(c.reference)||c.reference<=0||c.reference>3000||(c.phase==='fit'&&holdout.length))return null;
   if(corpus.eventEvidenceRequired===true){
    for(const sample of c.samples){
     const event=eventStamp(sample.evidence);
     if(!event||(lastEvent&&(event.kind!==lastEvent.kind||event.value<=lastEvent.value)))return null;
     lastEvent=event;
    }
   }
   ids.add(r.id);last=r.end;
   (c.phase==='fit'?fit:holdout).push({...r,reference:c.reference});
  }
  if(fit.length<3||holdout.length<5||new Set(fit.map(x=>x.session)).size!==1||holdout.some(x=>x.session===fit[0].session)||new Set(holdout.map(x=>x.signal)).size<3)return null;
  const points=fit.map(({signal,reference})=>({signal,reference})).sort((a,b)=>a.signal-b.signal);
  if(points.some((p,i)=>i>0&&(p.signal<=points[i-1].signal||p.reference<=points[i-1].reference)))return null;
  const lo=points[0].signal,hi=points.at(-1).signal;
  if(hi/lo<1.5)return null;
  const errors=[];
  for(const h of holdout){
   const value=interpolate(points,h.signal);
   if(value===null)return null;
   errors.push(Math.abs(value-h.reference)/h.reference*100);
  }
  errors.sort((a,b)=>a-b);
  const mape=errors.reduce((a,b)=>a+b,0)/errors.length,p95=errors[Math.ceil(.95*errors.length)-1],max=errors.at(-1);
  return {schema:'thc-browser-lux-profile@1',context:Object.fromEntries([...keys,'method'].map(k=>[k,corpus.context[k]])),points,holdout:{count:errors.length,mape,p95,max,minimumSignal:Math.min(...holdout.map(h=>h.signal)),maximumSignal:Math.max(...holdout.map(h=>h.signal))},screeningPassed:mape<=10&&p95<=15,status:'experimental-screening-not-certification'};
 }
 function evaluate(corpus,capture){
  const p=build(corpus);
  if(!p?.screeningPassed)return null;
  const r=derive(capture,p.context);
  if(!r||corpus.captures.some(c=>c.id===r.id||c.session===r.session)||r.start<=corpus.captures.at(-1).samples.at(-1).timeMs)return null;
  if(corpus.eventEvidenceRequired===true){
   let last=eventStamp(corpus.captures.at(-1).samples.at(-1).evidence);
   for(const sample of capture.samples){
    const event=eventStamp(sample.evidence);
    if(!event||event.kind!==last.kind||event.value<=last.value)return null;
    last=event;
   }
  }
  // Fit endpoints alone are not independent validation evidence.
  if(r.signal<p.holdout.minimumSignal||r.signal>p.holdout.maximumSignal)return null;
  const value=interpolate(p.points,r.signal);
  return value===null||!Number.isFinite(value)?null:{value,basis:'ppfd',status:'experimental-reference-estimate-not-certified',physicalSetupVerified:false,holdout:p.holdout};
 }
 return {build,evaluate};
}
const engine=browserLuxCalibration();
export const buildBrowserLuxProfile=engine.build;
export const estimateBrowserLuxPpfd=engine.evaluate;
