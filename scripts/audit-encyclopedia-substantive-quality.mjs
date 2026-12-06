#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { prose, wordCount, uniqueInstructionalWords, repeatedCoreScience } from './lib/encyclopedia-instructional-depth.mjs';
import { discoverEncyclopediaVolumes, readCanonicalEncyclopediaLessons } from './lib/encyclopedia-canonical-lessons.mjs';
import { loadEncyclopediaRegistry } from './lib/encyclopedia-registry.mjs';

const root=process.cwd();
const strict=process.argv.includes('--strict');
const encRoot=path.join(root,'content','encyclopedia');
const registryState=loadEncyclopediaRegistry(root);
const registry={entries:registryState.entries};
const outPath=path.join(root,'data','encyclopedia-substantive-quality-audit.json');
const arr=v=>Array.isArray(v)?v:[];
const txt=v=>String(v??'').replace(/\s+/g,' ').trim();
const words=wordCount;
const canonicalLessons=readCanonicalEncyclopediaLessons(root);
const lessons=new Map(canonicalLessons.map(lesson=>[
  lesson.id,
  {...lesson,__file:lesson.__path}
]));

if(canonicalLessons.length!==registryState.totalCount){
  console.error(`Substantive audit requires ${registryState.totalCount} registered canonical lessons; found ${canonicalLessons.length}.`);
  process.exit(1);
}
for(const lesson of canonicalLessons){
  if(lesson.__sourceKind!=='individual-canonical'){
    console.error(`${lesson.id}: substantive audit must use individual canonical lesson files, found ${lesson.__sourceKind}.`);
    process.exit(1);
  }
}

const values=(l,a,b)=>arr(l?.[a]).length?arr(l[a]):arr(l?.[b]);
const sourceRegisterByPart=new Map();
for(const volumeInfo of discoverEncyclopediaVolumes(root)){
  const part=volumeInfo.number;
  const registerPath=path.join(encRoot,volumeInfo.name,'source-register.json');
  if(!fs.existsSync(registerPath)) continue;
  const register=JSON.parse(fs.readFileSync(registerPath,'utf8'));
  sourceRegisterByPart.set(part,new Map(arr(register.sources).map(source=>[source.id,source])));
}
const sources=l=>values(l,'sourceNotes','evidence');
const resolvedSourceText=(lesson,source)=>{
  if(typeof source==='string'){
    const register=sourceRegisterByPart.get(Number(lesson.__part||lesson.part||Math.ceil(Number(lesson.number||0)/20)));
    const controlled=register?.get(source);
    if(controlled) return txt([controlled.title,controlled.useAndLimitation,controlled.location].filter(Boolean).join(' '));
    return txt(source);
  }
  return txt(typeof source==='object'?JSON.stringify(source):source);
};
const measures=l=>values(l,'measureAndRecord','measurements');
const measurementGuidanceComplete=l=>{
  const rows=measures(l);
  const rendered=rows.map(row=>typeof row==='string'?txt(row):txt(`${row?.field||''}: ${row?.requirement||''}`)).filter(Boolean);
  if(rendered.length>=2 && rendered.filter(x=>words(x)>=5).length>=2) return true;
  if(rendered.length>=5 && rendered.reduce((sum,x)=>sum+words(x),0)>=10) return true;
  if(rendered.length!==1) return false;
  const clean=rendered[0];
  return words(clean)>=12 || clean.split(/[;|]/).map(x=>x.trim()).filter(Boolean).length>=3;
};
const terms=l=>values(l,'terms','termsToKnow');
const checks=l=>arr(l.knowledgeCheck).length?arr(l.knowledgeCheck):arr(l.assessment?.knowledgeCheck);
const expandEncRefs=value=>{
  const text=String(value??'');
  const ids=new Set(text.match(/THC-ENC-\d{3}/g)||[]);
  for(const match of text.matchAll(/THC-ENC-(\d{3})\s*[–—-]\s*(?:THC-ENC-)?(\d{3})/g)){
    const start=Number(match[1]), end=Number(match[2]);
    if(Number.isInteger(start)&&Number.isInteger(end)&&end>=start&&end-start<=419){
      for(let n=start;n<=end;n++) ids.add(`THC-ENC-${String(n).padStart(3,'0')}`);
    }
  }
  return [...ids];
};
const cross=l=>{
  if(typeof l.crossLinks==='string') return expandEncRefs(l.crossLinks);
  if(Array.isArray(l.crossLinks)) return [...new Set(l.crossLinks.flatMap(expandEncRefs))];
  if(l.crossLinks&&typeof l.crossLinks==='object') return [...arr(l.crossLinks.prerequisiteLessonIds),...arr(l.crossLinks.relatedLessonIds)];
  return [];
};
const generic=/\b(see (the )?lesson|as appropriate|where appropriate|proper|correct|best practice|monitor closely|follow guidance|use judgment)\b/i;
const sourceAuthority=/\b(university|extension|usda|epa|fda|nih|nist|cornell|penn state|journal|doi|frontiers|plants|hortscience|pubmed|ncbi|ashrae|astm|iso|fao|who|government|department|institute|society|bmc|genome biology|genome research|plos|scientific reports|new phytologist|plant physiology|scientia horticulturae|genetics|plant direct|nature|science|academic press|acs|phytochemical analysis|horticulturae|industrial crops|biosystems engineering|agrophysics|bipm|jcgm)\b/i;
const hasSourceAuthoritySignal=value=>{
  const text=txt(value);
  if(sourceAuthority.test(text)) return true;
  if(/https:\/\/(?:www\.)?(?:ncbi\.nlm\.nih\.gov|pubmed\.ncbi\.nlm\.nih\.gov|pmc\.ncbi\.nlm\.nih\.gov|usda\.gov|epa\.gov|fda\.gov|nist\.gov|astm\.org|bipm\.org)/i.test(text)) return true;
  if(/\b(?:19|20)\d{2}\b/.test(text)&&/\b(et al\.?|press|review|reports|biology|genome|genetics|horticulturae|phytology|physiology|agriculture|chemistry|analytical|bioanalytical|phytochemical|crops|engineering)\b/i.test(text)) return true;
  return false;
};

