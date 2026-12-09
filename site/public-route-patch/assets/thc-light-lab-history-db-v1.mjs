// Dedicated, local-only Light Lab history. No network, automatic eviction or calibration claims.
export const DB_NAME='thc-light-lab-history-v1';
export const LEGACY_KEY='thc-light-lab-time-log-v1';
const STORE='readings',META='metadata',MIGRATION='legacy-log-v1-imported';
const text=(value,max)=>typeof value==='string'&&value.length<=max;
export function normalizeHistoryReading(row){
 if(!row||!text(row.id,160)||!row.id.trim()||!text(row.at,40)||!Number.isFinite(Date.parse(row.at))||
    !['ppfd','epar'].includes(row.basis)||!['number','string'].includes(typeof row.value)||
    (typeof row.value==='string'&&!row.value.trim()))return null;
 const value=Number(row.value);
 if(!Number.isFinite(value)||value<0||value>3000)return null;
 const method=row.method??'',note=row.note??'',source=row.source??'';
 if(!text(method,160)||!text(note,160)||!text(source,80))return null;
 return {id:row.id,at:new Date(row.at).toISOString(),basis:row.basis,value,method,note,source};
}
export function openLightHistory(indexedDB=globalThis.indexedDB,name=DB_NAME){
 return new Promise((resolve,reject)=>{
  if(!indexedDB?.open){reject(new Error('IndexedDB unavailable'));return}
  const request=indexedDB.open(name,1);
  let settled=false;
  request.onupgradeneeded=()=>{
   const db=request.result;
   if(!db.objectStoreNames.contains(STORE)){
    const store=db.createObjectStore(STORE,{keyPath:'id'});
    store.createIndex('byBasisTime',['basis','at','id']);
   }
   if(!db.objectStoreNames.contains(META))db.createObjectStore(META);
  };
  request.onerror=()=>{if(!settled){settled=true;reject(request.error||new Error('Database open failed'))}};
  request.onblocked=()=>{if(!settled){settled=true;reject(new Error('Database upgrade blocked; close other Light Lab tabs'))}};
  request.onsuccess=()=>{
   const db=request.result;
   if(settled){db.close();return}
   settled=true;db.onversionchange=()=>db.close();
   resolve(createHistoryStore(db));
  };
 });
}
function createHistoryStore(db){
 function transact(names,mode,work){
  return new Promise((resolve,reject)=>{
   let tx,answer,reason;
   try{tx=db.transaction(names,mode)}catch(error){reject(error);return}
   const abort=error=>{reason=error;try{tx.abort()}catch{}};
   tx.oncomplete=()=>resolve(answer);
   tx.onabort=()=>reject(reason||tx.error||new Error('History transaction aborted'));
   tx.onerror=()=>{};
   try{work(tx,value=>{answer=value},abort)}catch(error){abort(error)}
  });
 }
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function append(row){
  const clean=normalizeHistoryReading(row);
  if(!clean)return Promise.reject(new Error('Invalid light reading'));
  return transact([STORE],'readwrite',(tx,done,abort)=>{
   const store=tx.objectStore(STORE),get=store.get(clean.id);
   get.onsuccess=()=>{
    if(get.result){
     if(!same(get.result,clean)){abort(new Error('Reading ID already exists with different contents'));return}
     done({inserted:false});return;
    }
    store.add(clean);done({inserted:true});
   };
  });
 }
 function list({basis,limit=2000}={}){
  if(!['ppfd','epar'].includes(basis)||!Number.isSafeInteger(limit)||limit<1||limit>10000)return Promise.reject(new Error('Invalid history query'));
  return transact([STORE],'readonly',(tx,done)=>{
   const rows=[],request=tx.objectStore(STORE).index('byBasisTime').openCursor(null,'prev');
   request.onsuccess=()=>{
    const cursor=request.result;
    if(!cursor||rows.length>=limit){done(rows.reverse());return}
    if(cursor.value.basis===basis)rows.push(cursor.value);
    cursor.continue();
   };
  });
 }
 function remove(id){
  if(!text(id,160)||!id.trim())return Promise.reject(new Error('Invalid reading ID'));
  return transact([STORE],'readwrite',(tx,done)=>{tx.objectStore(STORE).delete(id);done(true)});
 }
 // Snapshot import is all-or-nothing. Never delete or rewrite legacy storage.
 // The marker is in the same transaction as the rows, so deleted entries cannot
 // reappear after a subsequent call. Failed migrations remain retryable.
 function importLegacy(rows){
  if(!Array.isArray(rows)||rows.length>2000)return Promise.reject(new Error('Invalid legacy log size'));
  const normalized=rows.map(normalizeHistoryReading),valid=normalized.filter(Boolean);
  const unique=new Map();
  for(const row of valid){
   const prior=unique.get(row.id);
   if(prior&&!same(prior,row))return Promise.reject(new Error('Conflicting legacy IDs'));
   unique.set(row.id,row);
  }
  return transact([STORE,META],'readwrite',(tx,done,abort)=>{
   const store=tx.objectStore(STORE),meta=tx.objectStore(META),marker=meta.get(MIGRATION);
   marker.onsuccess=()=>{
    if(marker.result){done({alreadyImported:true,inserted:0,rejected:0});return}
    const pending=[...unique.values()];let inserted=0,index=0;
    function next(){
     if(index===pending.length){
      meta.put(true,MIGRATION);done({alreadyImported:false,inserted,rejected:rows.length-valid.length});return;
     }
     const row=pending[index++],get=store.get(row.id);
     get.onsuccess=()=>{
      if(get.result&&!same(get.result,row)){abort(new Error('Legacy reading conflicts with existing history'));return}
      if(!get.result){store.add(row);inserted++}
      next();
     };
    }
    next();
   };
  });
 }
 return {append,list,remove,importLegacy,close:()=>db.close()};
}
