import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {preserveExistingLessonVisual,LESSON_VISUAL_ANCHOR} from '../lib/encyclopedia-visual-preservation.mjs';

const publisher=new URL('../publish-wordpress-encyclopedia-canonical-batch.mjs',import.meta.url);
const runtime=fs.readFileSync(publisher,'utf8');
const fixture={
 id:'THC-ENC-042',number:42,title:'Reference & evidence',
 objective:'Primary overview remains visible.',
 coreScience:['First scientific explanation.','Second scientific explanation.'],
 cultivationRelevance:['Application context.'],
 measureAndRecord:[{field:'Measurement field',requirement:'Measurement description.'}],
 misconceptions:[{claim:'Example mistaken claim.',correction:'Example scientific correction.'}],
 evidenceLimits:['Essential evidence boundary.'],
 terms:[{term:'Example term',definition:'Example definition.'}],
 crossLinks:['THC-ENC-041','THC-ENC-043'],
 sourceNotes:['SRC-ONE'],
 downloads:[{status:'approved',publicRoute:'/approved-download.pdf',title:'Approved download'},{status:'draft',publicRoute:'/private-download.pdf',title:'Draft download'}],
 practicalResources:[{status:'approved',publicRoute:'/approved-resource/',title:'Approved resource'},{status:'review',publicRoute:'/private-resource/',title:'Review resource'}]
};
const worked={title:'Reference reasoning',scenario:'Example scenario.',reasoningPath:['Reasoning step.'],evidenceToCollect:['Evidence detail.'],weakAnswerPatterns:['Misinterpretation example.'],verification:'Verification detail.',boundary:'Applicability detail.'};

// Execute only the actual publisher's pure rendering definitions. Never import
// the publisher itself: its top level reads credentials and can write to WP.
function renderer(code,options={}){
 const ranges=[['const esc=','const sleep='],['const toolLinksFor=','const now=']];
 const definitions=ranges.map(([a,b])=>{const start=code.indexOf(a),end=code.indexOf(b,start);assert.ok(start>=0&&end>start);return code.slice(start,end)}).join('\n');
 const registryTitleById=new Map([['THC-ENC-041','Previous reference'],['THC-ENC-042',fixture.title],['THC-ENC-043','Next reference']]);
 return vm.runInNewContext(definitions+'\narticleHtml',{
  site:'https://dtfseeds.com',registryById:new Map([['THC-ENC-042',{part:3}]]),registryTitleById,
  sourceRegistryById:new Map([['SRC-ONE',{id:'SRC-ONE',title:'Reference source',location:'https://example.org/source',useAndLimitation:'Source applicability detail.'}]]),
  publicationCeiling:420,
  inspectLessonCrossLinks:(links)=>({ids:Array.isArray(links)?links:[]}),splitMisconceptionPair:()=>null,
  prose:value=>typeof value==='string'?value:value?.text||'',displaySourceNote:String,
  learnerFacingWorkedExampleFor:()=>options.example===false?null:worked,
  fingerprintOf:()=> '0123456789abcdef01234567',
  encyclopediaStructuredDataHtml:()=>'<script type="application/ld+json">{"@type":"Article"}</script>'
 });
}
const html=renderer(runtime)(fixture);
const content=html.slice(html.indexOf('<main class="thc-ency"'));
const hrefs=body=>[...body.matchAll(/href="([^"]+)"/g)].map(m=>m[1]);
const disclosureAt=id=>new RegExp('<details class="[^"]*thc-disclosure[^"]*"[^>]*><summary><h2 id="'+id+'">[^<]+</h2></summary><div class="thc-disclosure-body">([\\s\\S]*?)</details>');

test('primary lesson reading and limitations are visible; support sections are native closed disclosures',()=>{
 assert.match(content,/data-thc-lesson-layout="disclosure-v1"/);
 assert.match(content,/data-thc-source-fingerprint="0123456789abcdef01234567"/);
 assert.match(content,/<h1>Reference &amp; evidence<\/h1>/);
 assert.match(content,/<div class="thc-note thc-objective"><strong>Overview<\/strong><p>Primary overview remains visible\.<\/p><\/div>/);
 assert.match(content,/class="thc-review-note" role="note"/);
 assert.match(content,/<!-- THC-ENC-VISUAL-ANCHOR --><h2 id="core-science">Core science<\/h2><p>First scientific explanation\.<\/p><p>Second scientific explanation\.<\/p>/);
 assert.match(content,/<\/details><h2 id="evidence-limits">Evidence limits and uncertainty<\/h2><p>Essential evidence boundary\.<\/p>/);
 for(const id of ['cultivation','measure','misconceptions','practical-resources','related','sources','downloads','terms-to-know','related-tools']){
  assert.match(content,disclosureAt(id),id);
 }
 assert.match(content,/<details class="thc-toc thc-disclosure"><summary><strong>On this page<\/strong>/);
 assert.match(content,/<details class="thc-example"><summary id="worked-example">/);
 assert.doesNotMatch(content,/<details[^>]*\sopen(?:[\s=>])/);
 assert.equal((content.match(/Primary overview remains visible\./g)||[]).length,1);
});