const repeatedPassages=repeatedCoreScience(canonicalLessons);
const repeatedById=new Map();
for(const group of repeatedPassages) for(const id of group.lessonIds) repeatedById.set(id,(repeatedById.get(id)||0)+1);
const rows=(registry.entries||[]).map(entry=>{
  const l=lessons.get(entry.id)||{};
  const objective=txt(l.objective||arr(l.learningObjectives)[0]);
  const core=arr(l.coreScience);
  const relevance=arr(l.cultivationRelevance);
  const measure=measures(l);
  const misconception=arr(l.misconceptions);
  const limits=arr(l.evidenceLimits).length?arr(l.evidenceLimits):[l.evidenceLimits].filter(Boolean);
  const src=sources(l);
  const issues=[];
  if(words(objective)<8||objective.length<45) issues.push('thin-objective');
  if(core.length<3||core.filter(x=>words(typeof x==='string'?x:JSON.stringify(x))>=12).length<2) issues.push('thin-core-science');
  if(relevance.length<1||relevance.every(x=>words(x)<12)) issues.push('thin-cultivation-relevance');
  if(!measurementGuidanceComplete(l)) issues.push('thin-measurement-guidance');
  if(misconception.length<2||misconception.filter(x=>words(typeof x==='string'?x:JSON.stringify(x))>=4).length<2) issues.push('thin-misconceptions');
  if(limits.length<1||limits.every(x=>words(x)<8)) issues.push('thin-evidence-limits');
  if(src.length<2) issues.push('insufficient-sources');
  if(src.length>=2&&src.filter(x=>hasSourceAuthoritySignal(resolvedSourceText(l,x))).length<1) issues.push('weak-source-authority-signal');
  if(cross(l).length<2) issues.push('thin-cross-links');
  const body=[objective,...core,...relevance,...measure,...misconception,...limits].map(prose);
  if(body.filter(x=>generic.test(x)).length>=3) issues.push('generic-language');
  const totalWords=body.reduce((n,x)=>n+words(x),0);
  const uniqueWords=uniqueInstructionalWords(body);
  const qualityCandidates=[];
  if(uniqueWords<140) qualityCandidates.push('low-unique-instructional-depth');
  if(repeatedById.has(entry.id)) qualityCandidates.push('reused-core-science-passage');
  if(totalWords<140 && !(core.length>=3&&relevance.length>=1&&measure.length>=5&&misconception.length>=2&&limits.length>=1)) issues.push('low-instructional-depth');
  return {
    id:entry.id,number:entry.number,part:entry.part,title:entry.title,file:l.__file||null,
    metrics:{objectiveWords:words(objective),coreScience:core.length,cultivationRelevance:relevance.length,measurements:measure.length,misconceptions:misconception.length,evidenceLimits:limits.length,sources:src.length,crossLinks:cross(l).length,storedChecks:checks(l).length,totalInstructionalWords:totalWords,uniqueInstructionalWords:uniqueWords,repeatedCoreSciencePassages:repeatedById.get(entry.id)||0},
    issues,issueCount:issues.length,qualityCandidates
  };
});
const issueCounts={};
for(const row of rows) for(const issue of row.issues) issueCounts[issue]=(issueCounts[issue]||0)+1;
const ranked=[...rows].sort((a,b)=>b.issueCount-a.issueCount||a.number-b.number);
const byPart=[...new Set(rows.map(x=>x.part))].map(part=>{
  const p=rows.filter(x=>x.part===part);
  return {part,count:p.length,lessonsWithIssues:p.filter(x=>x.issueCount).length,totalIssues:p.reduce((n,x)=>n+x.issueCount,0),averageInstructionalWords:Math.round(p.reduce((n,x)=>n+x.metrics.totalInstructionalWords,0)/p.length)};
});
const output={schemaVersion:1,generatedAt:new Date().toISOString(),lessonCount:rows.length,qualityCandidateLessonCount:rows.filter(x=>x.qualityCandidates.length).length,repeatedPassages,lessonsWithIssues:rows.filter(x=>x.issueCount).length,issueCounts,byPart,priority:ranked.slice(0,100),lessons:rows};
fs.mkdirSync(path.dirname(outPath),{recursive:true});
fs.writeFileSync(outPath,JSON.stringify(output,null,2)+'\n');
console.log(`Substantive encyclopedia audit: ${rows.length} lessons; ${output.lessonsWithIssues} with one or more substantive findings.`);
console.log(JSON.stringify(issueCounts,null,2));
console.log('Highest-priority lessons: '+ranked.slice(0,20).map(x=>x.id+'('+x.issueCount+')').join(', '));
if(rows.length!==registryState.totalCount) process.exit(1);
if(strict&&output.lessonsWithIssues>0){console.error(`Strict substantive encyclopedia audit failed: ${output.lessonsWithIssues} lessons still have findings.`);process.exit(1);}
