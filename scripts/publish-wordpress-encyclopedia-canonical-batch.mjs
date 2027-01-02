import { inspectLessonCrossLinks } from './lib/encyclopedia-crosslinks.mjs';
import { splitMisconceptionPair } from './lib/encyclopedia-copy-pair.mjs';
import { prose } from './lib/encyclopedia-instructional-depth.mjs';
import { displaySourceNote } from './lib/encyclopedia-source-note-display.mjs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fingerprintOf } from './lib/encyclopedia-source-fingerprint.mjs';
import { learnerFacingWorkedExampleFor } from './lib/encyclopedia-worked-examples.mjs';
import { encyclopediaStructuredDataHtml } from './lib/encyclopedia-structured-data.mjs';
import { loadEncyclopediaRegistry } from './lib/encyclopedia-registry.mjs';
import { encyclopediaArticleHtml, hasArticle, validateArticle } from './lib/encyclopedia-article.mjs';
import { preserveExistingLessonVisual } from './lib/encyclopedia-visual-preservation.mjs';

const articleAssetBase=process.env.ENCYCLOPEDIA_ASSET_BASE||'https://raw.githubusercontent.com/dtfgenetics/Thc/main/site/wordpress/assets/';
const site=(process.env.WP_SITE_URL||'https://dtfseeds.com').replace(/\/$/,'');
const user=process.env.WP_API_USERNAME;
const pass=process.env.WP_API_PASSWORD;
const input=process.env.ENCYCLOPEDIA_BATCH_FILE||'site/wordpress/education/encyclopedia/volume01-batch02.json';
const backupRoot=process.env.BACKUP_ROOT||'/tmp/dtf-encyclopedia-production';
if(!user||!pass) throw new Error('Missing WordPress API credentials.');
const auth=Buffer.from(`${user}:${pass}`).toString('base64');
const batch=JSON.parse(await readFile(input,'utf8'));
const registryState=loadEncyclopediaRegistry(process.cwd());
const registryById=new Map(registryState.entries.map(entry=>[entry.id,entry]));
const registryTitleById=new Map(registryState.entries.map(entry=>[entry.id,String(entry.title||entry.displayTitle||entry.id)]));
let publicationCeiling=420;
try{
  const currentBatch=JSON.parse(await readFile('site/wordpress/education/encyclopedia/current-production-batch.json','utf8'));
  const publishedNumbers=(currentBatch.lessonFiles||[])
    .map(file=>Number(String(file).match(/thc-enc-(\d{3,})\.json$/i)?.[1]||0))
    .filter(Number.isFinite);
  publicationCeiling=Math.max(420,...publishedNumbers);
}catch{
  // Keep the protected core ceiling if the current production pointer is unavailable.
}
if(!Array.isArray(batch.lessonFiles)||!batch.lessonFiles.length) throw new Error('Batch has no lessonFiles.');
if(batch.publicationAuthorized===false||batch.status==='blocked_external_review'){
  throw new Error(`Batch ${batch.batch||input} is review-only and not authorized for publication.`);
}

const malformedPublicCopy=/\b(?:Open|ppen) sourc(?:\b|ee\b)|\bsourcee\b|\babstracte\b/i;
const genericMisconceptionPlaceholder=/see the (controlled )?lesson evidence and context/i;
const textValue=value=>typeof value==='string'?value:(value&&typeof value==='object'?JSON.stringify(value):'');
function assertPublicationCopyClean(lesson){
  const badSource=(Array.isArray(lesson.sourceNotes)?lesson.sourceNotes:[]).find(note=>malformedPublicCopy.test(textValue(note)));
  if(badSource) throw new Error(`${lesson.id} contains malformed public source copy and cannot be published: ${textValue(badSource).slice(0,120)}`);
  const badMisconception=(Array.isArray(lesson.misconceptions)?lesson.misconceptions:[]).find(row=>genericMisconceptionPlaceholder.test(textValue(row)));
  if(badMisconception) throw new Error(`${lesson.id} contains placeholder misconception copy and cannot be published.`);
}

const ownerOverrideIds=new Set(Array.isArray(batch.ownerOverrideLessonIds)?batch.ownerOverrideLessonIds:[]);
if(ownerOverrideIds.size && batch.ownerPublicationOverride!==true) throw new Error('Owner override lesson IDs require ownerPublicationOverride=true.');

const sourceRegistryById=new Map();
const loadedSourceRegisters=new Set();
async function loadSourceRegisterForLessonFile(file){
  const volumeDir=path.dirname(path.dirname(file));
  const registerPath=path.join(volumeDir,'source-register.json');
  if(loadedSourceRegisters.has(registerPath)) return;
  loadedSourceRegisters.add(registerPath);
  try{
    const register=JSON.parse(await readFile(registerPath,'utf8'));
    for(const source of Array.isArray(register.sources)?register.sources:[]){
      if(source?.id) sourceRegistryById.set(String(source.id),source);
    }
  }catch(error){
    if(error?.code!=='ENOENT') throw error;
  }
}

