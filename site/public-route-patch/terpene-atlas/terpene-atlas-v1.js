import {formulaDerivedProperties} from '../assets/thc-chemistry-formula-v1.mjs';
import {buildTerpeneSearchIndex,searchTerpenes} from './terpene-search-v1.mjs';
import {bindMolecularViewer} from './terpene-model-viewer-v1.mjs';
import {validateProfile,populationComparisonAllowed,resolveProfileMeasurement,analyteComparisonAllowed,compareStudySamples} from './terpene-profile-v1.mjs';
import {loadAtlasDatasets,createStudyProfileLoader} from './terpene-data-loader-v1.mjs';
const state={searchIndex:[],catalog:null,sources:null,population:null,profiles:null,factors:null,evidence:null,query:'',family:'all',scope:'all',factorCategory:'all'};
const $=(s)=>document.querySelector(s);
const esc=(v='')=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const arrayField=(key,min=0)=>value=>Array.isArray(value[key])&&value[key].length>=min;
const datasetSpecs={
  catalog:{path:'/terpene-atlas/data/terpene-catalog-v1.json',valid:arrayField('compounds',1)},
  sources:{path:'/terpene-atlas/data/sources-v1.json',valid:arrayField('sources',1)},
  population:{path:'/terpene-atlas/data/population-summary-v1.json',valid:arrayField('analytes')},
  profiles:{path:'/terpene-atlas/data/sample-profiles-v1.json',valid:arrayField('profiles')},
  factors:{path:'/terpene-atlas/data/profile-factors-v1.json',valid:arrayField('factors')},
  evidence:{path:'/terpene-atlas/data/evidence-claims-v1.json',valid:value=>['compoundEvidence','generalEvidence','safety'].every(key=>Array.isArray(value[key]))},
  identityAudit:{path:'/terpene-atlas/data/identity-audit-v1.json',valid:value=>!!value.counts&&!!value.measuredPopulation},
  normalization:{path:'/terpene-atlas/data/analyte-normalization-v1.json',valid:arrayField('aliases')}
};
async function requestDataset(path){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  try{const response=await fetch(path,{cache:'no-store',signal:controller.signal});if(!response.ok)throw new Error('HTTP '+response.status);return await response.json();}
  finally{clearTimeout(timer);}
}
function unavailable(selector,message,table=false){
  const el=$(selector);if(!el)return;
  el.innerHTML=table?`<tr><td colspan="6" role="status">${esc(message)}</td></tr>`:`<p class="empty" role="status">${esc(message)}</p>`;
}
function reportDatasetFailures(failures){
  const keys=Object.keys(failures);if(!keys.length)return;
  const labels={population:'population statistics',profiles:'sample records',factors:'profile drivers',evidence:'research and safety claims',identityAudit:'identity QA report',normalization:'analyte name normalization'};
  const note=document.createElement('p');note.className='empty';note.setAttribute('role','status');
  note.textContent='Some research data are temporarily unavailable: '+keys.map(key=>labels[key]||key).join(', ')+'. Loaded data remain accessible; missing data are not zero. Reload to retry.';
  $('[data-grid]')?.before(note);
}
async function load(){
  const {data,failures}=await loadAtlasDatasets(datasetSpecs,requestDataset);
  if(!data.catalog||!data.sources)throw new Error('Required compound catalog or source registry unavailable. Reload to retry.');
  Object.assign(state,data);state.loadFailures=failures;state.searchIndex=buildTerpeneSearchIndex(data.catalog.compounds);
  $('[data-compound-count]').textContent=`${data.catalog.compounds.length} compounds`;
  buildCompareOptions();renderWheel();renderSources();renderFactors();renderEvidenceSafety();renderPopulation();render();renderCompare();
  reportDatasetFailures(failures);
  if(!state.factors)unavailable('[data-factor-grid]','Profile driver dataset unavailable. Reload to retry.');
  if(!state.evidence){unavailable('[data-general-evidence]','Research dataset unavailable. Reload to retry.');unavailable('[data-safety-grid]','Safety dataset unavailable. Absence of data is not evidence of safety.');}
  const requested=new URLSearchParams(location.search).get('compound');
  if(requested)showCompound(requested);
}
function renderWheel(){
  if(!state.catalog)return;
  const counts={};
  for(const item of state.catalog.compounds) counts[item.class]=(counts[item.class]||0)+1;
  $('[data-wheel-total]').textContent=`${state.catalog.compounds.length} compounds`;
  for(const [family,count] of Object.entries(counts)){
    const el=document.querySelector(`[data-wheel-count="${family}"]`);
    if(el)el.textContent=count;
  }
  for(const button of document.querySelectorAll('[data-wheel-family]')){
    button.classList.toggle('active',button.dataset.wheelFamily===state.family);
    button.onclick=()=>{
      state.family=button.dataset.wheelFamily;
      const select=$('[data-class-filter]');
      if(select)select.value=state.family;
      renderWheel();render();
      document.querySelector('#explorer')?.scrollIntoView({behavior:'smooth',block:'start'});
    };
  }
}
function renderSources(){
  const grid=$('[data-source-grid]');
  if(grid)grid.innerHTML=(state.sources.sources||[]).map(s=>`<article><small>${esc(s.type)} · ${esc(s.evidenceGrade)}</small><h3>${esc(s.title)}</h3><p>${esc(s.scope||'')}</p><a href="${esc(s.url)}" target="_blank" rel="noopener">Open source →</a></article>`).join('');
  const coverage=$('[data-coverage]');
  const quality=$('[data-data-quality]');
  const c=state.catalog.coverage||{};
  if(coverage)coverage.innerHTML=`<strong>Current curated coverage: ${state.catalog.compounds.length} compounds.</strong> <span>${esc(c.catalogState||'expandable catalog')}</span><p>${esc(c.scopeBoundary||c.target||'Catalog expansion continues.')}</p><p><strong>Reference inventory:</strong> ${esc(c.referenceInventoryNote||'')}</p><span>Global completeness claim: ${c.completenessClaim===true?'yes':'no'}.</span>`;
  if(quality){
    const items=state.catalog.compounds||[];
    const formulas=items.filter(x=>x.formula).length;
    const identifiers=items.filter(x=>x.pubchemCid).length;
    const aromas=items.filter(x=>Array.isArray(x.aromaDescriptors)&&x.aromaDescriptors.length).length;
    const verified=items.filter(x=>x.identityStatus==='verified').length;
    if(!state.identityAudit){quality.textContent=`Identity QA report unavailable. Catalog formulas ${formulas}/${items.length}; PubChem IDs ${identifiers}/${items.length}; explicitly verified ${verified}/${items.length}.`;return;}
    const a=state.identityAudit.counts,mp=state.identityAudit.measuredPopulation;
    quality.innerHTML=`<strong>Identity QA:</strong> formulas ${formulas}/${items.length} · PubChem IDs ${identifiers}/${items.length} · verified identities ${verified}/${items.length}. <strong>Measured population:</strong> ${Math.max(0,(mp.analytes||0)-(mp.withoutPubchemCid||0))}/${mp.analytes||0} analytes carry PubChem IDs; ${mp.withoutPubchemCid||0} remains explicitly unresolved. <strong>${a.pubchemCidMissing??(items.length-identifiers)} catalog records still need structure-level identifier review.</strong> Missing identity fields are not inferred automatically. Quantitative lab analytes preserve the resolution actually reported by the source.`;
  }
}
function renderFactors(){
  const grid=$('[data-factor-grid]');
  if(!grid||!state.factors)return;
  const items=(state.factors.factors||[]).filter(x=>state.factorCategory==='all'||x.category===state.factorCategory);
  grid.innerHTML=items.map(x=>`<article class="factor-card"><span class="factor-category">${esc(x.category)}</span><h3>${esc(x.title)}</h3><p>${esc(x.summary)}</p><p class="factor-caution"><strong>Interpretation caution:</strong> ${esc(x.caution)}</p><details><summary>What to record</summary><ul>${(x.whatToRecord||[]).map(v=>`<li>${esc(v)}</li>`).join('')}</ul></details><details><summary>Evidence</summary><p>${(x.evidence||[]).map(id=>{const s=sourceFor(id);return s?`<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`:esc(id)}).join(' · ')}</p></details></article>`).join('');
  for(const button of document.querySelectorAll('[data-factor-category]')){
    button.classList.toggle('active',button.dataset.factorCategory===state.factorCategory);
    button.onclick=()=>{state.factorCategory=button.dataset.factorCategory;renderFactors();};
  }
}
function renderPopulation(){
  const data=state.population;
  const body=$('[data-population-body]');
  const count=$('[data-population-count]');
  const profileCount=$('[data-profile-count]');
  const profileLabel=$('[data-profile-count-label]');
  const profiles=state.profiles?.profiles||[];
  if(count)count.textContent=data?String(data.analytes.length):'Unavailable';
  if(profileCount)profileCount.textContent=state.profiles?String(profiles.length):'Unavailable';
  if(profileLabel)profileLabel.textContent=!state.profiles?'sample registry unavailable; reload to retry':profiles.length?'verified individual sample profiles loaded':'row-level profiles unavailable in current source';
  if(!data){unavailable('[data-population-body]','Population statistics unavailable. Reload to retry.',true);return;}
  const byId=new Map(state.catalog.compounds.map(x=>[x.id,x]));
  const sorted=[...data.analytes].sort((a,b)=>b.meanPpm-a.meanPpm);
  if(body)body.innerHTML=sorted.map(row=>{
    const compound=byId.get(row.compoundId);
    const name=compound?.canonicalName||row.reportedName;
    const max=`${row.maxQualifier||''}${Number(row.maxPpm).toLocaleString(undefined,{maximumFractionDigits:1})}`;
    return `<tr><td><a href="#explorer" data-population-compound="${esc(row.compoundId)}">${esc(name)}</a><br><small>${esc(row.reportedName)}</small></td><td>${row.meanPpm.toLocaleString(undefined,{maximumFractionDigits:1})}</td><td>${row.minPpm.toLocaleString(undefined,{maximumFractionDigits:1})}</td><td>${max}</td><td>${row.sdPpm.toLocaleString(undefined,{maximumFractionDigits:1})}</td><td>${row.cvPercent.toLocaleString(undefined,{maximumFractionDigits:1})}</td></tr>`;
  }).join('');
  for(const link of document.querySelectorAll('[data-population-compound]'))link.addEventListener('click',()=>{
    const compound=byId.get(link.dataset.populationCompound);
    state.query=compound?.canonicalName||link.textContent||'';
    $('[data-search]').value=state.query;
    state.family='all';$('[data-class-filter]').value='all';
    renderWheel();render();
  });
}
function evidenceFor(id){
  return (state.evidence?.compoundEvidence||[]).filter(row=>row.compoundId===id);
}
function evidenceSourceLinks(ids){
  const links=(ids||[]).map(sourceFor).filter(s=>s&&/^https:\/\//.test(s.url)).map(s=>`<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>`);
  return links.length?`<p class="evidence-citations"><strong>Sources:</strong> ${links.join(' · ')}</p>`:'';
}
function renderEvidenceSafety(){
  const general=$('[data-general-evidence]');
  const safety=$('[data-safety-grid]');
  const rule=$('[data-evidence-rule]');
  if(rule&&state.evidence?.policy?.rule) rule.textContent=state.evidence.policy.rule;
  if(general)general.innerHTML=(state.evidence?.generalEvidence||[]).map(item=>`<article class="evidence-card"><span class="badge">evidence context</span><h3>${esc(item.title)}</h3><p>${esc(item.finding)}</p><div class="evidence-models">${(item.evidenceModels||[]).map(m=>`<span>${esc(m)}</span>`).join('')}</div><p><strong>Human evidence:</strong> ${esc(item.humanEvidenceStatus||'not specified')}</p><p class="evidence-limit">${esc(item.limitations||'')}</p>${evidenceSourceLinks(item.sources)}</article>`).join('');
  if(safety)safety.innerHTML=(state.evidence?.safety||[]).map(item=>`<article class="safety-card"><span class="badge">safety context</span><h3>${esc(item.compoundIds?.length?item.compoundIds.map(id=>state.catalog.compounds.find(x=>x.id===id)?.canonicalName||id).join(', '):'General terpene exposure')}</h3><p>${esc(item.concern)}</p><p><strong>Evidence context:</strong> ${esc(item.evidenceContext||'')}</p><p class="evidence-limit">${esc(item.limitation||'')}</p>${evidenceSourceLinks(item.sources)}</article>`).join('');
}
function populationFor(id){
  return (state.population?.analytes||[]).filter(row=>row.compoundId===id);
}
function sourceFor(id){
  return (state.sources?.sources||[]).find(s=>s.id===id);
}
function downloadableCompoundRecord(x){
  const mechanism=evidenceFor(x.id),population=populationFor(x.id),derivedProperties=formulaDerivedProperties(x.formula),sourceIds=Array.from(new Set([...(x.evidence||[]),...mechanism.flatMap(r=>r.sources||[])])),sources=sourceIds.map(sourceFor).filter(Boolean);
  return{schema:'thc-terpene-compound-record',version:1,exportedAt:new Date().toISOString(),compound:x,derivedProperties:{basis:'calculated from molecular formula; not an experimental/reference property',molarMassGmol:derivedProperties.molarMassGmol,dbe:derivedProperties.dbe},populationContext:{sampleCount:state.population?.sampleCount??null,unit:state.population?.unit??null,records:population},evidenceClaims:mechanism,sources};
}
function downloadCompoundRecord(x){const payload=downloadableCompoundRecord(x),blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=(x.id||'terpene-record')+'.json';a.click();URL.revokeObjectURL(url)}
function localDiagramPath(record){
 if(record?.identityStatus!=='verified'||!record.canonicalSmiles||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(record.id||''))return null;
 const a=record.structureDiagram;
 return a&&a.inchikey===record.inchikey&&a.path===`molecules/${record.id}.svg`&&/^[a-f0-9]{64}$/.test(a.sha256||'')?a.path:null;
}
function showCompound(id){
  const x=state.catalog.compounds.find(item=>item.id===id);
  if(!x)return;
  const params=new URLSearchParams(location.search);
  params.set('compound',id);
  history.replaceState(null,'',`${location.pathname}?${params.toString()}${location.hash}`);
  const rows=populationFor(id);
  const mechanismRows=evidenceFor(id);
  const sources=Array.from(new Set([...(x.evidence||[]),...mechanismRows.flatMap(r=>r.sources||[])])).map(sourceFor).filter(Boolean);
  const measured=rows.length?rows.map(row=>`<div class="record-measurement"><small>${esc(row.reportedName)} · population n=${state.population.sampleCount} · ${esc(state.population.unit)}</small><strong>${Number(row.meanPpm).toLocaleString(undefined,{maximumFractionDigits:1})} mean ppm</strong><p>Range ${Number(row.minPpm).toLocaleString(undefined,{maximumFractionDigits:1})}–${esc(row.maxQualifier||'')}${Number(row.maxPpm).toLocaleString(undefined,{maximumFractionDigits:1})}; SD ${Number(row.sdPpm).toLocaleString(undefined,{maximumFractionDigits:1})}; CV ${Number(row.cvPercent).toLocaleString(undefined,{maximumFractionDigits:1})}%.</p></div>`).join('') :state.population?'<p>No mapped quantitative population summary is loaded for this compound yet.</p>':'<p>Population dataset unavailable. Reload to retry.</p>';
  const mechanismHtml=mechanismRows.length?mechanismRows.map(row=>`<div class="mechanism-item"><small>${esc(row.topic)} · ${esc(row.confidence||'')}</small><p>${esc(row.finding)}</p><div class="evidence-models">${(row.evidenceModels||[]).map(m=>`<span>${esc(m)}</span>`).join('')}</div><p><strong>Human evidence:</strong> ${esc(row.humanEvidenceStatus||'')}</p><p class="evidence-limit">${esc(row.limitations||'')}</p>${evidenceSourceLinks(row.sources)}</div>`).join('') :state.evidence?'<p>No compound-specific mechanism claim is published in this Atlas record yet.</p>':'<p>Research dataset unavailable. Reload to retry.</p>';
  const sourceHtml=sources.length?sources.map(s=>`<div class="record-source"><small>${esc(s.type)} · ${esc(s.evidenceGrade)}</small><strong>${esc(s.title)}</strong><p>${esc(s.scope||'')}</p><a href="${esc(s.url)}" target="_blank" rel="noopener">Open source →</a></div>`).join(''):'<p>No resolved source record.</p>';
  const derived=formulaDerivedProperties(x.formula);
  const derivedPropertyHtml=derived.valid?`<div class="record-measurement"><small>Formula-derived properties</small><strong>${Number(derived.molarMassGmol).toLocaleString(undefined,{maximumFractionDigits:3})} g/mol · DBE ${Number(derived.dbe).toLocaleString(undefined,{maximumFractionDigits:2})}</strong><p>Calculated only from the catalog molecular formula using standard atomic weights. These values are not experimental boiling point, density, vapor-pressure, or bioactivity data.</p></div>`:'<div class="record-measurement"><small>Formula-derived properties</small><strong>Unavailable</strong><p>The formula parser did not accept this record, so the Atlas does not infer calculated properties.</p></div>';
  const identityLabel=({'verified':'verified structure','partially-resolved':'partial identity','unresolved':'unresolved identity','parent-concept':'parent concept'})[x.identityStatus]||'identity review pending';
  const pubchemLink=x.pubchemCid?`<a href="https://pubchem.ncbi.nlm.nih.gov/compound/${encodeURIComponent(x.pubchemCid)}" target="_blank" rel="noopener">PubChem CID ${esc(x.pubchemCid)}</a>`:'No PubChem CID assigned';
  const localPath=localDiagramPath(x);
  const structureHtml=localPath?`<figure class="compound-structure"><img loading="lazy" width="480" height="320" src="${esc(new URL(localPath,import.meta.url).href)}" alt="Verified 2D molecular structure for ${esc(x.canonicalName)}"><figcaption>Locally hosted 2D structure generated from independently validated molecular identity using RDKit. This is a chemical diagram, not an experimental 3D structure. <a href="${esc(new URL(localPath,import.meta.url).href)}" download>Download SVG</a></figcaption></figure>`:x.pubchemCid&&Number.isSafeInteger(x.pubchemCid)&&x.pubchemCid>0?`<figure class="compound-structure"><img loading="lazy" src="https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${encodeURIComponent(x.pubchemCid)}/PNG?record_type=2d" alt="PubChem 2D structure for ${esc(x.canonicalName)}"><figcaption>External PubChem reference structure. Check the identity status below; a CID alone does not establish a fully resolved analyte. <a href="https://pubchem.ncbi.nlm.nih.gov/compound/${encodeURIComponent(x.pubchemCid)}" target="_blank" rel="noopener">Open PubChem record →</a></figcaption></figure>`:'<div class="compound-structure unresolved"><strong>No structure authority resolved.</strong><p>This catalog record does not currently carry a PubChem CID, so the Atlas does not generate or infer a chemical structure.</p></div>';
  const smilesHtml=x.canonicalSmiles&&x.identityStatus==='verified'?`<div class="record-measurement"><small>Verified stereochemical SMILES</small><p style="overflow-wrap:anywhere"><code>${esc(x.canonicalSmiles)}</code></p><p>Structure reconciled against PubChem and independently checked by RDKit. Chemical identity is separate from occurrence and biological evidence.</p></div>`:'';
  const modelHtml=x.canonicalSmiles&&x.identityStatus==='verified'?'<details class="molecular-viewer" data-model-viewer><summary>Explore the molecule in 3D</summary><div data-model-panel aria-live="polite"></div></details>':'';
  const identityHtml=`<div class="record-measurement"><small>Chemical identity resolution</small><strong>${esc(identityLabel)}</strong><p>${esc(x.analyteResolution||'Structure-level identity has not been fully resolved for this catalog record.')}</p><p><strong>Authority:</strong> ${pubchemLink}${x.inchikey?` · InChIKey <code>${esc(x.inchikey)}</code>`:''}${x.identitySource?` · source ${esc(x.identitySource)}`:''}${x.identityVerifiedOn?` · reviewed ${esc(x.identityVerifiedOn)}`:''}</p><p class="evidence-limit">Identity status describes how precisely the chemical structure is resolved. It does not imply stronger evidence for aroma, biological effect, cultivar association, or clinical outcome.</p></div>`;
  $('[data-dialog-content]').innerHTML=`<div class="record-hero"><span class="badge">${esc(x.class)}</span><h2>${esc(x.canonicalName)}</h2><p>${esc(x.notes||'')}</p><div class="record-actions"><button type="button" data-download-compound>Download JSON record</button>${x.pubchemCid?`<a href="https://pubchem.ncbi.nlm.nih.gov/compound/${encodeURIComponent(x.pubchemCid)}" target="_blank" rel="noopener">Open PubChem</a>`:''}</div></div><div class="record-grid"><div><small>Formula</small><strong>${esc(x.formula||'—')}</strong></div><div><small>Formula-derived molar mass</small><strong>${derived.valid?esc(Number(derived.molarMassGmol).toLocaleString(undefined,{maximumFractionDigits:3})+' g/mol'):'—'}</strong></div><div><small>Formula-derived DBE</small><strong>${derived.valid?esc(Number(derived.dbe).toLocaleString(undefined,{maximumFractionDigits:2})):'—'}</strong></div><div><small>PubChem CID</small><strong>${x.pubchemCid?esc(x.pubchemCid):'not resolved'}</strong></div><div><small>InChIKey</small><strong>${esc(x.inchikey||'not resolved')}</strong></div><div><small>Subclass</small><strong>${esc(x.subclass||'—')}</strong></div><div><small>Aliases</small><strong>${esc((x.aliases||[]).join(', ')||'—')}</strong></div><div><small>Aroma descriptors</small><strong>${esc((x.aromaDescriptors||[]).join(', ')||'Not yet curated')}</strong></div><div><small>Cannabis occurrence</small><strong>${esc(x.cannabisOccurrence||'—')}</strong></div><div><small>Evidence grade</small><strong>${esc(x.evidenceGrade||'—')}</strong></div><div><small>Identity status</small><strong>${esc(identityLabel)}</strong></div><div><small>Stereochemistry</small><strong>${esc(x.stereochemistry||'not resolved')}</strong></div><div><small>Isomer group</small><strong>${esc(x.isomerGroup||'—')}</strong></div></div><h3>Structure & identifiers</h3>${structureHtml}${modelHtml}${smilesHtml}${derivedPropertyHtml}<h3>Chemical identity</h3>${identityHtml}<h3>Measured population context</h3>${measured}<h3>Mechanisms & evidence</h3><div class="mechanism-list">${mechanismHtml}</div><h3>Evidence sources</h3><div class="record-sources">${sourceHtml}</div>`;
  bindMolecularViewer($('[data-model-viewer]'),x);
  $('[data-download-compound]')?.addEventListener('click',()=>downloadCompoundRecord(x));
  const dialog=$('[data-compound-dialog]');
  if(typeof dialog.showModal==='function')dialog.showModal(); else dialog.setAttribute('open','');
}
function renderImportedProfile(profile){
  const errors=validateProfile(profile);
  const status=$('[data-profile-status]'),result=$('[data-profile-result]');
  if(errors.length){
    status.innerHTML=`<strong>Profile rejected</strong><p>${errors.map(esc).join(' · ')}</p>`;
    result.hidden=true;return;
  }
  const known=new Map(state.catalog.compounds.map(x=>[x.id,x]));
  const unit=String(profile.unit||'').trim(),canComparePopulation=populationComparisonAllowed(profile,state.population);
  status.innerHTML=`<strong>${esc(profile.displayName)}</strong><p>${esc(profile.sampleId)} · ${esc(profile.matrix)} · ${esc(profile.method)} · ${esc(profile.unit)}</p>`;
  const rows=profile.measurements.map(row=>{
    const resolved=resolveProfileMeasurement(row,known,state.normalization),item=resolved.item;
    const resultText=row.value!==undefined&&row.value!==null?`${esc(row.qualifier||'')} ${esc(row.value)} ${esc(profile.unit)}`:esc(row.qualifier||'reported');
    const identityStatus=resolved.mode==='conflicting-identity'?'conflicting analyte identity':resolved.mode==='unmapped'?'unmapped analyte':resolved.identityResolution==='resolved'?'identity resolved':resolved.identityResolution==='unresolved'?'mapped · identity unresolved':resolved.mode==='normalized-name'?'normalized · identity partial':'mapped · identity review needed';
    const label=item?.canonicalName||resolved.reportedName||row.compoundId;
    const original=item&&resolved.reportedName&&resolved.reportedName!==label?`<br><small>reported as: ${esc(resolved.reportedName)}</small>`:'';
    let populationContext='No mapped population record.';
    if(!state.population) populationContext='Not compared: population dataset unavailable.';
    else if(!canComparePopulation) populationContext='Not compared: matching unit, matrix, analytical method and measurement basis are required.';
    else if(item){
      const population=populationFor(item.id)[0];
      if(population&&!analyteComparisonAllowed(resolved,population,known,state.normalization))populationContext='Not compared: both reported analyte identities must be resolved and compatible.';
      else if(population){
        const max=`${population.maxQualifier||''}${Number(population.maxPpm).toLocaleString(undefined,{maximumFractionDigits:1})}`;
        populationContext=`n=${state.population.sampleCount} · mean ${Number(population.meanPpm).toLocaleString(undefined,{maximumFractionDigits:1})} ppm · range ${Number(population.minPpm).toLocaleString(undefined,{maximumFractionDigits:1})}–${max} · CV ${Number(population.cvPercent).toLocaleString(undefined,{maximumFractionDigits:1})}%`;
      }
    }
    return `<tr><td>${esc(label)}${original}</td><td>${resultText}</td><td>${esc(identityStatus)}</td><td>${esc(populationContext)}</td></tr>`;
  }).join('');
  result.innerHTML=`<h3>Measured sample</h3>${state.normalization?'':'<p class="population-note">Analyte-name normalization unavailable; only direct catalog IDs can be matched.</p>'}<p><strong>Source:</strong> ${esc(typeof profile.source==='string'?profile.source:JSON.stringify(profile.source))}</p><table><thead><tr><th>Compound</th><th>Result</th><th>Atlas status</th><th>Atlas population context</th></tr></thead><tbody>${rows}</tbody></table><p class="population-note">Population context is descriptive, not a cultivar target or acceptance range. This browser view never converts laboratory units: n=79 population statistics are shown only when unit, matrix, analytical method and measurement basis are documented and match. The current aggregate source lacks some required metadata. Compare only compatible matrices, methods, units, and reporting conventions. Name normalization preserves the original reported analyte label and never infers unreported stereochemistry.</p>`;
  result.hidden=false;
}
function filtered(){
  return searchTerpenes(state.searchIndex,{query:state.query,family:state.family,scope:state.scope});
}
function card(x){
  const measured=populationFor(x.id).length>0?'<span class="measured-badge">measured data</span>':'';
  return `<article class="card"><div class="card-head"><div><span class="badge">${esc(x.class)}</span>${measured}<h3>${esc(x.canonicalName)}</h3></div><span class="formula">${esc(x.formula||'formula pending')}</span></div><div class="meta"><div><small>Subclass</small><strong>${esc(x.subclass||'—')}</strong></div><div><small>Cannabis</small><strong>${esc(x.cannabisOccurrence||'unknown')}</strong></div></div><div class="chips">${(x.aromaDescriptors||[]).map(v=>`<span class="chip">${esc(v)}</span>`).join('')}</div><details><summary>Evidence & naming</summary><p><strong>Aliases:</strong> ${esc((x.aliases||[]).join(', ')||'None listed')}</p><p><strong>Evidence:</strong> ${esc((x.evidence||[]).join(', '))}</p><p><strong>Grade:</strong> ${esc(x.evidenceGrade||'—')}</p><p>${esc(x.notes||'')}</p></details><button type="button" class="record-button" data-record-id="${esc(x.id)}">Open full record</button></article>`;
}
function render(){
  if(!state.catalog)return;
  const items=filtered();
  $('[data-grid]').innerHTML=items.map(card).join('');
  $('[data-result-count]').textContent=`${items.length} of ${state.catalog.compounds.length} compounds`;
  $('[data-empty]').hidden=items.length!==0;
  for(const button of document.querySelectorAll('[data-record-id]'))button.addEventListener('click',()=>showCompound(button.dataset.recordId));
}
function buildCompareOptions(){
  const options=state.catalog.compounds.map(x=>`<option value="${esc(x.id)}">${esc(x.canonicalName)}</option>`).join('');
  const a=$('[data-compare-a]'),b=$('[data-compare-b]');
  a.innerHTML=options;b.innerHTML=options;
  const params=new URLSearchParams(location.search),requestedA=params.get('compareA'),requestedB=params.get('compareB');
  a.value=state.catalog.compounds.some(x=>x.id===requestedA)?requestedA:(state.catalog.compounds[0]?.id||'');
  b.value=state.catalog.compounds.some(x=>x.id===requestedB)?requestedB:(state.catalog.compounds[1]?.id||a.value);
  if(a.value===b.value&&state.catalog.compounds.length>1)b.value=state.catalog.compounds.find(x=>x.id!==a.value)?.id||b.value;
  state.comparison=[a.value,b.value];
  $('[data-copy-compare]').disabled=a.value===b.value;
}
function changeComparison(changed){
  const controls=[$('[data-compare-a]'),$('[data-compare-b]')];
  const other=1-changed;
  if(controls[changed].value===controls[other].value&&state.comparison){
    controls[other].value=state.comparison[changed];
  }
  state.comparison=controls.map(control=>control.value);
  const status=$('[data-compare-status]'),fallback=$('[data-compare-fallback]');
  if(status)status.textContent='';
  if(fallback)fallback.hidden=true;
  renderCompare();
  syncCompareUrl();
}
function compareCard(x){
  const measured=populationFor(x.id),row=measured[0],derived=formulaDerivedProperties(x.formula);
  const identity=({'verified':'verified structure','partially-resolved':'partial identity','unresolved':'unresolved identity','parent-concept':'parent concept'})[x.identityStatus]||'identity review pending';
  const sourceTitles=(x.evidence||[]).map(sourceFor).filter(Boolean).map(s=>s.title);
  const population=row?`${Number(row.meanPpm).toLocaleString(undefined,{maximumFractionDigits:1})} mean ppm · range ${Number(row.minPpm).toLocaleString(undefined,{maximumFractionDigits:1})}–${esc(row.maxQualifier||'')}${Number(row.maxPpm).toLocaleString(undefined,{maximumFractionDigits:1})} · CV ${Number(row.cvPercent).toLocaleString(undefined,{maximumFractionDigits:1})}% (n=${state.population.sampleCount})`:'No mapped quantitative population summary.';
  const authority=x.pubchemCid?`<a href="https://pubchem.ncbi.nlm.nih.gov/compound/${encodeURIComponent(x.pubchemCid)}" target="_blank" rel="noopener">PubChem CID ${esc(x.pubchemCid)}</a>`:'No PubChem CID assigned';
  return `<article class="compare-card"><h3>${esc(x.canonicalName)}</h3><dl><dt>Family</dt><dd>${esc(x.class)}</dd><dt>Subclass</dt><dd>${esc(x.subclass||'—')}</dd><dt>Formula</dt><dd>${esc(x.formula||'—')}</dd><dt>Molar mass*</dt><dd>${derived.valid?esc(Number(derived.molarMassGmol).toLocaleString(undefined,{maximumFractionDigits:3})+' g/mol'):'—'}</dd><dt>DBE*</dt><dd>${derived.valid?esc(Number(derived.dbe).toLocaleString(undefined,{maximumFractionDigits:2})):'—'}</dd><dt>Identity</dt><dd>${esc(identity)} · ${authority}</dd><dt>Aroma</dt><dd>${esc((x.aromaDescriptors||[]).join(', ')||'—')}</dd><dt>Aliases</dt><dd>${esc((x.aliases||[]).join(', ')||'—')}</dd><dt>Cannabis</dt><dd>${esc(x.cannabisOccurrence||'—')}</dd><dt>Evidence grade</dt><dd>${esc(x.evidenceGrade||'—')}</dd><dt>Measured population</dt><dd>${population}</dd><dt>Sources</dt><dd>${esc(sourceTitles.join(' · ')||'No resolved source title.')}</dd></dl><p>${esc(x.notes||'')}</p><p class="evidence-limit"><strong>*Calculated:</strong> molar mass and DBE are derived from the catalog formula, not experimental property measurements.</p><p class="evidence-limit"><strong>Interpretation:</strong> identity resolution and occurrence evidence are separate from evidence for biological or human effects.</p></article>`;
}
function syncCompareUrl(){
  const params=new URLSearchParams(location.search),a=$('[data-compare-a]')?.value,b=$('[data-compare-b]')?.value;
  if(a)params.set('compareA',a);else params.delete('compareA');
  if(b)params.set('compareB',b);else params.delete('compareB');
  const query=params.toString();
  history.replaceState(null,'',location.pathname+(query?'?'+query:'')+location.hash);
}
function renderCompare(){
  if(!state.catalog)return;
  const a=state.catalog.compounds.find(x=>x.id===$('[data-compare-a]').value)||state.catalog.compounds[0];
  const b=state.catalog.compounds.find(x=>x.id===$('[data-compare-b]').value)||state.catalog.compounds[1]||a;
  $('[data-compare-grid]').innerHTML=(a.id===b.id?[a]:[a,b]).map(compareCard).join('');
}
$('[data-search]').addEventListener('input',e=>{state.query=e.target.value;render()});
$('[data-clear-search]')?.addEventListener('click',()=>{state.query='';state.family='all';state.scope='all';$('[data-search]').value='';$('[data-class-filter]').value='all';$('[data-scope-filter]').value='all';renderWheel();render();$('[data-search]').focus()});
$('[data-class-filter]').addEventListener('change',e=>{state.family=e.target.value;renderWheel();render()});
$('[data-scope-filter]').addEventListener('change',e=>{state.scope=e.target.value;render()});
$('[data-compare-a]').addEventListener('change',()=>changeComparison(0));
$('[data-compare-b]').addEventListener('change',()=>changeComparison(1));
$('[data-copy-compare]')?.addEventListener('click',async()=>{
  const status=$('[data-compare-status]'),fallback=$('[data-compare-fallback]');
  const pair=state.comparison;
  if(!pair||!pair[0]||!pair[1]||pair[0]===pair[1])return;
  const url=new URL(location.href);
  url.searchParams.set('compareA',pair[0]);
  url.searchParams.set('compareB',pair[1]);
  url.searchParams.delete('compound');
  url.hash='compare';
  if(fallback)fallback.hidden=true;
  try{
    await navigator.clipboard.writeText(url.href);
    if(status&&state.comparison===pair)status.textContent='Comparison link copied.';
  }catch{
    if(state.comparison!==pair)return;
    if(fallback){fallback.href=url.href;fallback.hidden=false;}
    if(status)status.textContent='Clipboard unavailable. Open the shareable link or copy its address.';
  }
});
load().catch(error=>{$('[data-compound-count]').textContent='Catalog unavailable';$('[data-result-count]').textContent='Data unavailable';unavailable('[data-grid]','Terpene Atlas data could not load. '+error.message);console.error('[Terpene Atlas]',error)});
function clearCompoundUrl(){
  const params=new URLSearchParams(location.search);
  params.delete('compound');
  const query=params.toString();
  history.replaceState(null,'',`${location.pathname}${query?'?'+query:''}${location.hash}`);
}
$('[data-dialog-close]')?.addEventListener('click',()=>{ $('[data-compound-dialog]')?.close(); clearCompoundUrl(); });
$('[data-compound-dialog]')?.addEventListener('click',e=>{if(e.target===e.currentTarget){e.currentTarget.close();clearCompoundUrl();}});
$('[data-compound-dialog]')?.addEventListener('close',clearCompoundUrl);
$('[data-profile-file]')?.addEventListener('change',async e=>{
  const file=e.target.files?.[0]; if(!file)return;
  try{if(!state.catalog)throw new Error('Atlas data not ready');if(file.size>5*1024*1024)throw new Error('Profile exceeds 5 MB limit');const profile=JSON.parse(await file.text());renderImportedProfile(profile);}
  catch(error){$('[data-profile-status]').innerHTML=`<strong>Profile rejected</strong><p>${esc(error.message)}</p>`; $('[data-profile-result]').hidden=true;}
});
function bindStudySearch(){
 const root=$('[data-study-search]');if(!root)return;
 const status=root.querySelector('[data-study-status]'),query=root.querySelector('[data-study-query]'),cultivar=root.querySelector('[data-study-cultivar]'),sample=root.querySelector('[data-study-sample]'),open=root.querySelector('[data-study-open]');
 let loader=null,results=[],generation=0,reference=null;
 const statsButton=root.querySelector('[data-study-stats]'),statsResult=root.querySelector('[data-study-statistics]');
 statsButton.addEventListener('click',async()=>{
  const token=++generation;statsResult.replaceChildren();
  try{
   const entry=results[Number(cultivar.value)];if(!entry)throw Error('Select a cultivar');
   const summary=await loader.getCultivarStatistics(entry.name);if(token!==generation)return;if(!summary)throw Error('No statistics available');
   const heading=document.createElement('h3');heading.textContent=summary.cultivar+' — '+summary.sampleCount+' study samples';statsResult.append(heading);
   const note=document.createElement('p');note.textContent='Descriptive preprocessed study values; not a standardized cultivar reference range. Units: '+summary.unit;statsResult.append(note);
   const table=document.createElement('table'),head=table.createTHead().insertRow();
   for(const label of ['Analyte','Quantified / total','Median','Q1–Q3','Range']){const th=document.createElement('th');th.scope='col';th.textContent=label;head.append(th);}
   const body=table.createTBody(),fmt=v=>Number.isFinite(v)?Number(v.toPrecision(4)).toString():'Not reported';
   for(const a of summary.analytes){const tr=body.insertRow();for(const value of [a.column,a.quantified+' / '+summary.sampleCount,fmt(a.median),fmt(a.q1)+' – '+fmt(a.q3),fmt(a.min)+' – '+fmt(a.max)])tr.insertCell().textContent=value;}
   statsResult.append(table);
   const chart=document.createElement('div');chart.className='study-distribution-chart';
   const chartTitle=document.createElement('h4');chartTitle.textContent='Reported concentration distributions';chart.append(chartTitle);
   const legend=document.createElement('p');legend.textContent='Whiskers: minimum and maximum. Box: first to third quartile. Line: median. Shared scale starts at zero.';chart.append(legend);
   const valid=summary.analytes.filter(a=>[a.min,a.q1,a.median,a.q3,a.max].every(Number.isFinite)&&a.min>=0&&a.min<=a.q1&&a.q1<=a.median&&a.median<=a.q3&&a.q3<=a.max);
   const max=Math.max(0,...valid.map(a=>a.max))||1,ns='http://www.w3.org/2000/svg';
   for(const a of valid){
    const label=document.createElement('p');label.textContent=a.column+' · n='+a.quantified;chart.append(label);
    const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 320 36');svg.setAttribute('width','100%');svg.setAttribute('role','img');svg.setAttribute('aria-label',a.column+' minimum '+a.min+', first quartile '+a.q1+', median '+a.median+', third quartile '+a.q3+', maximum '+a.max+' '+summary.unit);
    const x=v=>8+304*v/max;
    const shape=(tag,attrs)=>{const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));svg.append(el);};
    shape('line',{x1:x(a.min),x2:x(a.max),y1:18,y2:18,stroke:'currentColor'});
    for(const v of [a.min,a.max])shape('line',{x1:x(v),x2:x(v),y1:10,y2:26,stroke:'currentColor'});
    shape('rect',{x:x(a.q1),y:7,width:Math.max(0,x(a.q3)-x(a.q1)),height:22,fill:'currentColor','fill-opacity':.18,stroke:'currentColor'});
    shape('line',{x1:x(a.median),x2:x(a.median),y1:7,y2:29,stroke:'currentColor','stroke-width':2});chart.append(svg);
   }
   const scale=document.createElement('p');scale.textContent='Shared scale: 0 – '+fmt(max)+' '+summary.unit;chart.append(scale);
   if(!valid.length)legend.textContent='No quantified distributions available.';
   statsResult.append(chart);
   const d=summary.dominant;
   if(d&&Number.isSafeInteger(d.eligible)&&d.eligible>=0&&d.counts){
    const section=document.createElement('section'),title=document.createElement('h4');title.textContent='Dominant reported analyte frequency';section.append(title);
    const info=document.createElement('p');info.textContent='Eligible: '+d.eligible+' of '+summary.sampleCount+'; incomplete: '+d.incomplete+'; all-zero: '+d.allZero+'; tied: '+d.tied+'. Combined analytes remain combined. Frequencies describe study samples, not genetic identity.';section.append(info);
    if(d.eligible>0){
     const entries=[...Object.entries(d.counts),['Tied maximum',d.tied]].filter(([,n])=>Number.isSafeInteger(n)&&n>0&&n<=d.eligible).sort((a,b)=>b[1]-a[1]);
     for(const [name,n] of entries){const label=document.createElement('p');label.textContent=name+' — '+n+' / '+d.eligible+' ('+(100*n/d.eligible).toFixed(1)+'%)';const meter=document.createElement('meter');meter.min=0;meter.max=d.eligible;meter.value=n;meter.setAttribute('aria-label',label.textContent);section.append(label,meter);}
    }else{const empty=document.createElement('p');empty.textContent='No complete positive profiles qualify.';section.append(empty);}
    statsResult.append(section);
   }
   for(const [field,title] of [['region','Reported geographic coverage'],['laboratory','Anonymized laboratory coverage']]){
    const metadata=summary.metadata?.[field];if(!metadata||!Array.isArray(metadata.groups))continue;
    const details=document.createElement('details'),heading=document.createElement('summary');heading.textContent=title;details.append(heading);
    const note=document.createElement('p');note.textContent='Unknown: '+metadata.unknown+' of '+summary.sampleCount+' samples. Counts describe coverage, not standardized laboratory or regional comparisons.';details.append(note);
    const list=document.createElement('ul');for(const group of metadata.groups){const item=document.createElement('li');item.textContent=group.label+': '+group.count+' samples';list.append(item);}details.append(list);statsResult.append(details);
   }
   status.textContent='Cultivar statistics loaded.';
  }catch(error){if(token===generation)status.textContent=error.message;}
 });
 const pin=root.querySelector('[data-study-pin]'),compare=root.querySelector('[data-study-compare]'),comparison=root.querySelector('[data-study-comparison]');
 function clearComparison(){comparison.replaceChildren();}
 pin.addEventListener('click',async()=>{const token=++generation;try{const profile=await loader.getProfile(sample.value);if(token!==generation)return;reference=profile;compare.disabled=false;clearComparison();status.textContent='Reference sample: '+profile.displayName+' ('+profile.sampleId+')';}catch(error){if(token===generation)status.textContent=error.message;}});
 compare.addEventListener('click',async()=>{const token=++generation;clearComparison();try{const other=await loader.getProfile(sample.value);if(token!==generation)return;const result=compareStudySamples(reference,other);const heading=document.createElement('h3');heading.textContent=reference.displayName+' vs '+other.displayName;comparison.append(heading);const note=document.createElement('p');note.textContent=result.limitations;comparison.append(note);const table=document.createElement('table');const head=table.createTHead().insertRow();for(const label of ['Analyte',reference.sampleId,other.sampleId]){const th=document.createElement('th');th.scope='col';th.textContent=label;head.append(th);}const body=table.createTBody();for(const row of result.rows){const tr=body.insertRow();tr.insertCell().textContent=row.label;for(const m of [row.left,row.right]){const cell=tr.insertCell();if(!m){cell.textContent='Not reported';continue;}cell.textContent=m.value==null?m.qualifier:String(m.value)+' '+result.unit;if(typeof m.value==='number'&&!m.qualifier){const meter=document.createElement('meter');meter.min=0;meter.max=Math.max(1,...result.rows.flatMap(r=>[r.left?.value||0,r.right?.value||0]));meter.value=m.value;meter.setAttribute('aria-label',row.label+' concentration');cell.append(document.createElement('br'),meter);}}}comparison.append(table);status.textContent='Descriptive study comparison loaded.';}catch(error){if(token===generation)status.textContent=error.message;}});
 const base='/terpene-atlas/data/study-profiles/';
 function fillSamples(){sample.replaceChildren();const entry=results[Number(cultivar.value)];for(const id of entry?.sampleIds||[])sample.add(new Option(id,id));statsButton.disabled=!sample.value;statsResult.replaceChildren();open.disabled=!sample.value;pin.disabled=!sample.value;compare.disabled=!sample.value||!reference;clearComparison();}
 function search(){results=loader.listCultivars(query.value);cultivar.replaceChildren();results.forEach((entry,i)=>cultivar.add(new Option(entry.name+' ('+entry.sampleCount+')',String(i))));fillSamples();status.textContent=results.length?'Select a reported cultivar and study sample.':'No matching cultivar labels.';}
 root.querySelector('[data-study-load]').addEventListener('click',async()=>{const token=++generation;status.textContent='Loading study index…';try{const manifest=await requestDataset(base+'manifest.json');if(manifest.status!=='publication-approved')throw Error('Study dataset not released');loader=createStudyProfileLoader(manifest,async path=>{const response=await fetch(base+path,{signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error('HTTP '+response.status);return response.arrayBuffer();});if(token!==generation)return;query.disabled=false;search();}catch(error){if(token===generation)status.textContent='Study profiles are not available: '+error.message;}});
 query.addEventListener('input',()=>{if(loader){generation++;search();}});cultivar.addEventListener('change',()=>{generation++;fillSamples();});sample.addEventListener('change',()=>{generation++;clearComparison();});
 open.addEventListener('click',async()=>{const token=++generation;try{if(!state.catalog)throw Error('Atlas data not ready');const profile=await loader.getProfile(sample.value);if(token!==generation)return;renderImportedProfile(profile);status.textContent='Study sample loaded. Reported cultivar names are not verified genetic identities.';}catch(error){if(token===generation)status.textContent=error.message;}});
}
bindStudySearch();
