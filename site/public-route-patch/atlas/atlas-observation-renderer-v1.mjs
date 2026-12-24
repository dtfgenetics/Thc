// Presentation only. Callers must obtain records from an authorized release.
// This module does not fetch, authenticate, approve or publish observations.
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
export function formatObservationMeasurement(row){
 if(!row||!['um','mm','1'].includes(row.unit))throw Error('Unsupported observation unit');
 const suffix=row.unit==='um'?' µm':row.unit==='mm'?' mm':'';
 if(row.statistic==='reported-range'&&number(row.min)&&number(row.max)&&row.max>=row.min)return row.min+'–'+row.max+suffix+' (reported range)';
 if(row.statistic==='reported-count'&&row.unit==='1'&&Number.isSafeInteger(row.value)&&row.value>=0)return row.value+' (reported count)';
 if(row.statistic==='reported-mean-sd'&&number(row.value)&&number(row.sd))return row.value+' ± '+row.sd+suffix+' (mean ± SD)';
 throw Error('Unsupported observation statistic');
}
export function renderObservationRecords(target,records,sources){
 if(!target)return;
 if(!Array.isArray(records)||!Array.isArray(sources))throw Error('Invalid presentation inputs');
 const doc=target.ownerDocument;
 const fragment=doc.createDocumentFragment();
 const sourceMap=new Map(sources.map(s=>[s.id,s]));
 for(const row of records){
  const source=sourceMap.get(row.sourceId);
  if(!source||!nonempty(source.doi)||!/^10\.\d{4,9}\/[^\s]+$/.test(source.doi)||source.url!=='https://doi.org/'+source.doi||!nonempty(source.title)||!nonempty(row.locator)||!nonempty(row.limitation)||!nonempty(row.method)||!nonempty(row.trait))throw Error('Missing citation or observation context');
  const article=doc.createElement('article');
  const append=(tag,value)=>{const el=doc.createElement(tag);el.textContent=value;article.append(el);return el;};
  append('h4',row.trait);
  append('p',formatObservationMeasurement(row));
  append('p','Context: '+[row.tissue,row.stage].filter(nonempty).join('; '));
  append('p','Method: '+row.method);
  append('p','Sample size: '+(Number.isSafeInteger(row.sampleSize)&&row.sampleSize>0?row.sampleSize+' '+(row.sampleUnit||'reported sampling units'):'not specified'));
  append('p','Limitation: '+row.limitation);
  const citation=append('a',source.title);citation.href=source.url;
  append('p','Source location: '+row.locator);
  fragment.append(article);
 }
 target.replaceChildren(fragment);
}
