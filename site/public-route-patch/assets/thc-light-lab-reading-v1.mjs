// Shared transfer contract. A copied reading is a snapshot, never a live stream.
const SOURCES=new Set(['bluetooth','camera','ambient-lux','manual-lux']);
export function normalizeLightReading(input,now){
 if(!input||!SOURCES.has(input.source)||input.basis!=='ppfd'||
    !Number.isFinite(input.value)||input.value<0||input.value>3000||
    !Number.isFinite(now)||now<0||!Number.isFinite(input.receivedAt)||input.receivedAt<0||input.receivedAt>now||
    !Number.isFinite(input.expiresAt)||input.expiresAt<=now||input.expiresAt-input.receivedAt>5000||
    !['id','label'].every(k=>typeof input[k]==='string'&&input[k].trim()&&input[k].length<=160)||
    typeof input.capturedAt!=='string'||!Number.isFinite(Date.parse(input.capturedAt)))return null;
 return Object.freeze({id:input.id,source:input.source,basis:input.basis,value:input.value,
  label:input.label,capturedAt:input.capturedAt,receivedAt:input.receivedAt,expiresAt:input.expiresAt,
  verification:input.source==='bluetooth'?'instrument-reported-unverified':(input.source==='ambient-lux'||input.source==='manual-lux')&&input.model==='spectrum'?'spectrum-estimate-unverified':'experimental-reference-estimate'});
}
export const loggerBasis=reading=>reading.basis;
export function snapshotLogFields(reading){
 return {at:reading.capturedAt,source:reading.source,readingId:reading.id,
  sourceLabel:reading.label,verification:reading.verification,basis:loggerBasis(reading)};
}

// Logger provenance is intentionally conservative: an operator label is not calibration proof.
// Existing stored records without the new contract remain visible, but cannot substantiate dose.
export function lightLogProvenance(method, snapshot=null, automated=false){
 if(automated)return 'repeated-display-model';
 if(snapshot)return 'copied-sensor-snapshot';
 if(method==='quantum'||method==='epar'||method==='phone')return 'operator-reported-measurement';
 return 'operator-entered-estimate';
}
export function classifyLightLogRow(row){
 if(row?.source==='auto')return 'repeated-display-model';
 if(SOURCES.has(row?.source)&&row.source===row.sourceType&&typeof row.readingId==='string'&&row.readingId&&row.provenance==='copied-sensor-snapshot')return row.provenance;
 if(row?.source==='manual'&&!row.readingId&&row.provenance===lightLogProvenance(row.method))return row.provenance;
 return 'legacy-or-unverified-provenance';
}
export function lightLogQuality(rows,maxGapMs=15*60*1000){
 if(!Number.isFinite(maxGapMs)||maxGapMs<=0)throw new RangeError('Invalid gap limit');
 const counts={};let integral=0,coveredMs=0,segments=0;
 const ordered=(Array.isArray(rows)?rows:[]).map(row=>({row,t:Date.parse(row?.at),kind:classifyLightLogRow(row)}))
  .filter(x=>Number.isFinite(x.t)&&typeof x.row.value==='number'&&Number.isFinite(x.row.value)&&x.row.value>=0&&x.row.value<=3000)
  .sort((a,b)=>a.t-b.t);
 const ids=new Set();
 for(const x of ordered){
  counts[x.kind]=(counts[x.kind]||0)+1;
  if(x.row.readingId){if(ids.has(x.row.readingId))x.duplicate=true;ids.add(x.row.readingId);}
 }
 for(let i=1;i<ordered.length;i++){
  const a=ordered[i-1],b=ordered[i],gap=b.t-a.t;
  // No crossing modeled/legacy records, duplicate readings, methods, instruments or bases.
  if(gap<=0||gap>maxGapMs||a.duplicate||b.duplicate||a.kind!=='operator-reported-measurement'||b.kind!==a.kind||
     a.row.method!==b.row.method||a.row.basis!==b.row.basis||!a.row.sourceLabel||a.row.sourceLabel!==b.row.sourceLabel)continue;
  integral+=(a.row.value+b.row.value)/2*gap/1e9;coveredMs+=gap;segments++;
 }
 return {counts,estimatedRecordedSpanDose:segments?integral:null,coveredMs,segments,physicalAccuracyVerified:false,fullDayDLIVerified:false};
}

// A local log is a single record collection. Never mistake an unreadable
// collection for an empty one or discard older records to make room for new ones.
export const MAX_LOCAL_LIGHT_LOG_ROWS=2000;
export function isStoredLightLogRow(x){
 if(!x||typeof x.at!=='string'||!Number.isFinite(Date.parse(x.at))||!['ppfd','epar'].includes(x.basis))return false;
 const raw=x.value;
 if(!['number','string'].includes(typeof raw)||(typeof raw==='string'&&!raw.trim()))return false;
 const value=Number(raw);return Number.isFinite(value)&&value>=0&&value<=3000;
}
export function inspectLightLog(raw){
 if(raw===null)return {ok:true,raw,records:[],readings:[],invalidCount:0};
 if(typeof raw!=='string')return {ok:false,raw,records:[],readings:[],reason:'Browser storage is unavailable; history was not changed.'};
 let records;
 try{records=JSON.parse(raw)}catch{}
 if(!Array.isArray(records))return {ok:false,raw,records:[],readings:[],reason:'Saved history is unreadable. Download recovery data before making changes.'};
 const readings=records.filter(isStoredLightLogRow);
 return {ok:true,raw,records,readings,invalidCount:records.length-readings.length};
}
export function appendStoredLightLog(state,row){
 if(!state.ok)return {ok:false,reason:state.reason};
 if(!isStoredLightLogRow(row))return {ok:false,reason:'Invalid light reading; history was not changed.'};
 if(row.readingId&&state.readings.some(r=>r.readingId===row.readingId))return {ok:false,reason:'This reading is already saved. Collect a new reading; no duplicate was added.'};
 if(state.records.length>=MAX_LOCAL_LIGHT_LOG_ROWS)return {ok:false,reason:'Light log is full (2,000 records). Export or download recovery data before clearing a measurement basis. No older reading was removed.'};
 return {ok:true,records:[...state.records,row]};
}
export function clearStoredLightLogBasis(state,basis){
 if(!state.ok)return {ok:false,reason:state.reason};
 if(!['ppfd','epar'].includes(basis))return {ok:false,reason:'Unknown measurement basis; history was not changed.'};
 // Keep malformed historical records available for recovery; a clear is scoped
 // to validated records in the explicitly selected basis, not every raw row.
 return {ok:true,records:state.records.filter(row=>!isStoredLightLogRow(row)||row.basis!==basis)};
}
