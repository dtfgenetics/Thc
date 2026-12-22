import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import assert from 'node:assert/strict';

function shouldRetry(method,status,attempt){
  return method==='GET'&&attempt<6&&(status===null||status===429||status>=500);
}
function needsGalleryWrite(page,content){
  const current=typeof page?.content?.raw==='string'?page.content.raw:null;
  const title=typeof page?.title==='string'?page.title:page?.title?.raw;
  return current===null||current.trim()!==content.trim()||title!=='Gallery'||page.status!=='publish';
}
if(process.argv.includes('--self-test')){
  const page={content:{raw:'<main>Gallery</main>\n'},title:{raw:'Gallery'},status:'publish'};
  assert.equal(needsGalleryWrite(page,'<main>Gallery</main>'),false);
  assert.equal(needsGalleryWrite(page,'<main>Changed</main>'),true);
  assert.equal(needsGalleryWrite({...page,status:'draft'},'<main>Gallery</main>'),true);
  assert.equal(needsGalleryWrite({...page,content:{rendered:'<main>Gallery</main>'}},'<main>Gallery</main>'),true);
  assert.equal(needsGalleryWrite({...page,title:{raw:'Old'}},'<main>Gallery</main>'),true);
  for(const status of [null,429,500,503]){
    assert.equal(shouldRetry('GET',status,1),true);
    assert.equal(shouldRetry('POST',status,1),false);
    assert.equal(shouldRetry('GET',status,6),false);
  }
  for(const status of [400,401,403,404])assert.equal(shouldRetry('GET',status,1),false);
  console.log('Gallery write safety self-tests passed');
  process.exit(0);
}

