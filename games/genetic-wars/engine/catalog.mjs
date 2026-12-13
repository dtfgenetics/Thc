export function validateRoster(roster) {
  const ids=new Set(),types=new Map(),errors=[];
  const expected=["tropical","berry","sweet","gas","frost","earth","forest"];
  const validInt=n=>Number.isSafeInteger(n)&&n>=0;
  if(!Array.isArray(roster.types)||!Array.isArray(roster.strains)||!Array.isArray(roster.environments)) throw new Error("Missing catalog arrays");
  for(const [i,t] of roster.types.entries()){
    if(t.type!==expected[i]||t.id!==`TYPE-0${i+1}`||t.asset!==`assets/environment/${t.type}.png`||!/^[a-f0-9]{64}$/.test(t.sha256)||!validInt(t.atk)||!validInt(t.def)||t.atk+t.def!==400)errors.push(`Invalid type ${t.type}`);
    types.set(t.type,t);
  }
  if(types.size!==7||roster.types.length!==7)errors.push("Exactly seven canonical types required");
  const checkCard=(card,category,keys)=>{
    if(card.category!==category||!card.engine_id||!card.collector_id||!card.name)errors.push(`Invalid ${category} identity`);
    for(const id of [card.engine_id,card.collector_id]){if(ids.has(id))errors.push(`Duplicate card ID ${id}`);ids.add(id);}
    if(!Array.isArray(keys)||keys.length<1||keys.length>2||new Set(keys).size!==keys.length||keys.some(k=>!types.has(k))) {errors.push(`Invalid types for ${card.engine_id}`);return false;}
    if(JSON.stringify(card.emblems)!==JSON.stringify(keys.map(k=>types.get(k).asset)))errors.push(`Invalid emblem mapping for ${card.engine_id}`);
    return true;
  };
  for(const c of roster.strains){checkCard(c,"strain",c.environment_type_ids);if(!validInt(c.atk)||!validInt(c.def))errors.push(`Invalid stats ${c.engine_id}`);}
  const foundations=new Set();
  for(const c of roster.environments){
    const keys=c.eligible_type_ids;
    if(!checkCard(c,"environment",keys))continue;
    if(c.subtype!==(keys.length===1?"foundational":"duo"))errors.push(`Invalid subtype ${c.engine_id}`);
    if(keys.length===1){if(foundations.has(keys[0]))errors.push(`Duplicate foundation ${keys[0]}`);foundations.add(keys[0]);}
    if(JSON.stringify(Object.keys(c.type_bonuses??{}).sort())!==JSON.stringify([...keys].sort()))errors.push(`Unexpected bonuses ${c.engine_id}`);
    for(const k of keys){const b=c.type_bonuses?.[k];if(!b||!validInt(b.atk)||!validInt(b.def)||b.atk+b.def!==(keys.length===1?400:200))errors.push(`Invalid bonus ${c.engine_id}:${k}`);else if(keys.length===1&&(b.atk!==types.get(k).atk||b.def!==types.get(k).def))errors.push(`Foundation mismatch ${c.engine_id}:${k}`);}
  }
  if(foundations.size!==7)errors.push("All seven foundational environments required");
  if(errors.length)throw new Error(errors.join("\n"));
  return {types:types.size,strains:roster.strains.length,environments:roster.environments.length};
}

export function environmentBonus(strain,activeEnvironment,revealed=true) {
  const bonus={atk:0,def:0};
  if(!revealed||!activeEnvironment)return bonus;
  if(strain.category!=="strain"||activeEnvironment.category!=="environment")throw new Error("Invalid environment calculation");
  const types=new Set(strain.environment_type_ids);
  if(types.size<1||types.size>2)throw new Error("Invalid strain type count");
  for(const t of new Set(activeEnvironment.eligible_type_ids)){
    if(!types.has(t))continue;
    const b=activeEnvironment.type_bonuses[t];
    if(!b||!Number.isSafeInteger(b.atk)||!Number.isSafeInteger(b.def)||b.atk<0||b.def<0)throw new Error("Invalid environment bonus");
    bonus.atk+=b.atk;bonus.def+=b.def;
  }
  if(bonus.atk+bonus.def>400)throw new Error("Environment bonus exceeds cap");
  return bonus;
}

export function cardEmblemLayout(card,types) {
  const placement={strain:"top-left",environment:"center",magic:"none",trap:"none"}[card.category];
  if(!placement)throw new Error("Unknown card category");
  if(placement==="none")return {placement,assets:[]};
  const ids=card.category==="strain"?card.environment_type_ids:card.eligible_type_ids;
  if(!Array.isArray(ids)||ids.length<1||ids.length>2||new Set(ids).size!==ids.length)throw new Error("Invalid emblem count");
  return {placement,assets:ids.map(id=>{const t=types.find(t=>t.type===id);if(!t)throw new Error(`Unknown environment ${id}`);return t.asset;})};
}
