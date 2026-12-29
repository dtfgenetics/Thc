import assert from 'node:assert/strict';
import {evidenceFingerprint,summarizeQueue} from './project-os-queue-status.mjs';

const item=(id,overrides={})=>({workItemId:id,ownerRepo:'dtfgenetics/Thc',state:'queued',dependencies:[],
 acceptanceCriteria:[{id:'functional',status:'pending',evidence:null}],tests:[],evidence:[],...overrides});
const queue={items:[item('a',{blocker:'Database write denied'}),item('b',{blocker:' database   WRITE denied '}),
 item('c',{ownerRepo:'dtfgenetics/Tools',blocker:'Database write denied'}),item('d',{dependencies:['a']}),
 item('e'),item('f',{state:'done',deployment:{state:'verified_live',fingerprint:'build-1'}}),
 item('g',{dependencies:['f']}),item('h',{state:'review',pullRequest:123,headSha:'a'.repeat(40)})]};
const before=JSON.stringify(queue);
const status=summarizeQueue(queue);
assert.deepEqual(status.readyQueuedWorkItemIds,['e','g']);
assert.equal(status.blockerGroups.length,2);
assert.deepEqual(status.blockerGroups.find(g=>g.ownerRepo==='dtfgenetics/thc').workItemIds,['a','b']);
assert.deepEqual(status.records.find(r=>r.workItemId==='d').unmetDependencies,['a']);
assert.equal(status.recordedStateCounts.done,1);
assert.equal(status.records.find(r=>r.workItemId==='h').headSha,'a'.repeat(40));
assert.equal(JSON.stringify(queue),before);
assert.deepEqual(summarizeQueue({items:[...queue.items].reverse()}),status);
const evidence=item('z',{headSha:'a'.repeat(40),pullRequest:123,evidence:['url-b','url-a'],tests:[
 {name:'security',status:'passed',evidence:'run-1'},{name:'functional',status:'passed',evidence:'run-2'}]});
const original=evidenceFingerprint(evidence);
assert.equal(evidenceFingerprint({...evidence,evidence:['url-a','url-b','url-a'],tests:[...evidence.tests].reverse(),timestamps:{updatedAt:'later'}}),original);
assert.notEqual(evidenceFingerprint({...evidence,headSha:'b'.repeat(40)}),original);
assert.notEqual(evidenceFingerprint({...evidence,tests:[{...evidence.tests[0],status:'failed'},evidence.tests[1]]}),original);
assert.notEqual(evidenceFingerprint({...evidence,deployment:{state:'verified_live',fingerprint:'new'}}),original);
assert.notEqual(evidenceFingerprint({...evidence,acceptanceCriteria:[{id:'functional',status:'passed',evidence:'live result'}]}),original);
assert.notEqual(evidenceFingerprint({...evidence,tests:[{...evidence.tests[0],evidence:'run-3'},evidence.tests[1]]}),original);
console.log('Project OS queue status: 14 assertions passed');
