// Genesis 140 reference validation. Does not verify remote evidence or image bytes itself.
import { readFileSync } from 'node:fs';
export function validateRoster(roster) {
  const errors=[], holds=[], ids=new Set(), types=["tropical","berry","sweet","gas","frost","earth","forest"], coverage=Object.fromEntries(types.map(t=>[t,0]));
  const allowedEvidence=new Set(["owner_documented","breeder_specific_record","breeder_catalog_association","secondary_catalog_association","historical_identity_only","edition_mismatch_or_parent_mention","owner_or_identity_review"]);
  const text=x=>typeof x==="string"&&x.trim().length>0;
  const cards=Array.isArray(roster?.strains)?roster.strains:[];
  if(cards.length!==140)errors.push("Expected 140 strain records");
  for(const s of cards){
    const id=s.collector_id,v=s.verification??{},a=s.production_approval??{};
    if(typeof id!=="string"||!/^\d{3}$/.test(id)||Number(id)<1||Number(id)>140||ids.has(id))errors.push(`Invalid or duplicate ID: ${id}`);ids.add(id);
    if(!Object.hasOwn(coverage,s.type))errors.push(`${id}: unknown primary type`);else coverage[s.type]++;
    if(!text(s.name)||!text(s.character)||!text(s.art_description))errors.push(`${id}: missing identity or art brief`);
    if(!Number.isInteger(s.atk)||s.atk<0||!Number.isInteger(s.def)||s.def<0)errors.push(`${id}: invalid combat stats`);
    if(!text(s.ability_name??s.ability)||!text(s.engine_effect_text??s.effect_text??s.ability_text))errors.push(`${id}: missing effect`);
    if(!allowedEvidence.has(v.status))errors.push(`${id}: missing/unknown evidence status`);
    if(v.status==="owner_documented"&&!text(v.source_document))errors.push(`${id}: missing owner source`);
    if(!["owner_documented","owner_or_identity_review"].includes(v.status)&&(!Array.isArray(v.source_urls)||!v.source_urls.some(u=>typeof u==="string"&&/^https:\/\//.test(u))))errors.push(`${id}: missing evidence URL`);
    const emblem=s.emblems??(s.emblem?[s.emblem]:[]);
    if(!Array.isArray(emblem)||!emblem.includes(`assets/environment/${s.type}.png`)||emblem.some(e=>!types.some(t=>e===`assets/environment/${t}.png`)))errors.push(`${id}: invalid canonical emblem reference`);
    const reasons=[];
    if(!["owner_documented","breeder_specific_record"].includes(v.status))reasons.push("identity evidence insufficient");
    if(a.identity!==true||a.edition!==true)reasons.push("identity/edition not approved");
    if(!text(s.breeder)||a.attribution!==true)reasons.push("breeder credit not approved");
    if(a.pedigree!=="verified"&&a.pedigree!=="omit")reasons.push("pedigree not verified or explicitly omitted");
    if(a.pedigree==="verified"&&!text(s.pedigree))reasons.push("verified pedigree absent");
    if(!text(s.engine_id)||a.gameplay!==true||a.balance!==true)reasons.push("runtime/balance not approved");
    if(a.artwork!==true||a.emblem_bytes!==true)reasons.push("artwork/emblem integrity not approved");
    if(v.print_ready!==true)reasons.push("no explicit print release");
    if(reasons.length)holds.push({id,name:s.name,reasons});
    if(v.print_ready===true&&reasons.length)errors.push(`${id}: false print-ready declaration`);
  }
  for(const t of types)if(coverage[t]!==20)errors.push(`${t}: expected 20 primary strains, found ${coverage[t]}`);
  return {valid:errors.length===0,errors,coverage,records:cards.length,printEligible:cards.length-holds.length,held:holds.length,holds};
}
const roster=JSON.parse(readFileSync(new URL('./genesis-140-proposal.json',import.meta.url),'utf8'));
const result=validateRoster(roster);
console.log(JSON.stringify(result,null,2));
if(!result.valid || (process.argv.includes('--require-print-ready')&&result.held>0))process.exitCode=1;
