export type EvidenceState='present'|'absent'|'unknown';
export type EvidenceSource='user'|'image-inference'|'measurement'|'laboratory';
export interface Evidence {code:string;state:EvidenceState;source:EvidenceSource;observedAt?:string}
export function confirmedSymptoms(records:readonly Evidence[]):string[]{
 const states=new Map<string,Set<EvidenceState>>();
 for(const r of records){if(r.source==='image-inference'||r.state==='unknown')continue;const set=states.get(r.code)??new Set<EvidenceState>();set.add(r.state);states.set(r.code,set);}
 return [...states].filter(([,s])=>s.has('present')&&!s.has('absent')).map(([code])=>code);
}
