// Board layout adapted from Bizangel/MonopolyClone boardHelpers.ts (MIT).
// Copyright (c) 2022 Luis De Ávila. See licenses/monopolyclone-MIT.txt.
// Weedopolis uses uniform tile centers on its canonical 40-space perimeter.
export function boardPoint(index, spacing=3.2) {
  if (!Number.isInteger(index)||index<0||index>=40) throw new RangeError('Invalid board index');
  const side=Math.floor(index/10), step=index%10, half=5*spacing;
  switch(side){
    case 0:return {x:half-step*spacing,z:half};
    case 1:return {x:-half,z:half-step*spacing};
    case 2:return {x:-half+step*spacing,z:-half};
    default:return {x:half,z:-half+step*spacing};
  }
}
export function routePoints(movement){
  if(!movement||!Array.isArray(movement.path)||!movement.path.length||movement.path.at(-1)!==movement.to)return [];
  try{return [movement.from,...movement.path].map(index=>boardPoint(index));}catch{return [];}
}
export function sampleRoute(points,t){
  if(points.length<2)return points[0]||null;
  const progress=Math.max(0,Math.min(1,t))*(points.length-1);
  const index=Math.min(points.length-2,Math.floor(progress)),f=progress-index;
  const a=points[index],b=points[index+1];
  return {x:a.x+(b.x-a.x)*f,z:a.z+(b.z-a.z)*f,yaw:Math.atan2(b.x-a.x,b.z-a.z)};
}
