import fs from 'node:fs/promises';
import path from 'node:path';
import {WEB_QA_ARTIFACT_DIR,WEB_QA_BASE_URL} from '../web-qa.config.mjs';
import {loadPublicRouteInventory,reconcilePublicRouteInventory} from './lib/public-route-inventory.mjs';

const artifactDir=process.env.WEB_QA_ARTIFACT_DIR||WEB_QA_ARTIFACT_DIR;
const inventory=await loadPublicRouteInventory();
let health=null;
try { health=JSON.parse(await fs.readFile(path.join(artifactDir,'route-health.json'),'utf8')); }
catch(error) { console.warn('Route-health evidence unavailable: '+error.message); }
// Ensure the available health evidence is for this same crawl, not a stale
// report from a previous run. A missing manifest cannot establish coverage.
try {
  const manifest=JSON.parse(await fs.readFile(process.env.WEB_QA_ROUTE_FILE||path.join(artifactDir,'routes.json'),'utf8'));
  const identities=Array.isArray(health?.results)?health.results.map(row=>row.route).sort():[];
  if (manifest.baseUrl!==new URL(WEB_QA_BASE_URL).origin || !Array.isArray(manifest.routes) ||
    JSON.stringify([...manifest.routes].sort())!==JSON.stringify(identities) ||
    !Number.isFinite(Date.parse(health?.generatedAt)) || !Number.isFinite(Date.parse(manifest.generatedAt)) ||
    Date.parse(health.generatedAt)<Date.parse(manifest.generatedAt)) health=null;
} catch { health=null; }
const report=reconcilePublicRouteInventory(inventory,health,WEB_QA_BASE_URL);
await fs.mkdir(artifactDir,{recursive:true});
await fs.writeFile(path.join(artifactDir,'public-route-inventory.json'),JSON.stringify({generatedAt:new Date().toISOString(),...report},null,2)+'\n');
console.log('Registered-route evidence: '+JSON.stringify(report.counts));
if (!report.expectedHttpCoveragePassed) console.warn('Registered public route coverage is PARTIAL; inspect public-route-inventory.json. Rendered interaction QA remains separate.');
if (process.env.WEB_QA_REQUIRE_COMPLETE==='1'&&!report.expectedHttpCoveragePassed) process.exitCode=1;
