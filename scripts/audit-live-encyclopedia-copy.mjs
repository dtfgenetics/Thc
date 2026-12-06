#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { readCanonicalEncyclopediaLessons } from './lib/encyclopedia-canonical-lessons.mjs';
import { effectiveLessonAssessment } from './lib/encyclopedia-assessment-v2.mjs';
import { loadEncyclopediaRegistry } from './lib/encyclopedia-registry.mjs';

const BASE_URL=(process.env.DTF_SITE_URL||'https://dtfseeds.com').replace(/\/$/,'');
const OUT='live-encyclopedia-copy-audit.json';
const boundedInt=(value,fallback,min,max)=>{const n=Number(value);return Number.isFinite(n)&&value!==undefined?Math.max(min,Math.min(max,Math.trunc(n))):fallback;};
const CONCURRENCY=boundedInt(process.env.ENC_LIVE_AUDIT_CONCURRENCY,2,1,4);
const FRESH=process.env.ENC_LIVE_AUDIT_FRESH==='1';
let haltedReason=null;
const TIMEOUT=boundedInt(process.env.ENC_LIVE_AUDIT_TIMEOUT_MS,25000,5000,60000);
const ATTEMPTS=boundedInt(process.env.ENC_LIVE_AUDIT_ATTEMPTS,2,1,3);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

const registryState=loadEncyclopediaRegistry(process.cwd());
const entries=registryState.entries;
const canonical=readCanonicalEncyclopediaLessons(process.cwd());
const canonicalById=new Map(canonical.map(lesson=>[lesson.id,lesson]));
const fingerprintOf=a=>createHash('sha256').update(JSON.stringify({id:a.id,title:a.title,objective:a.objective,terms:a.terms,coreScience:a.coreScience,cultivationRelevance:a.cultivationRelevance,measureAndRecord:a.measureAndRecord,misconceptions:a.misconceptions,evidenceLimits:a.evidenceLimits,crossLinks:a.crossLinks,sourceNotes:a.sourceNotes,assessment:effectiveLessonAssessment(a).prompts})).digest('hex').slice(0,24);
if(registryState.coreCount!==420) throw new Error(`Expected protected 420-entry core; found ${registryState.coreCount}`);
if(canonical.length!==registryState.totalCount) throw new Error(`Expected ${registryState.totalCount} registered canonical lessons; found ${canonical.length}`);

const defects=[
  {id:'malformed-source-label',re:/\b(?:Open|ppen) sourc(?:\b|ee\b)|\bsourcee\b|\babstracte\b/i},
  {id:'generic-misconception-placeholder',re:/Correction:\s*See the (?:controlled )?lesson evidence and context\.?/i},
  {id:'joined-claim-boundary',re:/[.!?](?:Claim|Misconception|Correction):/i},
  {id:'non-certification-assessment',re:/\bCheck your reasoning\b/i}
];

const normalizeForCompare=value=>String(value??'')
  .toLowerCase()
  .replace(/[\u2018\u2019]/g,"'")
  .replace(/[\u201c\u201d]/g,'"')
  .replace(/[\u2013\u2014]/g,'-')
  .replace(/\s+/g,' ')
  .trim();

function canonicalContentDefects(lesson,text){
  if(!lesson) return [];
  const haystack=normalizeForCompare(text);
  const missing=[];
  for(const [index,paragraph] of (lesson.coreScience||[]).entries()){
    const needle=normalizeForCompare(paragraph);
    if(needle && !haystack.includes(needle)) missing.push(`core-science-${index+1}-missing`);
  }
  for(const [index,row] of (lesson.misconceptions||[]).entries()){
    const raw=typeof row==='string'?row:`${row?.claim||row?.misconception||''}: ${row?.correction||row?.explanation||''}`;
    const parts=String(raw).split(':');
    const claim=normalizeForCompare(parts.shift()||'');
    const correction=normalizeForCompare(parts.join(':'));
    if(claim && !haystack.includes(claim)) missing.push(`misconception-${index+1}-claim-missing`);
    if(correction && !haystack.includes(correction)) missing.push(`misconception-${index+1}-correction-missing`);
  }
  return missing;
}

