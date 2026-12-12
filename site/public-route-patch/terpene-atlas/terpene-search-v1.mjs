// Original dependency-free catalog retrieval; normalization is for search only, never chemical identity resolution.
export function normalizeTerpeneQuery(value){
  const greek={'α':'alpha','β':'beta','γ':'gamma','δ':'delta','ε':'epsilon','ζ':'zeta','η':'eta','θ':'theta','ι':'iota','κ':'kappa','λ':'lambda','μ':'mu','ν':'nu','ξ':'xi','ο':'omicron','π':'pi','ρ':'rho','σ':'sigma','ς':'sigma','τ':'tau','υ':'upsilon','φ':'phi','χ':'chi','ψ':'psi','ω':'omega'};
  return String(value??'').normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[α-ω]/g,ch=>greek[ch]||ch).replace(/\+/g,' plus ').replace(/[−–—]/g,'-').replace(/[^a-z0-9]+/g,' ').trim();
}

export function buildTerpeneSearchIndex(compounds){
  const clean=values=>values.filter(v=>v!==null&&v!==undefined&&v!=='').map(normalizeTerpeneQuery).filter(Boolean);
  return compounds.map((compound,index)=>({compound,index,
    names:clean([compound.canonicalName,compound.id,...(compound.aliases||[]),compound.iupacName]),
    identifiers:clean([compound.formula,compound.inchikey,compound.pubchemCid,compound.pubchemCid?`CID ${compound.pubchemCid}`:null,compound.pubchemCid?`PubChem CID ${compound.pubchemCid}`:null]),
    descriptors:clean([compound.class,compound.subclass,compound.stereochemistry,compound.isomerGroup,...(compound.aromaDescriptors||[])])
  }));
}

export function searchTerpenes(index,{query='',family='all',scope='all'}={}){
  const q=normalizeTerpeneQuery(query),tokens=q.split(' ').filter(Boolean);
  const exactOnly=/^(?:c\d+h\d+[a-z0-9]*|(?:pubchem )?(?:cid )?\d+|[a-z]{14} [a-z]{10} [a-z])$/.test(q);
  const results=[];
  for(const entry of index){
    const x=entry.compound;
    if(family!=='all'&&x.class!==family)continue;
    if(scope==='cannabis-reported'?x.cannabisOccurrence!=='reported':scope!=='all'&&x.scope!==scope)continue;
    if(!q){results.push({entry,score:0});continue;}
    const fields=[...entry.names,...entry.identifiers,...entry.descriptors],exactId=entry.identifiers.includes(q);
    if(exactOnly&&!exactId)continue;
    if(!exactId&&!tokens.every(token=>fields.some(field=>field.split(' ').some(word=>word.startsWith(token)))))continue;
    let score=exactId?150:0;
    if(entry.names.includes(q))score+=120;
    else if(entry.names.some(n=>n.startsWith(q)))score+=70;
    if(entry.descriptors.includes(q))score+=30;
    for(const token of tokens){
      if(entry.names.some(n=>n.split(' ').includes(token)))score+=12;
      else if(entry.names.some(n=>n.split(' ').some(w=>w.startsWith(token))))score+=6;
      else score+=1;
    }
    results.push({entry,score});
  }
  return results.sort((a,b)=>b.score-a.score||a.entry.index-b.entry.index).map(x=>x.entry.compound);
}
