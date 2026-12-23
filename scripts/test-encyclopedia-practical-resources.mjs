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
  put('content/encyclopedia/downloads/registry.json',{schemaVersion:'1.0.0',resources:[resource]});
  put('content/encyclopedia/volume-01/lessons/thc-enc-001.json',{id:lessonId,practicalResources:[{resourceId:id,path:resource.path,status:resource.status}]});
  const result=spawnSync(process.execPath,[validator],{cwd:root,encoding:'utf8'});
  if(result.error) throw result.error;
  assert.equal(result.status,expected?1:0,result.stdout+result.stderr);
  if(expected) assert.match(result.stderr,expected);
}
try{
  put(relative,{resourceId:id,status:'draft_for_review',lessonIds:[lessonId]});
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
  put(relative,{resourceId:'wrong',status:'draft_for_review',lessonIds:[lessonId]});
  check(base,/file resourceId mismatch/);
  put(relative,{resourceId:id,status:'approved',lessonIds:[lessonId],reviewControl:{publicationAuthorized:true}});
  check(base,/file is publication-authorized but registry is not/);
  put(relative,{resourceId:id,status:'draft_for_review',lessonIds:[lessonId]});
  check(base);
  put('outside.json',{resourceId:id});
  fs.unlinkSync(path.join(root,relative));
  fs.symlinkSync(path.join(root,'outside.json'),path.join(root,relative));
  check(base,/resource must resolve to a regular file inside encyclopedia downloads/);
  fs.unlinkSync(path.join(root,relative));
  put(relative,{resourceId:id,status:'draft_for_review',lessonIds:[lessonId]});
  check(base);
  put('external-dir/example.json',{resourceId:id});
  const linked='content/encyclopedia/downloads/linked';
  fs.symlinkSync(path.join(root,'external-dir'),path.join(root,linked),'dir');
  check({...base,path:linked+'/example.json'},/resource must resolve to a regular file inside encyclopedia downloads/);
  fs.mkdirSync(path.join(root,'content/encyclopedia/downloads/folder.json'));
  check({...base,path:'content/encyclopedia/downloads/folder.json'},/resource must resolve to a regular file inside encyclopedia downloads/);
  for(const route of ['/\\external/', '/%2e%2e/','/a//b/','/a/%2f/b/']){
    check({...base,status:'approved',publicationAuthorized:true,publicRoute:route},/safe canonical publicRoute/);
  }
  const approved={...base,status:'approved',publicationAuthorized:true,publicRoute:'/learn/workbook/'};
  put(relative,{resourceId:id,status:'approved',lessonIds:[lessonId],reviewControl:{publicationAuthorized:false}});
  check(approved,/registry authorization requires explicit file publication authorization/);
  put(relative,{resourceId:id,status:'draft_for_review',lessonIds:[lessonId]});
  check(approved,/registry authorization requires explicit file publication authorization/);
  put(relative,{resourceId:id,status:'approved',lessonIds:[lessonId],reviewControl:{publicationAuthorized:'true'}});
  check(approved,/registry authorization requires explicit file publication authorization/);
  put(relative,{resourceId:id,status:'approved',lessonIds:[lessonId],reviewControl:{publicationAuthorized:true}});
  check(approved);
  put(relative,{resourceId:id,status:'draft_for_review',lessonIds:[lessonId]});
  check({...base,publicationAuthorized:'false'},/publicationAuthorized must be boolean/);
  check({...base,lessonIds:[lessonId,lessonId]},/duplicate lessonIds/);
  check({...base,lessonIds:['wrong-001']},/invalid lesson ID/);
  for(const registry of [{schemaVersion:'1.0.0'},{schemaVersion:'1.0.0',resources:{}},{schemaVersion:'1.0.0',resources:[]},{schemaVersion:'1.0.0',resources:[null]}]){
    put('content/encyclopedia/downloads/registry.json',registry);
    const result=spawnSync(process.execPath,[validator],{cwd:root,encoding:'utf8'});
    assert.equal(result.status,1,result.stdout+result.stderr);
    assert.match(result.stderr,/Invalid practical resource registry|nonempty resources array|Missing resourceId/);
  }
  const lessonPath='content/encyclopedia/volume-01/lessons/thc-enc-001.json';
  const registryPath='content/encyclopedia/downloads/registry.json';
  const secondId='THC-DL-TEST-002';
  const secondPath='content/encyclopedia/downloads/second.json';
  const link={resourceId:id,path:relative,status:'approved'};
  const second={...approved,resourceId:secondId,path:secondPath,publicRoute:'/Learn/Workbook/'};
  put(relative,{resourceId:id,status:'approved',lessonIds:[lessonId],reviewControl:{publicationAuthorized:true}});
  put(secondPath,{resourceId:secondId,status:'approved',lessonIds:[lessonId],reviewControl:{publicationAuthorized:true}});
  const secondLink={resourceId:secondId,path:secondPath,status:'approved'};
  function runFixture(resources,lesson,expected){
    put(registryPath,{schemaVersion:'1.0.0',resources});
    put(lessonPath,lesson);
    const result=spawnSync(process.execPath,[validator],{cwd:root,encoding:'utf8'});
    if(result.error) throw result.error;
    assert.equal(result.status,expected?1:0,result.stdout+result.stderr);
    if(expected) assert.match(result.stderr,expected);
  }
  runFixture([approved,second],{id:lessonId,practicalResources:[link,secondLink]},/duplicate publicRoute/);
  runFixture([approved,{...second,publicRoute:'/learn/second/'}],{id:lessonId,practicalResources:[link,secondLink]});
  runFixture([approved],{id:lessonId,practicalResources:[link,link]},/duplicate practical resource link/);
  runFixture([approved],{id:lessonId,practicalResources:[null,link]},/practical resource link must be an object/);
  runFixture([approved],{id:lessonId,practicalResources:[link]});
  put(relative,{resourceId:id,status:'draft_for_review',lessonIds:[lessonId],reviewControl:{publicationAuthorized:true}});
  runFixture([approved],{id:lessonId,practicalResources:[link]},/file status differs from registry/);
  put(relative,{resourceId:id,status:'approved',lessonIds:['THC-ENC-002'],reviewControl:{publicationAuthorized:true}});
  runFixture([approved],{id:lessonId,practicalResources:[link]},/file lessonIds differ from registry/);
  put(relative,{resourceId:id,status:'approved',lessonIds:[lessonId,lessonId],reviewControl:{publicationAuthorized:true}});
  runFixture([approved],{id:lessonId,practicalResources:[link]},/file lessonIds differ from registry/);
  put(relative,{resourceId:id,status:'approved',reviewControl:{publicationAuthorized:true}});
  runFixture([approved],{id:lessonId,practicalResources:[link]},/file lessonIds differ from registry/);
  put(relative,{resourceId:id,status:'approved',lessonIds:[lessonId],reviewControl:{publicationAuthorized:true}});
  runFixture([approved],{id:lessonId,practicalResources:[link]});
  runFixture([approved],{id:lessonId,route:'/learn/workbook/',practicalResources:[link]},/publicRoute collides with lesson route/);
  runFixture([approved],{id:lessonId,route:'/Learn/Workbook/',practicalResources:[link]},/publicRoute collides with lesson route/);
  runFixture([approved],{id:lessonId,route:'/learn/encyclopedia/thc-enc-001/',practicalResources:[link]});
  runFixture([approved],{id:lessonId,route:'/learn/workbook',practicalResources:[link]},/publicRoute collides with lesson route/);
  runFixture([approved],{id:lessonId,practicalResources:{resourceId:id}},/practicalResources must be an array/);
  runFixture([approved],null,/lesson JSON must be an object/);
  runFixture([approved],[],/lesson JSON must be an object/);
  put(lessonPath,'{broken',true);
  const brokenLesson=spawnSync(process.execPath,[validator],{cwd:root,encoding:'utf8'});
  assert.equal(brokenLesson.status,1,brokenLesson.stdout+brokenLesson.stderr);
  assert.match(brokenLesson.stderr,/unreadable lesson JSON/);
  put(relative,{resourceId:id,lessonIds:[lessonId]});
  runFixture([{...base,status:undefined}],{id:lessonId,practicalResources:[{resourceId:id,path:relative}]},/resource status must be a nonempty string/);
  put(relative,{resourceId:id,status:'approved',lessonIds:[lessonId],reviewControl:{publicationAuthorized:true}});
  runFixture([approved],{id:lessonId,practicalResources:[link]});
  runFixture([approved],{id:lessonId,practicalResources:[{...link,publicRoute:'/learn/workbook/'}]});
  runFixture([approved],{id:lessonId,practicalResources:[{...link,publicRoute:'https://example.invalid/'}]},/publicRoute differs from registry/);
  runFixture([approved],{id:lessonId,practicalResources:[{...link,publicRoute:'/learn/another/'}]},/publicRoute differs from registry/);
  runFixture([approved],{id:lessonId,practicalResources:[{...link,status:undefined,publicRoute:approved.publicRoute}]},/publicRoute requires approved registry and lesson authorization/);
  put(relative,{resourceId:id,status:'draft_for_review',lessonIds:[lessonId]});
  runFixture([base],{id:lessonId,practicalResources:[{...link,status:'draft_for_review',publicRoute:'/learn/workbook/'}]},/publicRoute requires approved registry and lesson authorization/);
  put(relative,{resourceId:id,status:'approved',lessonIds:[lessonId],reviewControl:{publicationAuthorized:true}});
  runFixture([approved],{id:lessonId,practicalResources:[link]});
  // A reverse link must be present in the same canonical lesson scan, not a symlink.
  put('outside-lesson.json',{id:lessonId,practicalResources:[link]});
  fs.unlinkSync(path.join(root,lessonPath));
  fs.symlinkSync(path.join(root,'outside-lesson.json'),path.join(root,lessonPath));
  const linkedLesson=spawnSync(process.execPath,[validator],{cwd:root,encoding:'utf8'});
  assert.equal(linkedLesson.status,1,linkedLesson.stdout+linkedLesson.stderr);
  assert.match(linkedLesson.stderr,/expected lesson link missing/);
  fs.unlinkSync(path.join(root,lessonPath));
  runFixture([approved],{id:lessonId,practicalResources:[link]});
}finally{fs.rmSync(root,{recursive:true,force:true});}
console.log('Practical resource validator regression PASS');
