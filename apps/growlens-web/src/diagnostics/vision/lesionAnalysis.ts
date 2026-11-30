/** Four-connected regions of a binary mask; bounds are inclusive. */
export function connectedRegions(mask:Uint8Array,width:number,height:number){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height!==mask.length||mask.length>262144) throw new Error('Invalid mask dimensions');
 const seen=new Uint8Array(mask.length),queue=new Int32Array(mask.length);
 const regions:{area:number;left:number;right:number;top:number;bottom:number;perimeter:number;centroidX:number;centroidY:number}[]=[];
 for(let start=0;start<mask.length;start++){
  if(!mask[start]||seen[start]) continue;
  let head=0,tail=1,left=width,right=0,top=height,bottom=0,perimeter=0,sumX=0,sumY=0;
  queue[0]=start;seen[start]=1;
  const visit=(i:number)=>{if(mask[i]&&!seen[i]){seen[i]=1;queue[tail++]=i;}};
  while(head<tail){
   const i=queue[head++],x=i%width,y=Math.floor(i/width);
   sumX+=x;sumY+=y;
   perimeter+=Number(x===0||!mask[i-1])+Number(x+1===width||!mask[i+1])+Number(y===0||!mask[i-width])+Number(y+1===height||!mask[i+width]);
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
   if(x>0)visit(i-1);if(x+1<width)visit(i+1);if(y>0)visit(i-width);if(y+1<height)visit(i+width);
  }
  regions.push({area:tail,left,right,top,bottom,perimeter,centroidX:sumX/tail,centroidY:sumY/tail});
 }
 return regions.sort((a,b)=>b.area-a.area);
}

