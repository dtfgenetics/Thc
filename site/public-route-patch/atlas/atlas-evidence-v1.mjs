import {loadReviewedEvidence} from '../assets/thc-reviewed-evidence-v1.mjs';
import {indexResearchEvidence,researchEvidenceForKind,validateResearchEvidenceDataset} from '../assets/thc-research-evidence-v1.mjs';
const STRUCTURED_URL='/data/research/evidence/latest.json';
const MAP_URL='/atlas/data/evidence-map-v1.json';
const clean=v=>String(v??'').trim();
// Only explicit, curated system attribution qualifies. A kind or keyword is not attribution.
export function hasAtlasSystemAttribution(record,id){
 const scope=record?.scope;
 return !!scope && (scope.systemId===id ||
   (Array.isArray(scope.atlasSystemIds)&&scope.atlasSystemIds.includes(id)));
}
// The overlay preserves original published claim hashes and requires exact source identity.
export function curatedClaimAttribution(claim, id, overlay){
 return Array.isArray(overlay?.claims) && overlay.claims.some(entry =>
  entry.claimHash===claim.claim_sha256 && entry.sourceId===claim.source_id &&
  entry.citationLocator===claim.citation_locator && clean(entry.reason) &&
  Array.isArray(entry.systemIds) && entry.systemIds.includes(id));
}
export function curatedRecordAttribution(record,id,overlay,datasetId){
 return Array.isArray(overlay?.records) && overlay.records.some(entry =>
  entry.datasetId===datasetId && entry.recordId===record.recordId &&
  entry.sourceId===record.sourceId && entry.kind===record.kind && clean(entry.reason) &&
  Array.isArray(entry.systemIds) && entry.systemIds.includes(id));
}
export async function loadAtlasEvidence({systemId,fetchImpl=globalThis.fetch}={}){
 const id=clean(systemId).toLowerCase(); if(!id)throw new Error('systemId is required');
 let map;
 try{
  const response=await fetchImpl(MAP_URL,{headers:{Accept:'application/json'}});
  if(!response.ok)throw new Error('Evidence map HTTP '+response.status);
  map=await response.json();
  if(map.schemaVersion!==1||map.attributionPolicy!=='explicit-system-id-only'||!map.systems||typeof map.systems!=='object')throw new Error('Invalid evidence map');
 }catch{
  return {reviewed:[],structured:[],config:{},status:{map:'unavailable',reviewed:'not-requested',structured:'not-requested'}};
 }
 if(!Object.hasOwn(map.systems,id)){
  return {reviewed:[],structured:[],config:{},status:{map:'unmapped',reviewed:'not-requested',structured:'not-requested'}};
 }
 const config=map.systems[id];
 if(!config||!Array.isArray(config.structuredKinds)||!config.structuredKinds.length){
  return {reviewed:[],structured:[],config:{},status:{map:'unavailable',reviewed:'not-requested',structured:'not-requested'}};
 }
 const [reviewedResult,structuredResult]=await Promise.allSettled([
  loadReviewedEvidence({fetchImpl}),
  fetchImpl(STRUCTURED_URL,{headers:{Accept:'application/json'}}).then(async r=>{if(!r.ok)throw new Error('Structured evidence HTTP '+r.status);const d=await r.json();const e=validateResearchEvidenceDataset(d);if(e.length)throw new Error(e.join('; '));return indexResearchEvidence(d);})
 ]);
 const reviewed=reviewedResult.status==='fulfilled'?reviewedResult.value.claims.filter(c=>hasAtlasSystemAttribution(c,id)||curatedClaimAttribution(c,id,map.curatedAttribution)):[];
 const structured=structuredResult.status==='fulfilled'?[...new Set(config.structuredKinds)].flatMap(kind=>researchEvidenceForKind(structuredResult.value,kind)).filter(r=>hasAtlasSystemAttribution(r,id)||curatedRecordAttribution(r,id,map.curatedAttribution,structuredResult.value.datasetId)):[];
 return {reviewed,structured,config,status:{map:'mapped',reviewed:reviewedResult.status,structured:structuredResult.status}};
}
export function renderAtlasEvidencePanel(target,evidence){
 if(!target)return;const reviewed=evidence?.reviewed||[],structured=evidence?.structured||[];
 const config=evidence?.config||{}, status=evidence?.status||{};
 const notice=status.map==='unavailable'?'Evidence mapping unavailable. No system-specific evidence count can be established.':status.map==='unmapped'?'This system has no approved evidence mapping yet.':'';
 target.innerHTML='<h2>Research evidence</h2><p>'+escapeHtml(config.intro||'Reviewed claims and structured source records are shown separately so citations are not confused with raw observations.')+'</p>'+
  (notice?'<p role="status">'+escapeHtml(notice)+'</p>':'')+
  (reviewed.length?'<h3>Reviewed claims</h3>'+reviewed.slice(0,5).map(c=>'<div class="warning"><strong>'+escapeHtml(c.claim)+'</strong><br><small>'+escapeHtml(c.source_id)+' · '+escapeHtml(c.citation_locator)+'</small></div>').join(''):'<p>'+ (status.reviewed==='rejected'?'Reviewed evidence unavailable.':status.reviewed==='fulfilled'?'No explicitly attributed reviewed claims in the loaded bundle.':'Reviewed claims not loaded.')+'</p>')+
  (structured.length?'<h3>Structured source records</h3><p>'+structured.length+' schema-valid source records are explicitly attributed to this system. Scientific review is separate.</p>':'<p>'+ (status.structured==='rejected'?'Structured evidence unavailable.':status.structured==='fulfilled'?'No explicitly attributed structured records in the loaded dataset.':'Structured records not loaded.')+'</p>')+
  ((config.questions||[]).length?'<h3>Interpretation questions</h3>'+config.questions.map(q=>'<div class="warning">'+escapeHtml(q)+'</div>').join(''):'');
}
const escapeHtml=v=>clean(v).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
export const atlasStructuredEvidenceUrl=STRUCTURED_URL;
