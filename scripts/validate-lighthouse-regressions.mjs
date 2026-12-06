import fs from 'node:fs';
import path from 'node:path';

const baselinePath=process.env.WEB_QA_BASELINE_FILE||'configuration/web-quality-regression-baseline.json';
const reportDir=process.env.WEB_QA_LIGHTHOUSE_DIR||'.artifacts/web-qa/lighthouse';
const outputPath=process.env.WEB_QA_REGRESSION_REPORT||'.artifacts/web-qa/lighthouse-regression.json';
// Retired release gate: legacy enforcement environment variables cannot block releases.
const enforce=false;
const requireCoverage=process.env.WEB_QA_REQUIRE_BASELINE_COVERAGE==='1';
const origin=(process.env.WEB_QA_BASE_URL||'https://dtfseeds.com').replace(/\/$/,'');
const baseline=JSON.parse(fs.readFileSync(baselinePath,'utf8'));
const categories=['performance','accessibility','best-practices','seo'];
const scoreOf=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1?value:NaN;

function normalizeRoute(value){
  const url=new URL(value,origin);
  let route=url.pathname||'/';
  if(route!=='/'&&!route.endsWith('/')&&route!=='/thc-grow-doc') route+='/';
  return route;
}

const invalidDocuments=[];
const current={};
const samples={};
const median=values=>{
  const sorted=[...values].sort((a,b)=>a-b);
  const mid=Math.floor(sorted.length/2);
  return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
};
if(fs.existsSync(reportDir)){
  for(const name of fs.readdirSync(reportDir)){
    if(!name.endsWith('.report.json'))continue;
    const report=JSON.parse(fs.readFileSync(path.join(reportDir,name),'utf8'));
    // A valid score must belong to the audited origin, not an off-site challenge,
    // redirect or browser-error document. Treat these as missing measurements.
    const auditedUrl=report.finalDisplayedUrl||report.finalUrl;
    let auditedOrigin;
    try{auditedOrigin=new URL(auditedUrl).origin;}catch{auditedOrigin=null;}
    const documentRequests=report.audits?.['network-requests']?.details?.items;
    const documentError=Array.isArray(documentRequests)&&documentRequests.some(item=>{
      if(item.resourceType!=='Document'||Number(item.statusCode)<400||!Number.isFinite(Number(item.statusCode)))return false;
      try{return new URL(item.url).href.split('#')[0]===new URL(auditedUrl).href.split('#')[0];}catch{return false;}
    });
    const httpError=Number(report.responseCode)>=400||documentError;
    const navigationWarning=Array.isArray(report.runWarnings)&&report.runWarnings.some(w=>/errored.document.request|navigation.failed/i.test(String(w)));
    if(report.runtimeError||httpError||navigationWarning||auditedOrigin!==new URL(origin).origin){
      const reason=report.runtimeError?'runtime-error':httpError?'http-error':auditedOrigin!==new URL(origin).origin?'unexpected-origin':'navigation-warning';
      invalidDocuments.push({file:name,type:'invalid-document',reason});
      console.error('WEB QUALITY INVALID DOCUMENT',JSON.stringify({file:name,reason}));
      continue;
    }
    const route=normalizeRoute(auditedUrl);
    const scores={};
    for(const category of categories)scores[category]=scoreOf(report.categories?.[category]?.score);
    (samples[route]??=[]).push(scores);
  }
}

for(const [route,runs] of Object.entries(samples)){
  current[route]=Object.fromEntries(categories.map(category=>{
    const values=runs.map(run=>run[category]);
    return [category,values.every(Number.isFinite)?median(values):NaN];
  }));
}
const findings=[...invalidDocuments];
if(Object.keys(samples).length===0){
  findings.push({type:'no-valid-lighthouse-measurements'});
}
const rows=[];
for(const [route,prior] of Object.entries(baseline.routes||{})){
  const now=current[route];
  if(!now){
    if(requireCoverage)findings.push({route,type:'missing-route-measurement'});
    continue;
  }
  const row={route,baseline:prior,current:now,deltas:{}};
  for(const category of categories){
    const floor=Number(baseline.policy?.absoluteFloors?.[category]??0);
    const allowed=Number(baseline.policy?.maxRegression?.[category]??0);
    const previous=scoreOf(prior?.[category]);
    const score=scoreOf(now?.[category]);
    const delta=Number.isFinite(score)&&Number.isFinite(previous)?Number((score-previous).toFixed(4)):null;
    row.deltas[category]=delta;
    if(!Number.isFinite(score)) findings.push({route,category,type:'invalid-score'});
    else if(score<floor) findings.push({route,category,type:'below-floor',score,floor});
    if(Number.isFinite(previous)&&Number.isFinite(score)&&score<previous-allowed){
      findings.push({route,category,type:'regression',score,baseline:previous,allowedRegression:allowed,delta});
    }
  }
  rows.push(row);
}

if(Object.keys(baseline.routes||{}).length>0 && rows.length===0 && Object.keys(current).length>0){
  findings.push({type:'no-baseline-routes-measured'});
}

const report={
  schemaVersion:1,
  generatedAt:new Date().toISOString(),
  baseline:baseline.source,
  policy:baseline.policy,
  measuredRoutes:Object.keys(current).length,
  measurementRuns:Object.values(samples).reduce((sum,runs)=>sum+runs.length,0),
  comparedRoutes:rows.length,
  enforce,
  requireCoverage,
  findings,
  rows
};
fs.mkdirSync(path.dirname(outputPath),{recursive:true});
fs.writeFileSync(outputPath,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({measuredRoutes:report.measuredRoutes,comparedRoutes:report.comparedRoutes,findings:findings.length,enforce},null,2));
for(const finding of findings)console.warn('ADVISORY LIGHTHOUSE FINDING',JSON.stringify(finding));
