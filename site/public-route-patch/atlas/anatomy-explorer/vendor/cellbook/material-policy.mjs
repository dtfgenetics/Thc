// Adapted from Cellbook CellScene.tsx CellMaterial, MIT (see vendor/cellbook/LICENSE).
export function organelleMaterial({id,activeOrganelle,viewMode,color,opacity=1,roughness=.66,metalness=.03}){
 const active=id===activeOrganelle;
 const dimmed=viewMode==="focus"&&!active;
 return {color,roughness,metalness,transparent:opacity<1||dimmed,opacity:dimmed?Math.min(opacity,.18):opacity,emissive:active?color:"#000000",emissiveIntensity:active?.34:0};
}
