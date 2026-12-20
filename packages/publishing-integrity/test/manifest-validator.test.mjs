import test from 'node:test';
import assert from 'node:assert/strict';
import {validateManifest,validateRevision,parseManifestEnvelope,MalformedManifestError,InvalidRevisionError} from '../src/manifest-validator.mjs';
const stamp='2026-01-01T00:00:00.000Z';
const manifest=()=>({version:1,updatedAt:stamp,entries:{'/a':{route:'/a',hash:'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',size:0,publishedAt:stamp}}});
test('accepts valid populated and empty manifests',()=>{
  const m=manifest();
  assert.equal(validateManifest(m),m);
  assert.doesNotThrow(()=>validateManifest({...m,entries:{}}));
});
test('revision boundaries are safe integers',()=>{
  for(const n of [0,1,Number.MAX_SAFE_INTEGER]) assert.equal(validateRevision(n),n);
  for(const n of [-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,'1',null]) assert.throws(()=>validateRevision(n),InvalidRevisionError);
});
test('rejects malformed manifest roots and timestamps',()=>{
  for(const m of [null,[],{}, {...manifest(),version:2},{...manifest(),updatedAt:'x'},{...manifest(),entries:[]}]) assert.throws(()=>validateManifest(m),MalformedManifestError);
});
test('rejects malformed nested entries',()=>{
  for(const patch of [{route:'/b'},{hash:'abc'},{size:-1},{size:0.5},{size:Infinity},{size:Number.MAX_SAFE_INTEGER+1},{publishedAt:'x'}]){
    const m=manifest();Object.assign(m.entries['/a'],patch);
    assert.throws(()=>validateManifest(m),MalformedManifestError);
  }
});
test('parses legacy and revisioned manifests',()=>{
  const m=manifest();
  assert.deepEqual(parseManifestEnvelope(JSON.stringify(m)),{revision:0,manifest:m});
  assert.deepEqual(parseManifestEnvelope(JSON.stringify({revision:7,manifest:m})),{revision:7,manifest:m});
});
test('malformed envelopes cannot fall back to legacy format',()=>{
  assert.throws(()=>parseManifestEnvelope(JSON.stringify({...manifest(),revision:'1'})),InvalidRevisionError);
  assert.throws(()=>parseManifestEnvelope(JSON.stringify({revision:1,manifest:null})),MalformedManifestError);
  assert.throws(()=>parseManifestEnvelope('{'),MalformedManifestError);
});
