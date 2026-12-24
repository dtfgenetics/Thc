// Compare scientific lesson payloads without conflating publication metadata
// with content parity. Object key order is not a semantic difference.
const fields=['id','number','title','objective','terms','termsToKnow','termDefinitions','coreScience','cultivationRelevance','measureAndRecord','misconceptions','evidenceLimits','crossLinks','sourceNotes'];
function stable(value){
  if(Array.isArray(value))return value.map(stable);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])]));
  return value;
}
const equal=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
function index(rows,label){
  if(!Array.isArray(rows))throw new Error(label+': expected array');
  const result=new Map();
  for(const row of rows){
    if(!/^THC-ENC-\d{3,}$/.test(row?.id||''))throw new Error(label+': invalid lesson identity');
    if(result.has(row.id))throw new Error(label+': duplicate '+row.id);
    result.set(row.id,row);
  }
  return result;
}
export function compareEncyclopediaParity(canonical, integration, registryIds){
  const source=index(canonical,'canonical'), mirror=index(integration,'integration');
  if(!Array.isArray(registryIds)||!registryIds.length||new Set(registryIds).size!==registryIds.length||registryIds.some(id=>!/^THC-ENC-\d{3,}$/.test(id)))throw new Error('Invalid expected lesson registry');
  const expected=new Set(registryIds);
  const issues=[];
  for(const id of expected){
    const a=source.get(id),b=mirror.get(id);
    if(!a||!b){issues.push({id,kind:'missing_lesson',canonicalPresent:Boolean(a),integrationPresent:Boolean(b)});continue;}
    if(a.__sourceKind!=='individual-canonical'||b.__sourceKind!=='individual-canonical')issues.push({id,kind:'non_individual_source'});
    const mismatched=fields.filter(field=>!equal(a[field],b[field]));
    if(mismatched.length)issues.push({id,kind:'content_mismatch',fields:mismatched});
  }
  for(const [label,map] of [['canonical',source],['integration',mirror]])for(const id of map.keys())if(!expected.has(id))issues.push({id,kind:'unregistered_lesson',repository:label});
  const affected=new Set(issues.map(x=>x.id));
  return {expectedLessons:expected.size,canonicalLessons:source.size,integrationLessons:mirror.size,matchedLessons:[...expected].filter(id=>!affected.has(id)).length,issues,passed:issues.length===0};
}
export function compareSourceRegisters(canonical,integration){
  function registerIndex(rows,label){
    if(!Array.isArray(rows))throw new Error(label+': expected array');
    const map=new Map();
    for(const row of rows){
      if(typeof row?.id!=='string'||!row.id.trim()||map.has(row.id))throw new Error(label+': invalid or duplicate source ID '+row?.id);
      map.set(row.id,row);
    }
    return map;
  }
  const a=registerIndex(canonical,'canonical source register'),b=registerIndex(integration,'integration source register');
  const issues=[];
  for(const id of [...new Set([...a.keys(),...b.keys()])].sort()){
    if(!a.has(id)||!b.has(id))issues.push({id,kind:'missing_source',canonicalPresent:a.has(id),integrationPresent:b.has(id)});
    else if(!equal(a.get(id),b.get(id)))issues.push({id,kind:'source_mismatch'});
  }
  return {canonicalSources:a.size,integrationSources:b.size,issues,passed:issues.length===0};
}

