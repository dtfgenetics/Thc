import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { validateManifest, type PublishManifest } from './content-hash.js';
export interface Ownership {verify():Promise<boolean>;runExclusive?<T>(work:()=>Promise<T>):Promise<T>}
export async function readOptional(path:string):Promise<string|null>{try{return await readFile(path,'utf8');}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e;}}
export const revision=(s:string|null)=>createHash('sha256').update(s===null?'missing':'present:'+s).digest('hex');
export async function atomicReplace(path:string,text:string,owner:Ownership,expected:string):Promise<void>{
 await mkdir(dirname(path),{recursive:true});const temp=path+'.'+randomUUID()+'.tmp';
 const f=await open(temp,'wx',0o600);
 try{try{await f.writeFile(text);await f.sync();}finally{await f.close();}
 const commit=async()=>{
 if(!await owner.verify())throw new Error('lock ownership lost');
 if(revision(await readOptional(path))!==expected)throw new Error('stale revision');
 if(!await owner.verify())throw new Error('lock ownership lost');
 await rename(temp,path);const dir=await open(dirname(path),'r');try{await dir.sync();}finally{await dir.close();}
 };
 if(owner.runExclusive)await owner.runExclusive(commit);else await commit();
 }finally{await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
export class AtomicManifestStore {
 constructor(private readonly path:string){}
 async load():Promise<{manifest:PublishManifest|null;revision:string}>{const raw=await readOptional(this.path);const manifest:unknown=raw===null?null:JSON.parse(raw);if(raw!==null&&!validateManifest(manifest))throw new Error('invalid manifest');return {manifest:manifest as PublishManifest|null,revision:revision(raw)};}
 async write(manifest:PublishManifest,expected:string,owner:Ownership):Promise<void>{if(!validateManifest(manifest))throw new Error('invalid manifest');const text=JSON.stringify(manifest);await this.load();await atomicReplace(this.path,text,owner,expected);}
}
