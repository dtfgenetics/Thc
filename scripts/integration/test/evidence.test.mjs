import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshot, readSnapshotFile, inventory, duplicateBlobs, changes, compareChanges} from '../evidence.mjs';
const id = n => String(n).repeat(40);
const blob = (n, mode='100644') => ({sha:id(n),mode,type:'blob'});
test('snapshot reads remain pinned', async () => {
  const calls=[];
  const request=async args=>{calls.push(args[1]);return {sha:id(1),commit:{tree:{sha:id(2)}}}};
  const s=await snapshot('a/b','main',request);
  await readSnapshotFile(s,'data/a.json',request);
  assert.equal(calls[1], 'repos/a/b/contents/data/a.json?ref='+id(1));
});
test('tree traversal preserves repeated subtrees and modes',async()=>{
  const request=async args=>({tree:args[1].endsWith(id(2))?[{path:'a',sha:id(3),type:'tree'},{path:'b',sha:id(3),type:'tree'}]:[{path:'x',...blob(4)}]});
  const entries=await inventory({repo:'a/b',tree:id(2)},request);
  assert.deepEqual(duplicateBlobs(entries),[['a/x','b/x']]);
});
test('truncated trees fail closed',async()=>{
  await assert.rejects(inventory({repo:'a/b',tree:id(2)},async()=>({truncated:true,tree:[]})),/Incomplete/);
});
test('mode changes are not identical',()=>{
  const base=new Map([['a',blob(1)]]);
  const head=new Map([['a',blob(1,'100755')]]);
  assert.equal(changes(base,head).size,1);
});
test('exact, subset, conflict and independent deltas',()=>{
  const base=new Map([['a',blob(1)]]);
  const a=changes(base,new Map([['a',blob(2)]]));
  const b=changes(base,new Map([['a',blob(2)],['b',blob(3)]]));
  assert.equal(compareChanges(a,a).classification,'EXACT_TREE_DELTA');
  assert.equal(compareChanges(a,b).classification,'A_SUBSET');
  assert.equal(compareChanges(a,changes(base,new Map())).classification,'CONFLICTING_CHANGES');
  assert.equal(compareChanges(a,new Map([['z','x']])).classification,'INDEPENDENT');
});

test('immutable commit mismatch is rejected',async()=>{
  await assert.rejects(snapshot('a/b',id(1),async()=>({sha:id(2),commit:{tree:{sha:id(3)}}})),/identity mismatch/);
});
test('incomplete evidence cannot establish equivalence',async()=>{
  const {compareEvidence}=await import('../evidence.mjs');
  assert.equal(compareEvidence({state:'STALE'},{state:'COMPLETE',delta:[]}).classification,'INCONCLUSIVE');
});
test('queue failures remain visible',async()=>{
  const {analyzeQueue}=await import('../evidence.mjs');
  const result=await analyzeQueue('a/b',[1,2,1],async()=>{throw new Error('unavailable')});
  assert.equal(result.state,'PARTIAL');
  assert.equal(result.results.length,2);
  assert.equal(result.pairs[0].classification,'INCONCLUSIVE');
});