const lessons=[];
for(const file of batch.lessonFiles){
  const lesson=JSON.parse(await readFile(file,'utf8'));
  if(!/^THC-ENC-\d{3,}$/.test(lesson.id)) throw new Error(`Invalid lesson ID in ${file}`);
  if(!lesson.title||!lesson.objective||!Array.isArray(lesson.coreScience)||lesson.coreScience.length<2) throw new Error(`Incomplete canonical lesson ${lesson.id}`);
  const ownerOverride=ownerOverrideIds.has(lesson.id);
  if(ownerOverride){
    if(!String(lesson.reviewControl?.releaseTimeReview||'').startsWith('completed_')) throw new Error(`${lesson.id}: owner publication override requires completed releaseTimeReview`);
    if(lesson.reviewControl?.independentApproval===true) throw new Error(`${lesson.id}: owner publication override cannot stand in for independent approval`);
    if(lesson.reviewControl?.safetyHold===true||lesson.safetyHold===true) throw new Error(`${lesson.id}: explicit safety hold cannot be overridden`);
  }
  if(lesson.reviewControl?.publicationAuthorized===false && !ownerOverride){
    throw new Error(`${lesson.id} is blocked from publication by reviewControl.publicationAuthorized=false`);
  }
  assertPublicationCopyClean(lesson);
  if(hasArticle(lesson)){
    const errors=validateArticle(lesson,new Set(registryById.keys()));
    if(errors.length) throw new Error(`${lesson.id} article is invalid: ${errors.join('; ')}`);
  }
  await loadSourceRegisterForLessonFile(file);
  lessons.push({...lesson,_sourceFile:file});
}

const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