function decodeHtml(value=''){
  return String(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ')
    .replace(/<[^>]+>/g,' ')
    .replaceAll('&nbsp;',' ')
    .replaceAll('&amp;','&')
    .replaceAll('&quot;','"')
    .replaceAll('&#39;',"'")
    .replace(/&#(?:8216|8217);/g,"'")
    .replace(/&#(?:8220|8221);/g,'"')
    .replace(/&#(?:8211|8212);/g,'-')
    .replace(/&#x(?:2018|2019);/gi,"'")
    .replace(/&#x(?:201c|201d);/gi,'"')
    .replace(/&#x(?:2013|2014);/gi,'-')
    .replace(/\s+/g,' ')
    .trim();
}

async function fetchRoute(id){
  const lesson=canonicalById.get(id);
  const expectedFingerprint=lesson?fingerprintOf(lesson):null;
  const slug=id.toLowerCase();
  let lastError='';
  for(let attempt=1;attempt<=ATTEMPTS;attempt++){
    const url=`${BASE_URL}/learn/encyclopedia/${slug}/`+(FRESH?`?dtf_live_copy_audit=${Date.now()}-${attempt}`:'');
    if(haltedReason) return {id,url,status:0,live:false,defects:['audit-deferred'],attempts:attempt-1,error:haltedReason,passed:false};
    try{
      const response=await fetch(url,{
        redirect:'follow',
        signal:AbortSignal.timeout(TIMEOUT),
        headers:{
          'user-agent':'DTF-Encyclopedia-Live-Copy-Audit/2.0',
          ...(FRESH?{'cache-control':'no-cache, no-store, max-age=0',pragma:'no-cache'}:{})
        }
      });
      if([429,503].includes(response.status)) {
        haltedReason=`Production returned HTTP ${response.status}; remaining requests deferred`;
        if(response.body) await response.body.cancel().catch(()=>{});
        return {id,url,status:response.status,live:false,defects:['server-overload'],attempts:attempt,error:haltedReason,passed:false};
      }
      const body=await response.text();
      const text=decodeHtml(body);
      const fingerprintMatch=body.match(/data-thc-source-fingerprint=["']([0-9a-f]{24})["']/i);
      const liveFingerprint=fingerprintMatch?.[1]||null;
      const structuredDataPassed=response.status!==200 || (
        body.includes('application/ld+json') &&
        body.includes('"LearningResource"') &&
        body.includes('"Article"') &&
        body.includes('"BreadcrumbList"') &&
        body.includes('"identifier":"'+id+'"')
      );
      const matched=defects.filter(d=>d.re.test(text));
      const found=matched.map(d=>d.id);
      if(response.status===200) found.push(...canonicalContentDefects(lesson,text));
      if(response.status===200&&expectedFingerprint&&liveFingerprint!==expectedFingerprint) found.push(liveFingerprint?'source-fingerprint-mismatch':'source-fingerprint-missing');
      const defectSnippets=matched.map(d=>{
        const match=text.match(d.re);
        const index=match?.index??-1;
        const snippetStart=Math.max(0,index-240);
        const snippetEnd=Math.min(text.length,index+(match?.[0]?.length||0)+240);
        return {id:d.id,snippet:index>=0?text.slice(snippetStart,snippetEnd):null};
      });
      if(response.status===200||response.status===404){
        return {id,url,status:response.status,live:response.status===200,expectedFingerprint,liveFingerprint,fingerprintMatch:response.status===200?liveFingerprint===expectedFingerprint:null,structuredDataPassed,defects:found,defectSnippets,attempts:attempt,passed:response.status===200&&found.length===0&&structuredDataPassed};
      }
      lastError=`HTTP ${response.status}`;
    }catch(error){
      lastError=error instanceof Error?error.message:String(error);
    }
    if(attempt<ATTEMPTS&&!haltedReason) await sleep(1500*2**(attempt-1));
  }
  const url=`${BASE_URL}/learn/encyclopedia/${slug}/`;
  return {id,url,status:0,live:false,defects:['fetch-failure'],attempts:ATTEMPTS,error:lastError,passed:false};
}

const results=new Array(entries.length);
let next=0;
async function worker(){
  while(true){
    const index=next++;
    if(index>=entries.length) return;
    results[index]=await fetchRoute(entries[index].id);
  }
}
await Promise.all(Array.from({length:CONCURRENCY},()=>worker()));

const live=results.filter(r=>r.live);
const failures=results.filter(r=>!r.passed);
const report={
  generatedAt:new Date().toISOString(),
  baseUrl:BASE_URL,
  controlledEntries:entries.length,
  cacheMode:FRESH?'fresh':'normal',
  haltedReason,
  deferredRoutes:results.filter(r=>r.defects.includes('audit-deferred')).length,
  livePages:live.length,
  missing404:results.filter(r=>r.status===404).length,
  failures:failures.length,
  fingerprintVerified:results.filter(r=>r.live&&r.fingerprintMatch===true).length,
  fingerprintMissingOrMismatched:results.filter(r=>r.live&&r.fingerprintMatch!==true).length,
  structuredDataVerified:results.filter(r=>r.live&&r.structuredDataPassed).length,
  structuredDataMissingOrInvalid:results.filter(r=>r.live&&!r.structuredDataPassed).length,
  defectCounts:{...Object.fromEntries(defects.map(d=>[d.id,failures.filter(r=>r.defects.includes(d.id)).length])),sourceFingerprintMissing:failures.filter(r=>r.defects.includes('source-fingerprint-missing')).length,sourceFingerprintMismatch:failures.filter(r=>r.defects.includes('source-fingerprint-mismatch')).length},
  failedRoutes:failures,
  passed:failures.length===0
};
await writeFile(OUT,JSON.stringify(report,null,2)+'\n','utf8');
console.log(JSON.stringify(report,null,2));
if(!report.passed) process.exitCode=1;
