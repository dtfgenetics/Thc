// Keep one record per verified lesson for the live audit, but only real
// mutations belong in the rollback list.
export async function publishVisualPage(x, content, records, { post, readVerified }) {
  const alreadyCurrent=content===x.raw;
  const record=page=>({
    id:x.item.id,pageId:page.id,link:page.link,mediaId:x.media.id,mediaSlug:x.mediaSlug,
    mediaSourceUrl:x.media.source_url,mediaSourceType:x.mediaSourceType,
    assetPath:x.item.assetPath,assetSha256:x.assetHash,
    writeState:alreadyCurrent?'unchanged':'written',storedContentVerified:false,
  });
  if(alreadyCurrent){
    const stored=await readVerified(x);
    if(stored.id!==x.page.id||stored.status!==x.page.status||stored.content?.raw!==content){
      throw new Error(`${x.item.id}: the page changed after preflight; refusing a stale no-op or write.`);
    }
    records.push({...record(stored),storedContentVerified:true});
    return;
  }

  const page=await post(x,content);
  const mutation=record(page);
  records.push(mutation);
  await readVerified(x);
  mutation.storedContentVerified=true;
}

export const mutatedVisualPages=records=>records.filter(row=>row.writeState==='written');
