// Original ambient score, composed for Strain City; no sampled or external music.
export const score=Object.freeze([[48,55,60,64],[45,52,57,60],[41,48,53,57],[43,50,55,62]]);
export const midiFrequency=n=>440*Math.pow(2,(n-69)/12);
export function scoreStep(step){
 const i=((Math.floor(step)%32)+32)%32,chord=score[Math.floor(i/8)];
 return {bass:i%4===0?midiFrequency(chord[0]):null,melody:midiFrequency(chord[1+i%3]),duration:.34};
}
export function normalizeVolume(value,fallback=.5){const n=Number(value);return value==null||value===''||!Number.isFinite(n)?fallback:Math.max(0,Math.min(1,n));}
