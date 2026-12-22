import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, mkdir, open, unlink } from 'node:fs/promises';
import { join } from 'node:path';

export interface ArtifactRef { readonly hash:string; readonly size:number }
const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
function validate(ref:ArtifactRef):void {
 if(!ref||typeof ref.hash!=='string'||! /^[a-f0-9]{64}$/.test(ref.hash)||!Number.isSafeInteger(ref.size)||ref.size<0)throw new Error('invalid artifact reference');
}
async function syncDirectory(path:string):Promise<void>{
 const handle=await open(path,'r');try{await handle.sync();}finally{await handle.close();}
}
/**
 * Immutable, content-addressed bytes in a trusted, private directory on a local POSIX filesystem.
 * No replacement or garbage collection. Every read verifies exact SHA-256 and length.
 * A successful put has synced both the file and directory. Provision the root durably
 * before using it in a publishing pipeline.
 */
export class ArtifactStore {
 constructor(private readonly directory:string,private readonly maxBytes=64*1024*1024){
  if(!Number.isSafeInteger(maxBytes)||maxBytes<0)throw new Error('invalid artifact size limit');
 }
 async get(ref:ArtifactRef):Promise<Uint8Array>{
  validate(ref);const {hash,size}=ref;
  if(size>this.maxBytes)throw new Error('artifact exceeds size limit');
  const file=await open(join(this.directory,hash),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
   const stat=await file.stat();
   if(!stat.isFile()||stat.size!==size)throw new Error('artifact size mismatch');
   const bytes=new Uint8Array(size);
   let pos=0;
   while(pos<size){const r=await file.read(bytes,pos,size-pos,pos);if(!r.bytesRead)throw new Error('artifact truncated');pos+=r.bytesRead;}
   const tail=await file.read(new Uint8Array(1),0,1,size);
   if(tail.bytesRead||digest(bytes)!==hash)throw new Error('artifact integrity mismatch');
   return bytes;
  }finally{await file.close();}
 }
 async put(content:Uint8Array,expected?:ArtifactRef):Promise<ArtifactRef>{
  if(!(content instanceof Uint8Array)||content.byteLength>this.maxBytes)throw new Error('invalid or oversized artifact');
  const bytes=new Uint8Array(content);const ref=Object.freeze({hash:digest(bytes),size:bytes.length});
  if(expected){validate(expected);if(expected.hash!==ref.hash||expected.size!==ref.size)throw new Error('artifact does not match expected bytes');}
  await mkdir(this.directory,{recursive:true,mode:0o700});
  const target=join(this.directory,ref.hash),temp=join(this.directory,'.'+randomUUID()+'.tmp');
  const handle=await open(temp,'wx',0o600);
  try{
   try{await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}
   // link is atomic and never overwrites a previously stored object.
   try{await link(temp,target);}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
   await this.get(ref);
   await syncDirectory(this.directory);
   return ref;
  }finally{await unlink(temp);}
 }
}
