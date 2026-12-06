import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('./validate-lighthouse-regressions.mjs',import.meta.url));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'dtf-lighthouse-regression-'));
const reports=path.join(temp,'reports');
fs.mkdirSync(reports);
const baseline=path.join(temp,'baseline.json');
const output=path.join(temp,'output.json');
fs.writeFileSync(baseline,JSON.stringify({
  source:{kind:'test'},
  policy:{absoluteFloors:{performance:0.5,accessibility:0.5,'best-practices':0.5,seo:0.5},maxRegression:{}},
  routes:{'/':{performance:0.9,accessibility:0.9,'best-practices':0.9,seo:0.9}}
}));
const env={...process.env,WEB_QA_BASELINE_FILE:baseline,WEB_QA_LIGHTHOUSE_DIR:reports,WEB_QA_REGRESSION_REPORT:output,WEB_QA_REGRESSION_ENFORCE:'1',WEB_QA_REQUIRE_BASELINE_COVERAGE:'1'};
function run(categoryScores){
  fs.writeFileSync(path.join(reports,'home.report.json'),JSON.stringify({finalUrl:'https://dtfseeds.com/',categories:Object.fromEntries(Object.entries(categoryScores).map(([key,score])=>[key,{score}]))}));
  const result=spawnSync(process.execPath,[script],{env,encoding:'utf8'});
  const report=JSON.parse(fs.readFileSync(output,'utf8'));
  return {result,report};
}
try {
  let check=run({performance:0.9,accessibility:0.9,'best-practices':0.9,seo:0.9});
  assert.equal(check.result.status,0,'valid scores must pass');
  assert.equal(check.report.enforce,false,'legacy enforcement flag must not restore release gate');
  check=run({performance:0.1,accessibility:0.9,'best-practices':0.9,seo:0.9});
  assert.equal(check.result.status,0,'low scores remain advisory');
  assert(check.report.findings.some(f=>f.category==='performance'&&f.type==='below-floor'));
  for(const invalid of [undefined,null,'0.9',-0.1,1.1]){
    const scores={performance:0.9,accessibility:0.9,'best-practices':0.9,seo:0.9};
    scores.accessibility=invalid;
    check=run(scores);
    assert.equal(check.result.status,0,'invalid scores must be reported without blocking release');
    assert(check.report.findings.some(f=>f.category==='accessibility'&&f.type==='invalid-score'));
  }
  // Repeated Lighthouse runs must use the median, not filename ordering.
  fs.writeFileSync(path.join(reports,'a.report.json'),JSON.stringify({finalUrl:'https://dtfseeds.com/',categories:{performance:{score:0.1},accessibility:{score:0.9},'best-practices':{score:0.9},seo:{score:0.9}}}));
  fs.writeFileSync(path.join(reports,'z.report.json'),JSON.stringify({finalUrl:'https://dtfseeds.com/',categories:{performance:{score:0.9},accessibility:{score:0.9},'best-practices':{score:0.9},seo:{score:0.9}}}));
  check=run({performance:0.9,accessibility:0.9,'best-practices':0.9,seo:0.9});
  assert.equal(check.report.rows[0].current.performance,0.9,'median must ignore single low outlier');
  assert.equal(check.report.measurementRuns,3,'all Lighthouse measurements must be counted');
  fs.rmSync(path.join(reports,'a.report.json'));
  fs.rmSync(path.join(reports,'z.report.json'));
  fs.rmSync(path.join(reports,'home.report.json'));
  const missing=spawnSync(process.execPath,[script],{env,encoding:'utf8'});
  assert.equal(missing.status,0,'missing baseline coverage is advisory even with legacy enforcement flags');
  assert(JSON.parse(fs.readFileSync(output,'utf8')).findings.some(f=>f.type==='missing-route-measurement'));
  const findings=()=>JSON.parse(fs.readFileSync(output,'utf8')).findings;
  const runWith=(overrides={})=>spawnSync(process.execPath,[script],{env:{...env,...overrides},encoding:'utf8'});
  assert.equal(runWith({WEB_QA_REQUIRE_BASELINE_COVERAGE:'0'}).status,0);
  assert(findings().some(f=>f.type==='no-valid-lighthouse-measurements'));
  assert.equal(runWith({WEB_QA_REGRESSION_ENFORCE:'0',WEB_QA_REQUIRE_BASELINE_COVERAGE:'0'}).status,0);
  assert(findings().some(f=>f.type==='no-valid-lighthouse-measurements'),'advisory runs must record missing measurements');
  const categories=Object.fromEntries(['performance','accessibility','best-practices','seo'].map(key=>[key,{score:1}]));
  const fixture=path.join(reports,'other.report.json');
  fs.writeFileSync(fixture,JSON.stringify({finalUrl:'https://dtfseeds.com/unknown-tool/',categories}));
  assert.equal(runWith({WEB_QA_REQUIRE_BASELINE_COVERAGE:'0'}).status,0);
  assert(findings().some(f=>f.type==='no-baseline-routes-measured'));
  fs.writeFileSync(fixture,JSON.stringify({finalUrl:'https://dtfseeds.com/',categories,runtimeError:{code:'ERRORED_DOCUMENT_REQUEST'}}));
  assert.equal(runWith({WEB_QA_REQUIRE_BASELINE_COVERAGE:'0'}).status,0);
  assert(findings().some(f=>f.type==='invalid-document'&&f.reason==='runtime-error'));
  assert.equal(JSON.parse(fs.readFileSync(output,'utf8')).measuredRoutes,0);
  fs.rmSync(fixture);
  console.log('Lighthouse regression validity tests passed');
} finally {
  fs.rmSync(temp,{recursive:true,force:true});
}
