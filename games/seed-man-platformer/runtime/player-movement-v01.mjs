import {adaptAtlas,drawAtlasFrame} from './atlas-adapter-v01.mjs';
import {createAnimationController} from './animation-controller-v01.mjs';
export function createMovementRenderer(manifest,image) {
 const atlas=adaptAtlas(manifest);
 if(image.naturalWidth!==atlas.width||image.naturalHeight!==atlas.height)throw new Error('Atlas dimensions mismatch');
 const clock=createAnimationController(atlas.clips,'idle');
 let facing=1;
 return function render(ctx,player,{dtMs,cameraX=0,form='plant',fallback}){
  if(!player||form!=='plant'||['attack','ability','hurt','hit','dead','death'].includes(player.state)){
   fallback?.();return false;
  }
  const clip=player.finished||player.state==='finish'?'celebrate':!player.grounded?(player.vy<0?'jump_rise':'jump_fall'):Math.abs(player.vx)>14?'run':'idle';
  if(player.vx>1)facing=1;else if(player.vx< -1)facing=-1;
  clock.play(clip);
  const frame=clock.advance(dtMs).frame;
  drawAtlasFrame(ctx,image,frame,{x:player.x-cameraX+player.width/2,y:player.y+player.height,height:Math.max(86,Math.min(118,player.height*2.25)),facing});
  return true;
 };
}
