#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fingerprintOf } from './lib/encyclopedia-source-fingerprint.mjs';
import { visualReleaseScope } from './lib/encyclopedia-visual-release-scope.mjs';

const site=(process.env.WP_SITE_URL||'https://dtfseeds.com').replace(/\/$/,'');
const manifestPath=process.env.ENCYCLOPEDIA_FULL_BATCH_FILE||'site/wordpress/education/encyclopedia/full-420-production-batch.generated.json';
function positiveIntegerSetting(name,fallback){
  const raw=process.env[name];
  if(raw===undefined) return fallback;
  const value=Number(raw);
  if(!Number.isSafeInteger(value)||value<1) throw new Error(`Invalid ${name}: expected a positive integer, got ${JSON.stringify(raw)}`);
  return value;
}
const concurrency=positiveIntegerSetting('ENCYCLOPEDIA_VERIFY_CONCURRENCY',8);
const attempts=positiveIntegerSetting('ENCYCLOPEDIA_VERIFY_ATTEMPTS',4);
const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
const ids=(manifest.lessonFiles||[]).map(file=>{
  const match=String(file).match(/thc-enc-(\d{3})\.json$/i);
  if(!match) throw new Error(`Invalid encyclopedia lesson path in manifest: ${file}`);
  return `THC-ENC-${match[1]}`;
});
if(!ids.length) throw new Error('Publication manifest contains no lesson IDs.');
const expectedIds=Array.from({length:420},(_,index)=>`THC-ENC-${String(index+1).padStart(3,'0')}`);
const actualIds=new Set(ids);
const missing=expectedIds.filter(id=>!actualIds.has(id));
const unexpected=[...actualIds].filter(id=>!expectedIds.includes(id));
if(ids.length!==420||actualIds.size!==420||missing.length||unexpected.length){
  throw new Error(`Invalid 420-route manifest: entries=${ids.length}, unique=${actualIds.size}, missing=${missing.slice(0,15).join(',')||'none'}, unexpected=${unexpected.slice(0,15).join(',')||'none'}`);
}
// The 420-route acceptance must prove content revision parity, not only HTTP 200.
// Match the fingerprint contract used by the canonical WordPress publisher.

const scope=visualReleaseScope();
const requestedIds=scope.lessonIds??ids;
const requestedSet=new Set(requestedIds);
const requestedFiles=scope.lessonIds
  ? manifest.lessonFiles.filter(file=>requestedSet.has(path.basename(file,'.json').toUpperCase()))
  : manifest.lessonFiles;
if(requestedFiles.length!==requestedIds.length) throw new Error('Requested lesson is missing from the full publication manifest.');

