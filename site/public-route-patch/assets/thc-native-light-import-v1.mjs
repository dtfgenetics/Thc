import {createCultivationRecord} from './thc-cultivation-data-core-v1.mjs';
import {loadCultivationData,collectCultivationRecord} from './thc-cultivation-data-store-v1.mjs';
import {normalizeLightReading} from './thc-light-lab-reading-v1.mjs';

const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const label=(v,max=200)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const dateMs=v=>Number.isSafeInteger(v)&&v>0&&v<=8640000000000000;
const validValue=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e9;
const basisUnit=basis=>basis==='lux'?'lx':['ppfd','eppfd'].includes(basis)?'µmol/m²/s':null;
const reject=reason=>{throw new Error(reason);};

// Mirror the native fixed-setting ten-frame acceptance and reference fit.
 // This verifies internal consistency only, not the authenticity of the sensor or reference.
function iosEvidenceVerifier(corpus){
 const locked=corpus?.schema==='thc-light-ios-calibration-corpus@2';
 if(corpus?.schema!==undefined&&corpus.schema!==null&&!locked)return null;
 if(locked&&!uuid(corpus.physicalUnit))return null;
 const mean=a=>a.reduce((s,v)=>s+v/a.length,0);
 const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
 function accepted(c){
  if(!c||c.schema!==(locked?'thc-light-ios-locked-bgra-series@1':'thc-light-ios-bgra-series@1')||c.status!=='uncalibrated'||
     !label(c.hardware)||c.hardware==='unknown'||!label(c.os)||!['front','back'].includes(c.camera)||
     !Number.isSafeInteger(c.width)||c.width<=0||!Number.isSafeInteger(c.height)||c.height<=0||
     !Array.isArray(c.samples)||c.samples.length!==10)return null;
  const first=c.samples[0];
  if(!first||!positive(first.exposureSeconds)||first.exposureSeconds>.25||!positive(first.iso))return null;
  if(locked){
   const r=c.requestedExposure;
   if(c.exposureBasis!=='synchronized-device-lock@1'||c.processingVersion!=='ios-bgra-linear-luma@1'||
      c.physicalUnitID!==corpus.physicalUnit||!uuid(c.captureSessionID)||
      !dateMs(c.completedAtEpochMs)||c.completedAtEpochMs>=8640000000000000||
      !Number.isFinite(c.appliedAtSeconds)||c.appliedAtSeconds<0||c.appliedAtSeconds>first.timestampSeconds||
      !r||!positive(r.seconds)||r.seconds>.25||!positive(r.iso)||
      Math.abs(r.seconds-first.exposureSeconds)>.02*r.seconds||Math.abs(r.iso-first.iso)>.02*r.iso||
      !Array.isArray(c.exifEvidence)||c.exifEvidence.length!==10||c.exifEvidence.some((e,i)=>
       !e||e.timestampSeconds!==c.samples[i].timestampSeconds||!positive(e.exifSeconds)||!positive(e.exifISO)))return null;
  }else if(c.exposureBasis!=null&&c.exposureBasis!=='frame-exif@1')return null;
  let last=-1;
  for(const s of c.samples){
   if(!s||typeof s.timestampSeconds!=='number'||!Number.isFinite(s.timestampSeconds)||s.timestampSeconds<=last||s.timestampSeconds<0||
      s.exposureSeconds!==first.exposureSeconds||s.iso!==first.iso||!positive(s.relativeSignal))return null;
   last=s.timestampSeconds;
  }
  const signal=mean(c.samples.map(s=>s.relativeSignal));
  if(!positive(signal))return null;
  const cv=Math.sqrt(c.samples.reduce((a,s)=>a+(s.relativeSignal/signal-1)**2,0)/9);
  if(!Number.isFinite(cv)||cv>.02)return null;
  const orderEnd=locked?c.completedAtEpochMs:last,orderStart=locked?orderEnd-(last-first.timestampSeconds)*1000:first.timestampSeconds;
  if(!Number.isFinite(orderStart)||orderStart<0)return null;
  return {signal,start:first.timestampSeconds,end:last,orderStart,orderEnd,
   identity:JSON.stringify([c.hardware,c.os,c.camera,c.width,c.height,first.exposureSeconds,first.iso,c.schema,locked?c.processingVersion:null])};
 }
 if(!corpus||!['physicalUnit','diffuser','spectrum','referenceInstrument','referenceCalibration'].every(k=>label(corpus[k]))||
    !basisUnit(corpus.basis)||!Array.isArray(corpus.observations)||corpus.observations.length<8||corpus.observations.length>100)return null;
 let prior=-1,identity=null,fitSession=null;
 const sessionEnds=new Map();
 const ids=new Set(),fit=[],holdout=[];
 for(const o of corpus.observations){
  if(!o||!label(o.id)||ids.has(o.id)||!label(o.session)||o.sameSetupConfirmed!==true||!positive(o.reference))return null;
  const c=accepted(o.capture);
  if(!c||c.orderStart<=prior||(identity!==null&&identity!==c.identity))return null;
  if(locked){
   if(c.start<=(sessionEnds.get(o.capture.captureSessionID)??-1))return null;
   sessionEnds.set(o.capture.captureSessionID,c.end);
  }
  ids.add(o.id);prior=c.orderEnd;identity=c.identity;
  const p={signal:c.signal,reference:o.reference};
  if(o.phase==='fit'){
   if(holdout.length||(fitSession!==null&&fitSession!==o.session))return null;
   fitSession=o.session;fit.push(p);
  }else if(o.phase==='holdout'){
   if(fitSession===null||fitSession===o.session)return null;
   holdout.push(p);
  }else return null;
 }
 if(fit.length<3||holdout.length<5||new Set(holdout.map(p=>p.signal)).size<3)return null;
 fit.sort((a,b)=>a.signal-b.signal);
 if(fit.some((p,i)=>i>0&&(p.signal<=fit[i-1].signal||p.reference<=fit[i-1].reference)))return null;
 const interpolate=x=>{
  if(!positive(x)||x<fit[0].signal||x>fit.at(-1).signal)return null;
  for(let i=1;i<fit.length;i++)if(x<=fit[i].signal){
   const a=fit[i-1],b=fit[i],value=a.reference+(b.reference-a.reference)*((x-a.signal)/(b.signal-a.signal));
   return positive(value)?value:null;
  }
  return null;
 };
 const errors=[];
 for(const p of holdout){
  const estimate=interpolate(p.signal);if(estimate===null)return null;
  const error=Math.abs(estimate-p.reference)/p.reference*100;
  if(!Number.isFinite(error))return null;errors.push(error);
 }
 errors.sort((a,b)=>a-b);
 if(mean(errors)>10||errors[Math.ceil(.95*errors.length)-1]>15)return null;
 return capture=>{
  const c=accepted(capture);
  if(!c||c.identity!==identity||c.orderStart<=prior)return null;
  if(locked&&c.start<=(sessionEnds.get(capture.captureSessionID)??-1))return null;
  if(locked&&(c.signal<Math.min(...holdout.map(p=>p.signal))||c.signal>Math.max(...holdout.map(p=>p.signal))))return null;
  const value=interpolate(c.signal);
  return value===null?null:{value,start:c.start,end:c.end};
 };
}

