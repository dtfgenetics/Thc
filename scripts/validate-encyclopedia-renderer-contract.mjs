import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import { createHash } from 'node:crypto';
import { effectiveLessonAssessment } from './lib/encyclopedia-assessment-v2.mjs';
import { fingerprintOf } from './lib/encyclopedia-source-fingerprint.mjs';
import { preserveExistingLessonVisual } from './lib/encyclopedia-visual-preservation.mjs';

const file='scripts/publish-wordpress-encyclopedia-canonical-batch.mjs';
const src=fs.readFileSync(file,'utf8');
const visualHelper=fs.readFileSync('scripts/lib/encyclopedia-visual-preservation.mjs','utf8');
const errors=[];
const required=[
  ['lesson navigation','thc-lesson-nav'],
  ['related tools panel','toolLinksFor'],
  ['GrowLens link',"'GrowLens','/growlens/'"],
  ['education search link','/learn/search/'],
  ['measurement section','<h2 id="measure">Measure and record</h2>'],
  ['misconception section','<h2 id="misconceptions">Common misconceptions</h2>'],
  ['semantic misconception list','<ol class="thc-paired" aria-label="Misconceptions and scientific corrections"'],
  ['individually grouped misconception list items','<li><p><strong>Misconception:</strong>'],
  ['visible numbered misconception list','.thc-paired>li::marker'],
  ['evidence limits section','<h2 id="evidence-limits">Evidence limits and uncertainty</h2>'],
  ['approved practical-resource section','practicalResourcesHtml'],
  ['practical-resource approval gate',"status==='approved'&&x.publicRoute"],
  ['desktop article/sidebar layout','thc-layout'],
  ['mobile breakpoint','@media(max-width:640px)'],
  ['previous lesson behavior','← Previous'],
  ['next lesson behavior','Next →'],
  ['canonical live fingerprint','data-thc-source-fingerprint'],
  ['separate visitor layout identity','data-thc-lesson-layout="disclosure-v1"'],
  ['native lesson reference disclosure','<details class="thc-disclosure">'],
  ['structured-data renderer','encyclopediaStructuredDataHtml'],
  ['breadcrumb navigation','thc-breadcrumbs'],
  ['long-page contents navigation','thc-toc'],
  ['glossary integration','/learn/glossary/'],
  ['titled related lesson cards','thc-related-card'],
  ['source/evidence section','Sources and evidence'],
  ['source link handling','noopener noreferrer'],
  ['source register loading','source-register.json'],
  ['reader-facing source titles','source.title||source.id||raw'],
  ['source applicability context','source.useAndLimitation'],
  ['source provenance identifier','thc-source-id'],
  ['explicit uncertainty messaging','Evidence limits and uncertainty'],
  ['review state note','thc-review-note'],
  ['download state','thc-downloads'],
  ['small-phone breakpoint','@media(max-width:380px)'],
  ['tablet breakpoint','@media(max-width:900px)'],
  ['horizontal table overflow','overflow-x:auto'],
  ['print/offline reading support','@media print'],
  ['stable lesson visual anchor','<!-- THC-ENC-VISUAL-ANCHOR -->'],
  ['direct lesson reading navigation','href="#core-science">Read lesson'],
  ['mobile touch target','.thc-nav .thc-btn{min-height:44px'],
  ['responsive teaching figure images','.thc-main figure img{max-width:100%;height:auto}'],
  ['readable figure captions','.thc-main figcaption{font-size:.9rem;line-height:1.55']
];
for(const [label,needle] of required)if(!src.includes(needle))errors.push('renderer missing '+label);
for(const [label,needle] of [['durable lesson visual preservation marker','data-thc-lesson-visual-id='],['durable lesson visual figure fallback','lessonVisualFigurePattern']])if(!visualHelper.includes(needle))errors.push('visual preservation helper missing '+label);
if(src.includes('fake visual')||src.includes('placeholder teaching visual'))errors.push('renderer must not emit fake visual placeholders');
for(const forbidden of ['<h2 id="reasoning">Check your reasoning</h2>','rationaleHtml(a)','checks.prompts','checks.scoringIntent','Answer rationale']) {
  if(src.includes(forbidden)) errors.push('Non-certification encyclopedia publisher still includes assessment copy: '+forbidden);
}
if(!src.includes('workedExampleHtml(a)')) errors.push('Renderer must retain non-graded worked educational examples.');
const visualFixture='<figure class="thc-lesson-visual" data-thc-lesson-visual-id="THC-ENC-041"><img src="https://dtfseeds.com/wp-content/uploads/example.jpg" alt="Root tip visual"></figure>';
const freshFixture='<article>before<!-- THC-ENC-VISUAL-ANCHOR --><h2>Core science</h2></article>';
const preserved=preserveExistingLessonVisual({slug:'thc-enc-041',existingRaw:visualFixture,content:freshFixture});
if(!preserved.includes(visualFixture))errors.push('renderer must preserve a WordPress-normalized lesson visual figure when wrapper comments are absent');
if((preserved.match(/data-thc-lesson-visual-id=/g)||[]).length!==1)errors.push('renderer visual preservation must not duplicate lesson visual markers');
const alreadyRendered=preserveExistingLessonVisual({slug:'thc-enc-041',existingRaw:visualFixture,content:freshFixture.replace('<!-- THC-ENC-VISUAL-ANCHOR -->',visualFixture+'<!-- THC-ENC-VISUAL-ANCHOR -->')});
if((alreadyRendered.match(/data-thc-lesson-visual-id=/g)||[]).length!==1)errors.push('renderer must not duplicate a visual already present in new content');

