// Shared transfer contract. A copied reading is a snapshot, never a live stream.
const SOURCES=new Set(['bluetooth','camera','ambient-lux','manual-lux']);
export function normalizeLightReading(input,now){
 if(!input||!SOURCES.has(input.source)||input.basis!=='ppfd'||
    !Number.isFinite(input.value)||input.value<0||input.value>3000||
    !Number.isFinite(now)||now<0||!Number.isFinite(input.receivedAt)||input.receivedAt<0||input.receivedAt>now||
    !Number.isFinite(input.expiresAt)||input.expiresAt<=now||input.expiresAt-input.receivedAt>5000||
    !['id','label'].every(k=>typeof input[k]==='string'&&input[k].trim()&&input[k].length<=160)||
    typeof input.capturedAt!=='string'||!Number.isFinite(Date.parse(input.capturedAt)))return null;
 return Object.freeze({id:input.id,source:input.source,basis:input.basis,value:input.value,
  label:input.label,capturedAt:input.capturedAt,receivedAt:input.receivedAt,expiresAt:input.expiresAt,
  verification:input.source==='bluetooth'?'instrument-reported-unverified':(input.source==='ambient-lux'||input.source==='manual-lux')&&input.model==='spectrum'?'spectrum-estimate-unverified':'experimental-reference-estimate'});
}
export const loggerBasis=reading=>reading.basis;
export function snapshotLogFields(reading){
 return {at:reading.capturedAt,source:reading.source,readingId:reading.id,
  sourceLabel:reading.label,verification:reading.verification,basis:loggerBasis(reading)};
}
