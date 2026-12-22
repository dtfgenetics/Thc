/** Per-game input. The host consumes edges after each fixed simulation step. */
export type InputAction = string;
export interface AxisValue { readonly x: number; readonly y: number }
export interface MovementInput extends AxisValue { readonly source: 'joystick' | 'gamepad' | 'keyboard' | 'none' }
export interface VirtualJoystickConfig {
  readonly id: string; readonly action: string; readonly slot: 'primary' | 'secondary';
  readonly scale: number; readonly deadZone: number; readonly radiusPx: number;
  readonly label: string; readonly visible: boolean;
}
export interface GestureConfig {
  readonly enabled: boolean; readonly tapMaxDurationMs: number; readonly tapMaxDistancePx: number;
  readonly longPressMs: number; readonly swipeMinDistancePx: number; readonly swipeMaxDurationMs: number;
}
export interface GamepadBinding {
  readonly button?: number; readonly buttonThreshold?: number; readonly axis?: number;
  readonly axisDirection?: 'positive' | 'negative'; readonly axisThreshold?: number;
}
export interface GestureEvent {
  readonly type: 'tap' | 'longPress' | 'swipe'; readonly direction?: 'up' | 'down' | 'left' | 'right';
  readonly clientX: number; readonly clientY: number; readonly durationMs: number; readonly distancePx: number;
}
export interface InputEnvironment { readonly window?: Window; readonly document?: Document; readonly navigator?: Navigator; readonly now?: () => number }
export interface InputManagerOptions {
  readonly bindings?: Readonly<Record<InputAction, readonly string[]>>;
  readonly gamepadBindings?: Readonly<Record<InputAction, readonly GamepadBinding[]>>;
  readonly gamepadAxisBindings?: { readonly leftStick?: string; readonly rightStick?: string };
  readonly gamepadStickDeadZone?: number; readonly enabled?: boolean;
  readonly handedness?: 'left' | 'right'; readonly controlScale?: number;
  readonly preventDefaultOnOwned?: boolean; readonly gesturesConfig?: Partial<GestureConfig>;
  readonly joystickContainer?: HTMLElement; readonly onGesture?: (event: GestureEvent) => void;
  readonly environment?: InputEnvironment;
}
const keys = {moveLeft: ['ArrowLeft','KeyA'], moveRight: ['ArrowRight','KeyD'], moveUp: ['ArrowUp','KeyW'], moveDown: ['ArrowDown','KeyS'], actionA: ['Space','Enter'], actionB: ['Backspace'], pause: ['KeyP'], menu: ['Escape']};
const buttons = {actionA: [{button: 0}], actionB: [{button: 1}], pause: [{button: 9}], menu: [{button: 8}]};
const zero = (): AxisValue => ({x: 0, y: 0});
function bounded(n: number | undefined, fallback: number, min: number, max: number) {
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(min, Math.min(max,n)) : fallback;
}
function axis(x: number, y: number, deadZone: number): AxisValue {
  x = bounded(x,0,-1,1); y = bounded(y,0,-1,1);
  const length = Math.hypot(x,y);
  if (length <= deadZone) return zero();
  const scale = (Math.min(length,1)-deadZone)/(1-deadZone)/length;
  return {x:x*scale,y:y*scale};
}
function interactive(target: unknown): boolean {
  const el = target as {tagName?: string; isContentEditable?: boolean; closest?: (s:string)=>unknown} | null;
  return !!el && (['INPUT','TEXTAREA','SELECT','BUTTON','A'].includes(el.tagName ?? '') ||
    el.isContentEditable === true || !!el.closest?.('button,a,input,textarea,select,[contenteditable="true"]'));
}
type Cleanup = () => void;
function listen(target: EventTarget | null, type: string, fn: EventListener, cleanups: Cleanup[]) {
  if (!target) return;
  target.addEventListener(type,fn);
  cleanups.push(() => target.removeEventListener(type,fn));
}

