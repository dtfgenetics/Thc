export const ROOT_TIP_LESSON='THC-ENC-041';
export const VOLUME_03_VISUAL_IDS=Object.freeze(Array.from({length:20},(_,i)=>`THC-ENC-${String(i+41).padStart(3,'0')}`));

export function visualReleaseScope(value=process.env.ENCYCLOPEDIA_VISUAL_RELEASE_MODE){
  const mode=value??'full';
  if(mode==='full') return {mode,lessonIds:null};
  if(mode==='root-tip') return {mode,lessonIds:[ROOT_TIP_LESSON]};
  if(mode==='volume-03') return {mode,lessonIds:VOLUME_03_VISUAL_IDS};
  throw new Error('Unknown encyclopedia visual release scope; expected full, root-tip or volume-03.');
}

export function selectApprovedVisualScope(approved, scope){
  if(!scope.lessonIds) return approved;
  const allowed=new Set(scope.lessonIds);
  const selected=approved.filter(row=>allowed.has(row.id));
  assertVisualWriteScope(selected,scope);
  return selected;
}

export function assertVisualWriteScope(items,scope){
  if(!scope.lessonIds) return;
  const remaining=new Set(scope.lessonIds);
  if(items.length===remaining.size && items.every(row=>row.assetKind==='existing-canonical-raster'&&remaining.delete(row.id)) && !remaining.size) return;
  if(scope.mode==='root-tip') throw new Error('The root-tip writer accepts exactly one approved THC-ENC-041 raster.');
  throw new Error('Volume 03 requires exactly the 20 approved canonical rasters for THC-ENC-041 through THC-ENC-060.');
}
