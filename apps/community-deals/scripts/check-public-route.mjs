import assert from 'node:assert/strict';
import {readFileSync,readdirSync,lstatSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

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
const data=JSON.parse(readFileSync(join(mirror,'offers.json'),'utf8'));
assert.equal(data.schemaVersion,1);
assert.ok(Number.isFinite(Date.parse(data.generatedAt)));
assert.deepEqual(data.offers,[],'Initial static release must remain empty; real offer publishing requires a separate qualified update mechanism');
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
console.log('Community Deals initial static release verified: five exact public assets, empty offer dataset, one route owner.');
