import {id,timestamp} from '../domain/contracts.mjs';
import {isCategory} from '../public/categories.mjs';
import {stageSnapshot} from '../publication/stage.mjs';

// Trusted service boundary for member-only offers. The membership resolver
// must check real current membership and authenticated identity server-side.
// No member grants may be derived from browser-supplied claims.
export function createMemberOffersService({resolveMembership,openStore,clock=()=>new Date().toISOString()}={}){
  if(![resolveMembership,openStore,clock].every(v=>typeof v==='function'))throw new TypeError('trusted-member-context-required');
  return Object.freeze({
    async read({credential}={}){
      if(typeof credential!=='string'||credential.length<32||credential.length>4096)throw new Error('unauthenticated');
      const membership=await resolveMembership(credential);
      const now=clock(),t=timestamp(now);
      if(!Number.isFinite(t))throw new Error('invalid-clock');
      if(!membership||membership.active!==true||!id(membership.memberId)||!(timestamp(membership.validUntil)>t))throw new Error('membership-required');
      // Fixed service actor: a member never gets storage access or publisher commands.
      const store=openStore({actor:()=>({id:'member-delivery-service',roles:['publisher'],sourceIds:[]}),clock:()=>now});
      try{
        const staged=stageSnapshot(store.prepare().release.snapshot).snapshot;
        const offers=staged.offers.filter(o=>o.kind==='exclusive'&&isCategory(o.category)&&timestamp(o.validUntil)>t);
        return {schemaVersion:1,generatedAt:now,offers};
      }finally{store.close();}
    }
  });
}
