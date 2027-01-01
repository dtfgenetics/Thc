import {createHash} from 'node:crypto';
import {validateRepositorySnapshot} from './repository-snapshot.mjs';

export const PUBLIC_ASSETS=Object.freeze(['index.html','deals.css','deals.mjs','categories.mjs','offers.json']);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const expectedType={'index.html':/^text\/html(?:;|$)/i,'deals.css':/^text\/css(?:;|$)/i,'deals.mjs':/^(?:text|application)\/(?:javascript|ecmascript)(?:;|$)/i,'categories.mjs':/^(?:text|application)\/(?:javascript|ecmascript)(?:;|$)/i,'offers.json':/^application\/json(?:;|$)/i};
// Read-only acceptance check of the five approved assets. No redirects or private
// endpoint probes. Use the exact reviewed repository snapshot as expected input.
export async function verifyPublicRelease({route,expected,fetcher=fetch,nonce=Date.now().toString(),now=new Date().toISOString()}){
  const url=new URL(route);
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.pathname!=='/deals/'||url.search||url.hash)throw new Error('invalid-public-route');
  if(!(expected instanceof Map)||expected.size!==PUBLIC_ASSETS.length||!PUBLIC_ASSETS.every(n=>Buffer.isBuffer(expected.get(n))))throw new Error('invalid-expected-assets');
  const snapshot=validateRepositorySnapshot(JSON.parse(expected.get('offers.json').toString('utf8')));
  if(Date.parse(snapshot.generatedAt)>Date.parse(now)||!Number.isFinite(Date.parse(now)))throw new Error('invalid-release-time');
  const results=[];
  for(const mode of ['ordinary','cache-busted']){
    for(const name of PUBLIC_ASSETS){
      const target=new URL(name==='index.html'?'./':name,url);
      if(mode==='cache-busted')target.searchParams.set('release-check',nonce);
      const response=await fetcher(target,{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(15000)});
      if(response.status!==200)throw new Error('unexpected-status:'+mode+':'+name+':'+response.status);
      if(!expectedType[name].test(response.headers.get('content-type')??''))throw new Error('unexpected-content-type:'+name);
      // Limit reads to the expected asset size plus one byte. A fallback HTML
      // page or oversized response must not be accepted as an asset.
      const reader=response.body?.getReader();
      if(!reader)throw new Error('missing-body:'+name);
      const chunks=[];let size=0;
      try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>expected.get(name).length){await reader.cancel();throw new Error('asset-size-mismatch:'+name);}chunks.push(Buffer.from(value));}}
      finally{reader.releaseLock();}
      const bytes=Buffer.concat(chunks);
      if(!bytes.equals(expected.get(name)))throw new Error('asset-hash-mismatch:'+mode+':'+name);
      results.push({name,mode,sha256:digest(bytes),bytes:bytes.length});
    }
  }
  return {route:url.href,checkedAt:now,assetChecks:results,offers:snapshot.offers.length};
}
