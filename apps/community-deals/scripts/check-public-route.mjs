import assert from 'node:assert/strict';
import {readFileSync,readdirSync,lstatSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {validateRepositorySnapshot,assertSnapshotSuccessor} from '../src/publication/repository-snapshot.mjs';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const source=join(root,'apps/community-deals/src/public');
const mirror=join(root,'site/public-route-patch/deals');
const names=['categories.mjs','deals.css','deals.mjs','index.html','offers.json'];
assert.deepEqual(readdirSync(mirror).sort(),names,'Unexpected file in public route mirror');
for(const name of names){
  const file=join(mirror,name);
  assert.ok(lstatSync(file).isFile(),'Not a regular public asset: '+name);
  assert.deepEqual(readFileSync(file),readFileSync(join(source,name)),'Public route mirror differs from canonical source: '+name);
}
const data=validateRepositorySnapshot(JSON.parse(readFileSync(join(mirror,'offers.json'),'utf8')));
assert.ok(Date.parse(data.generatedAt)<=Date.now(),'Public snapshot generation time is in the future');
const [flag,base,...rest]=process.argv.slice(2);
if(flag!==undefined){
  assert.ok(flag==='--base'&&/^[a-f0-9]{40}$/.test(base??'')&&!rest.length,'Expected --base with an exact commit SHA');
  const paths=['apps/community-deals/src/public/offers.json','site/public-route-patch/deals/offers.json'];
  execFileSync('git',['cat-file','-e',base+'^{commit}'],{cwd:root});
  const found=paths.map(path=>execFileSync('git',['ls-tree','--name-only',base,'--',path],{cwd:root,encoding:'utf8'}).trim()===path);
  assert.equal(found[0],found[1],'Base offer snapshot mirror is incomplete');
  if(found[0]){
    const prior=paths.map(path=>execFileSync('git',['show',base+':'+path],{cwd:root}));
    assert.ok(prior[0].equals(prior[1]),'Base offer snapshot mirror differs');
    assertSnapshotSuccessor(JSON.parse(prior[0].toString('utf8')),data);
  }
}
const apps=JSON.parse(readFileSync(join(root,'site/deployment/public-apps.json'),'utf8')).apps;
const matches=apps.filter(a=>a.id==='community-deals'||a.route==='/deals/');
assert.equal(matches.length,1,'Expected exactly one Community Deals route owner');
const app=matches[0];
assert.equal(app.id,'community-deals');
assert.equal(app.route,'/deals/');
assert.equal(app.repository,'dtfgenetics/Thc');
assert.equal(app.sourcePath,'site/public-route-patch/deals');
assert.equal(app.runtime,'static');
assert.equal(app.status,'ready-to-package');
console.log('Community Deals static release verified: five exact public assets, validated public dataset, one route owner.');
