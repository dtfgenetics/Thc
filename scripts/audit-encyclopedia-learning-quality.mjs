import fs from 'node:fs';
import path from 'node:path';
import { approvedVisualInventory, uniqueApprovedVisuals } from './lib/encyclopedia-approved-visuals.mjs';
import { readCanonicalEncyclopediaLessons } from './lib/encyclopedia-canonical-lessons.mjs';
import { loadEncyclopediaRegistry } from './lib/encyclopedia-registry.mjs';
import { explainedMisconceptionCount, indexLearningLessons, publicationState } from './lib/encyclopedia-learning-evidence.mjs';

import { inspectLessonCrossLinks } from './lib/encyclopedia-crosslinks.mjs';
import { prose } from './lib/encyclopedia-instructional-depth.mjs';

import { curatedVisualInventory, mergeCuratedVisuals } from './lib/encyclopedia-curated-visuals.mjs';
const root=process.cwd();
const strict=process.argv.includes('--strict');
const encRoot=path.join(root,'content','encyclopedia');
const outPath=path.join(root,'data','encyclopedia-learning-quality-audit.json');

const readJson=file=>{try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch{return null}};
const arr=v=>Array.isArray(v)?v:[];
const txt=v=>String(v??'').trim();
const registry=loadEncyclopediaRegistry(root);
if(!registry.entries.length) throw new Error('Missing controlled encyclopedia registry.');

const lessons=indexLearningLessons(registry.entries,readCanonicalEncyclopediaLessons(root).map(lesson=>({...lesson,_file:lesson.__path})));
const visualQueue=readJson(path.join(encRoot,'visual-production-queue-v1.json'));
const visualBriefById=new Map(arr(visualQueue?.items).map(row=>[row.lessonId,row]));
const approvedLedgerPath=path.join(root,'data','encyclopedia-visual-approved-assets.json');
const approvedLedger=readJson(approvedLedgerPath);
const visualLedgerStatus=Array.isArray(approvedLedger?.assets)?'available':fs.existsSync(approvedLedgerPath)?'invalid':'missing';
const verifiedVisuals=approvedVisualInventory(root,arr(approvedLedger?.assets));
const curatedVisuals=curatedVisualInventory(root,registry.entries);

const termsOf=l=>arr(l.terms).length?arr(l.terms):arr(l.termsToKnow);
const measuresOf=l=>arr(l.measureAndRecord).length?arr(l.measureAndRecord):arr(l.measurements);
const sourcesOf=l=>arr(l.sourceNotes).length?arr(l.sourceNotes):arr(l.evidence);
const validIds=new Set(registry.entries.map(entry=>entry.id));
const crossOf=l=>inspectLessonCrossLinks(l.crossLinks,validIds,l.id);
const misconceptionRows=l=>arr(l.misconceptions);
const pairedMisconceptionCount=l=>explainedMisconceptionCount(misconceptionRows(l));
const approvedVisualCount=id=>mergeCuratedVisuals(uniqueApprovedVisuals(verifiedVisuals.get(id)||[]),curatedVisuals.get(id)).length;
const sourceCopyIssue=l=>sourcesOf(l).some(s=>/\b(?:Open|ppen) sourc(?:\b|ee\b)|\bsourcee\b|\babstracte\b/i.test(prose(s)));
const placeholderIssue=l=>misconceptionRows(l).some(x=>/see the (controlled )?lesson evidence and context/i.test(typeof x==='string'?x:JSON.stringify(x)));

