#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { inspectApprovedVisual } from './lib/encyclopedia-approved-visuals.mjs';

const root=process.cwd();
const ledgerFile=path.join(root,'data/encyclopedia-visual-approved-assets.json');
if(!fs.existsSync(ledgerFile)) throw new Error('Missing approved assets ledger; build the ledger first.');
const ledger=JSON.parse(fs.readFileSync(ledgerFile,'utf8'));
if(!Array.isArray(ledger.assets)) throw new Error('Approved assets ledger must have an assets array.');
const failures=[];
const results=[];
const seen=new Set();
for(const asset of ledger.assets){
  const inspected=inspectApprovedVisual(root,asset);
  const identity=`${inspected.lessonId}:${inspected.visualRole}:${inspected.visualOrdinal}`;
  if(!inspected.controlled){failures.push(`${identity}: invalid controlled path`);continue;}
  if(seen.has(identity)){failures.push(`${identity}: duplicate approved identity`);continue;}
  seen.add(identity);
  if(!inspected.exists){failures.push(`${identity}: ${inspected.readError}`);continue;}
  if(!/^[a-f0-9]{64}$/.test(inspected.sha256||'') || inspected.digest!==inspected.sha256) failures.push(`${identity}: approved SHA-256 differs from repository asset`);
  if(inspected.byteCount!==inspected.bytes) failures.push(`${identity}: approved byte count differs from repository asset`);
  if(!inspected.pngSignatureValid) failures.push(`${identity}: PNG signature invalid`);
  results.push({lessonId:inspected.lessonId,visualTaskId:identity,repositoryPath:inspected.repositoryPath,expectedSha256:inspected.sha256,actualSha256:inspected.digest,byteCount:inspected.byteCount,pngSignatureValid:inspected.pngSignatureValid,repositoryMatch:inspected.integrity});
}
const report={schemaVersion:'1.0.0',artifactId:'encyclopedia-approved-visual-repository-integrity',scope:'repository-byte-integrity-only',boundary:'This validates canonical repository rasters against approved asset ledger hashes and PNG signatures. It does not verify PNG decoding, WordPress/CDN public bytes, scientific approval, or live publication.',summary:{approvedAssets:ledger.assets.length,checked:results.length,failures:failures.length},failures,items:results};
const output=path.join(root,'data/encyclopedia-approved-visual-repository-integrity.json');
fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
if(failures.length){console.error(failures.join('\n'));process.exit(1);}
console.log(`Approved visual repository hash reconciliation PASS: ${results.length} assets verified. No claim of live/CDN parity.`);
