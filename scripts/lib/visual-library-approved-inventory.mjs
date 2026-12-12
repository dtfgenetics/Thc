import assert from 'node:assert/strict';

export function resolveApprovedInventory(registry,media,policy){
  if(registry.schemaVersion!==1||registry.policy?.exactSlugRequired!==true||registry.policy?.keywordFallbackAllowed!==false)throw new Error('Exact visual placement registry required');
  const checks=registry.policy.requiredApprovalChecks||[];
  const required=['subjectAccuracy','cropReview','mobile','tablet','desktop'];
  if(!required.every(check=>checks.includes(check)))throw new Error('Visual placement approval requirements are incomplete');
  const prefix=registry.policy.approvedSlugPrefix;
  if(prefix!=='dtf-approved-visual-')throw new Error('Unexpected approved visual prefix');
  const banned=policy.bannedMedia||{};
  const bySlug=new Map();
  for(const item of media){
    const slug=String(item.slug||'').toLowerCase();
    if(!bySlug.has(slug))bySlug.set(slug,[]);
    bySlug.get(slug).push(item);
  }
  const results=[],missing=[],seen=new Set();
  for(const [topic,slots] of Object.entries(registry.topics||{})){
    for(const slot of slots){
      if(slot.status!=='approved')continue;
      const slug=String(slot.approvedMediaSlug||'').toLowerCase();
      if(!slug.startsWith(prefix)||!required.every(check=>slot.approval?.[check]===true)||String(slot.altText||'').length<20||String(slot.caption||'').length<20)throw new Error('Invalid approved visual placement '+slot.slotId);
      const matches=bySlug.get(slug)||[];
      if(matches.length!==1){missing.push({topic,slotId:slot.slotId,slug,reason:matches.length?'ambiguous media':'not found'});continue;}
      const item=matches[0],url=String(item.source_url||'');
      const validUrl=(()=>{try{const u=new URL(url);return u.protocol==='https:'&&/\.(?:png|jpe?g|webp|avif)$/i.test(u.pathname);}catch{return false;}})();
      if(!validUrl||!['image/png','image/jpeg','image/webp','image/avif'].includes(item.mime_type)|| (banned.slugPrefixes||[]).some(value=>slug.startsWith(String(value).toLowerCase()))||(banned.urlContains||[]).some(value=>url.toLowerCase().includes(String(value).toLowerCase()))){missing.push({topic,slotId:slot.slotId,slug,reason:'invalid or quarantined media'});continue;}
      const key=topic+'|'+slug;
      if(seen.has(key))continue;
      seen.add(key);
      results.push({...item,approvedTopic:topic,approvedTitle:slot.title,approvedAlt:slot.altText,approvedCaption:slot.caption});
    }
  }
  return {results,missing};
}

export function testApprovedInventory(){
  const checks=['subjectAccuracy','cropReview','mobile','tablet','desktop'];
  const approval=Object.fromEntries(checks.map(k=>[k,true]));
  const slot={status:'approved',slotId:'lighting-01',approvedMediaSlug:'dtf-approved-visual-light',approval,title:'Light reference',altText:'A labeled light measurement reference',caption:'Reviewed light measurement reference image'};
  const registry={schemaVersion:1,policy:{exactSlugRequired:true,keywordFallbackAllowed:false,approvedSlugPrefix:'dtf-approved-visual-',requiredApprovalChecks:checks},topics:{lighting:[slot]}};
  const media={slug:slot.approvedMediaSlug,source_url:'https://example.com/light.jpg',mime_type:'image/jpeg'};
  const unassigned={...media,slug:'dtf-approved-visual-unassigned'};
  const policy={bannedMedia:{slugPrefixes:['dtf-edu-'],urlContains:['quarantined.jpg']}};
  const r=resolveApprovedInventory(registry,[media,unassigned],policy);
  assert.equal(r.results.length,1);assert.equal(r.results[0].approvedTopic,'lighting');assert.equal(r.results[0].approvedAlt,slot.altText);assert.deepEqual(r.missing,[]);
  assert.equal(resolveApprovedInventory(registry,[unassigned],policy).missing.length,1);
  assert.equal(resolveApprovedInventory(registry,[{...media,source_url:'https://example.com/quarantined.jpg'}],policy).results.length,0);
  assert.equal(resolveApprovedInventory(registry,[{...media,mime_type:'image/svg+xml'}],policy).results.length,0);
  assert.equal(resolveApprovedInventory(registry,[media,media],policy).missing.length,1);
  assert.throws(()=>resolveApprovedInventory({...registry,topics:{lighting:[{...slot,approval:{...approval,mobile:false}}]}},[media],policy),/Invalid approved visual/);
  console.log('Visual inventory fixtures passed: exact approval, subject assignment, missing and ambiguous media, raster and quarantine checks.');
}
