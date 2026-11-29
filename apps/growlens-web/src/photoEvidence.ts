// Original browser implementation; PlantCV color-analysis workflow is a reference.
export function measurePhoto(data: Uint8ClampedArray) {
  if (!data.length || data.length % 4) throw new Error('Invalid RGBA pixels');
  let n=0, dark=0, bright=0, green=0, yellow=0, brown=0;
  for(let i=0;i<data.length;i+=4){
    if(data[i+3]<250) continue;
    const r=data[i]/255,g=data[i+1]/255,b=data[i+2]/255;
    const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
    n++;
    if(max<0.18) dark++;
    if(min>0.95) bright++;
    if(d<0.12||max<0.18) continue;
    const h=60*(max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4);
    if(h>=75&&h<=165) green++;
    else if(h>=40&&h<75) yellow++;
    else if(h>=10&&h<40&&max<0.65) brown++;
  }
  if(!n) throw new Error('No opaque pixels');
  const candidate=green+yellow+brown;
  return {candidateCoverage:candidate/n, candidateYellow:candidate?yellow/candidate:null, candidateBrown:candidate?brown/candidate:null, dark:dark/n,bright:bright/n,green:green/n,yellow:yellow/n,brown:brown/n,
    limited:dark/n>0.4||bright/n>0.4||n<100};
}
export async function inspectPhoto(file: File){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024) throw new Error('Choose JPEG, PNG or WebP up to 15 MB');
  const bitmap=await createImageBitmap(file);
  try{
    const scale=Math.min(1,512/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');
    if(!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return measurePhoto(ctx.getImageData(0,0,canvas.width,canvas.height).data);
  } finally {bitmap.close();}
}