const expectedFingerprints=new Map(requestedFiles.map(file=>{
  const lesson=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!requestedSet.has(lesson.id)) throw new Error(`Unexpected lesson identity in ${file}: ${lesson.id}`);
  return [lesson.id,fingerprintOf(lesson)];
}));
const queue=[...requestedIds], failures=[];
const succeeded=[];
const startedAt=new Date().toISOString();
let verified=0;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function stripHtmlComments(markup){
  // Index scanning instead of regex tag filtering: commented-out structured
  // data must never count, and regex comment/script stripping is exactly the
  // incomplete-sanitization pattern CodeQL flags (js/bad-tag-filter).
  let out='',cursor=0;
  for(;;){
    const start=markup.indexOf('<!--',cursor);
    if(start===-1){out+=markup.slice(cursor);break;}
    out+=markup.slice(cursor,start);
    const end=markup.indexOf('-->',start+4);
    if(end===-1) break;
    cursor=end+3;
  }
  return out;
}
function hasLessonStructuredData(html,id,canonicalUrl){
  const markup=stripHtmlComments(html);
  const lower=markup.toLowerCase();
  let cursor=0;
  for(;;){
    const open=lower.indexOf('<script',cursor);
    if(open===-1) break;
    const tagEnd=markup.indexOf('>',open);
    if(tagEnd===-1) break;
    const close=lower.indexOf('</script',tagEnd+1);
    if(close===-1) break;
    const attrs=markup.slice(open+7,tagEnd);
    const body=markup.slice(tagEnd+1,close);
    cursor=close+8;
    if(!/(?:^|\s)type\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json'|application\/ld\+json(?=\s|$))/i.test(attrs)) continue;
    let parsed;
    try{parsed=JSON.parse(body);}catch{continue;}
    const entries=Array.isArray(parsed?.['@graph'])?parsed['@graph']:Array.isArray(parsed)?parsed:[parsed];
    if(entries.some(entry=>[entry?.['@type']].flat().includes('LearningResource')&&
      entry.identifier===id&&entry.url===canonicalUrl&&entry.mainEntityOfPage===canonicalUrl)) return true;
  }
  return false;
}
async function verify(id){
  const slug=id.toLowerCase();
  const canonical=new URL(`${site}/learn/encyclopedia/${slug}/`);
  let last='';
  for(let attempt=1;attempt<=attempts;attempt++){
    try{
      const res=await fetch(`${canonical.href}?dtf_full_verify=${Date.now()}-${attempt}`,{headers:{'Cache-Control':'no-cache, no-store, max-age=0','Pragma':'no-cache'},redirect:'follow',signal:AbortSignal.timeout(30_000)});
      if(!res.ok) throw new Error(`HTTP ${res.status}`);
      const finalUrl=new URL(res.url);
      if(finalUrl.origin!==canonical.origin||finalUrl.pathname.replace(/\/+$/,'/')!==canonical.pathname){
        throw new Error(`unexpected redirect target: ${finalUrl.origin}${finalUrl.pathname}`);
      }
      const contentType=res.headers.get('content-type')?.split(';',1)[0].trim().toLowerCase();
      if(contentType!=='text/html') throw new Error(`expected HTML lesson, received ${contentType||'no content type'}`);
      const html=await res.text();
      if(!html.includes(`data-thc-encyclopedia-id="${id}"`)) throw new Error('missing canonical lesson marker');
      const isArticle=html.includes('data-thc-lesson-layout="encyclopedia-article-v1"');
      if(isArticle&&!html.includes('id="references"')) throw new Error('missing article references');
      if(!isArticle&&!html.includes('Key concepts · Terms to know')) throw new Error('missing key concepts / terms section');
      const observed=html.match(/data-thc-source-fingerprint=["']([0-9a-f]{24})["']/i)?.[1]||null;
      if(observed!==expectedFingerprints.get(id)) throw new Error(`canonical source fingerprint mismatch: expected ${expectedFingerprints.get(id)}, observed ${observed||'missing'}`);
      if(!hasLessonStructuredData(html,id,canonical.href)) throw new Error('canonical structured-data identity missing or invalid');
      verified+=1; succeeded.push(id); return;
    }catch(error){last=String(error?.message||error); if(attempt<attempts) await sleep(1200*attempt);}
  }
  failures.push({id,error:last});
}
async function worker(){while(queue.length){const id=queue.shift();if(id)await verify(id);}}
await Promise.all(Array.from({length:concurrency},()=>worker()));
const evidencePath=process.env.ENCYCLOPEDIA_VERIFY_REPORT;
if(evidencePath){
  const report={schemaVersion:1,sourceRevision:process.env.GITHUB_SHA||null,site,startedAt,finishedAt:new Date().toISOString(),releaseMode:scope.mode,expected:requestedIds.length,verified,failed:failures.length,passed:failures.length===0&&verified===requestedIds.length,successfulIds:succeeded.sort(),failures:failures.sort((a,b)=>a.id.localeCompare(b.id))};
  fs.mkdirSync(path.dirname(evidencePath),{recursive:true});
  fs.writeFileSync(evidencePath,JSON.stringify(report,null,2)+'\n');
}
if(failures.length||verified!==requestedIds.length){console.error(`Authorized encyclopedia live verification failed: ${failures.length}/${requestedIds.length} route(s).`);for(const row of failures.slice(0,80))console.error(` - ${row.id}: ${row.error}`);process.exit(1);}
console.log(`Authorized encyclopedia live verification PASS: ${verified}/${requestedIds.length} canonical lesson routes.`);