// Publication metadata is not part of scientific-payload equality. Expose it
// as a separate reconciliation queue, never as approval or a copying plan.
function publicationState(row){
  const top=row.publicationAuthorized,nested=row.reviewControl?.publicationAuthorized;
  if(row.safetyHold===true||row.reviewControl?.safetyHold===true)return 'held';
  if((top!==undefined&&typeof top!=='boolean')||(nested!==undefined&&typeof nested!=='boolean'))return 'invalid';
  if(typeof top==='boolean'&&typeof nested==='boolean'&&top!==nested)return 'conflicting';
  if(top===false||nested===false)return 'explicit-denied';
  if(top===true||nested===true)return 'explicit-authorized';
  return 'unspecified';
}
const registryFields=['number','part','title','primaryFormat','teachingVisual'];
function sideSummary(row,entry){
  if(!row)return null;
  return {
    path:row.__path??null, part:row.__part??null,
    title:row.title??null, registryTitle:entry?.title??null,
    authorization:publicationState(row),
    topLevelAuthorization:typeof row.publicationAuthorized==='boolean'?row.publicationAuthorized:null,
    nestedAuthorization:typeof row.reviewControl?.publicationAuthorized==='boolean'?row.reviewControl.publicationAuthorized:null,
    independentScienceApproval:row.reviewControl?.independentApproval===true,
    safetyHold:row.safetyHold===true||row.reviewControl?.safetyHold===true
  };
}
export function compareReconciliationMetadata(canonical,integration,canonicalRegistry,integrationRegistry){
  const a=index(canonical,'canonical'),b=index(integration,'integration');
  const ar=index(canonicalRegistry,'canonical registry'),br=index(integrationRegistry,'integration registry');
  const ids=[...new Set([...ar.keys(),...br.keys(),...a.keys(),...b.keys()])].sort((x,y)=>Number(x.slice(8))-Number(y.slice(8)));
  const rows=ids.map(id=>{
    const left=a.get(id),right=b.get(id),leftEntry=ar.get(id),rightEntry=br.get(id);
    const flags=[];
    const contentFieldsChanged=left&&right?fields.filter(field=>!equal(left[field],right[field])):[];
    if(contentFieldsChanged.length)flags.push('scientific-payload-drift');
    const registryFieldsChanged=leftEntry&&rightEntry?registryFields.filter(field=>!equal(leftEntry[field],rightEntry[field])):[];
    if(registryFieldsChanged.length)flags.push('registry-drift');
    for(const [label,record,entry] of [['canonical',left,leftEntry],['integration',right,rightEntry]]){
      if(!entry)flags.push(label+'-registry-missing');
      if(!record){flags.push(label+'-missing');continue;}
      if(entry&&(record.title!==entry.title||Number(record.number)!==Number(entry.number)||record.__part!==Number(entry.part)))flags.push(label+'-registry-identity-drift');
      if(record.__sourceKind!=='individual-canonical')flags.push(label+'-non-individual-source');
      else if(record.__path!==('content/encyclopedia/volume-'+String(record.__part).padStart(2,'0')+'/lessons/'+id.toLowerCase()+'.json'))flags.push(label+'-file-identity-drift');
      if(record.safetyHold===true||record.reviewControl?.safetyHold===true)flags.push(label+'-safety-hold');
      const state=publicationState(record);
      if(state==='conflicting'||state==='invalid')flags.push(label+'-authorization-conflict');
    }
    if(left&&right){
      if(publicationState(left)!==publicationState(right)||!equal(left.publicationAuthorized,right.publicationAuthorized)||!equal(left.reviewControl?.publicationAuthorized,right.reviewControl?.publicationAuthorized))flags.push('authorization-drift');
      if(!equal(left.reviewControl,right.reviewControl))flags.push('review-control-drift');
      // The publisher deliberately maps canonical slug routes to durable ID routes.
      // Do not flood the review queue for that expected namespace translation.
      const expectedRouteMapping=typeof left.slug==='string'&&left.route==='/encyclopedia/'+left.slug&&right.route==='/learn/encyclopedia/'+id.toLowerCase()+'/';
      if(!equal(left.slug,right.slug)||(!equal(left.route,right.route)&&!expectedRouteMapping))flags.push('route-drift');
      if(!equal(left.visuals,right.visuals))flags.push('visual-metadata-drift');
    }
    return {id,canonical:sideSummary(left,leftEntry),integration:sideSummary(right,rightEntry),contentFieldsChanged,registryFieldsChanged,flags};
  });
  const affected=rows.filter(row=>row.flags.length);
  const countsByFlag=Object.create(null);
  for(const row of affected)for(const flag of row.flags)countsByFlag[flag]=(countsByFlag[flag]??0)+1;
  return {scope:'advisory-source-reconciliation-not-publication-authorization',requiresReview:affected.length>0,comparedIds:rows.length,affectedIds:affected.length,countsByFlag,rows};
}
