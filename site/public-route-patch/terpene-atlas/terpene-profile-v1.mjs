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
