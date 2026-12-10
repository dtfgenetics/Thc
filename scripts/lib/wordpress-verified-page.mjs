// Single-operation publishing protocol. No mutation retries; caller persists pre-write backup.
export function wordpressPageMatches(page,payload,expectedId){
  const normalized=value=>String(value).replace(/<[^>]+>/g,'').trim();
  return Number.isSafeInteger(expectedId)&&expectedId>0&&Number(page?.id)===expectedId&&
    page.slug===payload.slug&&page.status===payload.status&&Number(page.parent)===Number(payload.parent)&&
    page.comment_status===payload.comment_status&&
    ['title','content','excerpt'].every(field=>typeof page[field]?.raw==='string')&&
    page.content.raw===payload.content&&normalized(page.title.raw)===normalized(payload.title)&&
    normalized(page.excerpt.raw)===normalized(payload.excerpt);
}

export async function publishVerifiedPage({payload,existingId=null,write,read,record,wait=async()=>{}}){
  if(existingId!==null&&(!Number.isSafeInteger(existingId)||existingId<=0))throw new Error('Invalid existing WordPress page ID');
  await record('prepared',{pageId:existingId});
  // A rejected or ambiguous write must stop the batch; the prepared record remains.
  const result=await write();
  const id=Number(result?.id);
  if(!Number.isSafeInteger(id)||id<=0||(existingId!==null&&existingId!==id))
    throw new Error(`Unexpected WordPress write response ID for ${payload.slug}`);
  await record('acknowledged',{pageId:id});
  await wait();
  const saved=await read(id);
  if(!wordpressPageMatches(saved,payload,id))
    throw new Error(`WordPress read-back mismatch for ${payload.slug} (page ${id}); batch halted`);
  await record('verified',{pageId:id});
  return saved;
}

// Read-only recovery classifier. Never authorizes retry or rollback from ambiguous evidence.
export function assessRecovery({prepared,acknowledged=null,verified=null,candidates,snapshot=null,hashPayload}){
  const validId=id=>Number.isSafeInteger(id)&&id>0;
  const digest=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
  const positive=(x)=>Number.isSafeInteger(x)&&x>0;
  if(!prepared||prepared.schemaVersion!==1||prepared.stage!=='prepared'||!/^thc-enc-\d{3,}$/.test(prepared.slug)||!positive(prepared.parent)||!digest(prepared.desiredSha256)||!['create','update'].includes(prepared.operation)||(prepared.operation==='create'?prepared.pageId!==null:!validId(prepared.pageId)))throw Error('Invalid prepared operation');
  const consistent=(r,stage)=>r.schemaVersion===1&&r.stage===stage&&['slug','parent','operation','desiredSha256','sourceRevision'].every(k=>r[k]===prepared[k])&&validId(r.pageId)&&(prepared.pageId===null||r.pageId===prepared.pageId);
  if((acknowledged&&!consistent(acknowledged,'acknowledged'))||(verified&&(!acknowledged||!consistent(verified,'verified')||verified.pageId!==acknowledged.pageId)))throw Error('Inconsistent operation journal');
  if(!Array.isArray(candidates))throw Error('Page lookup did not return an array');
  const id=acknowledged?.pageId??prepared.pageId;
  const result=(status,pageId=null)=>({status,pageId,operation:prepared.operation,slug:prepared.slug,requiresReview:status!=='applied'});
  if(candidates.length!==1)return result(candidates.length===0?'not-observed':'ambiguous-identity',id);
  const p=candidates[0];
  if(!validId(p?.id)||(id!==null&&p.id!==id)||p.slug!==prepared.slug||Number(p.parent)!==prepared.parent)return result('identity-conflict',id);
  const raw=['title','content','excerpt'].every(k=>typeof p[k]?.raw==='string');
  if(!raw)return result('missing-raw-fields',p.id);
  const payload={slug:p.slug,title:p.title.raw,status:p.status,parent:Number(p.parent),content:p.content.raw,excerpt:p.excerpt.raw,comment_status:p.comment_status};
  if(hashPayload(payload)===prepared.desiredSha256)return result('applied',p.id);
  if(snapshot&&snapshot.id===p.id&&snapshot.slug===p.slug&&snapshot.status===p.status&&Number(snapshot.parent)===Number(p.parent)&&snapshot.comment_status===p.comment_status&&['title','content','excerpt'].every(k=>typeof snapshot[k]?.raw==='string'&&snapshot[k].raw===p[k].raw))return result('matches-pre-write',p.id);
  return result('diverged-or-normalized',p.id);
}