if((src.match(/\$\{esc\(a\.objective\)\}/g)||[]).length!==1) errors.push('Renderer must display the lesson objective exactly once.');
// Execute the publisher's exact fingerprint code against real canonical content.
// Preserve existing public fingerprint identity and avoid false mass-republication.
const lesson=JSON.parse(fs.readFileSync('content/encyclopedia/volume-08/lessons/thc-enc-141.json','utf8'));
const previousFingerprint=a=>createHash('sha256').update(JSON.stringify({
  id:a.id,title:a.title,objective:a.objective,terms:a.terms,coreScience:a.coreScience,
  cultivationRelevance:a.cultivationRelevance,measureAndRecord:a.measureAndRecord,
  misconceptions:a.misconceptions,evidenceLimits:a.evidenceLimits,crossLinks:a.crossLinks,
  sourceNotes:a.sourceNotes,assessment:effectiveLessonAssessment(a).prompts
})).digest('hex').slice(0,24);
assert.match(fingerprintOf(lesson),/^[0-9a-f]{24}$/);
assert.equal(fingerprintOf(lesson),previousFingerprint(lesson));
assert.notEqual(fingerprintOf({...lesson,objective:lesson.objective+' Additional context.'}),fingerprintOf(lesson));
for(const path of [file,'scripts/audit-live-encyclopedia-copy.mjs','scripts/verify-wordpress-encyclopedia-full-live.mjs','scripts/repair-wordpress-encyclopedia-copy-defects.mjs']){
 const source=fs.readFileSync(path,'utf8');
 assert.ok(source.includes("import { fingerprintOf } from './lib/encyclopedia-source-fingerprint.mjs';"),path+' must import the executed fingerprint implementation');
 assert.doesNotMatch(source,/const fingerprintOf\s*=/,path+' must not duplicate the fingerprint implementation');
}
if(errors.length){
  console.error('Encyclopedia renderer validation failed:');
  errors.forEach(e=>console.error(' - '+e));
  process.exit(1);
}
execFileSync(process.execPath,['--test','scripts/test/encyclopedia-lesson-disclosure.test.mjs'],{stdio:'inherit'});
console.log('Encyclopedia renderer contract validation passed.');
