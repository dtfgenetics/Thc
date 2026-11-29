// Mean squared discrete Laplacian of luminance, excluding transparent neighborhoods.
// A relative sharpness metric, not a calibrated blur classifier.
export function measureSharpness(data: Uint8ClampedArray,width:number,height:number): number|null {
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||data.length!==width*height*4) throw new Error('Invalid image dimensions');
  const luminance=(i:number)=>0.2126*data[i]+0.7152*data[i+1]+0.0722*data[i+2];
  let sum=0,count=0;
  for(let y=1;y<height-1;y++) for(let x=1;x<width-1;x++){
    const i=(y*width+x)*4, stride=width*4;
    const neighbors=[i-4,i+4,i-stride,i+stride];
    if(data[i+3]<250||neighbors.some(j=>data[j+3]<250)) continue;
    const lap=neighbors.reduce((v,j)=>v+luminance(j),0)-4*luminance(i);
    sum+=lap*lap;count++;
  }
  return count?sum/count:null;
}

