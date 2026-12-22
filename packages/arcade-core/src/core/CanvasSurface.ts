/** Responsive full-layer canvas. CSS pixels are drawing coordinates. */
export function bufferSize(w:number,h:number,dpr:number) {
  if (![w,h].every(x=>Number.isFinite(x)&&x>0)) return null;
  const ratio=Number.isFinite(dpr)&&dpr>0?dpr:1;
  const scale=Math.min(ratio,2,4096/w,4096/h,2048/Math.sqrt(w)/Math.sqrt(h));
  return {width:Math.max(1,Math.floor(w*scale)),height:Math.max(1,Math.floor(h*scale))};
}

export class CanvasSurface {
  private observer?: ResizeObserver;
  private dirty=true;
  private ratio=0;
  private size: {width:number;height:number}|null=null;
  private readonly invalidate=()=>{this.dirty=true;};
  private closed=false;
  private readonly ctx: CanvasRenderingContext2D;
  constructor(private readonly canvas:HTMLCanvasElement) {
    const ctx=canvas.getContext('2d');
    if(!ctx) throw new Error('Canvas unavailable');
    this.ctx=ctx;
    if(typeof ResizeObserver!=='undefined'){
      this.observer=new ResizeObserver(this.invalidate);
      this.observer.observe(canvas);
    }
    window.addEventListener('resize',this.invalidate);
    canvas.addEventListener('contextrestored',this.invalidate);
  }
  begin(){
    if(this.closed)return null;
    const ratio=window.devicePixelRatio||1;
    if(this.dirty||ratio!==this.ratio||!this.observer){
      const {width,height}=this.canvas.getBoundingClientRect();
      const pixels=bufferSize(width,height,ratio);
      this.ratio=ratio;
      this.dirty=false;
      this.size=pixels?{width,height}:null;
      if(!pixels)return null;
      if(this.canvas.width!==pixels.width||this.canvas.height!==pixels.height){
        this.canvas.width=1;
        this.canvas.height=pixels.height;
        this.canvas.width=pixels.width;
      }
      this.ctx.setTransform(pixels.width/width,0,0,pixels.height/height,0,0);
    }
    return this.size;
  }
  dispose(){
    if(this.closed)return;
    this.closed=true;
    this.observer?.disconnect();
    window.removeEventListener('resize',this.invalidate);
    this.canvas.removeEventListener('contextrestored',this.invalidate);
    this.canvas.width=this.canvas.height=1;
    this.size=null;
  }
}