// Native companion adapter: recompute from original evidence, never accept a
// native caller's claimed PPFD. Wall-clock freshness is checked separately by
// the host; native monotonic timestamps remain local to the capture session.
export function evaluateNativeCameraCapture(corpus,capture){
 if(corpus?.basis!=='ppfd')return null;
 const result=iosEvidenceVerifier(corpus)?.(capture);
 return result&&result.value>=0&&result.value<=3000?
  Object.freeze({...result,basis:'ppfd',verification:'experimental-reference-estimate'}):null;
}

export function nativeCameraReading(packet,{wallNow=Date.now(),now=performance.now()}={}){
 if(!packet||packet.schema!==(packet.calibrationEvidence?.schema==='thc-light-ios-calibration-corpus@2'?'thc-native-camera-reading@2':'thc-native-camera-reading@1')||!label(packet.id,160)||
    !dateMs(packet.capturedAtEpochMs)||!Number.isFinite(wallNow)||
    packet.capturedAtEpochMs>wallNow||wallNow-packet.capturedAtEpochMs>=1500)return null;
 if(packet.schema==='thc-native-camera-reading@2'&&packet.capturedAtEpochMs!==packet.capture?.completedAtEpochMs)return null;
 const result=evaluateNativeCameraCapture(packet.calibrationEvidence,packet.capture);
 if(!result)return null;
 const age=wallNow-packet.capturedAtEpochMs;
 return normalizeLightReading({id:packet.id,source:'camera',basis:'ppfd',value:result.value,
  label:('Native camera reference: '+packet.calibrationEvidence.referenceInstrument).slice(0,160),
  capturedAt:new Date(packet.capturedAtEpochMs).toISOString(),receivedAt:now,
  expiresAt:now+1500-age},now);
}

