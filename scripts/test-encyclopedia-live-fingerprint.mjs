#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { encyclopediaStructuredDataHtml } from './lib/encyclopedia-structured-data.mjs';

const root=mkdtempSync(path.join(tmpdir(),'thc-live-fingerprint-'));
const lessons=new Map();
let corruptId=null;
let missingId=null;
let malformedRoutes=false;
const fingerprintOf=a=>createHash('sha256').update(JSON.stringify({
  id:a.id,title:a.title,objective:a.objective,terms:a.terms,
  coreScience:a.coreScience,cultivationRelevance:a.cultivationRelevance,
  measureAndRecord:a.measureAndRecord,misconceptions:a.misconceptions,
  evidenceLimits:a.evidenceLimits,crossLinks:a.crossLinks,
  sourceNotes:a.sourceNotes,assessment:a.knowledgeCheck
})).digest('hex').slice(0,24);
const lessonFiles=Array.from({length:420},(_,index)=>{
  const id='THC-ENC-'+String(index+1).padStart(3,'0');
  const lesson={id,title:'Fixture '+id,objective:'Verify a controlled source revision.',
    terms:[],coreScience:[],cultivationRelevance:[],measureAndRecord:[],
    misconceptions:[],evidenceLimits:[],crossLinks:[],sourceNotes:[],
    knowledgeCheck:['First question','Second question','Third question']};
  lessons.set(id,{lesson,fingerprint:fingerprintOf(lesson)});
  const file=path.join(root,id.toLowerCase()+'.json');
  writeFileSync(file,JSON.stringify(lesson));
  return file;
});
const manifest=path.join(root,'manifest.json');
writeFileSync(manifest,JSON.stringify({lessonFiles}));
const server=createServer((req,res)=>{
  const id=/^\/learn\/encyclopedia\/(thc-enc-\d{3})\/$/.exec(new URL(req.url,'http://localhost').pathname)?.[1]?.toUpperCase();
  if(!id||!lessons.has(id)){res.writeHead(404).end('Not found');return;}
  const fingerprint=id===corruptId?'000000000000000000000000':lessons.get(id).fingerprint;
  const fingerprintAttribute=id===missingId?'':' data-thc-source-fingerprint="'+fingerprint+'"';
  const host='http://127.0.0.1:'+server.address().port;
  let structured=encyclopediaStructuredDataHtml(lessons.get(id).lesson,{site:host});
  if(malformedRoutes && id==='THC-ENC-212') structured=structured.replaceAll('thc-enc-212','thc-enc-999');
  if(malformedRoutes && id==='THC-ENC-213') structured=structured.replace('</script>',',broken</script>');
  if(malformedRoutes && id==='THC-ENC-214') structured='<!--'+structured+'-->';
  res.setHeader('Content-Type',malformedRoutes&&id==='THC-ENC-215'?'text/plain':'text/html; charset=utf-8');
  res.end('<main data-thc-encyclopedia-id="'+id+'"'+fingerprintAttribute+'>Key concepts · Terms to know</main>'+structured);
});
async function run(site,report){
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['scripts/verify-wordpress-encyclopedia-full-live.mjs'],{
      cwd:process.cwd(),
      env:{...process.env,WP_SITE_URL:site,ENCYCLOPEDIA_FULL_BATCH_FILE:manifest,
        ENCYCLOPEDIA_VERIFY_CONCURRENCY:'16',ENCYCLOPEDIA_VERIFY_ATTEMPTS:'1',
        ENCYCLOPEDIA_VERIFY_REPORT:report}
    });
    let stdout='',stderr='';
    child.stdout.on('data',chunk=>stdout+=chunk);
    child.stderr.on('data',chunk=>stderr+=chunk);
    child.on('error',reject);
    child.on('close',code=>resolve({code,stdout,stderr}));
  });
}
try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const site='http://127.0.0.1:'+server.address().port;
  const positive=await run(site,path.join(root,'positive.json'));
  assert.equal(positive.code,0,positive.stderr);
  const success=JSON.parse(readFileSync(path.join(root,'positive.json'),'utf8'));
  assert.equal(success.verified,420);
  assert.equal(success.passed,true);
  corruptId='THC-ENC-210';
  const negative=await run(site,path.join(root,'negative.json'));
  assert.notEqual(negative.code,0,'wrong source fingerprint must fail acceptance');
  const failure=JSON.parse(readFileSync(path.join(root,'negative.json'),'utf8'));
  assert.equal(failure.verified,419);
  assert.equal(failure.failed,1);
  assert.equal(failure.passed,false);
  assert.equal(failure.failures[0].id,corruptId);
  assert.match(failure.failures[0].error,/source fingerprint mismatch/);
  corruptId=null;
  missingId='THC-ENC-211';
  const absent=await run(site,path.join(root,'missing.json'));
  assert.notEqual(absent.code,0,'missing source fingerprint must fail acceptance');
  const absentReport=JSON.parse(readFileSync(path.join(root,'missing.json'),'utf8'));
  assert.equal(absentReport.verified,419);
  assert.equal(absentReport.failed,1);
  assert.equal(absentReport.passed,false);
  assert.equal(absentReport.failures[0].id,missingId);
  assert.match(absentReport.failures[0].error,/source fingerprint mismatch:.*observed missing/);
  missingId=null;
  malformedRoutes=true;
  const malformed=await run(site,path.join(root,'malformed.json'));
  assert.notEqual(malformed.code,0,'wrong, invalid, commented or non-HTML lesson metadata must fail acceptance');
  const malformedReport=JSON.parse(readFileSync(path.join(root,'malformed.json'),'utf8'));
  assert.equal(malformedReport.verified,416);
  assert.equal(malformedReport.passed,false);
  assert.deepEqual(malformedReport.failures.map(row=>row.id),['THC-ENC-212','THC-ENC-213','THC-ENC-214','THC-ENC-215']);
  for(const row of malformedReport.failures.slice(0,3))assert.match(row.error,/canonical structured-data identity/);
  assert.match(malformedReport.failures[3].error,/expected HTML/);
  console.log('420-route acceptance: matching source passes; stale fingerprints and invalid lesson metadata fail');
} finally {
  await new Promise(resolve=>server.close(resolve));
  rmSync(root,{recursive:true,force:true});
}
