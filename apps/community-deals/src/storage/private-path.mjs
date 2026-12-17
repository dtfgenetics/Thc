import {lstatSync,realpathSync} from 'node:fs';
import {dirname,isAbsolute,normalize} from 'node:path';
export function requirePrivatePath(file,uid){
  if(!Number.isInteger(uid)||!isAbsolute(file)||normalize(file)!==file||file==='/')throw new Error('private-path-required');
  const parent=dirname(file),dir=lstatSync(parent);
  if(!dir.isDirectory()||dir.uid!==uid||(dir.mode&0o077)!==0||realpathSync(parent)!==parent)throw new Error('private-directory-required');
  let stat;
  try{stat=lstatSync(file);}catch(e){if(e.code==='ENOENT')return;throw e;}
  if(!stat.isFile()||stat.uid!==uid||stat.nlink!==1||(stat.mode&0o077)!==0)throw new Error('private-file-required');
}
