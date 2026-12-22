import test from 'node:test';
import assert from 'node:assert/strict';
import {InputManager} from '../dist/core/InputManager.js';

function fixture(options={}, shared) {
  const win=shared?.win??new EventTarget(), doc=shared?.doc??Object.assign(new EventTarget(),{hidden:false,activeElement:null});
  const nav=shared?.nav??{getGamepads:()=>[]};
  const scope={activeElement:null};
  function el(tag='DIV'){
    const n=Object.assign(new EventTarget(),{tagName:tag,ownerDocument:doc,style:{},children:[],attrs:new Map(),
      setAttribute(k,v){this.attrs.set(k,v)},getAttribute(k){return this.attrs.get(k)??null},removeAttribute(k){this.attrs.delete(k)},
      appendChild(c){this.children.push(c);c.parent=this;return c},remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this)},
      contains(c){return c===this||this.children.some(x=>x.contains(c))},getRootNode(){return scope},focus(){scope.activeElement=this;doc.activeElement=this},
      getBoundingClientRect(){return {left:0,top:0,width:100,height:100}},setPointerCapture(){},releasePointerCapture(){}
    });return n;
  }
  doc.createElement=el;
  const root=el();root.focus();
  let now=0;
  const input=new InputManager(root,{environment:{window:win,document:doc,navigator:nav,now:()=>now},...options});
  input.attach();
  return {input,root,win,doc,nav,scope,el,advance(ms){now+=ms}};
}
function fire(target,type,props={}){const event=new Event(type,{cancelable:true});for(const [k,v] of Object.entries(props))Object.defineProperty(event,k,{value:v});target.dispatchEvent(event);return event;}
const key=(win,type,code,props)=>fire(win,type,{code,...props});
const pointer=(root,type,props={})=>fire(root,type,{pointerId:1,pointerType:'touch',clientX:50,clientY:50,button:0,...props});
test('held sources survive releasing one of two keys; edges clear only at explicit boundary',()=>{
  const {input,win}=fixture();key(win,'keydown','KeyW');key(win,'keydown','ArrowUp');assert.equal(input.wasPressed('moveUp'),true);
  input.endFrame();key(win,'keyup','KeyW');assert.equal(input.isDown('moveUp'),true);assert.equal(input.wasReleased('moveUp'),false);
  key(win,'keyup','ArrowUp');assert.equal(input.wasReleased('moveUp'),true);input.destroy();
});
test('strict focus includes shadow descendant, not unfocused body or other game',()=>{
  const a=fixture(),b=fixture({},a);
  a.scope.activeElement=null;a.doc.activeElement=b.root;
  key(a.win,'keydown','Space');assert.equal(a.input.isDown('actionA'),false);assert.equal(b.input.isDown('actionA'),true);
  b.input.reset();b.scope.activeElement=null;b.doc.activeElement=b.el('BODY');
  key(b.win,'keydown','Space');assert.equal(b.input.isDown('actionA'),false);
  const child=a.el();a.root.appendChild(child);a.scope.activeElement=child;a.doc.activeElement=a.el();
  key(a.win,'keydown','KeyW');assert.equal(a.input.isDown('moveUp'),true);a.input.destroy();b.input.destroy();
});
test('native controls and modifier shortcuts are not intercepted',()=>{
  const f=fixture(),button=f.el('BUTTON');f.root.appendChild(button);
  const e=key(f.win,'keydown','Space',{composedPath:()=>[button]});assert.equal(e.defaultPrevented,false);
  key(f.win,'keydown','KeyW',{ctrlKey:true});assert.equal(f.input.isDown('moveUp'),false);f.input.destroy();
});
test('rebind held key releases old binding and disables future delivery on teardown',()=>{
  const {input,win,root}=fixture();key(win,'keydown','KeyW');input.rebind('moveUp',['KeyI']);assert.equal(input.isDown('moveUp'),false);
  key(win,'keydown','KeyI');assert.equal(input.isDown('moveUp'),true);input.detach();assert.equal(root.getAttribute('tabindex'),null);
  key(win,'keydown','KeyI');assert.equal(input.isDown('moveUp'),false);input.attach();input.destroy();assert.throws(()=>input.attach(),/destroyed/);assert.equal(input.isEnabled(),false);
});
test('gamepad merges with keyboard, clamps diagonal and loses ownership when unfocused',()=>{
  const f=fixture();const pad={connected:true,index:0,axes:[1,1,0,0],buttons:[{pressed:true,value:1}]};f.nav.getGamepads=()=>[pad];
  key(f.win,'keydown','Space');f.input.pollGamepads();assert.ok(Math.hypot(f.input.getAxis('move').x,f.input.getAxis('move').y)<=1.000001);
  f.input.endFrame();key(f.win,'keyup','Space');assert.equal(f.input.isDown('actionA'),true);
  f.scope.activeElement=null;f.doc.activeElement=f.el();f.input.pollGamepads();assert.equal(f.input.isDown('actionA'),false);assert.equal(f.input.wasReleased('actionA'),true);f.input.destroy();
});
test('gamepad errors clear previous controller state and leave keyboard held',()=>{
  const f=fixture();f.nav.getGamepads=()=>[{connected:true,index:0,axes:[0.4,0],buttons:[{pressed:true,value:1}]}];f.input.pollGamepads();
  key(f.win,'keydown','Space');f.nav.getGamepads=()=>{throw Error('unavailable')};f.input.pollGamepads();
  assert.equal(f.input.isDown('actionA'),true);assert.deepEqual(f.input.getAxis('move'),{x:0,y:0});f.input.destroy();
});
test('tap, swipe, cancellation and return excursion do not fabricate gestures',()=>{
  const f=fixture();pointer(f.root,'pointerdown');f.advance(10);pointer(f.root,'pointerup');assert.equal(f.input.wasPressed('tap'),true);f.input.endFrame();
  pointer(f.root,'pointerdown');pointer(f.root,'pointermove',{clientX:100});pointer(f.root,'pointerup',{clientX:100});assert.equal(f.input.wasPressed('swipeRight'),true);f.input.endFrame();
  pointer(f.root,'pointerdown');pointer(f.root,'pointermove',{clientX:100});pointer(f.root,'pointerup');assert.equal(f.input.wasPressed('tap'),false);
  pointer(f.root,'pointerdown');pointer(f.root,'pointercancel');assert.equal(f.input.wasPressed('tap'),false);f.input.destroy();
});
test('pause cancels long press and disables the joystick; scaling applies to existing controls',async()=>{
  const f=fixture({gesturesConfig:{longPressMs:5}});const stick=f.input.createJoystick({id:'move'});
  assert.equal(stick.element.style.width,'120px');f.input.setControlScale(1.5);assert.equal(stick.element.style.width,'180px');
  f.input.setHandedness('left');assert.equal(stick.element.style.right,'1.25rem');
  pointer(stick.element,'pointerdown',{clientX:90});assert.ok(stick.getValue().x>0);
  pointer(f.root,'pointerdown');f.input.setEnabled(false);await new Promise(r=>setTimeout(r,15));assert.equal(f.input.wasPressed('longPress'),false);assert.deepEqual(stick.getValue(),{x:0,y:0});assert.equal(stick.element.style.display,'none');
  f.input.setEnabled(true);assert.equal(stick.element.style.display,'block');f.input.destroy();assert.equal(f.root.children.length,0);
});
test('hidden document clears state and ignores further input before visibility event',()=>{
  const f=fixture();key(f.win,'keydown','KeyW');f.doc.hidden=true;assert.equal(f.input.isDown('moveUp'),false);fire(f.doc,'visibilitychange');key(f.win,'keydown','KeyD');f.doc.hidden=false;assert.equal(f.input.isDown('moveUp'),false);assert.equal(f.input.isDown('moveRight'),false);f.input.destroy();
});
