import {
  appendCultivationRecord,
  validateCultivationRecord
} from './thc-cultivation-data-core-v1.mjs';

export const CULTIVATION_DATA_STORAGE_KEY='thc-cultivation-data-v1';

const storageOrNull=storage=>{
  if(storage)return storage;
  try{return globalThis.localStorage??null}catch{return null}
};

// Storage failures are distinct from an empty history. Never replace an
// unreadable snapshot with a fresh one on the next collection attempt.
export class CultivationStorageError extends Error {
  constructor(message,options){super(message,options);this.name='CultivationStorageError'}
}

function requireStorage(storage,method){
  const target=storageOrNull(storage);
  if(typeof target?.[method]!=='function')throw new CultivationStorageError('Cultivation history storage is unavailable.');
  return target;
}

function validateSnapshot(records){
  if(!Array.isArray(records)||records.some(record=>validateCultivationRecord(record).length)){
    throw new CultivationStorageError('Cultivation history contains invalid records; existing data was not changed.');
  }
  return records;
}

export function loadCultivationData({storage=null,key=CULTIVATION_DATA_STORAGE_KEY}={}){
  const target=requireStorage(storage,'getItem');
  let raw;
  try{raw=target.getItem(key)}catch(cause){
    throw new CultivationStorageError('Cultivation history could not be read; existing data was not changed.',{cause});
  }
  if(raw===null)return [];
  let parsed;
  try{parsed=JSON.parse(raw)}catch(cause){
    throw new CultivationStorageError('Cultivation history is damaged; existing data was not changed.',{cause});
  }
  // Preserve legacy bare arrays and unversioned record envelopes. Explicit
  // version/schema fields must match the contract before any write is allowed.
  if(Array.isArray(parsed))return validateSnapshot(parsed);
  if(!parsed||typeof parsed!=='object'||
    (Object.hasOwn(parsed,'schema')&&parsed.schema!=='thc-cultivation-data-store')||
    (Object.hasOwn(parsed,'version')&&parsed.version!==1)){
    throw new CultivationStorageError('Cultivation history format is unsupported; existing data was not changed.');
  }
  return validateSnapshot(parsed.records);
}

export function saveCultivationData(records,{storage=null,key=CULTIVATION_DATA_STORAGE_KEY,limit=5000}={}){
  const target=requireStorage(storage,'setItem');
  // Even an explicit replacement must not destroy an unreadable snapshot.
  loadCultivationData({storage:target,key});
  const requestedLimit=Number(limit);
  const normalizedLimit=Number.isFinite(requestedLimit)?Math.max(1,Math.floor(requestedLimit)):5000;
  const clean=validateSnapshot(records).slice(-normalizedLimit);
  try{
    target.setItem(key,JSON.stringify({
      schema:'thc-cultivation-data-store',
      version:1,
      savedAt:new Date().toISOString(),
      records:clean
    }));
  }catch(cause){
    throw new CultivationStorageError('Cultivation history could not be saved. Existing data was not changed.',{cause});
  }
  return clean;
}

export function collectCultivationRecord(record,options={}){
  const current=loadCultivationData(options);
  const next=appendCultivationRecord(current,record,{limit:options.limit??5000});
  saveCultivationData(next,options);
  return next;
}

export function exportCultivationData(records,{generatedAt=new Date().toISOString()}={}){
  const clean=(Array.isArray(records)?records:[])
    .filter(record=>validateCultivationRecord(record).length===0);
  return JSON.stringify({
    schema:'thc-cultivation-data-export',
    version:1,
    generatedAt,
    recordCount:clean.length,
    records:clean
  },null,2);
}

export function importCultivationData(raw,{existing=[],limit=5000}={}){
  const parsed=typeof raw==='string'?JSON.parse(raw):raw;
  const incoming=Array.isArray(parsed)?parsed:parsed?.records;
  if(!Array.isArray(incoming))throw new Error('Cultivation data import must contain a records array.');
  let next=Array.isArray(existing)?existing.slice():[];
  for(const record of incoming){
    if(validateCultivationRecord(record).length)continue;
    next=appendCultivationRecord(next,record,{limit});
  }
  return next;
}

export function clearCultivationData({storage=null,key=CULTIVATION_DATA_STORAGE_KEY}={}){
  const target=requireStorage(storage,'removeItem');
  try{target.removeItem(key)}catch(cause){
    throw new CultivationStorageError('Cultivation history could not be cleared.',{cause});
  }
}
