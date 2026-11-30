/** Mean squared adjacent luminance difference, not a disease classifier. */
export function measureTexture(data:Uint8ClampedArray,width:number,height:number,mask?:Uint8Array){
 const n=width*height;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||n>262144||data.length!==n*4||(mask&&mask.length!==n))throw new Error('Invalid texture dimensions');
 if(mask&&mask.some(v=>v!==0&&v!==1))throw new Error('Expected binary mask');
 const valid=(i:number)=>data[i*4+3]>=250&&(!mask||mask[i]===1);
 const lum=(i:number)=>0.2126*data[i*4]+0.7152*data[i*4+1]+0.0722*data[i*4+2];
 let sum=0,pairs=0;
 const compare=(a:number,b:number)=>{if(valid(a)&&valid(b)){sum+=(lum(a)-lum(b))**2;pairs++;}};
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
 const i=y*width+x;
 if(x+1<width)compare(i,i+1);
 if(y+1<height)compare(i,i+width);
 }
 return {pairs,meanSquaredContrast:pairs?sum/pairs:null};
}
