/** Conservative grouping of overlapping descriptions, not causal equivalence. */
const overlapping:Record<string,string> = {
 'older-leaves-yellow':'older-leaf-chlorosis',
 'lower-leaf-yellowing':'older-leaf-chlorosis',
 'leaf-edges-curl-up':'upward-curl',
 'canoeing':'upward-curl',
};
export function symptomGroup(code:string):string {
 return Object.prototype.hasOwnProperty.call(overlapping,code)?overlapping[code]:code;
}
