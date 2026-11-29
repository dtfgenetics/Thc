import {diagnosticEvidenceCatalog} from '../knowledge/diagnosticRules';
import type {Evidence} from '../evidence/evidenceSchema';
export function missingEvidence(cause:string,records:readonly Evidence[]){
 const rule=diagnosticEvidenceCatalog().find(r=>r.cause===cause);
 const known=new Set(records.filter(r=>r.source!=='image-inference'&&r.state!=='unknown').map(r=>r.code));
 return rule?[...new Set([...rule.direct,...rule.supports,...rule.conflicts])].filter(code=>!known.has(code)):[];
}
