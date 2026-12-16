import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,chmodSync,rmSync,statSync,existsSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {copyPrivateDatabase} from '../src/storage/recovery.mjs';
function setup(t,version=1){const dir=mkdtempSync(join(tmpdir(),'deals-recovery-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const source=join(dir,'source.sqlite'),dest=join(dir,'backup.sqlite'),db=new DatabaseSync(source);db.exec('PRAGMA user_version='+version);for(const name of ['merchants','sources','revisions','candidates','evidence','reviews','authorizations','audit'])db.exec('CREATE TABLE '+name+'(id TEXT PRIMARY KEY)');db.exec("INSERT INTO merchants VALUES('fictional')");db.close();chmodSync(source,0o600);return {dir,source,dest};}
test('backup and restore to a new file preserve data and private mode',async t=>{const {dir,source,dest}=setup(t);assert.deepEqual(await copyPrivateDatabase(source,dest),{ok:true,schemaVersion:1});assert.equal(statSync(dest).mode&0o777,0o600);const restored=join(dir,'restored.sqlite');await copyPrivateDatabase(dest,restored);const db=new DatabaseSync(restored,{readOnly:true});try{assert.equal(db.prepare('SELECT id FROM merchants').get().id,'fictional');}finally{db.close();}});
test('existing destination is never overwritten',async t=>{const {source,dest}=setup(t);await copyPrivateDatabase(source,dest);await assert.rejects(copyPrivateDatabase(source,dest),/destination-exists/);});
test('unsupported schema cannot create a backup',async t=>{const {source,dest}=setup(t,2);await assert.rejects(copyPrivateDatabase(source,dest),/unsupported-storage-version/);assert.equal(existsSync(dest),false);});
test('public source is rejected',async t=>{const {source,dest}=setup(t);chmodSync(source,0o644);await assert.rejects(copyPrivateDatabase(source,dest),/private-file-required/);});
test('symlink source rejected',async t=>{const {dir,source,dest}=setup(t);const alias=join(dir,'alias.sqlite');symlinkSync(source,alias);await assert.rejects(copyPrivateDatabase(alias,dest),/private-file-required/);});
test('source cannot be overwritten during restore',async t=>{const {source}=setup(t);await assert.rejects(copyPrivateDatabase(source,source),/destination-exists/);});
