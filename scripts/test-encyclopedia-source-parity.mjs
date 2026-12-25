import assert from 'node:assert/strict';
import {compareEncyclopediaParity as compare,compareSourceRegisters as sources} from './lib/encyclopedia-source-parity.mjs';
const id='THC-ENC-001',other='THC-ENC-002';
const row={id,number:1,title:'Fixture',coreScience:['A'],terms:[{term:'x',definition:'y'}],__sourceKind:'individual-canonical',publicationAuthorized:false};
assert.ok(compare([row],[row],[id]).passed);
assert.ok(compare([row],[{...row,publicationAuthorized:true}],[id]).passed);
assert.ok(compare([row],[{...row,terms:[{definition:'y',term:'x'}]}],[id]).passed);
assert.deepEqual(compare([row],[{...row,coreScience:['B']}],[id]).issues[0].fields,['coreScience']);
assert.equal(compare([row],[],[id]).issues[0].kind,'missing_lesson');
assert.equal(compare([row],[row,{...row,id:other}],[id]).issues[0].kind,'unregistered_lesson');
assert.equal(compare([row],[{...row,__sourceKind:'draft-collection'}],[id]).issues[0].kind,'non_individual_source');
assert.equal(compare([row],[row],[id,other]).matchedLessons,1);
assert.ok(sources([{id:'S1',title:'A'}],[{title:'A',id:'S1'}]).passed);
assert.equal(sources([{id:'S1',title:'A'}],[{id:'S1',title:'B'}]).issues[0].kind,'source_mismatch');
assert.equal(sources([{id:'S1'}],[]).issues[0].kind,'missing_source');
assert.throws(()=>compare([row,row],[row],[id]),/duplicate/);
assert.throws(()=>compare([row],[row],[id,id]),/registry/);
assert.throws(()=>compare([{...row,id:'bad'}],[row],[id]),/identity/);
assert.throws(()=>sources([{id:'S1'},{id:'S1'}],[]),/duplicate/);
console.log('15 canonical source parity assertions passed');

// Integration metadata is intentionally a separate review ledger, not a
// scientific-content mismatch or an authorization to publish.
const {compareReconciliationMetadata}=await import('./lib/encyclopedia-source-parity.mjs');
const registry=[{id,number:1,part:1,title:'Fixture'}];
const located={...row,__part:1,__path:'content/encyclopedia/volume-01/lessons/thc-enc-001.json'};
let review=compareReconciliationMetadata([located],[{...located,publicationAuthorized:true}],registry,registry);
assert.equal(review.requiresReview,true);
assert.equal(review.rows[0].canonical.authorization,'explicit-denied');
assert.equal(review.rows[0].integration.authorization,'explicit-authorized');
assert.ok(review.rows[0].flags.includes('authorization-drift'));
assert.equal(review.rows[0].contentFieldsChanged.length,0);
review=compareReconciliationMetadata(
  [{...located,title:'A changed topic',publicationAuthorized:undefined,reviewControl:{publicationAuthorized:false}}],
  [{...located,publicationAuthorized:true}],registry,registry
);
assert.ok(review.rows[0].flags.includes('canonical-registry-identity-drift'));
assert.deepEqual(review.rows[0].contentFieldsChanged,['title']);
assert.equal(review.rows[0].canonical.authorization,'explicit-denied');
review=compareReconciliationMetadata([{...located,publicationAuthorized:true,reviewControl:{publicationAuthorized:false}}],
  [{...located,publicationAuthorized:true}],registry,registry);
assert.equal(review.rows[0].canonical.authorization,'conflicting');
assert.ok(review.rows[0].flags.includes('canonical-authorization-conflict'));
review=compareReconciliationMetadata([{...located,publicationAuthorized:true,safetyHold:true}],
  [{...located,publicationAuthorized:true}],registry,registry);
assert.equal(review.rows[0].canonical.authorization,'held');
assert.ok(review.rows[0].flags.includes('canonical-safety-hold'));
review=compareReconciliationMetadata([{...located,publicationAuthorized:undefined}], [{...located,publicationAuthorized:true}],registry,registry);
assert.equal(review.rows[0].canonical.authorization,'unspecified');
assert.ok(review.rows[0].flags.includes('authorization-drift'));
review=compareReconciliationMetadata([{...located,route:'/old'}],[{...located,route:'/new'}],registry,registry);
assert.ok(review.rows[0].flags.includes('route-drift'));
review=compareReconciliationMetadata([{...located,slug:'fixture',route:'/encyclopedia/fixture'}],[{...located,slug:'fixture',route:'/learn/encyclopedia/thc-enc-001/'}],registry,registry);
assert.ok(!review.rows[0].flags.includes('route-drift'),'Expected publisher route transformation must not flood the reconciliation queue');
review=compareReconciliationMetadata([{...located,__path:'content/encyclopedia/volume-01/lessons/thc-enc-002.json'}],[located],registry,registry);
assert.ok(review.rows[0].flags.includes('canonical-file-identity-drift'));
review=compareReconciliationMetadata([located],[located],registry,[{...registry[0],title:'Other title'}]);
assert.ok(review.rows[0].flags.includes('registry-drift'));
review=compareReconciliationMetadata([], [located],registry,registry);
assert.ok(review.rows[0].flags.includes('canonical-missing'));
assert.equal(review.rows[0].canonical,null);
review=compareReconciliationMetadata([located],[located],registry,registry);
assert.equal(review.requiresReview,false);