const stableSlug=id=>id.toLowerCase();
const list=a=>`<ul class="thc-list">${(Array.isArray(a)?a:[]).map(x=>`<li>${esc(prose(x))}</li>`).join('')}</ul>`;
const glossaryHref=term=>'/learn/glossary/?term='+encodeURIComponent(String(term||'').trim());
const terms=a=>`<dl class="thc-terms">${(a||[]).map(x=>{const term=String(x?.term||x||'').trim();const definition=String(x?.definition||'').trim();return `<div><dt><a href="${esc(glossaryHref(term))}">${esc(term)}</a></dt><dd>${esc(definition)}</dd></div>`}).join('')}</dl>`;
const sourceNotesHtml=a=>{
  const notes=sourceNotes(a);
  if(!notes.length) return '<p class="thc-empty-state">No public source notes are attached to this release.</p>';
  return '<ol class="thc-sources">'+notes.map(note=>{
    const raw=String(note||'').trim();
    const source=sourceRegistryById.get(raw);
    if(source){
      const title=esc(source.title||source.id||raw);
      const location=String(source.location||'').trim();
      const limitation=String(source.useAndLimitation||'').trim();
      const locationHtml=/^https:\/\//i.test(location)?`<a class="thc-source-link" href="${esc(location)}" rel="noopener noreferrer">Open source ↗</a>`:(location?`<span class="thc-source-location">${esc(location)}</span>`:'');
      return `<li><div class="thc-source-head"><strong>${title}</strong><span class="thc-source-id">${esc(source.id||raw)}</span></div>${limitation?`<p>${esc(limitation)}</p>`:''}${locationHtml}</li>`;
    }
    const escaped=esc(displaySourceNote(raw));
    const linked=escaped.replace(/(https:\/\/[^\s<]+)/g,url=>`<a href="${url.replace(/[),.;]+$/,'')}" rel="noopener noreferrer">${url.replace(/[),.;]+$/,'')}</a>`);
    return '<li>'+linked+'</li>';
  }).join('')+'</ol>';
};
const relatedIds=a=>inspectLessonCrossLinks(a?.crossLinks,registryById,a?.id).ids.slice(0,8);
const relatedLessonsHtml=a=>{
  const ids=relatedIds(a);
  if(!ids.length) return '<p class="thc-empty-state">No directly mapped related lessons are available for this entry yet.</p>';
  return '<div class="thc-related-grid">'+ids.map(id=>`<a class="thc-related-card" href="/learn/encyclopedia/${id.toLowerCase()}/"><span>${esc(id)}</span><strong>${esc(registryTitleById.get(id)||id)}</strong></a>`).join('')+'</div>';
};
const reviewNoticeHtml=a=>{
  const sources=sourceNotes(a?.sourceNotes);
  const summary=sources.length
    ? 'This lesson includes source notes and evidence limitations. Check cited methods, populations, and conditions before applying quantitative ranges or causal claims.'
    : 'Source notes are not attached to this release. Quantitative ranges and causal claims should not be treated as verified without supporting evidence.';
  return `<div class="thc-review-note" role="note"><strong>Evidence and limitations:</strong> ${esc(summary)}</div>`;
};
const downloadsHtml=a=>{
  const approved=(Array.isArray(a?.downloads)?a.downloads:[]).filter(x=>x&&x.status==='approved'&&x.publicRoute);
  if(!approved.length) return '<details class="thc-disclosure thc-downloads"><summary><h2 id="downloads">Downloads</h2></summary><div class="thc-disclosure-body"><p class="thc-empty-state">No lesson-specific download is approved for this release. Use browser print/save-to-PDF when you need an offline reading copy.</p><p>Expand the sections you want to include before printing or saving.</p></div></details>';
  return '<details class="thc-disclosure thc-downloads"><summary><h2 id="downloads">Downloads</h2></summary><div class="thc-disclosure-body"><div class="thc-tools">'+approved.map(x=>`<a href="${esc(x.publicRoute)}" download>${esc(x.title||x.resourceId||'Download')}<span>↓</span></a>`).join('')+'</div><p>Expand the sections you want to include before printing or saving.</p></div></details>';
};
const records=a=>`<div class="thc-records">${(a||[]).map((x,i)=>{if(x&&typeof x==='object')return `<article><h3>${esc(x.field||`Record ${i+1}`)}</h3><p>${esc(x.requirement||x.description||'')}</p></article>`;return `<article><h3>Record ${i+1}</h3><p>${esc(x)}</p></article>`}).join('')}</div>`;
const misconceptionPairs=a=>(a||[]).map(x=>{if(x&&typeof x==='object'){return [String(x.claim||x.misconception||'').trim(),String(x.correction||x.explanation||'').trim()]};const s=String(x);const pair=splitMisconceptionPair(s);return pair?[pair.claim,pair.correction]:[s.trim(),''];}).filter(([claim])=>claim);
const paired=a=>`<ol class="thc-paired" aria-label="Misconceptions and scientific corrections">${a.map(([claim,correction])=>`<li><p><strong>Misconception:</strong> ${esc(claim)}</p>${correction?`<p><strong>Correction:</strong> ${esc(correction)}</p>`:''}</li>`).join('')}</ol>`;
const evidence=a=>Array.isArray(a)?a:[a].filter(Boolean);
const sourceNotes=a=>Array.isArray(a)?a:[];
const practicalResources=a=>(Array.isArray(a?.practicalResources)?a.practicalResources:[]).filter(x=>x&&x.status==='approved'&&x.publicRoute);
const practicalResourcesHtml=a=>{const rows=practicalResources(a);return rows.length?`<details class="thc-disclosure thc-practical"><summary><h2 id="practical-resources">Practical resources</h2></summary><div class="thc-disclosure-body"><div class="thc-tools">${rows.map(x=>`<a href="${esc(x.publicRoute)}">${esc(x.title||x.resourceId)}<span>→</span></a>`).join('')}</div></div></details>`:''};
const workedExample=a=>learnerFacingWorkedExampleFor(a.id);
const workedExampleHtml=a=>{
  const ex=workedExample(a);
  if(!ex) return '';
  return `<details class="thc-example"><summary id="worked-example"><strong>Worked example:</strong> ${esc(ex.title)}</summary><div class="thc-example-body"><p><strong>Scenario:</strong> ${esc(ex.scenario)}</p><h3>Reasoning path</h3>${list(ex.reasoningPath||[])}<h3>Evidence to collect</h3>${list(ex.evidenceToCollect||[])}<h3>Interpretation pitfalls</h3>${list(ex.weakAnswerPatterns||[])}<p><strong>Verification:</strong> ${esc(ex.verification)}</p><p><strong>Applicability boundary:</strong> ${esc(ex.boundary)}</p></div></details>`;
};

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const requestAttempts=Math.max(1,Math.min(3,Math.trunc(Number(process.env.WP_API_RETRY_ATTEMPTS)||3)));
const writeDelayMs=Math.max(0,Number(process.env.WP_WRITE_DELAY_MS||600));
const retryableStatus=status=>[408,425,429,502,503,504].includes(status);
const canRetryRequest=(method)=>method==='GET';
const retryDelayMs=(attempt,retryAfter)=>{
  const retryAfterSeconds=Number(retryAfter||0);
  if(Number.isFinite(retryAfterSeconds)&&retryAfterSeconds>0) return Math.min(60000,retryAfterSeconds*1000);
  return Math.min(30000,1500*(2**(attempt-1)));
};
async function request(endpoint,{method='GET',body}={}){
  const url=`${site}/wp-json/wp/v2${endpoint}`;
  const maxAttempts=canRetryRequest(method)?requestAttempts:1;
  for(let attempt=1;attempt<=maxAttempts;attempt++){
    let res;
    try{
      res=await fetch(url,{method,redirect:'error',headers:{Authorization:`Basic ${auth}`,'Content-Type':'application/json','Cache-Control':'no-cache, no-store, max-age=0','Pragma':'no-cache'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30_000)});
    }catch(error){
      if(attempt===maxAttempts) throw new Error(`${method} ${endpoint} network failure after ${attempt} attempt(s): ${error?.message||error}`);
      const delay=retryDelayMs(attempt);
      console.warn(`${method} ${endpoint} network failure on attempt ${attempt}/${maxAttempts}; retrying in ${delay}ms: ${error?.message||error}`);
      await sleep(delay);
      continue;
    }
    const text=await res.text(); let parsed;
    try{parsed=text?JSON.parse(text):null;}catch{parsed=text;}
    if(res.ok) return {data:parsed,headers:res.headers};
    const detail=typeof parsed==='string'?parsed.slice(0,800):JSON.stringify(parsed).slice(0,800);
    if(!retryableStatus(res.status)||attempt===maxAttempts){
      throw new Error(`${method} ${endpoint} failed ${res.status} after ${attempt} attempt(s): ${detail}`);
    }
    const delay=retryDelayMs(attempt,res.headers.get('retry-after'));
    console.warn(`${method} ${endpoint} returned retryable ${res.status} on attempt ${attempt}/${maxAttempts}; retrying in ${delay}ms`);
    await sleep(delay);
  }
  throw new Error(`${method} ${endpoint} exhausted retry loop unexpectedly`);
}
async function wp(endpoint,opts){return (await request(endpoint,opts)).data;}
async function findPage(slug,parent=null){
  const rows=await wp(`/pages?slug=${encodeURIComponent(slug)}&context=edit&status=publish&per_page=100`);
  return rows.find(x=>parent===null||Number(x.parent)===Number(parent))||null;
}
async function allChildren(parent){
  const out=[];
  for(let page=1;;page++){
    const rows=await wp(`/pages?parent=${parent}&context=edit&status=publish&per_page=100&page=${page}&orderby=slug&order=asc`);
    out.push(...rows);
    if(rows.length<100) break;
  }
  return out;
}

