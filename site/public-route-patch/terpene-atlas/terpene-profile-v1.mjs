// Scientific sample validation. No inference or conversion of unknown measurement bases.
export function validateProfile(profile){
  const errors=[],object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x),nonempty=x=>typeof x==='string'&&x.trim().length>0,number=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
  if(!object(profile))return ['Profile must be an object'];
  for(const key of ['sampleId','displayName','matrix','method','unit'])if(!nonempty(profile[key]))errors.push(`Missing or invalid ${key}`);
  if(!nonempty(profile.source)&&!(object(profile.source)&&Object.values(profile.source).some(nonempty)))errors.push('Missing or invalid source');
  if(!Array.isArray(profile.measurements)||!profile.measurements.length)return [...errors,'measurements must be a non-empty array'];
  const qualifiers=new Set(['below-LOD','below-LOQ','not-tested','not-detected','<','>','estimated']);
  const nonquantified=new Set(['below-LOD','below-LOQ','not-tested','not-detected']);
  const seen=new Set();
  for(const [index,row] of profile.measurements.entries()){
    const prefix=`measurement ${index+1}: `;
    if(!object(row)){errors.push(prefix+'must be an object');continue;}
    const label=[row.compoundId,row.reportedName,row.analyte,row.name,row.compoundName].find(nonempty);
    if(!label)errors.push(prefix+'provide compoundId or reported analyte name');
    else {const key=label.trim().toLowerCase();if(seen.has(key))errors.push(prefix+'duplicate reported analyte');seen.add(key);}
    const hasValue=row.value!==undefined&&row.value!==null;
    if(hasValue&&!number(row.value))errors.push(prefix+'value must be a finite nonnegative number');
    const q=row.qualifier;
    if(q!==undefined&&!qualifiers.has(q))errors.push(prefix+'unsupported qualifier');
    if(!hasValue&&!nonquantified.has(q))errors.push(prefix+'provide a numeric value or explicit nonquantified qualifier');
    if(hasValue&&nonquantified.has(q))errors.push(prefix+'nonquantified result must not carry a numeric value; use LOD/LOQ fields');
    for(const key of ['lod','loq'])if(row[key]!==undefined&&!number(row[key]))errors.push(prefix+key+' must be a finite nonnegative number');
    if(number(row.lod)&&number(row.loq)&&row.lod>row.loq)errors.push(prefix+'LOD exceeds LOQ');
    if(number(row.value)&&['percent-w-w','relative-area-percent','%'].includes(String(profile.unit).toLowerCase())&&row.value>100)errors.push(prefix+'percentage exceeds 100');
  }
  return errors;
}

export function populationComparisonAllowed(profile,population){
  const norm=x=>typeof x==='string'?x.trim().toLowerCase():'';
  return ['unit','matrix','method','basis'].every(key=>norm(profile?.[key])!==''&&norm(profile[key])===norm(population?.[key]));
}

// Shared strict identity resolution. A navigation mapping is not evidence of stereochemistry.
export function normalizeProfileAnalyte(label,registry){
  const raw=typeof label==='string'?label.trim():'',key=raw.toLowerCase().replace(/\s+/g,' ');
  if(!key)return null;
  const aliases=Array.isArray(registry?.aliases)?registry.aliases:[];
  const matches=aliases.filter(x=>typeof x?.reported==='string'&&x.reported.trim().toLowerCase().replace(/\s+/g,' ')===key);
  return matches.length===1?{...matches[0],reportedOriginal:raw}:null;
}

export function resolveProfileMeasurement(row,known,registry){
  const direct=row.compoundId?known.get(row.compoundId):null;
  const reported=row.reportedName||row.analyte||row.name||row.compoundName||'';
  const norm=normalizeProfileAnalyte(reported,registry);
  const mapped=norm?known.get(norm.normalized):null;
  const status=item=>item?.identityStatus==='verified'?'resolved':item?.identityStatus==='unresolved'?'unresolved':'partial';
  if(row.compoundId&&(!direct||(norm&&(!mapped||mapped.id!==direct.id))))return {item:null,mode:'conflicting-identity',identityResolution:'unresolved',reportedName:reported||row.compoundId};
  if(norm&&mapped)return {item:mapped,mode:'normalized-name',identityResolution:norm.identityResolution==='resolved'&&status(mapped)==='resolved'?'resolved':norm.identityResolution==='unresolved'||status(mapped)==='unresolved'?'unresolved':'partial',reportedName:reported,norm};
  if(direct)return {item:direct,mode:'direct-id',identityResolution:reported?'unresolved':status(direct),reportedName:reported||row.compoundId};
  return {item:null,mode:'unmapped',identityResolution:'unresolved',reportedName:reported||row.compoundId||'unmapped analyte'};
}

export function analyteComparisonAllowed(resolved,populationRow,known,registry){
  if(resolved?.identityResolution!=='resolved'||!resolved.item||!populationRow||populationRow.compoundId!==resolved.item.id)return false;
  if(!populationRow.reportedName)return false;
  const other=resolveProfileMeasurement({reportedName:populationRow.reportedName,compoundId:populationRow.compoundId},known,registry);
  return other.identityResolution==='resolved'&&other.item?.id===resolved.item.id;
}

export function compareStudySamples(a,b){
 if(validateProfile(a).length||validateProfile(b).length)throw Error('Invalid sample profile');
 const sameSource=a.source?.doi==='10.1371/journal.pone.0267498'&&a.source.doi===b.source?.doi&&typeof a.source.revision==='string'&&a.source.revision===b.source.revision&&typeof a.source.gitBlobSha1==='string'&&a.source.gitBlobSha1===b.source.gitBlobSha1;
 if(!sameSource||a.unit!==b.unit||a.matrix!==b.matrix)throw Error('Study source, unit or matrix differs');
 const columns=['tot_ocimene','camphene','g_terpinene','tot_nerolidol_ct','humulene','caryophyllene','limonene','linalool','myrcene','bisabolol','b_pinene','a_terpinene','terpinolene','a_pinene'];
 function index(profile){const out=new Map();for(const m of profile.measurements){if(!columns.includes(m.sourceColumn)||out.has(m.sourceColumn))throw Error('Invalid study analyte column');out.set(m.sourceColumn,m);}return out;}
 const left=index(a),right=index(b);
 return {mode:'descriptive-study-only',standardizedComparison:false,unit:a.unit,rows:columns.filter(c=>left.has(c)||right.has(c)).map(c=>{const x=left.get(c),y=right.get(c);return {column:c,label:x?.reportedName||y?.reportedName||c,left:x??null,right:y??null};}),limitations:'Preprocessed study values only. Per-sample methods and measurement basis are not established; no standardized comparison, genetic inference or cultivar target is supported.'};
}
