import type {Evidence} from '../evidence/evidenceSchema';
export function contradictoryCodes(records:readonly Evidence[]):string[]{
 const present=new Set(records.filter(r=>r.source!=='image-inference'&&r.state==='present').map(r=>r.code));
 return [...new Set(records.filter(r=>r.source!=='image-inference'&&r.state==='absent'&&present.has(r.code)).map(r=>r.code))];
}
