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