const backups=[];
async function upsertPage({slug,title,parent,content,excerpt=''}){
  const existing=await findPage(slug,parent);
  content=preserveExistingLessonVisual({slug,existingRaw:String(existing?.content?.raw||''),content});
  const payload={slug,title,status:'publish',parent,content,excerpt,comment_status:'closed'};

  if(existing){
    // Rendered values are not authoritative for edit comparisons or rollback.
    for(const field of ['title','content','excerpt']){
      if(typeof existing[field]?.raw!=='string') throw new Error(`Cannot snapshot raw ${field} for WordPress page ${existing.id}.`);
    }
    const currentContent=existing.content.raw;
    const currentTitle=String(existing.title.raw).replace(/<[^>]+>/g,'').trim();
    const currentExcerpt=String(existing.excerpt.raw).replace(/<[^>]+>/g,'').trim();
    const desiredTitle=String(title).replace(/<[^>]+>/g,'').trim();
    const desiredExcerpt=String(excerpt).replace(/<[^>]+>/g,'').trim();
    const unchanged=
      currentContent===String(content) &&
      currentTitle===desiredTitle &&
      currentExcerpt===desiredExcerpt &&
      String(existing.status||'')==='publish' &&
      Number(existing.parent||0)===Number(parent||0) &&
      String(existing.comment_status||'closed')==='closed';

    if(unchanged){
      return existing;
    }
  }

  if(existing){
    const pageId=Number(existing.id);
    if(!Number.isSafeInteger(pageId)||pageId<=0) throw new Error('Cannot snapshot an invalid WordPress page ID.');
    // Snapshot only fields this publisher overwrites. Do not copy edit-only metadata
    // (such as passwords) into the failure artifact.
    const snapshot={id:pageId,slug:existing.slug,status:existing.status,parent:existing.parent,comment_status:existing.comment_status};
    for(const field of ['title','content','excerpt']){
      if(typeof existing[field]?.raw!=='string') throw new Error(`Cannot snapshot raw ${field} for WordPress page ${pageId}.`);
      snapshot[field]={raw:existing[field].raw};
    }
    // Persist before sending the POST: later pages or the concluding read can fail.
    await writeFile(path.join(backupDir,`pre-write-page-${pageId}.json`),JSON.stringify(snapshot,null,2),{flag:'wx',flush:true});
    backups.push(snapshot);
  }
  const result=existing?await wp(`/pages/${existing.id}`,{method:'POST',body:payload}):await wp('/pages',{method:'POST',body:payload});
  if(writeDelayMs>0) await sleep(writeDelayMs);
  return result;
}

const toolLinksFor=(a)=>{
  const n=Number(a.number||String(a.id||'').match(/(\d{3,})$/)?.[1]||0);
  const part=Number(registryById.get(a.id)?.part||Math.max(1,Math.ceil(n/20)));
  const links=[];
  const add=(label,href)=>{if(!links.some(x=>x.href===href))links.push({label,href})};
  if([3,5,7].includes(part)){add('Water Quality Lab','/water-quality-lab/');add('pH reference','/ph-meter/');add('EC / TDS reference','/tds-meter/')}
  if([5,6].includes(part)){add('VPD Chart','/vpd-chart/');add('PPFD / DLI Tool','/ppfd-chart/');add('Environmental Control','/environment-control/')}
  if([3,7].includes(part)){add('Irrigation & Dryback Lab','/dryback-lab/');add('Fertigation Lab','/fertigation-lab/');add('Root-Zone Temperature','/root-zone-temperature/')}
  if([1,4,10,11,12,14,15,16,17].includes(part))add('3D Plant Atlas','/atlas/');
  if([12,13].includes(part))add('Terpene Atlas','/terpene-atlas/');
  if([14,15,16,17].includes(part)){add('THC Grow Doc','/thc-grow-doc/');add('IPM Scout','/ipm-scout/')}
  if([18].includes(part))add('Dry & Cure Lab','/dry-cure-lab/');
  if([8,20].includes(part))add('Breeding & Pedigree Builder','/breeder-pedigree/');
  if([2,9,10,11,18,19].includes(part))add('Grow Cycle Planner','/grow-planner/');
  add('GrowLens','/growlens/');
  return links.slice(0,5);
};
const toolLinksHtml=(a)=>{
  const links=toolLinksFor(a);
  return links.length?'<div class="thc-tools">'+links.map(x=>`<a href="${esc(x.href)}">${esc(x.label)}<span>→</span></a>`).join('')+'</div>':'';
};
const lessonNav=(a)=>{
  const n=Number(a.number||String(a.id||'').match(/(\d{3,})$/)?.[1]||0);
  const prevId='THC-ENC-'+String(n-1).padStart(3,'0');
  const prev=n>1?`<a href="/learn/encyclopedia/thc-enc-${String(n-1).padStart(3,'0')}/"><span>← Previous</span><strong>${esc(registryTitleById.get(prevId)||prevId)}</strong></a>`:'<span></span>';
  const nextId='THC-ENC-'+String(n+1).padStart(3,'0');
  const next=n<publicationCeiling?`<a href="/learn/encyclopedia/thc-enc-${String(n+1).padStart(3,'0')}/"><span>Next →</span><strong>${esc(registryTitleById.get(nextId)||nextId)}</strong></a>`:'<a href="/learn/encyclopedia/">Browse all topics →</a>';
  return `<nav class="thc-lesson-nav" aria-label="Encyclopedia lesson navigation">${prev}${next}</nav>`;
};
const linkedCrossRefs=(values)=>relatedLessonsHtml({id:'',crossLinks:values});

