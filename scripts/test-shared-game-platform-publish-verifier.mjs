import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const workflow=readFileSync('.github/workflows/publish-shared-game-platform.yml','utf8');
const manifest=JSON.parse(readFileSync('site/public-route-patch/games/shared-platform/manifest.json','utf8'));
const match=workflow.match(/node --input-type=module - <<'NODE'\n([\s\S]+?)\n          NODE/);
assert.ok(match,'Expected explicit ES module verifier in publication workflow');
const source=match[1].split('\n').map(line=>line.replace(/^          /,'')).join('\n');
const stub=`
const expectedManifest=${JSON.stringify(manifest)};
const requested=[];
globalThis.fetch=async (input,options)=>{
  const url=new URL(input);
  if(url.origin!=='https://dtfseeds.com'||!url.pathname.startsWith('/games/shared-platform/')||options?.redirect!=='manual')throw new Error('Unexpected verifier request');
  const file=url.pathname.split('/').at(-1);
  requested.push(file);
  const mode=process.env.TEST_MODE;
  const bad=file==='index.mjs';
  const body=file==='manifest.json'?JSON.stringify(expectedManifest,null,2):"DTF_GAME_PLATFORM_VERSION = '"+(mode==='version'&&bad?'invalid':expectedManifest.platformVersion)+"'";
  return new Response(mode==='empty'&&bad?'':body,{
    status:mode==='http'&&bad?404:200,
    headers:{'content-type':file==='manifest.json'?'application/json':mode==='mime'&&bad?'text/html':'text/javascript'}
  });
};
`;
const verifyRequests=`
if(JSON.stringify(requested)!==JSON.stringify(['manifest.json',...expectedManifest.files]))throw new Error('Missing or duplicate request');
`;
for(const mode of ['success','http','mime','empty','version']){
  const result=spawnSync(process.execPath,['--input-type=module','-'],{
    input:stub+source+'\n'+verifyRequests,
    encoding:'utf8',
    env:{...process.env,PLATFORM_VERSION:manifest.platformVersion,TEST_MODE:mode},
  });
  if(mode==='success')assert.equal(result.status,0,result.stderr);
  else{
    assert.notEqual(result.status,0,'Expected verifier to reject '+mode);
    const errors={http:/HTTP 404/,mime:/unexpected content-type/,empty:/empty body/,version:/index version marker missing/};
    assert.match(result.stderr,errors[mode],mode+' must fail for the intended reason');
  }
}
console.log('Shared platform publication verifier: exact module-mode success + four negative cases passed.');
