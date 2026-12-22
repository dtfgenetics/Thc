/* Native Android TYPE_LIGHT adapter. No camera-brightness or invented samples. */
(()=>{
 const bridge=window.LightLabAmbient;
 if(!bridge||typeof bridge.postMessage!=='function')return;
 let active=null;
 class NativeAmbientSensor extends EventTarget {
  illuminance=null; timestamp=null; session=null; lastSequence=0;
  sensorTimestampNs=null; hardwareAgeMs=null;
  start(){
   if(active&&active!==this)active.stop();
   if(this.session)return;
   this.session=crypto.randomUUID();this.lastSequence=0;active=this;
   bridge.postMessage(JSON.stringify({command:'start',session:this.session}));
  }
  stop(){
   if(this.session)bridge.postMessage(JSON.stringify({command:'stop',session:this.session}));
   this.session=null;this.illuminance=null;this.timestamp=null;
   this.sensorTimestampNs=null;this.hardwareAgeMs=null;
   if(active===this)active=null;
  }
 }
 bridge.onmessage=event=>{
  let p;try{p=JSON.parse(event.data)}catch{return}
  const sensor=active;
  if(!sensor||p.session!==sensor.session)return;
  if(p.type==='error'){
   // The existing native app sends this exact lifecycle message. Do not echo
   // arbitrary bridge text or confuse pausing with denied sensor permission.
   const error=new Event('error');
   error.error={name:p.message==='Phone measurement paused.'?'AbortError':'NotReadableError'};
   sensor.dispatchEvent(error);return;
  }
  const state=p.type==='state';
  if(state&&(typeof p.sensorTimestampNs!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(p.sensorTimestampNs)||!Number.isFinite(p.hardwareAgeMs)||p.hardwareAgeMs<0))return;
  if(!['reading','state'].includes(p.type)||!Number.isSafeInteger(p.sequence)||p.sequence<=sensor.lastSequence||
     !Number.isFinite(p.lux)||p.lux<0||!Number.isFinite(p.maximumRange)||p.maximumRange<=0||p.lux>=p.maximumRange*.99||
     !Number.isFinite(p.ageMs)||p.ageMs<0||p.ageMs>=1500||!Number.isSafeInteger(p.sentAtEpochMs))return;
  const transit=Date.now()-p.sentAtEpochMs;
  if(transit<0||transit+p.ageMs>=1500)return;
  sensor.lastSequence=p.sequence;sensor.illuminance=p.lux;
  // timestamp is the current-state observation time, not a fabricated sensor
  // change. Preserve the original on-change hardware timestamp separately.
  sensor.sensorTimestampNs=state?p.sensorTimestampNs:null;sensor.hardwareAgeMs=state?p.hardwareAgeMs:null;
  sensor.timestamp=performance.now()-transit-p.ageMs;
  sensor.dispatchEvent(new Event('reading'));
 };
 window.LightLabNativeAmbientSensor=NativeAmbientSensor;
 window.addEventListener('pagehide',()=>active?.stop());
})();