const css=`<style>
.thc-ency{--green:#133c26;--leaf:#1d6b3a;--ink:#183524;--muted:#587064;--line:#dbe8df;--soft:#f4f8f5;--gold:#d6b85f;color:var(--ink);background:#fff;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}.thc-ency *{box-sizing:border-box}.thc-ency a:focus-visible,.thc-ency summary:focus-visible{outline:3px solid #8fb83f;outline-offset:3px}.thc-wrap{max-width:1180px;margin:auto;padding:0 22px}.thc-breadcrumbs{font-size:.9rem;color:#d6e5dc;margin-bottom:18px}.thc-breadcrumbs a{color:#fff;text-underline-offset:3px}.thc-hero{background:radial-gradient(circle at 86% 15%,rgba(214,184,95,.2),transparent 28%),linear-gradient(135deg,#0b2918,#194c2d);color:#fff;padding:54px 0 44px}.thc-kicker{font-weight:900;letter-spacing:.12em;text-transform:uppercase;color:#d9ef82;font-size:.78rem}.thc-hero h1{max-width:18ch;font-size:clamp(2.2rem,5vw,4.4rem);line-height:1.02;margin:.22em 0 .35em;letter-spacing:-.03em;text-wrap:balance}.thc-hero p{max-width:780px;font-size:1.08rem;line-height:1.7;color:#e0ece4}.thc-nav{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px}.thc-btn{display:inline-block;padding:11px 16px;border-radius:999px;text-decoration:none!important;font-weight:900;background:#d6ec77;color:#15351f!important}.thc-btn.alt{background:#fff;color:#1b5b33!important;border:1px solid var(--line)}.thc-content{padding:36px 0 64px}.thc-layout{display:grid;grid-template-columns:minmax(0,760px) minmax(260px,320px);gap:42px;align-items:start;justify-content:space-between}.thc-main{min-width:0;overflow-wrap:anywhere}.thc-main>p,.thc-main>.thc-list,.thc-main>.thc-sources{max-width:72ch}.thc-main h2{scroll-margin-top:24px}.thc-main p{overflow-wrap:break-word}.thc-main figure{max-width:100%;margin:1.5rem 0}.thc-main figure img{max-width:100%;height:auto}.thc-main figcaption{font-size:.9rem;line-height:1.55;color:var(--muted)}.thc-aside{position:sticky;top:18px;display:grid;gap:14px}.thc-panel{background:var(--soft);border:1px solid var(--line);border-radius:18px;padding:18px}.thc-panel h2,.thc-panel h3{margin:.05rem 0 .65rem}.thc-panel p{margin:.35rem 0;color:var(--muted)}.thc-badge{display:inline-flex;background:#e9f4ec;border:1px solid #c9dfcf;color:#245a35;border-radius:999px;padding:7px 11px;font-weight:850;font-size:.8rem}.thc-content h2{font-size:clamp(1.35rem,2vw,1.7rem);line-height:1.2;margin:2.2rem 0 .8rem}.thc-content p,.thc-list,.thc-sources{line-height:1.78;color:#3d5a49}.thc-list,.thc-sources{padding-left:1.35rem}.thc-sources li+li{margin-top:1rem}.thc-sources a{overflow-wrap:anywhere}.thc-source-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.thc-source-head strong{color:#183524}.thc-source-id{flex:none;font-size:.72rem;font-weight:900;letter-spacing:.04em;color:#587064;background:#edf3ef;border:1px solid var(--line);border-radius:999px;padding:3px 7px}.thc-sources p{margin:.35rem 0 .45rem;line-height:1.6}.thc-source-link{font-weight:850;color:#1b6538;text-underline-offset:3px}.thc-source-location{font-size:.9rem;color:#587064}.thc-terms,.thc-records,.thc-paired,.thc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}.thc-terms>div,.thc-records article,.thc-paired>li,.thc-card{background:var(--soft);border:1px solid var(--line);border-radius:16px;padding:17px}.thc-paired{padding-left:1.6rem}.thc-paired>li::marker{font-weight:900;color:var(--green)}.thc-paired>li p{margin:.25rem 0;line-height:1.6}.thc-terms dt,.thc-records h3{font-weight:900;margin:0 0 5px}.thc-terms dt a{color:#174f2d;text-underline-offset:3px}.thc-terms dd{margin:0;color:var(--muted);line-height:1.55}.thc-records h3{font-size:1rem}.thc-records p{margin:0}.thc-note,.thc-review-note{background:#f2f7e8;border-left:5px solid #9ab93c;padding:18px 20px;margin:22px 0;border-radius:0 14px 14px 0}.thc-review-note{background:#f8f5e8;border-color:#d6b85f;line-height:1.65}.thc-empty-state{padding:16px 18px;background:#f7f9f7;border:1px dashed #bfd0c4;border-radius:14px;color:#4d6558}.thc-toc{margin:24px 0;padding:18px;border:1px solid var(--line);border-radius:16px;background:#fbfcfb}.thc-toc strong{display:block;margin-bottom:8px}.thc-toc ol{columns:2;gap:30px;margin:0;padding-left:1.25rem}.thc-toc li{break-inside:avoid;margin:.35rem 0}.thc-toc a{color:#1b6538;font-weight:750;text-underline-offset:3px}.thc-related-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.thc-related-card{display:grid;gap:5px;padding:14px 15px;border:1px solid var(--line);border-radius:14px;background:#fff;text-decoration:none!important;color:#183524}.thc-related-card span{font-size:.78rem;font-weight:900;letter-spacing:.05em;color:#1d6b3a}.thc-related-card:hover{border-color:#8db79a;background:#f8fbf8}.thc-example{margin:24px 0;border:1px solid var(--line);border-radius:16px;background:#fff;overflow:hidden}.thc-example summary{cursor:pointer;padding:16px 18px;background:var(--soft);font-weight:850}.thc-example-body{padding:18px}.thc-rationales{display:grid;gap:10px;margin:14px 0 24px}.thc-rationale{border:1px solid var(--line);border-radius:14px;background:#fff;overflow:hidden}.thc-rationale summary{cursor:pointer;padding:14px 16px;background:#f8faf8;font-weight:800}.thc-rationale-body{padding:4px 16px 14px}.thc-example-body h3{margin:1.1rem 0 .45rem;font-size:1.05rem}.thc-objective{font-size:1.06rem}.thc-tools{display:grid;gap:8px}.thc-tools a{display:flex;justify-content:space-between;gap:10px;padding:10px 11px;border:1px solid var(--line);border-radius:11px;background:#fff;text-decoration:none!important;font-weight:850;color:#205a35}.thc-lesson-nav{display:flex;justify-content:space-between;gap:14px;margin:34px 0 0;padding-top:22px;border-top:1px solid var(--line)}.thc-lesson-nav a{font-weight:900;color:#1b6538;text-decoration:none}.thc-footerbar{background:#0e2e1b;color:#dbe8df;padding:32px 0}.thc-footerbar a{color:#d6ec77;font-weight:900}.thc-ency table{width:100%;border-collapse:collapse;display:block;overflow-x:auto;-webkit-overflow-scrolling:touch}.thc-ency th,.thc-ency td{border:1px solid var(--line);padding:10px 12px;text-align:left;vertical-align:top}.thc-ency th{background:var(--soft)}@media(max-width:900px){.thc-layout{grid-template-columns:1fr}.thc-aside{position:static;grid-template-columns:repeat(2,minmax(0,1fr))}.thc-main>p,.thc-main>.thc-list,.thc-main>.thc-sources{max-width:none}}@media(max-width:640px){.thc-wrap{padding:0 16px}.thc-hero{padding:28px 0 24px}.thc-hero h1{max-width:none;font-size:clamp(1.85rem,7vw,2.6rem)}.thc-nav .thc-btn{min-height:44px;display:inline-flex;align-items:center}.thc-content{padding-top:22px}.thc-aside,.thc-related-grid{grid-template-columns:1fr}.thc-terms,.thc-records,.thc-paired{grid-template-columns:1fr}.thc-toc ol{columns:1}.thc-lesson-nav{align-items:stretch;flex-direction:column}.thc-lesson-nav a{display:block;padding:12px 0}.thc-nav .thc-btn{width:100%;text-align:center}}@media(max-width:380px){.thc-wrap{padding:0 13px}.thc-hero h1{font-size:2rem}.thc-panel,.thc-note,.thc-review-note{padding:15px}}@media print{.thc-aside,.thc-nav,.thc-footerbar,.thc-lesson-nav{display:none!important}.thc-hero{background:#fff!important;color:#000!important;padding:0 0 18px}.thc-hero p,.thc-breadcrumbs,.thc-kicker{color:#222!important}.thc-content{padding:0}.thc-wrap{max-width:none;padding:0}.thc-layout{display:block}.thc-main{font-size:11pt}}

/* Native expandable lesson reference sections; main science and limits remain open. */
.thc-ency .thc-disclosure{min-width:0;margin:14px 0;border:1px solid var(--line);border-radius:14px;background:#fff;overflow-wrap:anywhere}
.thc-ency .thc-disclosure>summary{min-height:44px;padding:12px 16px;cursor:pointer;font-weight:850;line-height:1.5;color:var(--green);background:var(--soft);border-radius:13px}
.thc-ency .thc-disclosure[open]>summary{border-bottom:1px solid var(--line);border-radius:13px 13px 0 0}
.thc-ency .thc-disclosure>summary h2{display:inline;margin:0;font-size:1.1rem;line-height:1.45}
.thc-ency .thc-disclosure>summary strong{display:inline;margin:0}
.thc-ency .thc-disclosure-body{padding:14px 16px;min-width:0}
.thc-ency .thc-disclosure-body>p:first-child,.thc-ency .thc-disclosure-body>.thc-list:first-child,.thc-ency .thc-disclosure-body>.thc-sources:first-child{margin-top:0}
.thc-ency .thc-disclosure-body>p:last-child,.thc-ency .thc-disclosure-body>.thc-list:last-child,.thc-ency .thc-disclosure-body>.thc-sources:last-child{margin-bottom:0}
.thc-ency .thc-disclosure-body>p,.thc-ency .thc-disclosure-body>.thc-list,.thc-ency .thc-disclosure-body>.thc-sources{max-width:72ch}
.thc-ency .thc-toc{padding:0}.thc-ency .thc-toc p{margin:0 0 10px;font-size:.9rem}.thc-ency .thc-toc a{display:inline-flex;align-items:center;min-height:44px}
.thc-ency .thc-aside{position:static;min-width:0;align-items:start}.thc-ency .thc-aside .thc-disclosure{margin:0;padding:0}.thc-ency .thc-aside .thc-terms{grid-template-columns:minmax(0,1fr);gap:8px}
.thc-ency .thc-terms,.thc-ency .thc-records,.thc-ency .thc-paired,.thc-ency .thc-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
.thc-ency .thc-disclosure summary:focus-visible,.thc-ency .thc-example summary:focus-visible,.thc-ency .thc-content a:focus-visible{outline:3px solid #1d6b3a;outline-offset:3px}
.thc-ency :is(h2[id],summary[id]){scroll-margin-top:calc(var(--dtf-global-header-height,80px) + 16px)}
.thc-ency .thc-disclosure summary:has(h2:target),.thc-ency summary:target{outline:3px solid #1d6b3a;outline-offset:2px}
.thc-ency .thc-tools a,.thc-ency .thc-lesson-nav a{min-height:44px;overflow-wrap:anywhere;min-width:0}
.thc-ency .thc-lesson-nav a{display:grid;align-content:start;gap:5px;flex:1;padding:12px;border:1px solid var(--line);border-radius:12px}.thc-ency .thc-lesson-nav a span{font-size:.85rem}.thc-ency .thc-lesson-nav a strong{font-size:1rem;line-height:1.4}
.thc-ency .thc-lesson-nav a:hover{background:var(--soft)}
@media(max-width:640px){.thc-ency .thc-disclosure>summary{padding:10px 12px}.thc-ency .thc-disclosure-body{padding:12px}.thc-ency .thc-nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.thc-ency .thc-nav .thc-btn{min-height:44px;justify-content:center;white-space:normal;overflow-wrap:anywhere}.thc-ency .thc-nav .thc-btn:first-child{grid-column:1/-1}}
@media(max-width:380px){.thc-ency .thc-nav{grid-template-columns:minmax(0,1fr)}}
@media(forced-colors:active){.thc-ency .thc-disclosure>summary:focus-visible,.thc-ency .thc-disclosure summary:has(h2:target){outline:3px solid Highlight}}
@media print{.thc-ency .thc-toc{display:none!important}.thc-ency .thc-aside{display:block!important;position:static}.thc-ency .thc-disclosure,.thc-ency .thc-example{break-inside:auto}.thc-ency .thc-disclosure>summary,.thc-ency .thc-example>summary{background:#fff;color:#000;break-after:avoid}.thc-ency .thc-disclosure:not([open])>.thc-disclosure-body,.thc-ency .thc-example:not([open])>.thc-example-body{display:block!important}.thc-ency details::details-content{display:block!important;content-visibility:visible!important;height:auto!important}}
</style>`;

