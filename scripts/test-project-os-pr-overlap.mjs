import assert from 'node:assert/strict';
import {detectPROverlaps} from './project-os-pr-overlap.mjs';
const head='a'.repeat(40),other='b'.repeat(40);
const pr=(n,files,extra={})=>({ownerRepo:'dtfgenetics/Thc',pullRequest:n,headSha:head,state:'open',changedFilesHeadSha:head,changedFilesComplete:true,changedFiles:files,...extra});
const q={items:[{ownerRepo:'dtfgenetics/Thc',pullRequest:1,workItemId:'a',state:'review'},{ownerRepo:'dtfgenetics/Thc',pullRequest:2,workItemId:'b',state:'done'}]};
const input={openPRInventoryComplete:true,pullRequests:[pr(1,['x','y','y']),pr(2,['y','x'],{ownerRepo:'DTFGENETICS/thc'}),pr(3,['x'],{ownerRepo:'dtfgenetics/Tools'}),pr(4,['x'],{state:'closed'}),pr(5,['X'])]};
const before=JSON.stringify([q,input]);
const r=detectPROverlaps(q,input);
assert.equal(r.coverage,'reported_complete');
assert.deepEqual(r.overlaps,[{prs:['dtfgenetics/thc#1','dtfgenetics/thc#2'],workItemIds:['a'],paths:['x','y']}]);
assert.deepEqual(r.comparedOpenPRs,['dtfgenetics/thc#1','dtfgenetics/thc#2','dtfgenetics/thc#5','dtfgenetics/tools#3']);
assert.deepEqual(detectPROverlaps(q,{...input,pullRequests:[...input.pullRequests].reverse()}),r);
assert.equal(JSON.stringify([q,input]),before);
assert.equal(detectPROverlaps(q,{...input,openPRInventoryComplete:false}).coverage,'incomplete');
for(const extra of [{changedFilesComplete:false},{changedFilesHeadSha:other},{changedFiles:null},{changedFiles:['../x']},{changedFiles:['/x']},{changedFiles:['x//y']},{changedFiles:['x/./y']}]){
 const result=detectPROverlaps(q,{openPRInventoryComplete:true,pullRequests:[pr(1,['x'],extra),pr(2,['x'])]});
 assert.equal(result.coverage,'incomplete');
 assert.equal(result.overlaps.length,0);
 assert.equal(result.unknown[0].reason,'missing_incomplete_or_stale_paths');
}
assert.equal(detectPROverlaps(q,{pullRequests:[]}).unknown[0].reason,'missing_pr_observation');
assert.equal(detectPROverlaps(q,{pullRequests:[pr(1,[],{state:null})]}).unknown[0].reason,'unknown_pr_state');
assert.throws(()=>detectPROverlaps(q,{pullRequests:[pr(1,[]),pr(1,[])]}),/duplicate PR observation/);
assert.throws(()=>detectPROverlaps(q,{pullRequests:[pr(1,[],{headSha:'short'})]}),/invalid PR observation identity/);
assert.equal(detectPROverlaps({items:[]},{openPRInventoryComplete:true,pullRequests:[pr(1,[])]}).coverage,'reported_complete');
console.log('Project OS PR overlap: 32 assertions passed');
