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