function gridSummary(x){
 const ios=x.schema==='thc-light-ios-measured-grid@1';
 const id=ios?x.id:x.gridId, n=x.rows,unit=basisUnit(x.basis);
 if(!uuid(id)||![3,5].includes(n)||x.columns!==n||!unit||x.unit!==unit||!Array.isArray(x.cells)||x.cells.length!==n*n)reject('Invalid native grid identity, dimensions or units.');
 // Swift JSONEncoder Date default is seconds since 2001-01-01 UTC.
 const observed=ios?(typeof x.created==='number'?Math.round((x.created+978307200)*1000):NaN):x.savedAtEpochMs;
 if(!dateMs(observed)||(!ios&&(!dateMs(x.sessionStartedEpochMs)||x.sessionStartedEpochMs>observed)))reject('Invalid native grid timestamp.');
 const vals=Array(n*n).fill(null),timestamps=Array(n*n).fill(null),seen=new Set(),times=new Set();
 if(ios){
  if(!x.calibrationEvidence||x.calibrationEvidence.basis!==x.basis||!label(x.calibrationEvidence.referenceInstrument)||!label(x.calibrationEvidence.referenceCalibration)||!Array.isArray(x.calibrationEvidence.observations)||x.calibrationEvidence.observations.length<8||x.calibrationEvidence.observations.length>100)reject('Missing iOS calibration evidence.');
  if(x.pointCaptures!==undefined&&(!Array.isArray(x.pointCaptures)||x.pointCaptures.length!==n*n))reject('Invalid iOS point evidence.');
  const verify=x.pointCaptures===undefined?null:iosEvidenceVerifier(x.calibrationEvidence),windows=[];
  if(x.pointCaptures!==undefined&&!verify)reject('Invalid or unscreened iOS reference evidence.');
  x.cells.forEach((c,i)=>{
   if(c===null){if(x.pointCaptures&&x.pointCaptures[i]!==null)reject('Unexpected point evidence.');return;}
   if(!c||!validValue(c.value)||typeof c.timestamp!=='number'||!Number.isFinite(c.timestamp)||c.timestamp<0||times.has(c.timestamp)||(x.pointCaptures&&!x.pointCaptures[i]))reject('Invalid iOS cell.');
   if(verify){
    const p=verify(x.pointCaptures[i]);
    if(!p||p.end!==c.timestamp||Math.abs(p.value-c.value)>1e-9*Math.max(1,p.value))reject('iOS point value or timestamp disagrees with its evidence.');
    windows.push(p);vals[i]=p.value;
   }else vals[i]=c.value;
   times.add(c.timestamp);timestamps[i]=String(c.timestamp);
  });
  windows.sort((a,b)=>a.start-b.start);
  if(windows.some((w,i)=>i>0&&w.start<=windows[i-1].end))reject('Overlapping iOS point captures.');
 }else{
  if(!label(x.setup,4096)||!label(x.cameraId)||!label(x.firmwareFingerprint,512)||!Number.isSafeInteger(x.actualIso)||x.actualIso<=0||!Number.isSafeInteger(x.actualExposureNs)||x.actualExposureNs<=0||!validValue(x.holdoutMapePercent)||x.holdoutMapePercent>10)reject('Missing Android measurement metadata.');
  for(const c of x.cells){
   if(!c||!Number.isInteger(c.row)||!Number.isInteger(c.column)||c.row<0||c.row>=n||c.column<0||c.column>=n)reject('Invalid grid position.');
   const i=c.row*n+c.column;if(seen.has(i))reject('Duplicate grid position.');seen.add(i);
   if(c.value===null&&c.sensorTimestampNs===null)continue;
   if(!validValue(c.value)||typeof c.sensorTimestampNs!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(c.sensorTimestampNs)||BigInt(c.sensorTimestampNs)>9223372036854775807n||times.has(c.sensorTimestampNs))reject('Invalid Android cell.');
   times.add(c.sensorTimestampNs);vals[i]=c.value;timestamps[i]=c.sensorTimestampNs;
  }
 }
 const values=vals.filter(v=>v!==null);
 if(!values.length||x.measuredCount!==values.length)reject('Incorrect measured point count.');
 const mean=values.reduce((a,b)=>a+b,0)/values.length, min=Math.min(...values),max=Math.max(...values);
 return {id:id.toLowerCase(),platform:ios?'ios':'android',kind:'grid',basis:x.basis,unit,observedAt:new Date(observed).toISOString(),rows:n,columns:n,
  measuredCount:values.length,totalPositions:n*n,min,max,mean,uniformity:values.length===n*n&&mean>0?min/mean:null,
  cells:vals.map((v,i)=>i+':'+(v===null?'missing':String(v))),cellTimestamps:timestamps.map((v,i)=>i+':'+(v===null?'missing':v)),sourceSchema:x.schema,evidenceRecomputed:ios&&x.pointCaptures!==undefined};
}

