import type {Evidence} from './evidenceSchema';
export function fromSelectedSymptoms(codes:readonly string[]):Evidence[]{
 return [...new Set(codes)].filter(code=>code.trim().length>0).map(code=>({code,state:'present',source:'user'}));
}
