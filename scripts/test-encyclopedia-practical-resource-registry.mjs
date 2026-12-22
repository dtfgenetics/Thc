import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {readPracticalResourceRegistry} from './lib/encyclopedia-practical-resource-registry.mjs';
test('legacy and independent records merge deterministically; duplicates fail',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'enc-registry-'));
  try{
    const dir=path.join(root,'content','encyclopedia','downloads');
    fs.mkdirSync(path.join(dir,'resources','genetics'),{recursive:true});
    fs.writeFileSync(path.join(dir,'registry.json'),JSON.stringify({schemaVersion:'1.0.0',resources:[{resourceId:'z'}]}));
    const file=path.join(dir,'resources','genetics','a.json');
    fs.writeFileSync(file,JSON.stringify({resourceId:'a'}));
    assert.deepEqual(readPracticalResourceRegistry(root).resources.map(x=>x.resourceId),['a','z']);
    fs.writeFileSync(file,JSON.stringify({resourceId:'z'}));
    assert.throws(()=>readPracticalResourceRegistry(root),/Duplicate resourceId/);
    fs.writeFileSync(file,JSON.stringify({title:'missing ID'}));
    assert.throws(()=>readPracticalResourceRegistry(root),/Missing resourceId/);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
