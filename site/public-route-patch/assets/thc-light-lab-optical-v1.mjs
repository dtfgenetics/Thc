// Browser-only processed image diagnostics. Never a physical light measurement.
// Narrow JPEG EXIF reader: only exposure time, aperture and ISO; no GPS, strings or image decoding.
export function readExposureMetadata(buffer){
 if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<4||buffer.byteLength>32*1024*1024)return null;
 const d=new DataView(buffer);
 if(d.getUint16(0)!==0xffd8)return null;
 let p=2;
 try{
  while(p+4<=d.byteLength){
   if(d.getUint8(p++)!==255)return null;
   while(p<d.byteLength&&d.getUint8(p)===255)p++;
   if(p>=d.byteLength)return null;
   const marker=d.getUint8(p++);
   if(marker===0xda||marker===0xd9)return null;
   if(marker===0||marker===0xd8||marker===1||(marker>=0xd0&&marker<=0xd7)||p+2>d.byteLength)return null;
   const len=d.getUint16(p),end=p+len,start=p+2;
   if(len<2||end>d.byteLength)return null;
   if(marker===0xe1&&len>=16&&d.getUint32(start)===0x45786966&&d.getUint16(start+4)===0){
    const t=start+6,v=new DataView(buffer,t,end-t);
    const order=v.getUint16(0);
    if(order!==0x4949&&order!==0x4d4d)return null;
    const le=order===0x4949,u16=o=>v.getUint16(o,le),u32=o=>v.getUint32(o,le);
    if(u16(2)!==42)return null;
    const dir=o=>{
     if(o<8||o+2>v.byteLength)return null;
     const n=u16(o);if(n>256||o+2+12*n+4>v.byteLength)return null;
     const found=new Map();
     for(let i=0;i<n;i++){
      const q=o+2+i*12,id=u16(q);
      if(![0x8769,0x829a,0x829d,0x8827].includes(id))continue;
      if(found.has(id)||u32(q+4)!==1)return null;
      const type=u16(q+2);
      if(id===0x8769&&type===4)found.set(id,u32(q+8));
      else if(id===0x8827&&type===3)found.set(id,u16(q+8));
      else if((id===0x829a||id===0x829d)&&type===5){
       const off=u32(q+8);if(off<8||off+8>v.byteLength)return null;
       const den=u32(off+4);if(!den)return null;
       found.set(id,u32(off)/den);
      }else return null;
     }
     return found;
    };
    const first=u32(4),ifd=dir(first),pointer=ifd?.get(0x8769);
    if(!pointer||pointer===first)return null;
    const e=dir(pointer);if(!e)return null;
    const exposureSeconds=e.get(0x829a),fNumber=e.get(0x829d),iso=e.get(0x8827);
    if(![exposureSeconds,fNumber,iso].every(x=>Number.isFinite(x)&&x>0)||exposureSeconds>120||fNumber>128||iso>=65535)return null;
    return {schema:'thc-photo-exposure@1',exposureSeconds,fNumber,iso,status:'unverified-photo-metadata-not-light-measurement'};
   }
   p=end;
  }
 }catch{return null}
 return null;
}

export function analyzeOpticalFrame(rgba,width,height){
 if(!(rgba instanceof Uint8ClampedArray)||!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>65536||rgba.length!==width*height*4)return null;
 let sum=0,nearWhite=0,nearBlack=0,clipped=0,min=255,max=0;
 const n=width*height;
 for(let i=0;i<rgba.length;i+=4){
  if(rgba[i+3]!==255)return null;
  const r=rgba[i],g=rgba[i+1],b=rgba[i+2],y=.2126*r+.7152*g+.0722*b;
  sum+=y;min=Math.min(min,y);max=Math.max(max,y);
  if(y>=250)nearWhite++;if(y<=5)nearBlack++;if(Math.max(r,g,b)>=250)clipped++;
 }
 return {mean:sum/n,nearWhiteFraction:nearWhite/n,nearBlackFraction:nearBlack/n,channelNearLimitFraction:clipped/n,range:max-min,status:'processed-image-diagnostic-not-physical-measurement'};
}

export function summarizeOpticalWindow(frames){
 if(!Array.isArray(frames)||frames.length<5||frames.length>30)return null;
 let previous=-1;
 const values=[];
 for(const f of frames){
  if(!f||!Number.isFinite(f.timeMs)||f.timeMs<0||f.timeMs<=previous||(previous>=0&&f.timeMs-previous>1500)||!Number.isFinite(f.mean)||f.mean<0||f.mean>255||!['nearWhiteFraction','nearBlackFraction','channelNearLimitFraction'].every(k=>Number.isFinite(f[k])&&f[k]>=0&&f[k]<=1)||f.status!=='processed-image-diagnostic-not-physical-measurement')return null;
  previous=f.timeMs;values.push(f.mean);
 }
 const durationMs=previous-frames[0].timeMs;
 if(durationMs<1000||durationMs>30000)return null;
 const mean=values.reduce((a,b)=>a+b,0)/values.length,sd=Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/(values.length-1)),cv=mean>0?sd/mean:null;
 const reasons=[];
 if(mean<10)reasons.push('low-image-signal');
 if(frames.some(f=>f.channelNearLimitFraction>.01))reasons.push('channel-near-limit');
 if(frames.some(f=>f.nearBlackFraction>.1))reasons.push('dark-pixels');
 if(cv===null||cv>.03)reasons.push('unstable-image-brightness');
 return {mean,cv,durationMs,frameCount:frames.length,reasons,passesProvisionalQuality:reasons.length===0,status:'relative-diagnostic-only-not-calibrated'};
}