function articleHtml(a){
  const toc=[
    ['core-science','Core science'],
    ['cultivation','Why this matters in cultivation'],
    ['measure','Measure and record'],
    ['misconceptions','Common misconceptions'],
    ['evidence-limits','Evidence limits'],
    ...(workedExample(a)?[['worked-example','Worked example']]:[]),
    ...(practicalResources(a).length?[['practical-resources','Practical resources']]:[]),
    ['related','Related lessons'],
    ['sources','Sources and evidence'],
    ['downloads','Downloads'],
    ['terms-to-know','Key concepts and terms'],
    ['related-tools','Related tools']
  ];
  const tocHtml='<details class="thc-toc thc-disclosure"><summary><strong>On this page</strong></summary><nav class="thc-disclosure-body" aria-label="On this page"><p>Jump to a section. Select its heading to expand supporting information.</p><ol>'+toc.map(([id,label])=>`<li><a href="#${id}">${label}</a></li>`).join('')+'</ol></nav></details>';
  return `${css}${encyclopediaStructuredDataHtml(a,{site})}<main class="thc-ency" data-thc-encyclopedia-id="${esc(a.id)}" data-thc-lesson-layout="disclosure-v1" data-thc-source-fingerprint="${fingerprintOf(a)}"><section class="thc-hero"><div class="thc-wrap"><nav class="thc-breadcrumbs" aria-label="Breadcrumb"><a href="/learn/">Learning Center</a> / <a href="/learn/encyclopedia/">Encyclopedia</a> / <span aria-current="page">${esc(a.id)}</span></nav><div class="thc-kicker">THC Plant Science Encyclopedia · ${esc(a.id)}</div><h1>${esc(a.title)}</h1><div class="thc-nav"><a class="thc-btn" href="#core-science">Read lesson</a><a class="thc-btn" href="/learn/encyclopedia/">Browse Encyclopedia</a><a class="thc-btn alt" href="/learn/search/?q=${encodeURIComponent(a.title)}">Search related material</a></div></div></section><section class="thc-content"><div class="thc-wrap"><div class="thc-layout"><article class="thc-main"><div class="thc-note thc-objective"><strong>Overview</strong><p>${esc(a.objective)}</p></div>${reviewNoticeHtml(a)}${tocHtml}<!-- THC-ENC-VISUAL-ANCHOR --><h2 id="core-science">Core science</h2>${a.coreScience.map(p=>`<p>${esc(prose(p))}</p>`).join('')}<details class="thc-disclosure"><summary><h2 id="cultivation">Why this matters in cultivation</h2></summary><div class="thc-disclosure-body">${list(a.cultivationRelevance||[])}</div></details><details class="thc-disclosure"><summary><h2 id="measure">Measure and record</h2></summary><div class="thc-disclosure-body">${records(a.measureAndRecord)}</div></details><details class="thc-disclosure"><summary><h2 id="misconceptions">Common misconceptions</h2></summary><div class="thc-disclosure-body">${paired(misconceptionPairs(a.misconceptions))}</div></details><h2 id="evidence-limits">Evidence limits and uncertainty</h2>${evidence(a.evidenceLimits).map(p=>`<p>${esc(prose(p))}</p>`).join('')}${workedExampleHtml(a)}${practicalResourcesHtml(a)}<details class="thc-disclosure"><summary><h2 id="related">Related lessons</h2></summary><div class="thc-disclosure-body">${relatedLessonsHtml(a)}</div></details><details class="thc-disclosure"><summary><h2 id="sources">Sources and evidence</h2></summary><div class="thc-disclosure-body">${sourceNotesHtml(a.sourceNotes)}</div></details>${downloadsHtml(a)}${lessonNav(a)}</article><aside class="thc-aside" aria-label="Lesson reference"><details class="thc-disclosure thc-panel"><summary><h2 id="terms-to-know">Key concepts · Terms to know</h2></summary><div class="thc-disclosure-body"><span class="thc-badge">Educational reference</span>${terms(a.terms||a.termDefinitions||a.termsToKnow||[])}<p><a href="/learn/glossary/">Open the full glossary →</a></p></div></details><details class="thc-disclosure thc-panel"><summary><h2 id="related-tools">Related tools</h2></summary><div class="thc-disclosure-body"><p>Use measurements and records from the lesson with the connected THC tools.</p>${toolLinksHtml(a)}</div></details><section class="thc-panel"><h2>Reading guidance</h2><p>Record method, units, plant stage, location, timing and cultivar when comparing observations or measurements. Do not treat a starting range or association as a universal optimum or diagnosis.</p></section></aside></div></div></section><section class="thc-footerbar"><div class="thc-wrap">Continue with the <a href="/learn/encyclopedia/">Encyclopedia</a>, <a href="/learn/infographics/">visual library</a>, or <a href="/learn/">THC Learning Center</a>.</div></section></main>`;
}

