import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,chmodSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runOperator} from '../src/admin/operator.mjs';
const now='2026-12-15T12:00:00.000Z';
const candidate={schemaVersion:1,id:'demo',merchantId:'m',sourceId:'s',title:'Fictional garden supply',terms:'Fixture only',kind:'exclusive',code:'DEMO',destination:'https://example.org/',startsAt:'2026-12-15T00:00:00.000Z',endsAt:null};
function setup(t){const dir=mkdtempSync(join(tmpdir(),'deals-operator-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const file=join(dir,'private.sqlite');const run=(command,input=null)=>runOperator({file,command,input,clock:()=>now});return {dir,file,run};}
function register(run){run('merchant',{id:'m',enabled:true,hosts:['example.org'],evidenceHosts:['example.org']});run('source',{schemaVersion:1,id:'s',merchantId:'m',enabled:true,redistributionAllowed:true,kind:'merchant'});return run('ingest',candidate);}
function approve(run,revision){run('evidence',{schemaVersion:1,id:'e1',revision,sourceId:'s',verifiedAt:now,url:'https://example.org/terms'});run('review',{candidateId:'demo',revision,evidenceId:'e1',decision:'approved',affiliate:false});run('authorize',{revision,merchantId:'m',active:true,validUntil:'2026-12-15T14:00:00.000Z'});}
test('operator manages approval and stages a private-store offer',t=>{const {run}=setup(t);const rev=register(run);assert.equal(run('queue')[0].revision,rev);assert.equal(JSON.parse(run('stage').body).offers.length,0);approve(run,rev);const r=run('stage');assert.equal(JSON.parse(r.body).offers[0].code,'DEMO');assert.doesNotMatch(r.body,/local-uid/);assert.equal(run('stage',JSON.parse(r.body)).changed,false);assert.equal(run('audit').length,6);});
test('revocation stages a removal',t=>{const {run}=setup(t);const rev=register(run);approve(run,rev);const before=JSON.parse(run('stage').body);run('authorize',{revision:rev,merchantId:'m',active:false,validUntil:now});assert.equal(JSON.parse(run('stage',before).body).offers.length,0);});
test('reject world-readable directory',t=>{const {dir,run}=setup(t);chmodSync(dir,0o755);assert.throws(()=>run('queue'),/private-directory-required/);});
test('reject public database file',t=>{const {file,run}=setup(t);writeFileSync(file,'',{mode:0o644});assert.throws(()=>run('queue'),/private-file-required/);});
test('reject symlink database',t=>{const {dir,file,run}=setup(t);const dest=join(dir,'other');writeFileSync(dest,'',{mode:0o600});symlinkSync(dest,file);assert.throws(()=>run('queue'),/private-file-required/);});
test('reject unknown commands and claimed approval on imports',t=>{const {run}=setup(t);register(run);assert.throws(()=>run('constructor'),/unknown-command/);assert.throws(()=>run('ingest',{...candidate,review:'approved'}),/invalid-candidate-fields/);});