function dailySummary(x){
 if(!uuid(x.runId)||!['ppfd','eppfd'].includes(x.basis)||!label(x.station,100)||!label(x.zone,100)||!label(x.setup,4096)||typeof x.corpusSha256!=='string'||!/^[0-9a-f]{64}$/.test(x.corpusSha256)||!Array.isArray(x.slices)||x.slices.length<1||x.slices.length>3)reject('Invalid stationary dose record.');
 let formatter;try{formatter=new Intl.DateTimeFormat('en-CA',{timeZone:x.zone,year:'numeric',month:'2-digit',day:'2-digit'});}catch{reject('Invalid time zone.');}
 const day=ms=>{const p=Object.fromEntries(formatter.formatToParts(new Date(ms)).map(v=>[v.type,v.value]));return p.year+'-'+p.month+'-'+p.day;};
 const dates=new Set();let first=Infinity,last=-1,covered=0,dose=0;
 const slices=x.slices.map(s=>{
  if(!s||!/^\d{4}-\d{2}-\d{2}$/.test(s.date)||dates.has(s.date)||!dateMs(s.firstMs)||!dateMs(s.lastMs)||s.firstMs>=s.lastMs||day(s.firstMs)!==s.date||day(s.lastMs-1)!==s.date||!Number.isSafeInteger(s.coveredMs)||s.coveredMs<=0||s.coveredMs>s.lastMs-s.firstMs||!validValue(s.doseMolPerM2)||s.doseMolPerM2>s.coveredMs+1e-9)reject('Invalid daily coverage interval.');
  dates.add(s.date);first=Math.min(first,s.firstMs);last=Math.max(last,s.lastMs);covered+=s.coveredMs;dose+=s.doseMolPerM2;
  return {date:s.date,firstMs:s.firstMs,lastMs:s.lastMs,coveredMs:s.coveredMs,doseMolPerM2:s.doseMolPerM2};
 }).sort((a,b)=>a.firstMs-b.firstMs);
 if(slices.some((s,i)=>i>0&&s.firstMs<slices[i-1].lastMs))reject('Overlapping dose intervals.');
 return {id:x.runId.toLowerCase(),platform:'android',kind:'dose',basis:x.basis,unit:'mol/m²',observedAt:new Date(last).toISOString(),station:x.station,zone:x.zone,coveredMs:covered,dose,corpusSha256:x.corpusSha256,sourceSchema:x.schema,finalized:x.finalized===true,slices:slices.map(s=>[s.date,s.firstMs,s.lastMs,s.coveredMs,s.doseMolPerM2].join(':'))};
}

