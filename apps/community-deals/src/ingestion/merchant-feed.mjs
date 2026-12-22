import {createHash} from 'node:crypto';
import {candidateRevision,id} from '../domain/contracts.mjs';

const keys=['externalId','title','terms','kind','code','destination','startsAt','endsAt'];
export const MAX_FEED_ROWS=500;
// Normalizes an already authorized, locally supplied JSON export. No network I/O.
// Merchant and source identities come from the private registry, never from feed rows.
export function normalizeFeed(source, rows){
  if(!id(source?.id)||!id(source?.merchantId)||source.enabled!==true||source.redistributionAllowed!==true)throw new TypeError('source-not-authorized');
  if(!Array.isArray(rows)||rows.length>MAX_FEED_ROWS)throw new TypeError('invalid-feed-size');
  const seen=new Set();
  return rows.map(row=>{
    if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).length!==keys.length+Number(Object.hasOwn(row,'category'))||!keys.every(k=>Object.hasOwn(row,k))||!id(row.externalId))throw new TypeError('invalid-feed-row');
    if(seen.has(row.externalId))throw new TypeError('duplicate-external-id');
    seen.add(row.externalId);
    const stableId='feed:'+createHash('sha256').update(JSON.stringify([source.id,row.externalId])).digest('hex');
    const {externalId,...offer}=row;
    const candidate={schemaVersion:1,id:stableId,merchantId:source.merchantId,sourceId:source.id,...offer};
    candidateRevision(candidate);
    return candidate;
  });
}
