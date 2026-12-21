import { atomicReplace, readOptional, revision, type Ownership } from './atomic-manifest-store.js';
import { routeValid, validateManifest, type PublishManifest } from './content-hash.js';
export type JournalState='planned'|'pending'|'uncertain'|'confirmed'|'failed';
export interface RecordIdentity {hash:string;size:number;contentType?:string}
export interface JournalEntry extends RecordIdentity {route:string;state:JournalState;metadataRecorded?:true;prior?:RecordIdentity|null}
export interface Journal {id:string;version?:2;fence?:number;entries:JournalEntry[]}
const identity=(x:unknown):x is RecordIdentity=>{
 if(!x||typeof x!=='object')return false;const r=x as RecordIdentity;
 return typeof r.hash==='string'&&/^[a-f0-9]{64}$/.test(r.hash)&&Number.isSafeInteger(r.size)&&r.size>=0&&(r.contentType===undefined||typeof r.contentType==='string');
};
export function sameIdentity(a:RecordIdentity|null|undefined,b:RecordIdentity|null|undefined):boolean{
 return a==null||b==null?a==null&&b==null:a.hash===b.hash&&a.size===b.size&&a.contentType===b.contentType;
}
function valid(x:unknown):x is Journal {
 if(!x||typeof x!=='object')return false;
 const j=x as Journal;
 return typeof j.id==='string'&&j.id.length>0&&(j.version===undefined||j.version===2)&&
 (j.version!==2||Number.isSafeInteger(j.fence)&&j.fence!>0)&&
 Array.isArray(j.entries)&&new Set(j.entries.map(e=>e?.route)).size===j.entries.length&&j.entries.every(e=>e&&routeValid(e.route)&&identity(e)&&(e.metadataRecorded===undefined||e.metadataRecorded===true)&&['planned','pending','uncertain','confirmed','failed'].includes(e.state)&&(j.version!==2||e.metadataRecorded===true&&(e.prior===null||identity(e.prior))));
}
const transitions:Record<JournalState,readonly JournalState[]>={planned:['planned','pending'],pending:['pending','uncertain','confirmed','failed'],uncertain:['uncertain'],confirmed:['confirmed'],failed:['failed']};
export const unresolved=(e:JournalEntry)=>e.state!=='failed'&&e.state!=='planned';
function sameIntent(a:JournalEntry,b:JournalEntry){return a.route===b.route&&sameIdentity(a,b)&&a.metadataRecorded===b.metadataRecorded&&sameIdentity(a.prior,b.prior);}
export class JournalStore {
 constructor(private readonly path:string){}
 async load():Promise<{journal:Journal|null;revision:string}>{const raw=await readOptional(this.path);const journal:unknown=raw===null?null:JSON.parse(raw);if(raw!==null&&!valid(journal))throw new Error('invalid journal');return {journal:journal as Journal|null,revision:revision(raw)};}
 async write(journal:Journal,expected:string,owner:Ownership):Promise<void>{
  if(!valid(journal))throw Error('invalid journal');const next=structuredClone(journal);
  const old=await this.load();if(old.revision!==expected)throw Error('stale revision');
  const prev=old.journal;
  if(prev?.id===next.id){
   if(prev.version!==next.version||prev.fence!==next.fence||prev.entries.length!==next.entries.length||prev.entries.some((e,i)=>!sameIntent(e,next.entries[i]!)||!transitions[e.state].includes(next.entries[i]!.state)))throw Error('invalid journal transition');
  }else{
   if(prev?.entries.some(unresolved))throw Error('unresolved journal cannot be replaced');
   if(next.version===2&&next.entries.some(e=>e.state!=='planned'))throw Error('new journal must begin planned');
  }
  await atomicReplace(this.path,JSON.stringify(next),owner,expected);
 }
 /** Removal is a separate operation: resolved entries require durable manifest
  * evidence from the caller after verified remote readback; untouched/failed
  * entries can be discarded without publication evidence. */
 async settle(id:string,remainingRoutes:readonly string[],manifest:PublishManifest|null,expected:string,owner:Ownership):Promise<void>{
  const {journal,revision:actual}=await this.load();
  if(actual!==expected||!journal||journal.id!==id)throw Error('stale journal settlement');
  const remaining=new Set(remainingRoutes);
  if(remaining.size!==remainingRoutes.length||[...remaining].some(r=>!journal.entries.some(e=>e.route===r)))throw Error('invalid settlement routes');
  for(const e of journal.entries){
   if(remaining.has(e.route)||!unresolved(e))continue;
   if(!validateManifest(manifest)||!Object.hasOwn(manifest.entries,e.route)||!sameIdentity(manifest.entries[e.route],e))throw Error('settlement requires committed manifest evidence');
  }
  await atomicReplace(this.path,JSON.stringify({...journal,entries:journal.entries.filter(e=>remaining.has(e.route))}),owner,expected);
 }
}
