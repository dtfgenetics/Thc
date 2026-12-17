import {DatabaseSync,backup} from 'node:sqlite';
import {lstatSync,mkdtempSync,chmodSync,linkSync,rmSync,openSync,closeSync,fsyncSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {requirePrivatePath} from './private-path.mjs';

function assertAbsent(file){
  try{lstatSync(file);}catch(e){if(e.code==='ENOENT')return;throw e;}
  throw new Error('destination-exists');
}
function verify(db){
  const version=db.prepare('PRAGMA user_version').get().user_version;
  if(![1,2].includes(version))throw new Error('unsupported-storage-version');
  if(db.prepare('PRAGMA quick_check').all().some(r=>r.quick_check!=='ok'))throw new Error('integrity-check-failed');
  if(db.prepare('PRAGMA foreign_key_check').all().length)throw new Error('foreign-key-check-failed');
  const names=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name));
  if(!['merchants','sources','revisions','candidates','evidence','reviews','authorizations','audit',...(version===2?['partners','partner_events']:[])].every(n=>names.has(n)))throw new Error('invalid-storage-schema');
  return version;
}
function syncPath(file){const fd=openSync(file,'r');try{fsyncSync(fd);}finally{closeSync(fd);}}
// Online SQLite backup API creates a consistent copy. Restore is copy-to-new-file only.
// Caller must use a private, trusted POSIX account and directory outside all web roots.
export async function copyPrivateDatabase(source,destination){
  const uid=process.getuid?.();requirePrivatePath(source,uid);requirePrivatePath(destination,uid);
  lstatSync(source);assertAbsent(destination);
  const dir=mkdtempSync(join(dirname(destination),'.deals-copy-'));const temp=join(dir,'copy.sqlite');
  let input,output;
  try{
    input=new DatabaseSync(source,{readOnly:true});const version=verify(input);
    await backup(input,temp);input.close();input=undefined;
    chmodSync(temp,0o600);output=new DatabaseSync(temp,{readOnly:true});if(verify(output)!==version)throw new Error('backup-version-mismatch');output.close();output=undefined;
    syncPath(temp);linkSync(temp,destination);syncPath(dirname(destination));
    return {ok:true,schemaVersion:version};
  }finally{try{output?.close();input?.close();}finally{rmSync(dir,{recursive:true,force:true});}}
}
