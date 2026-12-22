export function adaptAtlas(manifest) {
 const contract=manifest.engine_contract;
 const [width,height]=contract.atlas_size;
 if(![width,height].every(n=>Number.isInteger(n)&&n>0))throw new TypeError('Invalid atlas dimensions');
 const frames=new Map();
 for(const f of manifest.frames){
  const [x,y,w,h]=f.cell_rect;
  const [ax,ay]=f.anchor_normalized;
  if(!Number.isInteger(f.index)||frames.has(f.index)||![x,y,w,h].every(Number.isInteger)||x<0||y<0||w<=0||h<=0||x+w>width||y+h>height||![ax,ay].every(n=>Number.isFinite(n)&&n>=0&&n<=1))throw new TypeError('Invalid atlas frame');
  frames.set(f.index,{rect:[x,y,w,h],pivot:[ax,ay]});
 }
 const clips=Object.create(null);
 for(const [id,c] of Object.entries(manifest.clips)){
  if(!Number.isFinite(c.fps)||c.fps<=0||!Array.isArray(c.frames)||!c.frames.length||typeof c.loop!=='boolean')throw new TypeError('Invalid clip');
  clips[id]={loop:c.loop,frames:c.frames.map(i=>{const f=frames.get(i);if(!f)throw new Error('Missing frame '+i);return {...structuredClone(f),durationMs:1000/c.fps};})};
 }
 return {width,height,clips};
}
export function drawAtlasFrame(ctx,image,frame,{x,y,height,facing=1}){
 const [sx,sy,sw,sh]=frame.rect;
 const [ax,ay]=frame.pivot;
 if(![x,y,height].every(Number.isFinite)||height<=0||![1,-1].includes(facing)||sx+sw>image.naturalWidth||sy+sh>image.naturalHeight)throw new TypeError('Invalid atlas draw');
 const width=height*sw/sh;
 ctx.save();try{ctx.translate(x,y);ctx.scale(facing,1);ctx.drawImage(image,sx,sy,sw,sh,-width*ax,-height*ay,width,height);}finally{ctx.restore();}
}
