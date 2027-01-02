// Time-based camera follow; match the original 0.12 blend at 60 Hz.
export function frameDelta(previous,now){
  if(previous===null||!Number.isFinite(previous)||!Number.isFinite(now))return 1/60;
  return Math.min(0.1,Math.max(0,(now-previous)/1000));
}
export function cameraBlend(seconds,reducedMotion=false){
  if(reducedMotion)return 1;
  if(!Number.isFinite(seconds)||seconds<=0)return 0;
  return -Math.expm1(Math.log(0.88)*60*seconds);
}
