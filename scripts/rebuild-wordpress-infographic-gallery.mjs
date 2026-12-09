import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { getWordPressSafeInlineScriptTag } from './lib/wordpress-safe-inline-script.mjs';
import { visualLibrarySearchSource, testVisualLibrarySearch } from './lib/visual-library-search.mjs';
import { resolveApprovedInventory, testApprovedInventory } from './lib/visual-library-approved-inventory.mjs';
if(process.argv.includes('--self-test')){testVisualLibrarySearch();testApprovedInventory();process.exit(0);}

const siteUrl=(process.env.WP_SITE_URL||'https://dtfseeds.com').replace(/\/$/,'');
const username=process.env.WP_API_USERNAME||'';
const password=process.env.WP_API_PASSWORD||'';
const apply=String(process.env.APPLY_INFOGRAPHIC_GALLERY||'').toLowerCase()==='true';
const backupRoot=process.env.BACKUP_ROOT||'/tmp/dtf-visual-rebuild';
const policyPath=process.env.VISUAL_QUALITY_POLICY||'site/wordpress/visual-quality-policy.json';
const planPath=process.env.VISUAL_REFERENCE_PLAN||'site/wordpress/education/visual-reference-plan-v2.json';
if(!username||!password) throw new Error('WP_API_USERNAME and WP_API_PASSWORD are required');
const auth=`Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
const headers={Authorization:auth,Accept:'application/json','User-Agent':'DTFSeeds-Approved-Visual-Library/2.0'};
const stamp=new Date().toISOString().replace(/[-:.]/g,'').replace('Z','Z');
const backupDir=join(backupRoot,`infographic-gallery-${stamp}`);
await mkdir(backupDir,{recursive:true});

function rendered(v){if(typeof v==='string')return v;if(v&&typeof v==='object')return v.rendered||v.raw||'';return'';}
function strip(v=''){return String(v).replace(/<[^>]+>/g,' ').replace(/&[^;]+;/g,' ').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim();}
function esc(v=''){return String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');}
async function request(path,options={}){const r=await fetch(`${siteUrl}${path}`,{...options,headers:{...headers,...(options.body?{'Content-Type':'application/json'}:{}),...(options.headers||{})},redirect:'follow',signal:AbortSignal.timeout(60000)});const t=await r.text();let b=null;try{b=t?JSON.parse(t):null}catch{b=t}if(!r.ok)throw new Error(`${options.method||'GET'} ${path} failed (${r.status}): ${typeof b==='string'?b.slice(0,400):JSON.stringify(b).slice(0,400)}`);return b;}
async function approvedMediaInventory(registry){
  const slugs=[...new Set(Object.values(registry.topics||{}).flat().filter(slot=>slot.status==='approved').map(slot=>String(slot.approvedMediaSlug||'')))];
  const rows=[];
  for(const slug of slugs){
    if(!/^dtf-approved-visual-[a-z0-9-]+$/.test(slug))throw new Error('Invalid approved media slug');
    const matches=await request('/wp-json/wp/v2/media?context=edit&per_page=100&slug='+encodeURIComponent(slug));
    if(!Array.isArray(matches))throw new Error('Unexpected approved media lookup result');
    rows.push(...matches);
  }
  return rows;
}
async function getPage(){const rows=await request('/wp-json/wp/v2/pages?slug=infographics&context=edit&per_page=10');if(!Array.isArray(rows)||rows.length!==1)throw new Error(`Expected one infographics page, found ${Array.isArray(rows)?rows.length:'invalid'}`);return rows[0];}
function mediaText(m){return `${m.slug||''} ${strip(rendered(m.title))} ${strip(rendered(m.caption))} ${strip(rendered(m.description))} ${strip(m.alt_text||'')} ${m.source_url||''}`.toLowerCase();}

const [policy,visualPlan,placements]=await Promise.all([
  readFile(policyPath,'utf8').then(JSON.parse),
  readFile(planPath,'utf8').then(JSON.parse),
  readFile('site/wordpress/education/approved-visual-placements-v1.json','utf8').then(JSON.parse)
]);
if(Number(visualPlan?.schemaVersion||0)<2||!visualPlan?.topics)throw new Error('Visual reference plan v2+ is required');
const approvedPrefixes=Array.isArray(policy.approvedMediaSlugPrefixes)?policy.approvedMediaSlugPrefixes.map(v=>String(v).toLowerCase()):[];
const bannedPrefixes=Array.isArray(policy?.bannedMedia?.slugPrefixes)?policy.bannedMedia.slugPrefixes.map(v=>String(v).toLowerCase()):[];
const bannedUrls=Array.isArray(policy?.bannedMedia?.urlContains)?policy.bannedMedia.urlContains.map(v=>String(v).toLowerCase()):[];
if(policy.mode!=='quarantine'||!approvedPrefixes.includes('dtf-approved-visual-'))throw new Error('Visual quality policy is missing the approved-learning quarantine contract');
function isApproved(m){const slug=String(m.slug||'').toLowerCase();const url=String(m.source_url||'').toLowerCase();if(!m.source_url)return false;if(bannedPrefixes.some(prefix=>slug.startsWith(prefix)))return false;if(bannedUrls.some(part=>url.includes(part)))return false;return approvedPrefixes.some(prefix=>slug.startsWith(prefix));}

const categories=[
 {id:'plant-biology',title:'Plant Biology & Anatomy',planId:'plant-biology',match:['anatom','cell','root','stem','leaf','flower','trichome','photosynth','gas exchange','transpir','whole plant']},
 {id:'lifecycle-propagation',title:'Lifecycle & Propagation',planId:'lifecycle-propagation',match:['germin','seedling','clone','cloning','propagat','vegetative','flowering stage','life cycle','seed to harvest','hardening']},
 {id:'environment-vpd',title:'Environment & VPD',planId:'environment-vpd',match:['vpd','temperature','humidity','environment','airflow','air flow','dew point','condensation','sensor']},
 {id:'lighting',title:'Lighting',planId:'lighting',match:['ppfd','dli','lighting','light intensity','photoperiod','spectrum','fixture']},
 {id:'water-root-zone',title:'Water & Root Zone',planId:'water-root-zone',match:['root zone','dryback','irrigation','runoff','water quality','drainage','hypoxia','root oxygen']},
 {id:'nutrition-media',title:'Nutrition & Media',planId:'nutrition-media',match:['nutrient','nutrition','macronutrient','micronutrient','ph ',' ph','ec ','ppm','soil','media','hydropon','cec','cation','amino acid','humic','fulvic']},
 {id:'training-canopy',title:'Training & Canopy',planId:'training-canopy',match:['training','topping','lst','hst','scrog','mainline','pruning','canopy','branching','trellis']},
 {id:'plant-health-ipm',title:'Plant Health & IPM',planId:'plant-health-ipm',match:['ipm','pest','mite','insect','pathogen','disease','biosecurity','sanitation','deficien','toxicity','beneficial','virus','viroid','fung','mold','scouting']},
 {id:'harvest-postharvest',title:'Harvest & Post-Harvest',planId:'harvest-postharvest',match:['harvest','drying','dry ','curing','cure','storage','water activity','post harvest','post-harvest']},
 {id:'genetics-breeding',title:'Genetics & Breeding',planId:'genetics-breeding',match:['genetic','breeding','phenotype','genotype','sex expression','chromosome','inherit','filial','selection','polyploid','reproduction']},
 {id:'outdoor-cultivation',title:'Outdoor Cultivation',planId:'outdoor-cultivation',match:['outdoor','sun path','wind','rain','microclimate','hardening','wildlife','field']},
 {id:'evidence-measurement',title:'Evidence & Measurement',planId:'evidence-measurement',match:['evidence','measurement','claim','observation','replication','classification','audit','framework','calibration','record','sampling']},
 {id:'general',title:'General Cultivation Reference',planId:null,match:[]}
];
function categoryFor(m){const v=mediaText(m);return categories.find(c=>c.id!=='general'&&c.match.some(k=>v.includes(k)))||categories.at(-1);}
function cleanTitle(v=''){return strip(v)
 .replace(/\bDTF\s+Approved\s+(?:Public\s+)?Visual\b/gi,' ')
 .replace(/\b(?:THC|DTF)[\s_-]*(?:ENC|C)?[\s_-]*\d{2,4}\b/gi,' ')
 .replace(/\bEVID[\s_-]*\d{1,3}\b/gi,' ')
 .replace(/\b(?:infographic|full[\s-]*sheet|production[\s-]*visual)\b/gi,' ')
 .replace(/\s+/g,' ').trim();}
function titleFor(m){const candidates=[rendered(m.caption),rendered(m.title),m.alt_text,m.slug];for(const candidate of candidates){const cleaned=cleanTitle(candidate);if(cleaned&&cleaned.length>=4)return cleaned;}return'Teaching Healthy Cultivation visual';}
function titleKey(m){return titleFor(m).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function dedupeApproved(items){const urls=new Set();const titles=new Set();const out=[];for(const m of items){const url=String(m.source_url||'').toLowerCase();const key=titleKey(m);if(!url||urls.has(url)||(key&&titles.has(key)))continue;urls.add(url);if(key)titles.add(key);out.push(m);}return out;}
function card(m){const url=esc(m.source_url||m.guid?.rendered||'');const title=esc(m.approvedTitle);const alt=esc(m.approvedAlt);return `<figure class="dtf-vlib-card"><a class="dtf-vlib-image" href="${url}" target="_blank" rel="noopener"><img src="${url}" alt="${alt}" loading="lazy" decoding="async"></a><figcaption><strong>${title}</strong><p>${esc(m.approvedCaption)}</p><a href="${url}" target="_blank" rel="noopener">Open full size <span aria-hidden="true">→</span></a></figcaption></figure>`;}

const all=await approvedMediaInventory(placements);
const {results:approved,missing:missingApprovedMedia}=resolveApprovedInventory(placements,all,policy);
if(missingApprovedMedia.length)throw new Error('Approved visual inventory is incomplete: '+JSON.stringify(missingApprovedMedia));
approved.sort((a,b)=>String(a.approvedTitle).localeCompare(String(b.approvedTitle)));
const grouped=new Map(categories.map(c=>[c.id,[]]));
for(const m of approved){
  if(!grouped.has(m.approvedTopic))throw new Error('Unknown approved visual topic: '+m.approvedTopic);
  grouped.get(m.approvedTopic).push(m);
}
const page=await getPage();await writeFile(join(backupDir,'page-before.json'),`${JSON.stringify(page,null,2)}\n`);

const plannedSlotCount=Object.values(visualPlan.topics||{}).reduce((n,slots)=>n+(Array.isArray(slots)?slots.length:0),0);
const topicCount=Object.keys(visualPlan.topics||{}).length;
const visibleCategories=categories.filter(c=>c.id!=='general'||grouped.get(c.id).length>0);
const nav=visibleCategories.map(c=>`<a href="#${c.id}">${esc(c.title)} <span>${grouped.get(c.id).length}${c.planId?'/'+(visualPlan.topics?.[c.planId]||[]).length:''}</span></a>`).join('');
function plannedSlots(c){
  const slots=visualPlan.topics?.[c.planId]||[];
  if(!slots.length)return'';
  return `<div class="dtf-vlib-planned"><strong>Reference set</strong><ul>${slots.map(slot=>`<li>${esc(slot[1]||slot[0]||'Reference visual')}</li>`).join('')}</ul></div>`;
}
const sections=visibleCategories.map(c=>{
  const items=grouped.get(c.id)||[];
  const route={
    'plant-biology':'/learn/plant-biology/','lifecycle-propagation':'/learn/lifecycle-propagation/','environment-vpd':'/learn/environment-vpd/',
    'lighting':'/learn/lighting/','water-root-zone':'/learn/water-ph-ec/','nutrition-media':'/learn/nutrition-media/',
    'training-canopy':'/learn/training-canopy/','plant-health-ipm':'/learn/ipm/','harvest-postharvest':'/learn/harvest-postharvest/',
    'genetics-breeding':'/learn/genetics-breeding/','outdoor-cultivation':'/learn/outdoor/','evidence-measurement':'/learn/research-methods/'
  }[c.id]||'/learn/';
  const visualArea=items.length
    ? `<div class="dtf-vlib-grid">${items.map(card).join('')}</div>`
    : `<div class="dtf-vlib-empty-inline"><strong>Approved visual production is still open for this subject.</strong><span>The literature remains public; no legacy graphic is inserted as filler.</span></div>`;
  return `<section class="dtf-vlib-section" id="${c.id}" data-search="${esc(c.title.toLowerCase()+' '+c.match.join(' '))}"><div class="dtf-vlib-heading"><div><p>Teaching Healthy Cultivation</p><h2>${esc(c.title)}</h2></div><div class="dtf-vlib-heading-actions"><a href="${route}">Open subject →</a><a href="#top">Back to top ↑</a></div></div>${plannedSlots(c)}${visualArea}</section>`;
}).join('');

const style=`<style id="dtf-approved-visual-library-v2">
.dtf-vlib{--ink:#14331f;--muted:#526357;--green:#216c3d;--deep:#071b11;--gold:#d6b75c;--cream:#f8f5ec;--soft:#eef2e9;--line:rgba(20,51,31,.14);background:var(--cream);color:var(--ink)}
.dtf-vlib *{box-sizing:border-box}.dtf-vlib [hidden]{display:none!important}.dtf-vlib a{text-underline-offset:3px}.dtf-vlib-wrap{width:min(1240px,calc(100% - clamp(28px,6vw,72px)));margin-inline:auto}.dtf-vlib-hero{padding:clamp(60px,8vw,96px) 0 38px;background:linear-gradient(150deg,#071b11,#123824);color:#fff}.dtf-vlib-kicker,.dtf-vlib-heading p{margin:0;color:#8fd38c;font-weight:900;text-transform:uppercase;letter-spacing:.13em;font-size:.78rem}.dtf-vlib h1{max-width:13ch;margin:10px 0 20px;font-size:clamp(2.8rem,6vw,5.4rem);line-height:.94;letter-spacing:-.05em;text-wrap:balance}.dtf-vlib-hero .lead{max-width:720px;margin:0;color:#d7e3da;font-size:clamp(1.02rem,1.4vw,1.18rem);line-height:1.7}.dtf-vlib-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:24px}.dtf-vlib-button{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:11px 17px;border-radius:12px;background:#fff;color:var(--deep);font-weight:900;text-decoration:none}.dtf-vlib-button.primary{background:#87d178}.dtf-vlib-status{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:28px}.dtf-vlib-status article{padding:16px;border:1px solid rgba(255,255,255,.13);border-radius:14px;background:rgba(255,255,255,.055)}.dtf-vlib-status strong{display:block}.dtf-vlib-status span{display:block;margin-top:4px;color:#bed0c4;font-size:.86rem}.dtf-vlib-search{padding:14px 0;border-bottom:1px solid var(--line);background:rgba(255,255,255,.94);position:sticky;top:0;z-index:5;backdrop-filter:blur(12px)}.dtf-vlib-search input{width:100%;min-height:48px;padding:0 14px;border:1px solid #bfcfc3;border-radius:12px;background:#fff;font:inherit}.dtf-vlib-index{padding:18px 0;border-bottom:1px solid var(--line);background:#fff}.dtf-vlib-index .dtf-vlib-wrap{display:flex;gap:9px;flex-wrap:wrap}.dtf-vlib-index a{display:inline-flex;gap:7px;align-items:center;min-height:42px;padding:8px 12px;border:1px solid var(--line);border-radius:10px;color:var(--ink);font-weight:800;text-decoration:none;background:#fbfcf8}.dtf-vlib-index a span{color:var(--muted);font-size:.82rem}.dtf-vlib-main{padding:20px 0 clamp(64px,8vw,92px)}.dtf-vlib-section{padding:clamp(44px,6vw,72px) 0;border-bottom:1px solid var(--line)}.dtf-vlib-section:last-child{border-bottom:0}.dtf-vlib-heading{display:flex;justify-content:space-between;gap:24px;align-items:end;margin-bottom:24px}.dtf-vlib-heading h2{margin:7px 0 0;font-size:clamp(1.9rem,4vw,3rem);line-height:1;letter-spacing:-.045em;text-wrap:balance}.dtf-vlib-heading-actions{display:flex;gap:14px;flex-wrap:wrap}.dtf-vlib-heading-actions a{color:var(--green);font-weight:800}.dtf-vlib-planned{margin:-4px 0 22px;padding:18px 20px;border-left:3px solid var(--gold);background:rgba(255,255,255,.58)}.dtf-vlib-planned strong{display:block;margin-bottom:8px}.dtf-vlib-planned ul{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 22px;margin:0;padding-left:18px;color:var(--muted);font-size:.9rem}.dtf-vlib-empty-inline{display:flex;flex-direction:column;gap:4px;padding:22px;border:1px dashed #afc2b4;border-radius:16px;background:rgba(255,255,255,.58);color:var(--muted)}.dtf-vlib-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}.dtf-vlib-card{margin:0;min-width:0;background:#fff;border:1px solid var(--line);border-radius:16px;overflow:hidden;box-shadow:0 10px 26px rgba(12,39,23,.07)}.dtf-vlib-image{display:block;aspect-ratio:4/3;background:var(--soft);overflow:hidden}.dtf-vlib-image img{display:block;width:100%;height:100%;object-fit:cover}.dtf-vlib-card figcaption{display:grid;gap:10px;padding:17px 18px 18px}.dtf-vlib-card strong{font-size:1rem;line-height:1.35}.dtf-vlib-card figcaption a{width:max-content;color:var(--green);font-size:.9rem;font-weight:850}.dtf-vlib-empty{max-width:760px;margin:clamp(54px,7vw,88px) auto;padding:clamp(28px,5vw,46px);border:1px solid var(--line);border-radius:20px;background:#fff;box-shadow:0 12px 30px rgba(12,39,23,.06)}.dtf-vlib-empty h2{margin:8px 0 12px;font-size:clamp(1.8rem,4vw,2.8rem);letter-spacing:-.04em}.dtf-vlib-empty>p:not(.dtf-vlib-kicker){color:var(--muted);line-height:1.7}.dtf-vlib-note{background:var(--deep);color:#dbe8de}.dtf-vlib-note .dtf-vlib-wrap{padding-block:34px}.dtf-vlib-note strong{color:#fff}.dtf-vlib-note p{max-width:800px;margin:7px 0 0;line-height:1.68}
@media(max-width:900px){.dtf-vlib-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.dtf-vlib-status{grid-template-columns:1fr}.dtf-vlib-planned ul{grid-template-columns:1fr}}
@media(max-width:620px){.dtf-vlib-wrap{width:min(100% - 28px,1240px)}.dtf-vlib-hero{padding-top:52px}.dtf-vlib h1{font-size:clamp(2.5rem,12vw,3.8rem)}.dtf-vlib-actions{display:grid}.dtf-vlib-button{width:100%}.dtf-vlib-index .dtf-vlib-wrap{display:grid;grid-template-columns:1fr}.dtf-vlib-index a{width:100%;justify-content:space-between}.dtf-vlib-heading{align-items:start;flex-direction:column;gap:12px}.dtf-vlib-heading-actions{display:flex;flex-wrap:wrap;gap:12px}.dtf-vlib-grid{grid-template-columns:1fr}.dtf-vlib-section{padding-block:44px}}
</style>`;
const content=`${style}<div id="top" class="dtf-vlib" data-dtf-approved-visual-library="v2"><section class="dtf-vlib-hero"><div class="dtf-vlib-wrap"><p class="dtf-vlib-kicker">Teaching Healthy Cultivation</p><h1>Visual plant science library.</h1><p class="lead">Use approved reference imagery beside the written curriculum. The library is organized around ${topicCount} subject families and ${plannedSlotCount} role-specific production slots so new visuals teach a defined concept instead of acting as decoration.</p><div class="dtf-vlib-actions"><a class="dtf-vlib-button primary" href="/learn/">Back to Learn</a><a class="dtf-vlib-button" href="/atlas/">Plant Atlas</a><a class="dtf-vlib-button" href="/tools/">Cultivation tools</a></div><div class="dtf-vlib-status"><article><strong>${approved.length} approved visual${approved.length===1?'':'s'} live</strong><span>Only explicitly approved public-learning media are rendered.</span></article><article><strong>${plannedSlotCount} defined reference slots</strong><span>Hero, close-up, comparison, diagram, and measurement roles are planned before asset production.</span></article><article><strong>Legacy filler blocked</strong><span>Missing visual coverage stays visibly incomplete instead of reusing quarantined graphics.</span></article></div></div></section><div class="dtf-vlib-search" hidden><div class="dtf-vlib-wrap"><input id="dtf-vlib-search" type="search" placeholder="Search anatomy, VPD, PPFD, roots, IPM, harvest, genetics…" aria-label="Search visual reference subjects" aria-describedby="dtf-vlib-search-status"><p id="dtf-vlib-search-status" role="status" aria-live="polite"></p><button type="button" class="dtf-vlib-button" id="dtf-vlib-search-reset">Clear search</button></div></div><nav class="dtf-vlib-index" aria-label="Visual library subjects"><div class="dtf-vlib-wrap">${nav}</div></nav><main class="dtf-vlib-main"><div class="dtf-vlib-wrap">${sections}</div></main><section class="dtf-vlib-note"><div class="dtf-vlib-wrap"><strong>Use visuals as evidence support, not as a one-image diagnosis.</strong><p>Plant symptoms overlap. Confirm plant stage, symptom pattern, root-zone conditions, irrigation, environment, recent changes, pest evidence, and appropriate measurements before acting.</p></div></section></div>${getWordPressSafeInlineScriptTag('dtf-visual-library-search-v2',visualLibrarySearchSource)}`;

const raw=v=>typeof v==='string'?v:(v?.raw??v?.rendered??'');
const desired={title:'THC Visual Library',content,status:'publish'};
const changed=raw(page.title)!==desired.title||raw(page.content)!==content||page.status!==desired.status;
let writePerformed=false;
if(apply&&changed){
  const saved=await request(`/wp-json/wp/v2/pages/${page.id}`,{method:'POST',body:JSON.stringify(desired)});
  writePerformed=true;
  if(raw(saved.title)!==desired.title||saved.status!==desired.status||raw(saved.content)!==content)throw new Error('Saved approved visual library differs from reviewed payload.');
}

const report={generatedAt:new Date().toISOString(),apply,changed,writePerformed,policyMode:policy.mode,targetedMediaRecords:all.length,approvedMediaFound:approved.length,approvedAssignments:Object.values(placements.topics||{}).flat().filter(slot=>slot.status==='approved').length,missingApprovedMedia,pageId:page.id,groups:Object.fromEntries(categories.map(c=>[c.id,grouped.get(c.id).length])),backupDir};
await writeFile(join(backupDir,'gallery-report.json'),`${JSON.stringify(report,null,2)}\n`);await writeFile(join(backupRoot,'infographic-gallery-backup-path.txt'),`${backupDir}\n`);console.log(JSON.stringify(report,null,2));