const rows=registry.entries.map(entry=>{
  const l=lessons.get(entry.id);
  const exists=Boolean(l);
  const misconceptionCount=exists?misconceptionRows(l).length:0;
  const individualCanonical=Boolean(l?._file?.replaceAll('\\','/').includes('/lessons/'));
  const publication=publicationState(l);
  const publicationAuthorized=publication.authorized;
  const links=crossOf(l||{});
  const record={
    id:entry.id,number:entry.number,part:entry.part,title:entry.title,
    exists,sourceFile:l?._file||null,individualCanonical,publicationAuthorized,publicationAuthorizationConflict:publication.conflict,
    objective:Boolean(prose(l?.objective||arr(l?.learningObjectives)[0]).length>=24),
    terms:termsOf(l||{}).length,
    coreScience:arr(l?.coreScience).length,
    measurements:measuresOf(l||{}).length,
    misconceptions:misconceptionCount,
    pairedMisconceptions:exists?pairedMisconceptionCount(l):0,
    crossLinks:links.ids.length,
    crossLinkErrors:links.errors,
    sources:sourcesOf(l||{}).length,
    approvedVisual:exists&&approvedVisualCount(entry.id)>0,
    approvedVisualCount:approvedVisualCount(entry.id),
    curatedVisual:exists&&curatedVisuals.has(entry.id),
    ...(exists&&curatedVisuals.has(entry.id)?{curatedVisualAsset:{
      repositoryPath:curatedVisuals.get(entry.id).repositoryPath,
      sourceMap:curatedVisuals.get(entry.id).sourceMap,
      sha256:curatedVisuals.get(entry.id).sha256,
      integrityBasis:curatedVisuals.get(entry.id).integrityBasis
    }}:{}),
    visualBriefReady:visualBriefById.has(entry.id),
    sourceCopyIssue:exists?sourceCopyIssue(l):false,
    placeholderIssue:exists?placeholderIssue(l):false
  };
  record.complete=Boolean(
    record.exists&&record.objective&&record.terms>=3&&record.coreScience>=2&&record.measurements>=2&&
    record.misconceptions>=2&&record.pairedMisconceptions>=2&&record.crossLinks>=2&&record.sources>=2&&
    record.approvedVisual&&!record.sourceCopyIssue&&!record.placeholderIssue&&!record.crossLinkErrors.length&&!record.publicationAuthorizationConflict
  );
  return record;
});

const count=key=>rows.filter(r=>r[key]).length;
const summary={
  controlled:rows.length,
  represented:count('exists'),
  individualCanonical:count('individualCanonical'),
  publicationAuthorized:count('publicationAuthorized'),
  publicationAuthorizationConflicts:count('publicationAuthorizationConflict'),
  visualLedgerStatus,
  visualComplete:count('approvedVisual'),
  curatedVisuals:count('curatedVisual'),
  visualBriefReady:count('visualBriefReady'),
  fullyComplete:count('complete'),
  sourceCopyIssues:count('sourceCopyIssue'),
  placeholderIssues:count('placeholderIssue')
};
const byPart=[...new Set(rows.map(r=>r.part))].sort((a,b)=>a-b).map(part=>{
  const partRows=rows.filter(r=>r.part===part);
  const c=k=>partRows.filter(r=>r[k]).length;
  return {part,count:partRows.length,represented:c('exists'),individualCanonical:c('individualCanonical'),visualBriefReady:c('visualBriefReady'),visualComplete:c('approvedVisual'),fullyComplete:c('complete')};
});
const output={
  schemaVersion:1,
  generatedAt:new Date().toISOString(),
  scope:'THC Cannabis Plant Science Encyclopedia only. Academy/course membership is intentionally not an encyclopedia completion criterion.',
  summary,byPart,lessons:rows
};
fs.mkdirSync(path.dirname(outPath),{recursive:true});
fs.writeFileSync(outPath,JSON.stringify(output,null,2)+'\n');

console.log('Encyclopedia learning quality audit');
console.log(JSON.stringify(summary,null,2));

const hardErrors=[];
if(registry.coreCount<420)hardErrors.push('Controlled registry contains fewer than 420 lessons.');
if(summary.represented!==rows.length)hardErrors.push('Not every controlled lesson is represented in source.');
if(summary.sourceCopyIssues)hardErrors.push(summary.sourceCopyIssues+' lesson(s) contain malformed source-copy labels.');
if(summary.placeholderIssues)hardErrors.push(summary.placeholderIssues+' lesson(s) contain generic misconception placeholder text.');
if(summary.publicationAuthorizationConflicts)hardErrors.push(summary.publicationAuthorizationConflicts+' lesson(s) have conflicting publication authorization.');
if(visualLedgerStatus==='invalid')hardErrors.push('Approved visual ledger is invalid.');
if(strict){
  if(visualLedgerStatus!=='available')hardErrors.push('Approved visual ledger is unavailable. Build it before strict validation.');
  if(summary.individualCanonical!==rows.length)hardErrors.push((rows.length-summary.individualCanonical)+' lesson(s) are not individual canonical files.');
  if(summary.visualComplete!==rows.length)hardErrors.push((rows.length-summary.visualComplete)+' lesson(s) lack an approved teaching visual.');
  if(summary.fullyComplete!==rows.length)hardErrors.push((rows.length-summary.fullyComplete)+' lesson(s) fail the complete learning-quality contract.');
}
if(hardErrors.length){
  for(const e of hardErrors)console.error('ERROR: '+e);
  process.exit(1);
}
