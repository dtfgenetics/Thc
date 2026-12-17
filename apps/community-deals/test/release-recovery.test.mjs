import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,mkdirSync,readdirSync,readFileSync,statSync,chmodSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runOperator} from '../src/admin/operator.mjs';
import {copyPrivateDatabase} from '../src/storage/recovery.mjs';
import {packageRelease} from '../src/publication/package-release.mjs';
import {visibleOffers} from '../src/public/deals.mjs';

const now='2026-12-15T12:00:00.000Z';
const clock=()=>now;
const candidate={schemaVersion:1,id:'demo',merchantId:'m',sourceId:'s',title:'Fictional garden tool',terms:'Fixture only',kind:'public',category:'tools',code:'DEMO',destination:'https://example.org/tool',startsAt:'2026-12-15T00:00:00.000Z',endsAt:null};
function setup(t,record=candidate){
  const dir=mkdtempSync(join(tmpdir(),'deals-release-recovery-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'private.sqlite'),outputParent=join(dir,'staging');
  mkdirSync(outputParent,{mode:0o700});
  const run=(command,input=null,db=file)=>runOperator({file:db,command,input,clock});
  run('merchant',{id:'m',enabled:true,hosts:['example.org'],evidenceHosts:['example.org']});
  run('source',{schemaVersion:1,id:'s',merchantId:'m',enabled:true,redistributionAllowed:true,kind:'merchant'});
  const revision=run('ingest',record);
  const review={candidateId:'demo',revision,evidenceId:'e1',decision:'approved',affiliate:false,scopeConfirmed:true};
  const authorization={revision,merchantId:'m',active:true,validUntil:'2026-12-15T14:00:00.000Z'};
  function approve(){
    run('evidence',{schemaVersion:1,id:'e1',revision,sourceId:'s',verifiedAt:now,url:'https://example.org/terms'});
    run('review',review);if(record.kind==='exclusive')run('authorize',authorization);
  }
  const pack=(previous=null,db=file)=>packageRelease({file:db,outputParent,clock,previous});
  return {dir,file,outputParent,run,approve,pack,authorization,review};
}
test('full schema backup and restore preserve reviewed records and audit',async t=>{
  const x=setup(t);x.approve();const before=x.run('stage'),audit=x.run('audit');
  const backup=join(x.dir,'backup.sqlite'),restored=join(x.dir,'restored.sqlite');
  await copyPrivateDatabase(x.file,backup);await copyPrivateDatabase(backup,restored);
  assert.deepEqual(x.run('audit',null,restored),audit);
  assert.deepEqual(x.run('queue',null,restored),x.run('queue'));
  assert.equal(x.run('stage',null,restored).body,before.body);
  assert.equal(JSON.parse(before.body).offers[0].code,'DEMO');
});
test('only five public files are packaged; manifest hashes match',t=>{
  const x=setup(t);x.approve();const result=x.pack();
  assert.equal(result.dataChanged,true);
  assert.deepEqual(readdirSync(result.directory).sort(),['categories.mjs','deals.css','deals.mjs','index.html','offers.json']);
  assert.equal(statSync(result.directory).mode&0o777,0o700);
  for(const entry of result.files){const path=join(result.directory,entry.name),bytes=readFileSync(path);assert.equal(statSync(path).mode&0o777,0o600);assert.equal(bytes.length,entry.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);}
  const body=readFileSync(join(result.directory,'offers.json'),'utf8');
  assert.doesNotMatch(body,/local-uid|evidenceId|actorId/);
  assert.equal(visibleOffers(JSON.parse(body),now)[0].code,'DEMO');
});
test('pending candidates never become public',t=>{
  const x=setup(t),result=x.pack();assert.deepEqual(JSON.parse(readFileSync(join(result.directory,'offers.json'),'utf8')).offers,[]);
});
test('unchanged offer data still packages page assets for comparison',t=>{
  const x=setup(t);x.approve();const prior=JSON.parse(x.run('stage').body);
  const later=()=> '2026-12-15T12:30:00.000Z';
  const result=packageRelease({file:x.file,outputParent:x.outputParent,clock:later,previous:prior});
  assert.equal(result.dataChanged,false);assert.equal(result.files.length,5);
  assert.equal(readFileSync(join(result.directory,'offers.json'),'utf8'),JSON.stringify(prior,null,2)+'\n');
});
test('revocation generates a new package without the withdrawn code',t=>{
  const x=setup(t);x.approve();const prior=JSON.parse(x.run('stage').body);
  x.run('review',{...x.review,decision:'withdrawn'});
  const r=packageRelease({file:x.file,outputParent:x.outputParent,clock:()=> '2026-12-15T12:01:00.000Z',previous:prior});assert.equal(r.dataChanged,true);assert.deepEqual(JSON.parse(readFileSync(join(r.directory,'offers.json'),'utf8')).offers,[]);
});
test('non-private staging directory is rejected',t=>{
  const x=setup(t);chmodSync(x.outputParent,0o755);assert.throws(()=>x.pack(),/private-directory-required/);
});

test('unclassified legacy offer cannot enter public release bundle',t=>{const {category,...legacy}=candidate;const x=setup(t,legacy);x.approve();assert.throws(()=>x.pack(),/unclassified-offer/);});

test('approved exclusive offer stays private even when packaged',t=>{const x=setup(t,{...candidate,kind:'exclusive',code:'PRIVATE-FIXTURE'});x.approve();assert.equal(JSON.parse(x.run('stage').body).offers[0].code,'PRIVATE-FIXTURE');const result=x.pack();const body=readFileSync(join(result.directory,'offers.json'),'utf8');assert.deepEqual(JSON.parse(body).offers,[]);assert.doesNotMatch(body,/PRIVATE-FIXTURE/);});
