/** sRGB (D65) camera-space conversion, not calibrated surface reflectance. */
export function rgbToLab(r:number,g:number,b:number){
 if([r,g,b].some(v=>!Number.isFinite(v)||v<0||v>255))throw new Error('Invalid RGB');
 const linear=(v:number)=>{v/=255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;};
 const [R,G,B]=[r,g,b].map(linear);
 const f=(v:number)=>v>216/24389?Math.cbrt(v):(24389/27*v+16)/116;
 const x=f((0.4124564*R+0.3575761*G+0.1804375*B)/0.95047);
 const y=f(0.2126729*R+0.7151522*G+0.072175*B);
 const z=f((0.0193339*R+0.119192*G+0.9503041*B)/1.08883);
 return {l:116*y-16,a:500*(x-y),b:200*(y-z)};
}
export function rgbToHsv(r:number,g:number,b:number){
 if([r,g,b].some(v=>!Number.isFinite(v)||v<0||v>255))throw new Error('Invalid RGB');
 const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
 const h=!d?null:((60*(max===r?(g-b)/d:max===g?(b-r)/d+2:(r-g)/d+4)+360)%360);
 return {h,s:max?d/max:0,v:max/255};
}
/** Shannon entropy of 256-bin luminance distribution, in bits; not spatial texture. */
export function luminanceEntropy(data:Uint8ClampedArray,width:number,height:number,mask?:Uint8Array){
 const n=width*height;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||n>262144||data.length!==4*n||(mask&&(mask.length!==n||mask.some(v=>v>1))))throw new Error('Invalid image or mask');
 const bins=new Uint32Array(256);let samples=0;
 for(let i=0;i<n;i++){const j=4*i;if(data[j+3]<250||(mask&&!mask[i]))continue;
 bins[Math.round(.2126*data[j]+.7152*data[j+1]+.0722*data[j+2])]++;samples++;}
 let entropy=0;
 if(samples)for(const c of bins)if(c){const p=c/samples;entropy-=p*Math.log2(p);}
 return {samples,entropy:samples?entropy:null};
}
