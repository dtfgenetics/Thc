const timestamp = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v ? Date.parse(v) : NaN;
const https = v => {try {const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port;} catch{return false;}};
const text = v => typeof v==='string' && v.trim().length>0 && v.length<=500;
export function visibleOffers(snapshot, now, query='') {
  const t=timestamp(now), generated=timestamp(snapshot?.generatedAt);
  if(snapshot?.schemaVersion!==1||!Number.isFinite(t)||!Number.isFinite(generated)||generated>t||!Array.isArray(snapshot.offers))return [];
  const ids=new Set(), duplicates=new Set();
  for(const o of snapshot.offers){if(ids.has(o?.id))duplicates.add(o?.id);ids.add(o?.id);}
  return snapshot.offers.filter(o=>{
    if(!o||duplicates.has(o.id)||![o.id,o.merchantId,o.title,o.terms].every(text)||!['public','exclusive'].includes(o.kind)||!(o.code===null||text(o.code))||(o.kind==='exclusive'&&!text(o.code))||!https(o.destination)||!https(o.evidenceUrl)||typeof o.affiliate!=='boolean')return false;
    const verified=timestamp(o.verifiedAt), start=timestamp(o.startsAt), valid=timestamp(o.validUntil), end=o.endsAt===null?Infinity:timestamp(o.endsAt);
    return verified<=generated&&start<=t&&t<valid&&valid<=verified+86400000&&valid<=end&&[o.title,o.terms,o.merchantId,o.code??''].some(s=>s.toLowerCase().includes(query.trim().toLowerCase()));
  });
}
function element(tag,value,cls){const e=document.createElement(tag);if(value)e.textContent=value;if(cls)e.className=cls;return e;}
function link(label,url,cls){const e=element('a',label,cls);e.href=url;e.rel='noopener noreferrer';return e;}
function card(o, status, stillActive){
  const article=element('article','','offer');
  article.append(element('p',o.kind==='exclusive'?'THC authorized code':'Public promotion','eyebrow'),element('h3',o.title),element('p',o.terms));
  if(o.code){
    const row=element('div','','code'),copy=element('button','Copy code');copy.type='button';
    copy.addEventListener('click',async()=>{if(!stillActive()){status.textContent='This offer is no longer current.';return;}try{await navigator.clipboard.writeText(o.code);status.textContent='Discount code copied.';}catch{status.textContent='Could not copy automatically. Select and copy the displayed code.';}});
    row.append(element('strong',o.code),copy);article.append(row);
  }
  article.append(element('p','Verified '+new Date(o.verifiedAt).toLocaleString()+' · Listing valid until '+new Date(o.validUntil).toLocaleString(),'meta'));
  if(o.endsAt)article.append(element('p','Merchant offer ends '+new Date(o.endsAt).toLocaleString(),'meta'));
  if(o.affiliate)article.append(element('p','THC may earn a commission from this link.','meta'));
  const actions=element('div','','actions'),merchant=link('Visit merchant',o.destination,'merchant'),source=link('Source and terms',o.evidenceUrl,'source');
  merchant.addEventListener('click',event=>{if(!stillActive()){event.preventDefault();status.textContent='This offer is no longer current.';}});
  actions.append(merchant,source);article.append(actions);return article;
}
if(typeof document!=='undefined'){
  const exclusive=document.getElementById('exclusive-list'),pub=document.getElementById('public-list'),search=document.getElementById('search'),status=document.getElementById('status');
  let snapshot=null,failed=false;
  const render=()=>{
    const now=new Date().toISOString(),all=visibleOffers(snapshot,now),filtered=visibleOffers(snapshot,now,search.value);
    const groups=[[exclusive,all.filter(o=>o.kind==='exclusive'),'No approved community codes are currently listed.'],[pub,filtered.filter(o=>o.kind==='public'),search.value?'No matching public offers.':'No verified public offers are currently listed.']];
    for(const [target,offers,empty] of groups){target.replaceChildren(...(offers.length?offers.map(o=>card(o,status,()=>visibleOffers(snapshot,new Date().toISOString()).includes(o))):[element('p',failed?'Offers are temporarily unavailable. Please check back.':empty,'empty')]));}
    status.textContent=failed?'Could not load the current offer list.':all.length+' current '+(all.length===1?'offer':'offers')+'.';
  };
  search.addEventListener('input',render);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)render();});
  async function refresh(){try{const response=await fetch('./offers.json',{cache:'no-store',credentials:'same-origin'});if(!response.ok)throw new Error('unavailable');const data=await response.json();if(data?.schemaVersion!==1||!Array.isArray(data.offers)||!(timestamp(data.generatedAt)<=Date.now()))throw new Error('invalid snapshot');snapshot=data;failed=false;}catch{snapshot=null;failed=true;}render();}
  refresh();setInterval(refresh,60000);
}