export class VirtualJoystick {
  readonly element: HTMLDivElement;
  private readonly knob: HTMLDivElement;
  private readonly cleanups: Cleanup[] = [];
  private pointer: number | null = null;
  private value = zero();
  private enabled = false;
  private destroyed = false;
  private scale: number;
  private side: 'left'|'right';
  constructor(container: HTMLElement, readonly config: VirtualJoystickConfig, side: 'left'|'right', private readonly focus: () => void) {
    this.side = side; this.scale = config.scale;
    const doc = container.ownerDocument;
    this.element = doc.createElement('div');
    this.knob = doc.createElement('div');
    this.element.appendChild(this.knob);
    this.element.setAttribute('data-thc-joystick',config.id);
    // Pointer-only control; keyboard equivalents are root-level movement bindings.
    this.element.setAttribute('aria-hidden','true');
    this.element.setAttribute('title',config.label);
    container.appendChild(this.element);
    this.layout();
    listen(this.element,'pointerdown',event => {
      const e = event as PointerEvent;
      if (!this.enabled || this.pointer !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      this.focus(); this.pointer=e.pointerId;
      try { this.element.setPointerCapture(e.pointerId); } catch { /* leave cancels if capture unavailable */ }
      this.move(e); e.preventDefault(); e.stopPropagation();
    },this.cleanups);
    listen(this.element,'pointermove',event => { const e=event as PointerEvent; if(e.pointerId===this.pointer){this.move(e);e.preventDefault();} },this.cleanups);
    for (const kind of ['pointerup','pointercancel','lostpointercapture','pointerleave']) {
      listen(this.element,kind,event => {
        const e=event as PointerEvent;
        if(e.pointerId!==this.pointer) return;
        if(kind==='pointerleave' && this.element.hasPointerCapture?.(e.pointerId)) return;
        this.reset();
      },this.cleanups);
    }
  }
  private layout() {
    const size=this.config.radiusPx*2*this.scale, knob=size/2;
    Object.assign(this.element.style,{position:'absolute',bottom:'1.25rem',zIndex:'10',width:size+'px',height:size+'px',borderRadius:'50%',background:'rgba(12,36,23,.55)',border:'2px solid #8cffaf66',touchAction:'none',left:this.side==='left'?'1.25rem':'auto',right:this.side==='right'?'1.25rem':'auto',display:this.config.visible&&this.enabled?'block':'none'});
    Object.assign(this.knob.style,{position:'absolute',left:'50%',top:'50%',width:knob+'px',height:knob+'px',marginLeft:-knob/2+'px',marginTop:-knob/2+'px',borderRadius:'50%',background:'#6ee89a'});
  }
  private move(e:PointerEvent) {
    const r=this.element.getBoundingClientRect(), radius=Math.min(r.width,r.height)/2;
    if(!Number.isFinite(radius)||radius<=0) {this.reset();return;}
    const x=(e.clientX-r.left-r.width/2)/radius, y=(e.clientY-r.top-r.height/2)/radius;
    const length=Math.max(1,Math.hypot(x,y));
    if(!Number.isFinite(length)){this.reset();return;}
    this.value=axis(x/length,y/length,this.config.deadZone);
    this.knob.style.transform='translate('+x/length*radius+'px,'+y/length*radius+'px)';
  }
  getValue():AxisValue {return this.enabled?{...this.value}:zero();}
  get isActive(){return this.enabled&&this.pointer!==null;}
  reset(){const id=this.pointer;this.pointer=null;this.value=zero();this.knob.style.transform='translate(0px,0px)';if(id!==null)try{this.element.releasePointerCapture(id);}catch{/* optional */}}
  setEnabled(enabled:boolean){if(this.destroyed)return;this.enabled=enabled;if(!enabled)this.reset();this.layout();}
  setSide(side:'left'|'right'){this.side=side;this.layout();}
  setScale(scale:number){this.scale=scale;this.reset();this.layout();}
  destroy(){if(this.destroyed)return;this.setEnabled(false);this.destroyed=true;for(const remove of this.cleanups.splice(0))remove();this.element.remove();}
}
interface PointerState {x:number;y:number;startX:number;startY:number;time:number;maxDistance:number;timer:ReturnType<typeof setTimeout>;long:boolean}
export class InputManager {
  private readonly win: Window | null; private readonly doc: Document | null; private readonly nav: Navigator | null;
  private readonly now: ()=>number;
  private readonly cleanups: Cleanup[]=[];
  private readonly bindings=new Map<string,Set<string>>();
  private readonly held=new Map<string,Set<string>>();
  private readonly pressed=new Set<string>();private readonly released=new Set<string>();
  private readonly pointers=new Map<number,PointerState>();
  private readonly joysticks=new Map<string,{stick:VirtualJoystick;factor:number}>();
  private readonly axes=new Map<number,{left:AxisValue;right:AxisValue}>();
  private readonly gamepadBindings: Readonly<Record<string,readonly GamepadBinding[]>>;
  private readonly gestures:GestureConfig;
  private enabled:boolean; private attached=false;private destroyed=false;
  private handedness:'left'|'right';private scale:number;
  private readonly deadZone:number;
  private addedTabIndex=false;
  constructor(private readonly root:HTMLElement,private readonly options:InputManagerOptions={}) {
    this.doc=options.environment?.document??root.ownerDocument??null;
    this.win=options.environment?.window??this.doc?.defaultView??null;
    this.nav=options.environment?.navigator??this.win?.navigator??null;
    this.now=options.environment?.now??(()=>performance.now());
    this.enabled=options.enabled!==false;this.handedness=options.handedness??'right';
    this.scale=bounded(options.controlScale,1,.5,2);this.deadZone=bounded(options.gamepadStickDeadZone,.15,0,.95);
    this.gamepadBindings=options.gamepadBindings??buttons;
    const g=options.gesturesConfig;
    this.gestures={enabled:g?.enabled!==false,tapMaxDurationMs:bounded(g?.tapMaxDurationMs,220,1,5000),tapMaxDistancePx:bounded(g?.tapMaxDistancePx,12,1,500),longPressMs:bounded(g?.longPressMs,500,1,10000),swipeMinDistancePx:bounded(g?.swipeMinDistancePx,30,1,10000),swipeMaxDurationMs:bounded(g?.swipeMaxDurationMs,800,1,10000)};
    for(const [action,codes] of Object.entries(options.bindings??keys))this.bind(action,codes);
  }
  private focused():boolean {
    // Shadow-root activeElement is the actual focused descendant, not the external host.
    if (this.doc?.hasFocus && !this.doc.hasFocus()) return false;
    const scope=this.root.getRootNode?.() as Document|ShadowRoot|undefined;
    let focused=scope?.activeElement??this.doc?.activeElement??null;
    while(focused?.shadowRoot?.activeElement)focused=focused.shadowRoot.activeElement;
    return !!focused&&(focused===this.root||this.root.contains(focused));
  }
  private active(){return this.attached&&!this.destroyed&&this.enabled&&!this.doc?.hidden;}
  private owns(){return this.active()&&this.focused();}
  private focus(){this.root.focus({preventScroll:true});}
  attach(){
    if(this.destroyed)throw new Error('Cannot attach a destroyed input manager.');
    if(this.attached)return;
    this.attached=true;
    if(this.root.getAttribute('tabindex')===null){this.root.setAttribute('tabindex','-1');this.addedTabIndex=true;}
    listen(this.win,'keydown',ev=>{
      const e=ev as KeyboardEvent;
      if(!this.owns()||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||interactive(e.target)||e.composedPath?.().some(interactive))return;
      let owned=false;
      for(const [action,codes] of this.bindings)if(codes.has(e.code)){this.add(action,'key:'+e.code);owned=true;}
      if(owned&&this.options.preventDefaultOnOwned!==false)e.preventDefault();
    },this.cleanups);
    listen(this.win,'keyup',ev=>this.removePhysical('key:'+(ev as KeyboardEvent).code),this.cleanups);
    listen(this.win,'blur',()=>this.reset(),this.cleanups);
    listen(this.win,'pagehide',()=>this.reset(),this.cleanups);
    listen(this.doc,'visibilitychange',()=>{if(this.doc?.hidden)this.reset();},this.cleanups);
    listen(this.root,'focusout',ev=>{const next=(ev as FocusEvent).relatedTarget as Node|null;if(!next||!this.root.contains(next))this.reset();},this.cleanups);
    listen(this.root,'pointerdown',ev=>this.down(ev as PointerEvent),this.cleanups);
    listen(this.root,'pointermove',ev=>this.move(ev as PointerEvent),this.cleanups);
    for(const kind of ['pointerup','pointercancel','lostpointercapture','pointerleave'])listen(this.root,kind,ev=>{
      const e=ev as PointerEvent;if(kind==='pointerleave'&&this.root.hasPointerCapture?.(e.pointerId))return;
      this.finish(e,kind!=='pointerup');
    },this.cleanups);
    this.syncJoysticks();
  }
  detach(){if(!this.attached)return;this.attached=false;for(const remove of this.cleanups.splice(0))remove();this.reset();this.syncJoysticks();if(this.addedTabIndex&&this.root.getAttribute('tabindex')==='-1')this.root.removeAttribute('tabindex');this.addedTabIndex=false;}
  destroy(){if(this.destroyed)return;this.detach();this.destroyed=true;for(const {stick} of this.joysticks.values())stick.destroy();this.joysticks.clear();this.reset();}
  setEnabled(value:boolean){if(this.destroyed)return;this.enabled=value;if(!value)this.reset();this.syncJoysticks();}
  isEnabled(){return this.enabled&&!this.destroyed;}
  private syncJoysticks(){for(const {stick} of this.joysticks.values())stick.setEnabled(this.active());}
  private add(action:string,source:string){let set=this.held.get(action);if(!set){set=new Set();this.held.set(action,set);}if(!set.size)this.pressed.add(action);set.add(source);}
  private remove(action:string,source:string){const set=this.held.get(action);if(set?.delete(source)&&!set.size){this.held.delete(action);this.released.add(action);}}
  private removePhysical(source:string){for(const action of this.held.keys())this.remove(action,source);}
  isDown(action:string){return this.active()&&((this.held.get(action)?.size??0)>0||[...this.joysticks.values()].some(({stick})=>stick.config.action===action&&Math.hypot(stick.getValue().x,stick.getValue().y)>0));}
  wasPressed(action:string){return this.active()&&this.pressed.has(action);}
  wasReleased(action:string){return this.active()&&this.released.has(action);}
  /** The engine calls after each completed simulation step, NOT after render. */
  endFrame(){this.pressed.clear();this.released.clear();}
  reset(){for(const [id,p] of this.pointers){clearTimeout(p.timer);this.pointers.delete(id);try{this.root.releasePointerCapture(id);}catch{/* optional */}}this.held.clear();this.endFrame();this.axes.clear();for(const {stick} of this.joysticks.values())stick.reset();}
  bind(action:string,codes:readonly string[]){const set=this.bindings.get(action)??new Set<string>();for(const code of codes)set.add(code);this.bindings.set(action,set);}
  unbind(action:string){for(const code of this.bindings.get(action)??[])this.remove(action,'key:'+code);this.bindings.delete(action);}
  rebind(action:string,codes:readonly string[]){this.unbind(action);this.bind(action,codes);}
  private joystickAxis(action:string){for(const {stick} of this.joysticks.values())if(stick.config.action===action){const v=stick.getValue();if(v.x||v.y)return v;}return zero();}
  private gamepadAxis(action:string){for(const value of this.axes.values()){const v=action===(this.options.gamepadAxisBindings?.leftStick??'move')?value.left:action===(this.options.gamepadAxisBindings?.rightStick??'look')?value.right:zero();if(v.x||v.y)return v;}return zero();}
  getAxis(action:string){if(!this.active())return zero();const j=this.joystickAxis(action);return j.x||j.y?j:this.gamepadAxis(action);}
  getMovement():MovementInput {
    if(!this.active())return {...zero(),source:'none'};
    const j=this.joystickAxis('move');if(j.x||j.y)return {...j,source:'joystick'};
    const g=this.gamepadAxis(this.options.gamepadAxisBindings?.leftStick??'move');if(g.x||g.y)return {...g,source:'gamepad'};
    const x=Number(this.isDown('moveRight'))-Number(this.isDown('moveLeft')),y=Number(this.isDown('moveDown'))-Number(this.isDown('moveUp'));
    return x||y?{x:x/Math.hypot(x,y),y:y/Math.hypot(x,y),source:'keyboard'}:{...zero(),source:'none'};
  }
  pollGamepads(){
    const present=new Map<string,Set<string>>();this.axes.clear();
    if(this.owns()&&this.nav?.getGamepads)try{
      for(const pad of this.nav.getGamepads()){
        if(!pad?.connected)continue;
        this.axes.set(pad.index,{left:axis(pad.axes[0]??0,pad.axes[1]??0,this.deadZone),right:axis(pad.axes[2]??0,pad.axes[3]??0,this.deadZone)});
        for(const [action,list] of Object.entries(this.gamepadBindings))list.forEach((b,i)=>{
          const button=b.button===undefined?undefined:pad.buttons[b.button];const value=b.axis===undefined?0:pad.axes[b.axis]??0;
          const on=button?button.pressed||button.value>=bounded(b.buttonThreshold,.5,0.01,1):b.axis!==undefined&&!!b.axisDirection&&(b.axisDirection==='negative'?-value:value)>=bounded(b.axisThreshold,.5,.01,1);
          if(on){const source='gp:'+pad.index+':'+i;let set=present.get(action);if(!set){set=new Set();present.set(action,set);}set.add(source);}
        });
      }
    }catch{this.axes.clear();present.clear();}
    // Add before removing, avoiding artificial release if one controller replaces another.
    for(const [action,set] of present)for(const source of set)this.add(action,source);
    for(const [action,set] of this.held)for(const source of [...set])if(source.startsWith('gp:')&&!present.get(action)?.has(source))this.remove(action,source);
  }
  private down(e:PointerEvent){
    if(!this.active()||interactive(e.target)||e.composedPath?.().some(interactive)||(e.pointerType==='mouse'&&e.button!==0)||this.pointers.has(e.pointerId))return;
    if([...this.joysticks.values()].some(({stick})=>e.target===stick.element||stick.element.contains(e.target as Node)))return;
    this.focus();if(!this.gestures.enabled)return;
    const p:PointerState={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,time:this.now(),maxDistance:0,long:false,timer:setTimeout(()=>{
      if(!this.active()||this.pointers.get(e.pointerId)!==p||p.maxDistance>this.gestures.tapMaxDistancePx)return;
      p.long=true;this.emitGesture('longPress',p);
    },this.gestures.longPressMs)};
    this.pointers.set(e.pointerId,p);
    try{this.root.setPointerCapture(e.pointerId);}catch{/* leave cancels */}
    if(this.options.preventDefaultOnOwned!==false)e.preventDefault();
  }
  private move(e:PointerEvent){const p=this.pointers.get(e.pointerId);if(!p)return;p.x=e.clientX;p.y=e.clientY;p.maxDistance=Math.max(p.maxDistance,Math.hypot(p.x-p.startX,p.y-p.startY));}
  private finish(e:PointerEvent,cancel:boolean){const p=this.pointers.get(e.pointerId);if(!p)return;this.move(e);this.pointers.delete(e.pointerId);clearTimeout(p.timer);try{this.root.releasePointerCapture(e.pointerId);}catch{/* optional */}if(cancel||p.long||!this.active())return;
    const duration=this.now()-p.time,dx=p.x-p.startX,dy=p.y-p.startY,d=Math.hypot(dx,dy);
    if(duration<=this.gestures.tapMaxDurationMs&&p.maxDistance<=this.gestures.tapMaxDistancePx)this.emitGesture('tap',p);
    else if(duration<=this.gestures.swipeMaxDurationMs&&d>=this.gestures.swipeMinDistancePx)this.emitGesture('swipe',p,Math.abs(dx)>Math.abs(dy)?dx>0?'right':'left':dy>0?'down':'up');
  }
  private emitGesture(type:GestureEvent['type'],p:PointerState,direction?:GestureEvent['direction']){this.pressed.add(direction?'swipe'+direction[0].toUpperCase()+direction.slice(1):type);this.options.onGesture?.({type,direction,clientX:p.x,clientY:p.y,durationMs:Math.max(0,this.now()-p.time),distancePx:Math.hypot(p.x-p.startX,p.y-p.startY)});}
  private side(slot:'primary'|'secondary'):'left'|'right'{return slot==='secondary'?this.handedness:this.handedness==='left'?'right':'left';}
  createJoystick(config:Partial<VirtualJoystickConfig>&{id:string}):VirtualJoystick|null{
    if(this.destroyed)return null;const existing=this.joysticks.get(config.id);if(existing)return existing.stick;
    const factor=bounded(config.scale,1,.5,2);
    const merged:VirtualJoystickConfig={id:config.id,action:config.action??config.id,slot:config.slot??'primary',scale:bounded(factor*this.scale,1,.5,2),deadZone:bounded(config.deadZone,.15,0,.95),radiusPx:bounded(config.radiusPx,60,16,160),label:config.label??config.id+' joystick',visible:config.visible!==false};
    const stick=new VirtualJoystick(this.options.joystickContainer??this.root,merged,this.side(merged.slot),()=>this.focus());
    this.joysticks.set(config.id,{stick,factor});stick.setEnabled(this.active());return stick;
  }
  removeJoystick(id:string){this.joysticks.get(id)?.stick.destroy();this.joysticks.delete(id);}
  setHandedness(value:'left'|'right'){this.handedness=value;for(const {stick} of this.joysticks.values())stick.setSide(this.side(stick.config.slot));}
  setControlScale(value:number){this.scale=bounded(value,this.scale,.5,2);for(const {stick,factor} of this.joysticks.values())stick.setScale(bounded(this.scale*factor,1,.5,2));}
}