// Exact checkout provenance: a dirty mirror can accidentally match a clean
// canonical checkout and falsely attribute that result to integration HEAD.
const fs=await import('node:fs'), os=await import('node:os'), path=await import('node:path');
const {execFileSync,spawnSync}=await import('node:child_process');
const {fileURLToPath}=await import('node:url');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'thc-parity-regression-'));
const script=fileURLToPath(new URL('./verify-encyclopedia-source-parity.mjs',import.meta.url));
const write=(root,file,doc)=>{
  const target=path.join(root,file);fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,JSON.stringify(doc)+'\n');
};
const git=(root,...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
try{
  const source=path.join(temp,'source'), mirror=path.join(temp,'mirror');
  for(const root of [source,mirror]){
    fs.mkdirSync(root);
    git(root,'init','-q');git(root,'config','user.name','Fixture');git(root,'config','user.email','fixture@example.invalid');
    const entries=[];
    for(let n=1;n<=420;n++){
      const fixtureId='THC-ENC-'+String(n).padStart(3,'0');
      const part=Math.ceil(n/20), vol='volume-'+String(part).padStart(2,'0');
      const entry={id:fixtureId,number:n,part,title:'Lesson '+n};
      entries.push(entry);
      write(root,'content/encyclopedia/'+vol+'/lessons/'+fixtureId.toLowerCase()+'.json',{...entry,coreScience:['Example'],publicationAuthorized:true});
    }
    for(let part=1;part<=21;part++)
      write(root,'content/encyclopedia/volume-'+String(part).padStart(2,'0')+'/source-register.json',{sources:[{id:'S'+part,title:'Reference '+part}]});
    write(root,'content/encyclopedia/current-controlled-registry.json',{entries});
    git(root,'add','.');git(root,'commit','-qm','Fixture');
  }
  const sha=git(source,'rev-parse','HEAD');
  const pin='site/wordpress/education/encyclopedia-deployment-target.json';
  write(mirror,pin,{sourceSha:sha});git(mirror,'add',pin);git(mirror,'commit','-qm','Pin');
  const run=()=>spawnSync(process.execPath,[script,source,sha],{cwd:mirror,encoding:'utf8'});
  const output=()=>JSON.parse(fs.readFileSync(path.join(mirror,'data/encyclopedia-source-parity-report.json'),'utf8'));
  let result=run();
  assert.equal(result.status,0,result.stderr);
  assert.equal(output().lessons.matchedLessons,420);
  assert.equal(output().reconciliation.requiresReview,false);
  const lessonPath='content/encyclopedia/volume-01/lessons/thc-enc-001.json';
  const original=JSON.parse(fs.readFileSync(path.join(mirror,lessonPath)));
  write(mirror,lessonPath,original); // whitespace-only dirty change below
  fs.appendFileSync(path.join(mirror,lessonPath),'\n');
  result=run();
  assert.notEqual(result.status,0,'Dirty integration checkout cannot certify HEAD');
  assert.match(result.stderr,/integration.*dirty/i);
  git(mirror,'checkout','--',lessonPath);
  write(mirror,pin,{sourceSha:'0'.repeat(40)});
  result=run();
  assert.notEqual(result.status,0,'Dirty publication pin cannot certify HEAD');
  assert.match(result.stderr,/integration.*dirty/i);
  git(mirror,'checkout','--',pin);
  write(mirror,lessonPath,{...original,publicationAuthorized:false});
  git(mirror,'add',lessonPath);git(mirror,'commit','-qm','Authorization metadata changed');
  result=run();
  assert.equal(result.status,0,result.stderr); // not a science-parity failure
  assert.equal(output().lessons.matchedLessons,420);
  assert.equal(output().reconciliation.requiresReview,true);
  assert.equal(output().reconciliation.rows.filter(r=>r.flags.includes('authorization-drift')).length,1);
}finally{fs.rmSync(temp,{recursive:true,force:true});}
console.log('Reconciliation metadata and exact-checkout regressions passed (420-lesson fixture)');