test('all existing learning, evidence, tool and approved resource content remains accessible',()=>{
 for(const value of ['Application context.','Measurement description.','Example mistaken claim.','Example scientific correction.','Example definition.','Reference source','SRC-ONE','Source applicability detail.','Approved download','Approved resource','Example scenario.','Verification detail.','Applicability detail.','Reading guidance']){
  assert.ok(content.includes(value),value);
 }
 const links=hrefs(content);
 for(const link of ['/learn/','/learn/encyclopedia/','/learn/glossary/','/learn/glossary/?term=Example%20term','https://example.org/source','/approved-download.pdf','/approved-resource/','/learn/encyclopedia/thc-enc-041/','/learn/encyclopedia/thc-enc-043/','/water-quality-lab/']){
  assert.ok(links.includes(link),link);
 }
 assert.ok(!links.includes('/private-download.pdf')&&!links.includes('/private-resource/'));
 assert.match(content,/Previous reference/);assert.match(content,/Next reference/);
 assert.match(content,/Expand the sections you want to include before printing or saving/);
});

test('every navigation fragment has exactly one target, and optional destinations only exist when rendered',()=>{
 const check=body=>{
  for(const url of hrefs(body).filter(h=>h.startsWith('#'))){
   assert.equal([...body.matchAll(new RegExp('\\bid="'+url.slice(1)+'"','g'))].length,1,url);
  }
 };
 check(content);
 for(const id of ['measure','sources','terms-to-know','related-tools'])assert.match(content,disclosureAt(id),id);
 const noOptional=renderer(runtime,{example:false})({...fixture,practicalResources:[],downloads:[]});
 check(noOptional);
 assert.ok(!hrefs(noOptional).includes('#worked-example')&&!hrefs(noOptional).includes('#practical-resources'));
 assert.match(noOptional,/No lesson-specific download is approved/);
 assert.match(noOptional,disclosureAt('downloads'));
 const end=renderer(runtime,{example:false})({...fixture,id:'THC-ENC-420',number:420});
 assert.ok(!hrefs(end).includes('/learn/encyclopedia/thc-enc-421/'));assert.match(end,/Browse all topics/);
});

test('visual preservation keeps the existing approved figure in the visible core reading flow',()=>{
 const figure='<figure class="thc-lesson-visual" data-thc-lesson-visual-id="THC-ENC-042"><img src="/example.png" alt="Fixture visual"></figure>';
 const next=preserveExistingLessonVisual({slug:'thc-enc-042',existingRaw:figure,content:html});
 assert.equal((next.match(/data-thc-lesson-visual-id=/g)||[]).length,1);
 assert.ok(next.includes(figure+'\n'+LESSON_VISUAL_ANCHOR+'<h2 id="core-science">'));
 assert.ok(!next.includes('<summary>'+figure));
 assert.match(html,/<script type="application\/ld\+json">/);
});

test('responsive disclosure contract keeps controls reachable, with print guidance rather than a guaranteed print claim',()=>{
 for(const marker of ['min-height:44px','@media(max-width:640px)','@media(max-width:380px)','summary:focus-visible','scroll-margin-top:calc(var(--dtf-global-header-height,80px)','@media print','::details-content']){
  assert.ok(html.includes(marker),marker);
 }
 assert.doesNotMatch(content,/<script\b/);
});

// Exact non-fragment href sequence captured from the pre-change renderer
// using the same fixture. The only newly introduced URLs are local TOC anchors.
test('complete baseline non-fragment href sequence remains unchanged',()=>{
 assert.deepEqual(hrefs(html).filter(h=>!h.startsWith('#')),[
  '/learn/','/learn/encyclopedia/','/learn/encyclopedia/','/learn/search/?q=Reference%20%26%20evidence',
  '/approved-resource/','/learn/encyclopedia/thc-enc-041/','/learn/encyclopedia/thc-enc-043/',
  'https://example.org/source','/approved-download.pdf','/learn/encyclopedia/thc-enc-041/',
  '/learn/encyclopedia/thc-enc-043/','/learn/glossary/?term=Example%20term','/learn/glossary/',
  '/water-quality-lab/','/ph-meter/','/tds-meter/','/dryback-lab/','/fertigation-lab/',
  '/learn/encyclopedia/','/learn/infographics/','/learn/'
 ]);
});