export function normalizeNativeLightExport(x){
 if(!x||typeof x!=='object'||Array.isArray(x))reject('Expected a native Light Lab JSON object.');
 if(['thc-light-measured-grid@1','thc-light-ios-measured-grid@1'].includes(x.schema)&&x.status==='experimental-not-certified')return gridSummary(x);
 if(x.schema==='thc-light-stationary-dose@1'&&x.status==='experimental-covered-dose-not-certified')return dailySummary(x);
 reject('Unsupported native Light Lab export or measurement status.');
}

export function nativeLightCultivationRecord(x,context={}){
 const s=normalizeNativeLightExport(x);
 const id='lightlab:'+s.platform+':'+s.kind+':'+s.id;
 const values={...s,importStatus:'experimental-unverified',geometryKnown:false};
 // Structured fields only: no trusted PPFD/DLI metrics, no inferred geometry,
 // no raw calibration evidence or claim of independently verified calibration.
 delete values.id;delete values.observedAt;delete values.corpusSha256;
 return createCultivationRecord({id,sourceId:id,type:'light',sourceType:'import',toolId:'ppfd-chart',observedAt:s.observedAt,
  plantId:context.plantId??null,cycleId:context.cycleId??null,spaceId:context.spaceId??null,zone:context.zone??null,
  metrics:{},values,tags:['light-lab','experimental','native-import'],
  provenance:{method:'native-light-summary-import',calibrationId:s.corpusSha256??null,estimated:true,derived:true}});
}
export function importNativeLightExport(x,context={},options={}){
 const record=nativeLightCultivationRecord(x,context),current=loadCultivationData(options);
 const prior=current.find(r=>r.id===record.id);
 if(prior){
  if(JSON.stringify(prior)===JSON.stringify(record))return {record:prior,duplicate:true};
  reject('This native record ID already exists with different contents or context. No data overwritten.');
 }
 const records=collectCultivationRecord(record,options);
 if(!records.some(r=>r.id===record.id))reject('Record could not be retained by the existing storage limit.');
 return {record,duplicate:false};
}
export function nativeLightDiarySummary(record){
 const v=record?.values;
 if(record?.toolId!=='ppfd-chart'||v?.importStatus!=='experimental-unverified')reject('Expected an experimental Light Lab import.');
 const format=n=>Number(n).toFixed(3);
 const text=v.kind==='grid'?'Measured points '+v.measuredCount+'/'+v.totalPositions+'; '+v.basis.toUpperCase()+' mean '+format(v.mean)+' '+v.unit+'; no physical geometry supplied.':'Station '+v.station+'; '+v.basis.toUpperCase()+' covered dose '+format(v.dose)+' mol/m² over '+format(v.coveredMs/3600000)+' h; unmeasured periods unknown.';
 return {title:'Light Lab imported '+v.kind+' · '+v.platform,notes:'EXPERIMENTAL — calibration not independently verified. '+text+' Record '+record.id+'.',createdAt:record.observedAt};
}
