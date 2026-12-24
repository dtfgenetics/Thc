import { join } from 'node:path';
import { opendir, readdir } from 'node:fs/promises';
import { atomicReplace, readOptional, revision, type Ownership } from './atomic-manifest-store.js';
import type { ArtifactRef } from './artifact-store.js';
export interface SnapshotCatalogEntry {
 readonly version:1; readonly transactionId:string; readonly createdAt:string;
 readonly baseFingerprint:string; readonly snapshot:ArtifactRef|null;
}
export interface BoundedCatalogInventory {
 readonly entries:readonly SnapshotCatalogEntry[]; readonly complete:boolean; readonly scanned:number;
}
const digest=/^[a-f0-9]{64}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
function valid(x:unknown):x is SnapshotCatalogEntry {
 if(!x||typeof x!=='object')return false;
 const e=x as SnapshotCatalogEntry;
 return e.version===1&&typeof e.transactionId==='string'&&uuid.test(e.transactionId)&&typeof e.createdAt==='string'&&Number.isFinite(Date.parse(e.createdAt))&&new Date(e.createdAt).toISOString()===e.createdAt&&typeof e.baseFingerprint==='string'&&digest.test(e.baseFingerprint)&&(e.snapshot===null||!!e.snapshot&&typeof e.snapshot.hash==='string'&&digest.test(e.snapshot.hash)&&Number.isSafeInteger(e.snapshot.size)&&e.snapshot.size>=0);
}
/** Append-only per-transaction records under the same cooperative publishing lock. */
export class SnapshotCatalog {
 constructor(private readonly directory:string){}
 private path(id:string){if(typeof id!=='string'||!uuid.test(id))throw new Error('invalid transaction id');return join(this.directory,id+'.json');}
 async load(id:string):Promise<SnapshotCatalogEntry>{
  const raw=await readOptional(this.path(id));if(raw===null)throw new Error('snapshot catalog entry missing');
  const entry:unknown=JSON.parse(raw);if(!valid(entry)||entry.transactionId!==id)throw new Error('invalid snapshot catalog entry');return entry;
 }
 /** Discover retained snapshots even if a process crashed before returning its id. */
 async list():Promise<readonly SnapshotCatalogEntry[]>{
  let names:string[];try{names=await readdir(this.directory);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return [];throw e;}
  const result:SnapshotCatalogEntry[]=[];
  for(const name of names.sort()){if(!name.endsWith('.json'))continue;result.push(await this.load(name.slice(0,-5)));}
  return result;
 }
 /** Health probes must not materialize an unbounded directory or read every
  * historical entry before applying their snapshot budget. Scan at most
  * maxScanned directory records and load at most maxEntries snapshots. An
  * incomplete inventory is never evidence of a healthy catalog. */
 async listBounded(maxEntries:number,maxScanned:number,signal?:AbortSignal):Promise<BoundedCatalogInventory>{
  if(!Number.isSafeInteger(maxEntries)||maxEntries<1||!Number.isSafeInteger(maxScanned)||maxScanned<maxEntries)throw new Error('invalid catalog inventory limit');
  signal?.throwIfAborted();
  let dir:Awaited<ReturnType<typeof opendir>>;
  try{dir=await opendir(this.directory);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return {entries:[],complete:true,scanned:0};throw e;}
  const entries:SnapshotCatalogEntry[]=[];let scanned=0;
  try{
   while(scanned<maxScanned){
    signal?.throwIfAborted();
    const item=await dir.read();
    signal?.throwIfAborted();
    if(item===null)return {entries,complete:true,scanned};
    scanned++;
    if(!item.name.endsWith('.json'))continue;
    if(entries.length===maxEntries)return {entries,complete:false,scanned};
    if(!item.isFile())throw new Error('invalid catalog file');
    entries.push(await this.load(item.name.slice(0,-5)));
    signal?.throwIfAborted();
   }
   // No extra read after the scan budget: even an exactly full directory
   // cannot be reported complete without reaching EOF.
   return {entries,complete:false,scanned};
  }finally{await dir.close();}
 }
 async save(entry:SnapshotCatalogEntry,owner:Ownership):Promise<void>{
  if(!valid(entry))throw new Error('invalid snapshot catalog entry');
  await atomicReplace(this.path(entry.transactionId),JSON.stringify(entry),owner,revision(null));
 }
}
