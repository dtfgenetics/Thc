export const ROOT_TIP_LESSON='THC-ENC-041';

export function visualReleaseScope(value=process.env.ENCYCLOPEDIA_VISUAL_RELEASE_MODE){
  const mode=value??'full';
  if(mode==='full') return {mode,lessonId:null};
  if(mode==='root-tip') return {mode,lessonId:ROOT_TIP_LESSON};
  throw new Error('Unknown encyclopedia visual release scope; expected full or root-tip.');
}

export function selectApprovedVisualScope(approved, scope){
  if(!scope.lessonId) return approved;
  const selected=approved.filter(row=>row.id===scope.lessonId);
  if(selected.length!==1) throw new Error(`${scope.lessonId}: the canary must have exactly one authorized and approved raster.`);
  return selected;
}

export function assertVisualWriteScope(items,scope){
  if(scope.lessonId&&(items.length!==1||items[0].id!==scope.lessonId||items[0].assetKind!=='existing-canonical-raster')){
    throw new Error('The root-tip writer accepts exactly one approved THC-ENC-041 raster.');
  }
}
