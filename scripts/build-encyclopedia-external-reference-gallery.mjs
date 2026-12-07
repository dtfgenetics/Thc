#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { paragraphNumber, validateReference } from './lib/encyclopedia-external-references.mjs';
const base='content/encyclopedia/review/open-references';
const index=JSON.parse(fs.readFileSync(path.join(base,'placement-index.json'),'utf8'));
const ledger=JSON.parse(fs.readFileSync(path.join(base,'independent-review.json'),'utf8'));
const out=path.join(base,'gallery.html');
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
const decisions=new Map(ledger.items.map(x=>[x.id,x]));
const licenses={'CC0':'https://creativecommons.org/publicdomain/zero/1.0/','CC BY 4.0':'https://creativecommons.org/licenses/by/4.0/','CC BY-SA 3.0':'https://creativecommons.org/licenses/by-sa/3.0/','CC BY-SA 4.0':'https://creativecommons.org/licenses/by-sa/4.0/'};
const unique=new Set();
const groups=new Map();
for(const asset of index.assets){
  if(unique.has(asset.id))throw Error('Duplicate review asset '+asset.id);
  unique.add(asset.id);
  const d=decisions.get(asset.id);
  if(!d||d.sha256!==asset.sha256)throw Error('Review decision missing or stale '+asset.id);
  validateReference(asset,d);
  const num=Number(asset.lessonId.slice(-3)),vol=String(Math.ceil(num/20)).padStart(2,'0');
  const lesson=JSON.parse(fs.readFileSync('content/encyclopedia/volume-'+vol+'/lessons/'+asset.lessonId.toLowerCase()+'.json','utf8'));
  const p=paragraphNumber(asset.placement);
  if(lesson.id!==asset.lessonId||typeof lesson.coreScience[p-1]!=='string')throw Error('Invalid lesson context '+asset.id);
  const bytes=fs.readFileSync(asset.repositoryPath);
  if(bytes.length!==asset.bytes||createHash('sha256').update(bytes).digest('hex')!==asset.sha256)throw Error('Hash mismatch '+asset.id);
  const url='assets/'+asset.lessonId+'/'+asset.file;
  const license=licenses[asset.license]?'<a href="'+esc(licenses[asset.license])+'">'+esc(asset.license)+'</a>':esc(asset.license);
  const checks=['Scientific accuracy','Anatomical or diagram labels','Misconception safeguards','Accessibility','Provenance and rights','Responsive legibility'].map(s=>'<li>'+esc(s)+'</li>').join('');
  const status=d.decision==='approved'&&d.publicationAuthorized===true?'Approved in ledger':'Review required';
  const card='<article id="'+esc(asset.id)+'"><header><h3>'+esc(asset.id)+'</h3><span class="status">'+status+'</span></header><figure><a href="'+esc(url)+'"><img src="'+esc(url)+'" loading="lazy" decoding="async" width="'+asset.width+'" height="'+asset.height+'" alt="'+esc(asset.alt)+'"></a><figcaption>'+esc(asset.caption)+'</figcaption></figure><dl><dt>Placement</dt><dd>After core science paragraph '+p+'</dd><dt>Lesson context</dt><dd>'+esc(lesson.coreScience[p-1])+'</dd><dt>Attribution</dt><dd>'+esc(asset.credit)+' · '+license+' · <a href="'+esc(asset.source)+'">Source file and rights</a></dd><dt>Modifications</dt><dd>'+esc(asset.modifications)+'</dd><dt>Alt text</dt><dd>'+esc(asset.alt)+'</dd><dt>Exact review hash</dt><dd class="hash">'+asset.sha256+'</dd><dt>Image size</dt><dd>'+asset.width+' × '+asset.height+' px · '+asset.bytes.toLocaleString('en-US')+' bytes</dd></dl><details><summary>Required independent checks</summary><ul>'+checks+'</ul><p>Record real review decisions in independent-review.json. This gallery does not grant publication approval.</p></details></article>';
  if(!groups.has(asset.lessonId))groups.set(asset.lessonId,{title:lesson.title,cards:[]});
  groups.get(asset.lessonId).cards.push(card);
}
const nav=[...groups].map(([id,g])=>'<li><a href="#'+id+'">'+esc(id+' · '+g.title)+'</a></li>').join('');
const sections=[...groups].map(([id,g])=>'<section id="'+id+'"><h2>'+esc(id+' · '+g.title)+'</h2><div class="grid">'+g.cards.join('')+'</div></section>').join('');
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>THC Encyclopedia reference review</title><style>body{font:16px/1.6 system-ui,sans-serif;background:#f5f7f5;color:#18251e;margin:0}main{max-width:1100px;margin:auto;padding:clamp(16px,4vw,48px)}h1,h2,h3{line-height:1.25}header,.grid{display:grid;gap:16px}.grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))}article,nav{background:white;border:1px solid #bac7be;border-radius:12px;padding:18px;min-width:0}article header{display:flex;justify-content:space-between;flex-wrap:wrap;align-items:baseline}figure{margin:0}img{display:block;width:100%;height:auto;max-height:720px;object-fit:contain;background:#edf1ee}figcaption{font-weight:600;margin-top:10px}dt{font-weight:700;margin-top:12px}dd{margin:0}.hash{overflow-wrap:anywhere;font-family:monospace;font-size:.83rem}.status{font-size:.85rem;color:#405c4a}a{color:#175839;text-underline-offset:3px}a:focus-visible,summary:focus-visible{outline:3px solid #175839;outline-offset:3px}section{margin-top:38px;scroll-margin-top:12px}details{margin-top:12px}summary{cursor:pointer}</style></head><body><main><h1>THC Encyclopedia reference review</h1><p>Internal review package · '+unique.size+' actual committed images · '+groups.size+' lessons. Click an image for full resolution. This is not public publication authorization.</p><nav aria-label="Lesson index"><ul>'+nav+'</ul></nav>'+sections+'</main></body></html>\n';
if(process.argv.includes('--check')){
 if(!fs.existsSync(out)||fs.readFileSync(out,'utf8')!==html)throw Error('Review gallery out of date');
}else fs.writeFileSync(out,html);
console.log('Reference gallery: '+unique.size+' images, '+groups.size+' lessons; exact hashes verified.');