const siteUrl=(process.env.WP_SITE_URL||'https://dtfseeds.com').replace(/\/$/,'');
const username=process.env.WP_API_USERNAME||'';
const password=process.env.WP_API_PASSWORD||'';
const apply=String(process.env.APPLY_GALLERY_VISUAL_V3||'').toLowerCase()==='true';
const backupRoot=process.env.BACKUP_ROOT||'/tmp/dtf-gallery-visual-v3';
const policyPath=process.env.VISUAL_QUALITY_POLICY||'site/wordpress/visual-quality-policy.json';
if(!username||!password)throw new Error('WP_API_USERNAME and WP_API_PASSWORD are required.');
const auth=`Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const rendered=v=>typeof v==='string'?v:(v?.raw||v?.rendered||'');
const plain=v=>String(v||'').replace(/<[^>]+>/g,' ').replace(/&[^;]+;/g,' ').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim();
const esc=v=>String(v||'').replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const stamp=new Date().toISOString().replace(/[-:.]/g,'');
const backupDir=join(backupRoot,`gallery-visual-v3-${stamp}`);
await mkdir(backupDir,{recursive:true});

async function request(path,options={}){
  const method=String(options.method||'GET').toUpperCase();
  for(let attempt=1;attempt<=6;attempt+=1){
    let response,text;
    try{
      response=await fetch(`${siteUrl}${path}`,{...options,redirect:'follow',signal:AbortSignal.timeout(60000),headers:{Authorization:auth,Accept:'application/json','User-Agent':'DTFSeeds-Gallery-Approved-Visuals/4.1',...(options.body?{'Content-Type':'application/json'}:{}),...(options.headers||{})}});
      text=await response.text();
    }catch(error){
      if(!shouldRetry(method,null,attempt))throw error;
      await sleep(attempt*1500);
      continue;
    }
    let body=null;try{body=text?JSON.parse(text):null}catch{body=text}
    if(response.ok)return body;
    if(shouldRetry(method,response.status,attempt)){
      await sleep(attempt*1500);
      continue;
    }
    throw new Error(`${method} ${path} failed (${response.status}): ${typeof body==='string'?body.slice(0,600):JSON.stringify(body).slice(0,600)}`);
  }
  throw new Error(`${method} ${path} exhausted request attempts`);
}
async function allMedia(){const out=[];for(let page=1;page<=8;page+=1){let batch;try{batch=await request(`/wp-json/wp/v2/media?context=edit&per_page=100&page=${page}`)}catch(error){if(/400|invalid_page_number/i.test(error.message))break;throw error}if(!Array.isArray(batch)||!batch.length)break;out.push(...batch);if(batch.length<100)break}return out}
function newest(media,prefix){return media.filter(x=>String(x?.slug||'').startsWith(prefix)&&x?.source_url).sort((a,b)=>Number(b.id||0)-Number(a.id||0))[0]||null}
function mediaText(item){return `${item?.slug||''} ${plain(rendered(item?.title))} ${plain(rendered(item?.caption))} ${plain(rendered(item?.description))} ${plain(item?.alt_text||'')} ${item?.source_url||''}`.toLowerCase()}

const policy=JSON.parse(await readFile(policyPath,'utf8'));
const approvedPrefixes=(policy.approvedMediaSlugPrefixes||[]).map(v=>String(v).toLowerCase());
const bannedPrefixes=(policy?.bannedMedia?.slugPrefixes||[]).map(v=>String(v).toLowerCase());
const bannedUrls=(policy?.bannedMedia?.urlContains||[]).map(v=>String(v).toLowerCase());
if(policy.mode!=='quarantine'||!approvedPrefixes.includes('dtf-approved-visual-'))throw new Error('Canonical visual-quality policy is not enforcing the approved-media quarantine.');
function approvedEducation(item){const slug=String(item?.slug||'').toLowerCase();const url=String(item?.source_url||'').toLowerCase();if(!url)return false;if(slug.startsWith('dtf-strain-card-'))return false;if(bannedPrefixes.some(prefix=>slug.startsWith(prefix)))return false;if(bannedUrls.some(part=>url.includes(part)))return false;return approvedPrefixes.some(prefix=>slug.startsWith(prefix));}
function publicTitle(item){for(const candidate of [rendered(item?.caption),rendered(item?.title),item?.alt_text,item?.slug]){const cleaned=plain(candidate).replace(/\bDTF\s+Approved\s+(?:Public\s+)?Visual\b/gi,' ').replace(/\b(?:THC|DTF)[\s_-]*(?:ENC|C)?[\s_-]*\d{2,4}\b/gi,' ').replace(/\bEVID[\s_-]*\d{1,3}\b/gi,' ').replace(/\b(?:infographic|full[\s-]*sheet|production[\s-]*visual)\b/gi,' ').replace(/\s+/g,' ').trim();if(cleaned.length>=4)return cleaned}return'Teaching Healthy Cultivation visual'}
function dedupe(items){const urls=new Set();const names=new Set();const out=[];for(const item of items){const url=String(item.source_url||'').toLowerCase();const name=publicTitle(item).toLowerCase();if(!url||urls.has(url)||names.has(name))continue;urls.add(url);names.add(name);out.push(item)}return out}

const genetics={
 mango:{prefix:'dtf-strain-card-blue-mango-f2-regular',alt:'Blue Mango F2 Regular DTF Genetics strain card',fallback:'https://cdn.shopify.com/s/files/1/0664/2542/1885/files/dtf-blue-mango-f2-regular.jpg?v=1787510072',href:'/seeds/blue-mango/',name:'Blue Mango F2 Regular',label:'Flagship Blue Mango regular seed release.'},
 mangoFem:{prefix:'dtf-strain-card-blue-mango-f2-feminized',alt:'Blue Mango F2 Feminized DTF Genetics strain card',fallback:'https://cdn.shopify.com/s/files/1/0664/2542/1885/files/dtf-blue-mango-f2-feminized.png?v=1787510082',href:'/seeds/blue-mango/',name:'Blue Mango F2 Feminized',label:'Feminized release from the Blue Mango project.'},
 bubblegum:{prefix:'dtf-strain-card-blue-bubblegum-f1-regular',alt:'Blue Bubblegum F1 Regular DTF Genetics strain card',fallback:'https://cdn.shopify.com/s/files/1/0664/2542/1885/files/dtf-blue-bubblegum-f1-regular.jpg?v=1787510057',href:'/seeds/blue-bubblegum/',name:'Blue Bubblegum F1 Regular',label:'Bubblegum Kush × Blueberry Butcher.'},
 bubbles:{prefix:'dtf-strain-card-mango-bubbles-f1-regular',alt:'Mango Bubbles F1 Regular DTF Genetics strain card',fallback:'https://cdn.shopify.com/s/files/1/0664/2542/1885/files/dtf-mango-bubbles-f1-regular.jpg?v=1787510106',href:'/seeds/mango-bubbles/',name:'Mango Bubbles F1 Regular',label:'Blue Mango × Blue Bubblegum.'}
};

const [galleryRows,media]=await Promise.all([request('/wp-json/wp/v2/pages?slug=gallery&context=edit&per_page=10'),allMedia()]);
if(!Array.isArray(galleryRows)||galleryRows.length!==1)throw new Error(`Expected exactly one Gallery page; found ${Array.isArray(galleryRows)?galleryRows.length:'invalid'}.`);
const page=galleryRows[0];
await writeFile(join(backupDir,'gallery-before.json'),`${JSON.stringify(page,null,2)}\n`);
const picked=Object.fromEntries(Object.entries(genetics).map(([key,value])=>{const wp=newest(media,value.prefix);return[key,{...value,url:wp?.source_url||value.fallback,mediaId:wp?.id||null,source:wp?'wordpress':'cdn-fallback'}]}));
const educational=dedupe(media.filter(approvedEducation)).sort((a,b)=>publicTitle(a).localeCompare(publicTitle(b))).slice(0,8);

const gimg=(x,eager=false)=>`<img src="${esc(x.url)}" alt="${esc(x.alt)}" ${eager?'loading="eager" fetchpriority="high"':'loading="lazy"'} decoding="async">`;
const strainFigure=x=>`<figure class="strain"><a class="image" href="${esc(x.href)}">${gimg(x)}</a><figcaption><strong>${esc(x.name)}</strong><span>${esc(x.label)}</span><a href="${esc(x.href)}">Open genetics project <span aria-hidden="true">→</span></a></figcaption></figure>`;
const educationFigure=item=>{const title=publicTitle(item);return `<figure class="visual"><a href="${esc(item.source_url)}" target="_blank" rel="noopener"><img src="${esc(item.source_url)}" alt="${esc(plain(item.alt_text)||title)}" loading="lazy" decoding="async"></a><figcaption><strong>${esc(title)}</strong><a href="${esc(item.source_url)}" target="_blank" rel="noopener">Open full size <span aria-hidden="true">→</span></a></figcaption></figure>`};

const css=`<style id="dtf-gallery-visual-v3-style">
/* dtf-gallery-owned-theme-title-suppression: hide only theme titles when this owner supplies its own hero. */
body.page:has(.dtf-gallery-v3 h1) :where(h1.entry-title,h1.page-title,h1.wp-block-post-title):not(.dtf-gallery-v3 h1){display:none!important}
.dtf-gallery-v3{--ink:#142f1d;--muted:#56685b;--green:#216c3d;--deep:#06170e;--gold:#d6b75c;--cream:#f8f5ec;--soft:#eef2e9;--line:rgba(20,47,29,.14);background:var(--cream);color:var(--ink);overflow:hidden}.dtf-gallery-v3 *{box-sizing:border-box}.dtf-gallery-v3 .wrap{width:min(1240px,calc(100% - clamp(28px,6vw,72px)));margin-inline:auto}.dtf-gallery-v3 .hero{padding:clamp(32px,5vw,64px) 0;background:radial-gradient(circle at 84% 8%,rgba(214,183,92,.18),transparent 29%),linear-gradient(145deg,#06170e,#10341f);color:#fff}.dtf-gallery-v3 .hero-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:clamp(34px,6vw,72px);align-items:center}.dtf-gallery-v3 .eyebrow{margin:0 0 10px;color:var(--gold);font-size:.76rem;font-weight:950;letter-spacing:.13em;text-transform:uppercase}.dtf-gallery-v3 h1{max-width:22ch;margin:0;font-size:clamp(2.9rem,6vw,5.5rem);line-height:.94;letter-spacing:-.055em;text-wrap:balance}.dtf-gallery-v3 .lede{max-width:680px;margin:22px 0 0;color:#d5e2d9;font-size:clamp(1.02rem,1.4vw,1.16rem);line-height:1.72}.dtf-gallery-v3 .actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:26px}.dtf-gallery-v3 .btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:10px 17px;border:1px solid rgba(255,255,255,.25);border-radius:12px;color:#fff!important;text-decoration:none!important;font-weight:900}.dtf-gallery-v3 .btn.primary{background:var(--gold);border-color:var(--gold);color:#06170e!important}.dtf-gallery-v3 .genetics-mosaic{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;align-items:center}.dtf-gallery-v3 .genetics-mosaic a{display:block}.dtf-gallery-v3 .genetics-mosaic img{display:block;width:100%;aspect-ratio:2/3;object-fit:contain;background:#fff;padding:5px;border-radius:14px;box-shadow:0 18px 42px rgba(0,0,0,.28)}.dtf-gallery-v3 .section{padding:clamp(28px,5vw,56px) 0}.dtf-gallery-v3 .soft{background:var(--soft)}.dtf-gallery-v3 .dark{background:#0c2818;color:#fff}.dtf-gallery-v3 .heading{display:flex;align-items:end;justify-content:space-between;gap:30px;margin-bottom:clamp(24px,4vw,38px)}.dtf-gallery-v3 .heading h2{margin:0;max-width:740px;font-size:clamp(2.05rem,4vw,3.55rem);line-height:1;letter-spacing:-.045em;text-wrap:balance}.dtf-gallery-v3 .heading>p{max-width:500px;margin:0;color:var(--muted);line-height:1.66}.dtf-gallery-v3 .dark .heading>p{color:#c3d2c7}.dtf-gallery-v3 .genetics-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}.dtf-gallery-v3 .strain{margin:0;overflow:hidden;border:1px solid var(--line);border-radius:18px;background:#fff;box-shadow:0 11px 28px rgba(18,49,29,.07)}.dtf-gallery-v3 .strain a.image{display:block;background:#fff}.dtf-gallery-v3 .strain img{display:block;width:100%;aspect-ratio:2/3;object-fit:contain;padding:8px}.dtf-gallery-v3 .strain figcaption{display:grid;gap:7px;padding:16px 18px 18px;color:var(--muted);line-height:1.5}.dtf-gallery-v3 .strain figcaption strong{color:var(--ink);font-size:1.05rem}.dtf-gallery-v3 .strain figcaption a,.dtf-gallery-v3 .visual figcaption a{max-width:100%;overflow-wrap:anywhere;color:var(--green)!important;text-decoration:none!important;font-weight:900}.dtf-gallery-v3 .visual-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}.dtf-gallery-v3 .visual{margin:0;overflow:hidden;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 10px 25px rgba(18,49,29,.06)}.dtf-gallery-v3 .visual>a{display:block;aspect-ratio:4/3;overflow:hidden;background:#e6ece6}.dtf-gallery-v3 .visual img{display:block;width:100%;height:100%;object-fit:contain}.dtf-gallery-v3 .visual figcaption{display:grid;gap:9px;padding:15px 16px 17px}.dtf-gallery-v3 .empty{max-width:780px;padding:30px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}.dtf-gallery-v3 .empty h3{margin:0 0 10px;font-size:clamp(1.45rem,3vw,2rem)}.dtf-gallery-v3 .empty p{margin:0;color:var(--muted);line-height:1.7}.dtf-gallery-v3 .empty a{display:inline-flex;margin-top:16px;color:var(--green)!important;font-weight:900}.dtf-gallery-v3 .collection-list{border-top:1px solid #31543d}.dtf-gallery-v3 .collection{display:grid;grid-template-columns:minmax(170px,.35fr) minmax(0,1fr) auto;gap:22px;align-items:center;padding:22px 0;border-bottom:1px solid #31543d}.dtf-gallery-v3 .collection h3{margin:0;color:#fff;font-size:1.12rem}.dtf-gallery-v3 .collection p{margin:0;color:#c4d5c8;line-height:1.58}.dtf-gallery-v3 .collection a{color:#e7cb74!important;font-weight:900;text-decoration:none!important}.dtf-gallery-v3 .note{margin:20px 0 0;color:#728176;font-size:.88rem;line-height:1.65}@media(max-width:980px){.dtf-gallery-v3 .hero-grid{grid-template-columns:1fr}.dtf-gallery-v3 .genetics-mosaic{max-width:720px}.dtf-gallery-v3 .genetics-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.dtf-gallery-v3 .visual-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.dtf-gallery-v3 .heading{align-items:flex-start;flex-direction:column}.dtf-gallery-v3 .collection{grid-template-columns:1fr auto}.dtf-gallery-v3 .collection p{grid-column:1 / -1;grid-row:2}}@media(max-width:620px){.dtf-gallery-v3 .wrap{width:min(100% - 28px,1240px)}.dtf-gallery-v3 .hero{padding:52px 0}.dtf-gallery-v3 h1{font-size:clamp(2.6rem,12vw,4rem)}.dtf-gallery-v3 .genetics-mosaic{grid-template-columns:repeat(2,minmax(0,1fr))}.dtf-gallery-v3 .genetics-grid,.dtf-gallery-v3 .visual-grid{grid-template-columns:1fr}.dtf-gallery-v3 .actions{display:grid}.dtf-gallery-v3 .btn{width:100%}.dtf-gallery-v3 .collection{grid-template-columns:1fr}.dtf-gallery-v3 .collection p,.dtf-gallery-v3 .collection a{grid-column:1;grid-row:auto}}
.dtf-gallery-v3 .gallery-details summary{display:list-item;align-content:center;min-height:44px;padding:12px 8px;cursor:pointer;font-weight:800;color:var(--ink);border-bottom:1px solid var(--line)}
.dtf-gallery-v3 .gallery-details .visual-grid{margin-top:16px}
.dtf-gallery-v3 a:focus-visible,.dtf-gallery-v3 summary:focus-visible{outline:3px solid #216c3d;outline-offset:3px}
.dtf-gallery-v3 .hero a:focus-visible,.dtf-gallery-v3 .dark a:focus-visible{outline-color:#efd679}
.dtf-gallery-v3 .collection{grid-template-columns:minmax(0,1fr) auto}
.dtf-gallery-v3 .collection a,.dtf-gallery-v3 figcaption a{display:inline-flex;align-items:center;min-height:44px;max-width:100%;overflow-wrap:anywhere}
@media(max-width:420px){.dtf-gallery-v3 .collection{grid-template-columns:1fr}}
</style>`;

const eduSection=educational.length?`<details class="gallery-details"><summary>View ${educational.length} approved visual${educational.length===1?'':'s'}</summary><div class="visual-grid">${educational.map(educationFigure).join('')}</div></details>`:`<div class="empty"><h3>Explore plant science in the learning library.</h3><p>This gallery shows only educational visuals that have passed content review. For detailed plant-science explanations, diagrams, and source references, open the learning library.</p><a href="/learn/">Continue with the text-first learning system <span aria-hidden="true">→</span></a></div>`;
const content=`${css}<div class="dtf-gallery-v3" data-dtf-gallery-visual-v3="true" data-dtf-gallery-media-policy="approved-only">
<section class="hero"><div class="wrap hero-grid"><div><p class="eyebrow">DTF Visual Library</p><h1>See the genetics first. Explore the science behind them.</h1><p class="lede">Reviewed DTF Genetics strain-card artwork leads this archive. Educational graphics appear only after they pass the site's public visual-quality gate.</p><div class="actions"><a class="btn primary" href="#dtf-genetics-gallery">Browse genetics artwork</a><a class="btn" href="#thc-visual-gallery">Plant-science visuals</a><a class="btn" href="/learn/infographics/">Open visual library</a></div></div></div></section>
<section class="section" id="dtf-genetics-gallery"><div class="wrap"><div class="heading"><h2>Reviewed genetics artwork.</h2><p>These are product and breeding-project visuals, kept separate from education media so each image has one clear public role.</p></div><div class="genetics-grid">${Object.values(picked).map(strainFigure).join('')}</div><p class="note">Education graphics do not stand in for cultivar artwork here.</p></div></section>
<section class="section soft" id="thc-visual-gallery"><div class="wrap"><div class="heading"><h2>Approved plant-science visuals.</h2><p>${educational.length?`${educational.length} role-approved educational visual${educational.length===1?' is':'s are'} currently available.`:'The quality gate is intentionally stricter than an image-count target.'}</p></div>${eduSection}</div></section>
<section class="section dark"><div class="wrap"><div class="heading"><h2>Explore related sections.</h2></div><div class="collection-list"><article class="collection"><h3>Genetics</h3><a href="/seeds/">Open Seeds →</a></article><article class="collection"><h3>Learning</h3><a href="/learn/">Open Learn →</a></article><article class="collection"><h3>Diagnostic</h3><a href="/growlens/">Open Diagnostic →</a></article><article class="collection"><h3>Games</h3><a href="/games/">Open Games →</a></article></div></div></section></div>`;

const required=['dtf-gallery-owned-theme-title-suppression','data-dtf-gallery-visual-v3="true"','data-dtf-gallery-media-policy="approved-only"','See the genetics first. Explore the science behind them.','Education graphics do not stand in for cultivar artwork here.','Blue Mango F2 Regular DTF Genetics strain card','Blue Mango F2 Feminized DTF Genetics strain card','Blue Bubblegum F1 Regular DTF Genetics strain card','Mango Bubbles F1 Regular DTF Genetics strain card'];
function validateGallery(saved){
  for(const marker of required)if(!saved.includes(marker))throw new Error(`Gallery V3 did not persist: ${marker}`);
  for(const banned of [...bannedPrefixes,...bannedUrls])if(banned&&saved.toLowerCase().includes(banned))throw new Error(`Gallery V3 still contains quarantined visual identity: ${banned}`);
  const imageCount=(saved.match(/<img\b/gi)||[]).length;
  if(imageCount<4)throw new Error(`Gallery V3 persisted only ${imageCount} images; four reviewed genetics images are required.`);
  return imageCount;
}
// Validate before a write; do not retry an ambiguous POST.
validateGallery(content);
const changed=needsGalleryWrite(page,content);
if(apply&&changed)await request(`/wp-json/wp/v2/pages/${page.id}`,{method:'POST',body:JSON.stringify({title:'Gallery',content,status:'publish'})});
const check=apply&&changed?await request(`/wp-json/wp/v2/pages/${page.id}?context=edit`):apply?page:{content:{raw:content}};
const saved=rendered(check.content);
const imageCount=validateGallery(saved);
const report={generatedAt:new Date().toISOString(),apply,changed,writePerformed:apply&&changed,pageId:page.id,policyMode:policy.mode,geneticsImages:4,approvedEducationImages:educational.length,totalImages:imageCount,backupDir};
await writeFile(join(backupDir,'gallery-report.json'),`${JSON.stringify(report,null,2)}\n`);
await writeFile(join(backupRoot,'gallery-visual-v3-backup-path.txt'),`${backupDir}\n`);
console.log(JSON.stringify(report,null,2));
