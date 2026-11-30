import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const validator=fileURLToPath(new URL('./validate-encyclopedia-practical-resources.mjs',import.meta.url));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'thc-resource-test-'));
const relative='content/encyclopedia/downloads/example.json';
const id='THC-DL-TEST-001';
const lessonId='THC-ENC-001';
const base={resourceId:id,path:relative,lessonIds:[lessonId],status:'draft_for_review',publicationAuthorized:false};
function put(relative, value, raw=false){
  const file=path.join(root,relative);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,raw?value:JSON.stringify(value));
}
function check(resource, expected){
  put('content/encyclopedia/downloads/registry.json',{resources:[resource]});
  put('content/encyclopedia/volume-01/lessons/thc-enc-001.json',{id:lessonId,practicalResources:[{resourceId:id,path:resource.path,status:resource.status}]});
  const result=spawnSync(process.execPath,[validator],{cwd:root,encoding:'utf8'});
  if(result.error) throw result.error;
  assert.equal(result.status,expected?1:0,result.stdout+result.stderr);
  if(expected) assert.match(result.stderr,expected);
}
try{
  put(relative,{resourceId:id});
  check(base);
  check({...base,path:undefined},/expected a relative path/);
  check({...base,path:'/etc/passwd'},/expected a relative path/);
  check({...base,path:'content/encyclopedia/downloads/../../../outside.json'},/expected a relative path/);
  check({...base,publicRoute:'/draft/'},/draft resource must not advertise/);
  check({...base,status:'approved'},/approved resource requires publicationAuthorized/);
  check({...base,status:'approved',publicationAuthorized:true,publicRoute:'//external/'},/safe canonical publicRoute/);
  put(relative,'{broken',true);
  check(base,/unreadable resource JSON/);
  put(relative,null);
  check(base,/resource JSON must be an object/);
  put(relative,{resourceId:'wrong'});
  check(base,/file resourceId mismatch/);
  put(relative,{resourceId:id,reviewControl:{publicationAuthorized:true}});
  check(base,/file is publication-authorized but registry is not/);
  put(relative,{resourceId:id});
  check(base);
}finally{fs.rmSync(root,{recursive:true,force:true});}
console.log('Practical resource validator regression PASS');
