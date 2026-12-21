import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { validateManifest, type PublishManifest } from './content-hash.js';
export interface Ownership {verify():Promise<boolean>;runExclusive?<T>(work:()=>Promise<T>):Promise<T>}
export async function readOptional(path:string):Promise<string|null>{try{return await readFile(path,'utf8');}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e;}}
export const revision=(s:string|null)=>createHash('sha256').update(s===null?'missing':'present:'+s).digest('hex');
/** A replacement may be visible even though its persistence was not confirmed.
 * Never treat this as a definite rejection or blindly replay the operation. */
export class PersistenceUncertainError extends Error {
 constructor(cause:unknown){super('replacement occurred but durable completion is unconfirmed',{cause});this.name='PersistenceUncertainError';}
}
async function syncParent(path:string):Promise<void>{
 const dir=await open(dirname(path),'r');try{await dir.sync();}finally{await dir.close();}
}
/** Narrow fault-injection seam; stores always use the real filesystem defaults. */
interface AtomicReplaceIO {syncParent:(path:string)=>Promise<void>;removeTemp:(path:string)=>Promise<void>}
const realIO:AtomicReplaceIO={syncParent,removeTemp:unlink};
export async function atomicReplace(path:string,text:string,owner:Ownership,expected:string,io:AtomicReplaceIO=realIO):Promise<void>{
 await mkdir(dirname(path),{recursive:true});const temp=path+'.'+randomUUID()+'.tmp';
 const f=await open(temp,'wx',0o600);
 let renamed=false;
 try{
  try{await f.writeFile(text);await f.sync();}finally{await f.close();}
  const commit=async()=>{
   if(!await owner.verify())throw new Error('lock ownership lost');
   if(revision(await readOptional(path))!==expected)throw new Error('stale revision');
   if(!await owner.verify())throw new Error('lock ownership lost');
   await rename(temp,path);renamed=true;
   await io.syncParent(path);
  };
  if(owner.runExclusive)await owner.runExclusive(commit);else await commit();
  if(!renamed)throw new Error('exclusive owner did not execute replacement');
 }catch(error){
  if(renamed)throw new PersistenceUncertainError(error);
  try{await io.removeTemp(temp);}catch(cleanup){
   if((cleanup as NodeJS.ErrnoException)?.code!=='ENOENT')throw new AggregateError([error,cleanup],'replacement failed and temporary cleanup failed');
  }
  throw error;
 }
 // The rename consumed the temporary file; do not perform another unlink.
}
export class AtomicManifestStore {
 constructor(private readonly path:string){}
 async load():Promise<{manifest:PublishManifest|null;revision:string}>{const raw=await readOptional(this.path);const manifest:unknown=raw===null?null:JSON.parse(raw);if(raw!==null&&!validateManifest(manifest))throw new Error('invalid manifest');return {manifest:manifest as PublishManifest|null,revision:revision(raw)};}
 async write(manifest:PublishManifest,expected:string,owner:Ownership):Promise<void>{if(!validateManifest(manifest))throw new Error('invalid manifest');const text=JSON.stringify(manifest);await this.load();await atomicReplace(this.path,text,owner,expected);}
}