const now=new Date().toISOString().replace(/[:.]/g,'-');
await mkdir(backupRoot,{recursive:true});
const backupDir=await mkdtemp(path.join(backupRoot,`${now}-`));
const learn=await findPage('learn');if(!learn) throw new Error('Canonical /learn/ WordPress page not found.');
const encyclopedia=await findPage('encyclopedia',learn.id);
if(!encyclopedia) throw new Error('Canonical /learn/encyclopedia/ page not found. The Learning Center publisher owns and must create the searchable encyclopedia root before lesson publication.');
const published=[];
// Serialize lesson mutations; on failure no later lesson starts.
for(const [index,lesson] of lessons.entries()){
  const slug=stableSlug(lesson.id);
  const page=await upsertPage({slug,title:`${lesson.id} — ${lesson.title}`,parent:encyclopedia.id,content:lessonHtml(lesson),excerpt:lesson.objective});
  published[index]={id:lesson.id,title:lesson.title,slug,pageId:page.id,link:page.link,sourceFile:lesson._sourceFile,sourceFingerprint:fingerprintOf(lesson)};
}
const children=await allChildren(encyclopedia.id);
await writeFile(path.join(backupDir,'pre-write-pages.json'),JSON.stringify(backups,null,2));
const report={batch:batch.batch,source:batch.source,index:{pageId:encyclopedia.id,link:encyclopedia.link,rootOwner:'learning-center-publisher',rootPreserved:true,listedLessons:children.filter(p=>/^thc-enc-\d{3,}$/.test(p.slug)).length},published,backupDir,generatedAt:new Date().toISOString()};
await writeFile(path.join(backupDir,'encyclopedia-publication-report.json'),JSON.stringify(report,null,2));
await writeFile(path.join(backupRoot,'latest-backup-path.txt'),backupDir+'\n');
console.log(JSON.stringify(report,null,2));

// Lessons with an encyclopedia article use the reference layout; the rest keep the lesson layout.
function lessonHtml(a){
  if(!hasArticle(a)) return articleHtml(a);
  return encyclopediaArticleHtml(a,{titleOf:id=>registryTitleById.get(id)||id,assetBase:articleAssetBase,fingerprint:fingerprintOf(a),structuredData:encyclopediaStructuredDataHtml(a,{site}),navHtml:lessonNav(a).replace('thc-lesson-nav','enc-nav')});
}
