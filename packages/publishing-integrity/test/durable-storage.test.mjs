import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PublishingLock,AtomicManifestStore,JournalStore} from '../dist/index.js';
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'publish-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}
const manifest={version:1,updatedAt:'2026-01-01T00:00:00.000Z',entries:{}};
const journal={id:'tx1',entries:[{route:'/a',hash:'a'.repeat(64),size:1,state:'pending'}]};
test('exclusive lock rejects concurrent acquisition and permits release',async t=>{const d=await fixture(t);const l=new PublishingLock(d);const a=await l.acquire();await assert.rejects(l.acquire(),{code:'EEXIST'});assert.equal(await a.verify(),true);await a.release();assert.equal(await a.verify(),false);await (await l.acquire()).release();});
test('lost ownership cannot release replacement lock',async t=>{const d=await fixture(t);const a=await new PublishingLock(d).acquire();await writeFile(join(d,'publisher.lock'),'replacement');await assert.rejects(a.release(),/ownership/);});
test('manifest persists and rejects stale revision',async t=>{const d=await fixture(t);const a=await new PublishingLock(d).acquire();const s=new AtomicManifestStore(join(d,'manifest.json'));const old=await s.load();await s.write(manifest,old.revision,a);assert.deepEqual((await s.load()).manifest,manifest);await assert.rejects(s.write(manifest,old.revision,a),/stale/);});
test('manifest rejects lost ownership',async t=>{const d=await fixture(t);const s=new AtomicManifestStore(join(d,'manifest.json'));await assert.rejects(s.write(manifest,(await s.load()).revision,{verify:async()=>false}),/ownership/);assert.equal((await s.load()).manifest,null);});
test('corrupt manifest fails closed',async t=>{const d=await fixture(t);const p=join(d,'manifest.json');await writeFile(p,'{}');await assert.rejects(new AtomicManifestStore(p).load(),/invalid/);});
test('journal survives reopening and updates with revision',async t=>{const d=await fixture(t);const a=await new PublishingLock(d).acquire();const p=join(d,'journal.json');const s=new JournalStore(p);const old=await s.load();await s.write(journal,old.revision,a);const reopened=new JournalStore(p);const current=await reopened.load();assert.deepEqual(current.journal,journal);await reopened.write({...journal,entries:[{...journal.entries[0],state:'uncertain'}]},current.revision,a);await assert.rejects(s.write(journal,old.revision,a),/stale/);});
test('journal rejects duplicate routes',async t=>{const d=await fixture(t);const s=new JournalStore(join(d,'journal.json'));await assert.rejects(s.write({...journal,entries:[...journal.entries,...journal.entries]},(await s.load()).revision,{verify:async()=>true}),/invalid/);});
