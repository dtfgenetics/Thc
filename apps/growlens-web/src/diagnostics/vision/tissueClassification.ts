import type {ObservationTissue} from '../../types';
export interface TissueCandidate {tissue:ObservationTissue;source:'user'|'image-inference';}
const allowed=new Set<ObservationTissue>(['leaf','stem','flower','root','whole-plant']);
/** No trained classifier is available: image candidates cannot confirm tissue identity. */
export function resolveTissue(candidates:readonly TissueCandidate[]){
 for(const c of candidates)if(!allowed.has(c.tissue)||!['user','image-inference'].includes(c.source))throw new Error('Invalid tissue candidate');
 const user=[...new Set(candidates.filter(c=>c.source==='user').map(c=>c.tissue))];
 const inferred=[...new Set(candidates.filter(c=>c.source==='image-inference').map(c=>c.tissue))];
 return {tissue:user.length===1?user[0]:null,status:user.length>1?'conflicting' as const:user.length===1?'user-reported' as const:'unknown' as const,inferred};
}
