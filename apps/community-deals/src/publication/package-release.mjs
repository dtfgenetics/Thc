import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,chmodSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {runOperator} from '../admin/operator.mjs';
import {publicDistributionSnapshot,validateRepositorySnapshot,planRepositorySnapshot} from './repository-snapshot.mjs';
import {requirePrivatePath} from '../storage/private-path.mjs';

const assetNames = Object.freeze(['index.html','deals.css','deals.mjs','categories.mjs']);

// Local packaging only. The database and its reviewer/evidence records are never copied.
// No network or deployment operations. The operator must select a private, non-served
// staging directory and pass the output to the existing release gateway; web-root isolation
// is an operational requirement, not something this path check can prove.
export function packageRelease({file,outputParent,clock=()=>new Date().toISOString(),previous=null}){
  const uid=process.getuid?.();
  requirePrivatePath(join(outputParent,'.deals-package-path-check'),uid);
  const now=clock();
  if(previous!==null)validateRepositorySnapshot(previous);
  const staged=runOperator({file,command:'stage',input:null,clock:()=>now});
  const next=publicDistributionSnapshot(JSON.parse(staged.body));
  const release=previous===null?{changed:true,body:JSON.stringify(next,null,2)+'\n'}:planRepositorySnapshot(previous,next,now);
  // Even if offer data is unchanged, page assets may have changed.
  const dir=mkdtempSync(join(outputParent,'deals-release-'));
  try{
    chmodSync(dir,0o700);
    const assets=assetNames.map(name=>[name,readFileSync(new URL('../public/'+name,import.meta.url))]);
    const body=release.body;
    assets.push(['offers.json',Buffer.from(body,'utf8')]);
    const files=[];
    for(const [name,bytes] of assets){
      writeFileSync(join(dir,name),bytes,{flag:'wx',mode:0o600});
      files.push({name,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
    }
    return {dataChanged:release.changed,directory:dir,files};
  }catch(error){rmSync(dir,{recursive:true,force:true});throw error;}
}
