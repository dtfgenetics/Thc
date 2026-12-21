import fs from 'node:fs';
import path from 'node:path';
import { discoverEncyclopediaVolumes, readCanonicalEncyclopediaLessons } from './lib/encyclopedia-canonical-lessons.mjs';
import { loadEncyclopediaRegistry } from './lib/encyclopedia-registry.mjs';
import { encyclopediaLessonRoute } from './lib/encyclopedia-routes.mjs';

const root=process.cwd();
const registryState=loadEncyclopediaRegistry(root);
const registry={entries:registryState.entries};
const topics=JSON.parse(fs.readFileSync(path.join(root,'configuration/encyclopedia-topics.json'),'utf8')).topics||[];
const release=JSON.parse(fs.readFileSync(path.join(root,'site/wordpress/education/encyclopedia/current-production-batch.json'),'utf8'));
const searchLanguage=JSON.parse(fs.readFileSync(path.join(root,'configuration/encyclopedia-search-language.json'),'utf8'));
const clean=v=>String(v??'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
const arr=v=>Array.isArray(v)?v:[];
const flatten=v=>arr(v).map(x=>{
  if(typeof x==='string')return x;
  if(!x||typeof x!=='object')return '';
  return [x.term,x.definition,x.field,x.requirement,x.name,x.label,x.title,x.text].filter(Boolean).join(' ');
}).map(clean).filter(Boolean);
const slugify=value=>String(value??'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const evidenceRoot=path.join(root,'content/encyclopedia/evidence');
const sourceRegistry=JSON.parse(fs.readFileSync(path.join(evidenceRoot,'authoritative-sources.json'),'utf8'));
const sourceById=new Map((sourceRegistry.sources||[]).map(source=>[source.id,source]));
for(const volumeInfo of discoverEncyclopediaVolumes(root)){
  const registerPath=path.join(root,'content','encyclopedia',volumeInfo.name,'source-register.json');
  if(!fs.existsSync(registerPath))continue;
  const register=JSON.parse(fs.readFileSync(registerPath,'utf8'));
  for(const source of register.sources||[]){
    const location=String(source.location||'').trim();
    if(!/^https:\/\//.test(location))continue;
    sourceById.set(source.id,{...source,url:location});
  }
}
const evidenceByLesson=new Map();
for(const name of fs.readdirSync(evidenceRoot).filter(name=>/^evidence-batch-\d+\.json$/.test(name)).sort()){
  const batch=JSON.parse(fs.readFileSync(path.join(evidenceRoot,name),'utf8'));
  for(const item of batch.claimEvidence||[]){
    const rows=evidenceByLesson.get(item.lessonId)||[];
    rows.push({
      evidenceId:item.evidenceId,
      claimType:item.claimType||null,
      sourceIds:arr(item.sourceIds),
      supportedClaim:clean(item.supportedClaim),
      limitations:clean(item.limitations),
      reviewState:item.reviewState||null
    });
    evidenceByLesson.set(item.lessonId,rows);
  }
}
const topicByPart=new Map(topics.map(topic=>[Number(topic.part),topic]));

const visualAssetRoot=path.join(root,'site','wordpress','assets','infographics');
const visualMapRoot=path.join(root,'site','wordpress','education','encyclopedia');
const curatedVisualById=new Map();
if(fs.existsSync(visualMapRoot)){
  for(const name of fs.readdirSync(visualMapRoot).filter(name=>/^volume\\d+-visual-map\\.json$/i.test(name)).sort()){
    const doc=JSON.parse(fs.readFileSync(path.join(visualMapRoot,name),'utf8'));
    for(const item of arr(doc.items)){
      if(/^THC-ENC-\\d{3,}$/.test(String(item?.id||'')))curatedVisualById.set(item.id,{...item,mapFile:name});
    }
  }
}
const visualCandidatesById=new Map();
if(fs.existsSync(visualAssetRoot)){
  for(const name of fs.readdirSync(visualAssetRoot).filter(name=>/\\.(?:png|jpe?g|webp)$/i.test(name)).sort()){
    const match=name.match(/^(THC-ENC-\\d{3,})(?:_|\\b)/i);if(!match)continue;
    const id=match[1].toUpperCase();const rows=visualCandidatesById.get(id)||[];rows.push(name);visualCandidatesById.set(id,rows);
  }
}
function visualStateFor(id,lesson,entry){
  const curated=curatedVisualById.get(id)||null;
  const candidates=visualCandidatesById.get(id)||[];
  if(curated)return {state:'curated',hasAsset:true,assetKind:'review-controlled',assetFile:curated.assetPath||null,requiredTeachingVisual:entry.teachingVisual||lesson.requiredTeachingVisual||null,altText:curated.altText||`${entry.title||lesson.title} — reviewed companion teaching visual`};
  if(candidates.length)return {state:'candidate',hasAsset:true,assetKind:'review-pending',assetFile:candidates[0],candidateCount:candidates.length,requiredTeachingVisual:entry.teachingVisual||lesson.requiredTeachingVisual||null,altText:`${entry.title||lesson.title} — teaching visual candidate pending controlled review`};
  return {state:'needed',hasAsset:false,assetKind:'not-produced',assetFile:null,candidateCount:0,requiredTeachingVisual:entry.teachingVisual||lesson.requiredTeachingVisual||null,altText:null};
}


// Discovery is a public derivative. Never walk archives, evidence packages,
// superseded records, or draft collections: a matching ID alone is not authority.
const lessonById=new Map();
for(const lesson of readCanonicalEncyclopediaLessons(root,{includeDraftCollections:false})){
  if(lessonById.has(lesson.id)) throw new Error(`Duplicate canonical discovery lesson: ${lesson.id}`);
  if(!/^THC-ENC-\d{3,}$/.test(lesson.id||'') ||
     path.basename(lesson.__path)!==lesson.id.toLowerCase()+'.json'){
    throw new Error(`Invalid canonical discovery identity: ${lesson.id||'(missing ID)'} at ${lesson.__path}`);
  }
  lessonById.set(lesson.id,lesson);
}

const releaseNumbers=arr(release.lessonFiles).flatMap(file=>String(file).match(/thc-enc-(\d{3,})/gi)||[]).map(id=>Number(id.match(/\d+/)?.[0]||0));
const publicationCutoff=Math.max(0,...releaseNumbers);
if(release.publicationAuthorized!==true || publicationCutoff<1 ||
   !registry.entries.some(entry=>Number(entry.number)===publicationCutoff)){
  throw new Error('Discovery requires an authorized production pointer within the controlled registry.');
}

function resolveDiscoveryLesson(entry){
  const lesson=lessonById.get(entry.id);
  const published=Number(entry.number)<=publicationCutoff;
  if(!lesson){
    if(published) throw new Error(`${entry.id}: published cutoff requires an individual canonical lesson.`);
    return {lesson:{},published:false};
  }
  if(Number(lesson.number)!==Number(entry.number)||Number(lesson.__part)!==Number(entry.part)){
    throw new Error(`${entry.id}: canonical lesson number or volume differs from controlled registry.`);
  }
  if(lesson.title!==entry.title){
    throw new Error(`${entry.id}: canonical lesson title differs from controlled registry.`);
  }
  if(published){
    const control=lesson.reviewControl||{};
    if(lesson.safetyHold===true||control.safetyHold===true){
      throw new Error(`${entry.id}: published cutoff conflicts with explicit safety hold.`);
    }
    // Do not silently reduce the published floor or infer approval from the cutoff.
    // Reject inconsistent/absent authority before replacing any discovery artifact.
    if(lesson.publicationAuthorized===false||control.publicationAuthorized===false||
       (lesson.publicationAuthorized!==true&&control.publicationAuthorized!==true)){
      throw new Error(`${entry.id}: published cutoff conflicts with canonical publication authorization.`);
    }
  }
  return {lesson,published};
}

function aliasesFor(entry){
  const part=Number(entry.part);
  return [...new Set((searchLanguage.rules||[])
    .filter(rule=>(arr(rule.targetParts).includes(part)||arr(rule.targetLessonIds).includes(entry.id)))
    .flatMap(rule=>arr(rule.aliases))
    .map(clean)
    .filter(Boolean))];
}

function toolIdsFor(part){
  const ids=new Set(['growlens']);
  if([3,5,7].includes(part)){ids.add('water-quality-lab');ids.add('ph-meter');ids.add('tds-meter')}
  if([5,6].includes(part)){ids.add('vpd-chart');ids.add('ppfd-chart');ids.add('environment-control')}
  if([3,7].includes(part)){ids.add('dryback-lab');ids.add('fertigation-lab');ids.add('root-zone-temperature')}
  if([1,4,10,11,12,14,15,16,17].includes(part))ids.add('atlas');
  if([12,13].includes(part))ids.add('terpene-atlas');
  if([14,15,16,17].includes(part)){ids.add('grow-doc');ids.add('ipm-scout')}
  if(part===18)ids.add('dry-cure-lab');
  if([8,20].includes(part))ids.add('breeder-pedigree');
  if([2,9,10,11,18,19].includes(part))ids.add('grow-planner');
  return [...ids];
}

function searchFields(lesson){
  const terms=arr(lesson.terms).length?lesson.terms:lesson.termsToKnow;
  const measurements=arr(lesson.measureAndRecord).length?lesson.measureAndRecord:lesson.measurements;
  const cross=typeof lesson.crossLinks==='string'?[lesson.crossLinks]:Array.isArray(lesson.crossLinks)?lesson.crossLinks:[];
  const evidence=typeof lesson.evidenceLimits==='string'?[lesson.evidenceLimits]:lesson.evidenceLimits;
  return {
    objective:clean(lesson.objective||arr(lesson.learningObjectives)[0]),
    terms:flatten(terms),
    coreScience:flatten(lesson.coreScience||lesson.sections?.mechanism),
    cultivation:flatten(lesson.cultivationRelevance||lesson.sections?.cultivationRelevance),
    measurements:flatten(measurements||lesson.sections?.measurementAndRecords),
    misconceptions:flatten(lesson.misconceptions||lesson.sections?.misconceptions),
    evidenceLimits:flatten(evidence||lesson.sections?.evidenceLimits),
    crossLinks:flatten(cross),
    practicalResources:flatten(arr(lesson.practicalResources).filter(x=>x?.status==='approved').map(x=>x.title||x.resourceId)),
    synonyms:flatten(lesson.synonyms||lesson.acceptedTerms)
  };
}

const lessons=(registry.entries||[]).map(entry=>{
  const {lesson,published}=resolveDiscoveryLesson(entry);
  const topic=topicByPart.get(Number(entry.part));
  const fields=searchFields(lesson);
  const slug=lesson.slug||slugify(entry.title);
  const tools=toolIdsFor(Number(entry.part));
  const aliases=aliasesFor(entry);
  const visual=visualStateFor(entry.id,lesson,entry);
  const evidenceRows=evidenceByLesson.get(entry.id)||[];
  const evidenceSourceIds=[...new Set(evidenceRows.flatMap(row=>row.sourceIds))];
  const evidenceSources=evidenceSourceIds.map(id=>sourceById.get(id)).filter(Boolean);
  const publicEvidence=published?{
    claimCount:evidenceRows.length,
    claimTypes:[...new Set(evidenceRows.map(row=>row.claimType).filter(Boolean))],
    sourceIds:evidenceSourceIds,
    sourceTitles:evidenceSources.map(source=>clean(source.title)),
    reviewState:evidenceRows.length?'source_collected_needs_science_review':'not_started'
  }:{
    claimCount:evidenceRows.length,
    claimTypes:[],
    sourceIds:[],
    sourceTitles:[],
    reviewState:evidenceRows.length?'evidence_mapped_body_withheld':'not_started'
  };
  const publicFields=published?fields:{
    objective:'',
    terms:[],
    coreScience:[],
    cultivation:[],
    measurements:[],
    misconceptions:[],
    evidenceLimits:[],
    crossLinks:[],
    practicalResources:[],
    synonyms:[]
  };
  return {
    id:entry.id,
    number:Number(entry.number),
    part:Number(entry.part),
    topic:topic?.title||entry.topicTitle||`Part ${entry.part}`,
    topicSlug:topic?.slug||entry.topicSlug||`part-${entry.part}`,
    title:entry.title,
    primaryFormat:entry.primaryFormat||lesson.primaryFormat||'Reference',
    teachingVisual:entry.teachingVisual||lesson.requiredTeachingVisual||null,
    visual,
    status:published?'published':'catalogued-review',
    route:published?encyclopediaLessonRoute(entry.id):`/learn/encyclopedia/?lesson=${encodeURIComponent(entry.id)}`,
    tools,
    aliases,
    evidence:publicEvidence,
    ...publicFields,
    keywords:[topic?.title,entry.primaryFormat,entry.teachingVisual,entry.id,...(published?fields.terms:[]),...(published?fields.synonyms:[]),...(published?fields.practicalResources:[]),...(published?publicEvidence.claimTypes:[]),...(published?publicEvidence.sourceTitles:[]),...aliases,...tools].map(clean).filter(Boolean)
  };
});

const configuredTopics=new Map(topics.map(topic=>[Number(topic.part),topic]));
const parts=[...new Set(lessons.map(x=>Number(x.part)))].sort((a,b)=>a-b);
const topicRows=parts.map(part=>{
  const configured=configuredTopics.get(part);
  const first=lessons.find(x=>x.part===part);
  const topic=configured||{
    part,
    slug:first?.topicSlug||`part-${part}`,
    title:first?.topic||`Part ${part}`,
    range:[Math.min(...lessons.filter(x=>x.part===part).map(x=>x.number)),Math.max(...lessons.filter(x=>x.part===part).map(x=>x.number))],
    description:`THC Encyclopedia extension topic Part ${part}.`
  };
  const rows=lessons.filter(x=>x.part===part);
  return {...topic,count:rows.length,publishedCount:rows.filter(x=>x.status==='published').length};
});
const facets={
  topic:Object.fromEntries(topicRows.map(x=>[x.title,x.count])),
  format:Object.fromEntries([...new Set(lessons.map(x=>x.primaryFormat))].sort().map(format=>[format,lessons.filter(x=>x.primaryFormat===format).length])),
  status:Object.fromEntries([...new Set(lessons.map(x=>x.status))].map(status=>[status,lessons.filter(x=>x.status===status).length])),
  visual:Object.fromEntries(['curated','candidate','needed'].map(state=>[state,lessons.filter(x=>x.visual?.state===state).length]))
};
const output={
  schemaVersion:4,
  generatedAt:new Date().toISOString(),
  publicationCutoff,
  lessonCount:lessons.length,
  searchLanguageVersion:Number(searchLanguage.schemaVersion||1),
  note:`Generated from the protected ${registryState.coreCount}-lesson core plus ${registryState.extensionCount} extension entries, canonical lesson source, claim-level evidence registry, and controlled teaching-visual state. Review-only entries stay discoverable without exposing unreleased lesson bodies; evidence mappings and visual candidates do not imply scientific approval.`,
  facets,
  topics:topicRows,
  lessons
};
const out=path.join(root,'site/public-route-patch/learn/encyclopedia/encyclopedia-index.json');
fs.mkdirSync(path.dirname(out),{recursive:true});
fs.writeFileSync(out,JSON.stringify(output,null,2)+'\n');
console.log(`Encyclopedia discovery index: ${lessons.length} lessons · published through ${publicationCutoff} · ${topicRows.length} topics`);

