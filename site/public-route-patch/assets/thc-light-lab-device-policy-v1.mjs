// Capability and signal-quality screening only. Never authorizes a measurement.
const ROUTES={
 'relative-raw':['Native RAW camera','Relative signal only'],
 'hardware-lux':['Ambient light sensor','Reported lux, not verified PPFD'],
 'raw-diagnostic':['Native RAW diagnostics','Camera diagnostics only'],
 'relative-bgra':['Native locked camera','Relative signal only'],
 'camera-diagnostic':['Browser camera','Image diagnostics only'],
 'external-ble':['Bluetooth instrument','Compatible instrument required'],
 manual:['Manual meter entry','Operator-provided reading']
};
const ORDERS={
 android:['relative-raw','hardware-lux','raw-diagnostic','external-ble','manual'],
 ios:['relative-bgra','external-ble','manual'],
 web:['hardware-lux','camera-diagnostic','external-ble','manual']
};
const LABELS={
 unavailable:'Not exposed',candidate:'Available to try',starting:'Starting / permission pending',
 waiting:'Waiting for usable signal',screened:'Signal checks passed',unstable:'Signal checks failed',
 stale:'Signal expired',failed:'Could not start or continue',stopped:'Stopped'
};
const FAILED=new Set(['failed','stale','unstable','stopped']);
const FRESH=new Set(['waiting','screened','unstable']);

export function buildMeasurementPlan(platform,availability={},observations={}){
 const order=Object.hasOwn(ORDERS,platform)?ORDERS[platform]:['manual'];
 const routes=order.map(id=>{
  const available=id==='manual'||availability[id]===true;
  const observed=observations[id];
  const state=!available?'unavailable':id==='manual'?'candidate':
   Object.hasOwn(LABELS,observed)&&observed!=='unavailable'?observed:'candidate';
  return {id,label:ROUTES[id][0],scope:ROUTES[id][1],available,state,status:LABELS[state]};
 });
 const preferred=routes.find(r=>r.state==='screened')??
  routes.find(r=>r.available&&!FAILED.has(r.state));
 return {schema:'thc-light-device-plan@1',platform,routes,
  recommendedRoute:preferred.id,absolutePpfdAuthorized:false,physicalAccuracyVerified:false};
}

function safe(test){try{return test()===true}catch{return false}}
export function inspectWebCapabilities(env=globalThis){
 const secure=safe(()=>env.isSecureContext===true);
 return {
  'hardware-lux':secure&&safe(()=>typeof env.LightLabNativeAmbientSensor==='function'||typeof env.AmbientLightSensor==='function'),
  'camera-diagnostic':secure&&safe(()=>typeof env.navigator?.mediaDevices?.getUserMedia==='function'),
  'external-ble':secure&&safe(()=>typeof env.navigator?.bluetooth?.requestDevice==='function')
 };
}
export function createWebDeviceAssessment(env=globalThis,now=()=>env.performance.now()){
 const observations=new Map();
 const maxAge={'hardware-lux':5000,'camera-diagnostic':2000};
 return {
  observe(id,state){
   if(!Object.hasOwn(maxAge,id)||!Object.hasOwn(LABELS,state)||state==='unavailable'||state==='candidate')return;
   if(inspectWebCapabilities(env)[id]!==true)return;
   observations.set(id,{state,at:now()});
  },
  report(){
   const current=now(),states={};
   for(const [id,{state,at}] of observations){
    states[id]=FRESH.has(state)&&(!Number.isFinite(current-at)||current<at||current-at>maxAge[id])?'stale':state;
   }
   return buildMeasurementPlan('web',inspectWebCapabilities(env),states);
  }
 };
}

const EVENT='lightlab:source-quality';
export function reportDeviceObservation(doc,id,state){
 const EventType=doc.defaultView?.CustomEvent??CustomEvent;
 doc.dispatchEvent(new EventType(EVENT,{detail:{id,state}}));
}
// A single explicit user action starts an existing measurement source.
// Availability is merely a candidate; only a fresh screened signal confirms
// the ambient handshake. Never infer spectrum, diffuser or reference identity.
export function quickConnectRoute(availability){
 return availability['hardware-lux']===true?'hardware-lux':
  availability['external-ble']===true?'external-ble':'manual';
}
export function mountWebDeviceAssessment(doc=document,env=globalThis){
 const root=doc.getElementById('lightLabDeviceCheck');
 if(!root)return;
 const list=doc.getElementById('lightLabDeviceRoutes'),next=doc.getElementById('lightLabDeviceNext');
 const action=doc.getElementById('lightLabDeviceAction');
 const assessment=createWebDeviceAssessment(env);
 const quick=doc.getElementById('lightLabQuickConnect'),connect=doc.getElementById('lightLabConnect');
 const status=doc.getElementById('lightLabConnectStatus'),calibrate=doc.getElementById('lightLabCalibrationLink');
 const quickMeasure=doc.getElementById('lightLabQuickMeasure'),quickType=doc.getElementById('lightLabQuickLightType');
 const cameraCheck=doc.getElementById('lightLabCameraCheck');
 let recommended='manual',phoneRequested=false,lightTypePrompted=false;
 const SPECTRUM_TYPES=new Set(['led-warm','led-neutral','led-cool','sun','hps','fluorescent']);
 const REFERENCE_TYPES=new Set(['red-blue','other','reference']);
 const element=id=>doc.getElementById(id);
 function pickPhone(){
  element('phoneOptions').open=true;
  const source=element('phoneLightSource');
  if(source.value!=='sensor'){
   source.value='sensor';
   source.dispatchEvent(new env.Event('change',{bubbles:true}));
  }
 }
 function syncQuickType(){
  const source=element('phoneLightType');
  if(!quickType||!source)return;
  if(quickType.value!==source.value)quickType.value=source.value;
 }
 function applyLightType(value){
  const source=element('phoneLightType');
  if(!source||source.value===value)return;
  source.value=value;
  source.dispatchEvent(new env.Event('change',{bubbles:true}));
 }
 function renderQuick(plan){
  if(!quick||!connect||!status||!calibrate)return;
  const phone=plan.routes.find(r=>r.id==='hardware-lux');
  const camera=plan.routes.find(r=>r.id==='camera-diagnostic');
  const state=phone.state;
  const running=element('stopPhoneLux')?.disabled===false;
  const idleRoute=quickConnectRoute(inspectWebCapabilities(env));
  const idleLabel=idleRoute==='hardware-lux'?'Measure with phone':idleRoute==='external-ble'?'Connect meter':'Enter a meter reading';
  const label=running?'Disconnect phone sensor':idleLabel;
  if(connect.textContent!==label)connect.textContent=label;
  if(quickMeasure)quickMeasure.hidden=!running;
  if(cameraCheck)cameraCheck.hidden=!(!running&&camera?.available);
  syncQuickType();
  const lightType=element('phoneLightType')?.value||quickType?.value||'';
  calibrate.hidden=!(running&&state==='screened');
  let message=quickConnectRoute(inspectWebCapabilities(env))==='hardware-lux'
   ?'Start the phone light sensor, then choose the light type. Estimated PPFD and DLI stay experimental until checked against a quantum meter.'
   :'Automatically find a compatible Bluetooth meter, or enter a measured PPFD.';
  if(phoneRequested||running){
   if(state==='screened'&&running){
    if(!lightType){
     message='Phone light detected. Choose the light type to estimate PPFD and DLI. This conversion is experimental and unverified.';
     if(phoneRequested&&!lightTypePrompted){
      lightTypePrompted=true;
      element('phoneOptions').open=true;
      (quickType&&quickMeasure&&!quickMeasure.hidden?quickType:element('phoneLightType'))?.focus();
     }
    }else if(REFERENCE_TYPES.has(lightType)){
     message='This light type needs a quantum-meter reference. Open reference calibration, or choose a general light type for an experimental estimate.';
    }else if(SPECTRUM_TYPES.has(lightType)){
     message='Experimental phone estimate is updating Meter and DLI. Accuracy is unverified without a quantum meter.';
    }else{
     message='Phone light detected. Choose a supported light type to estimate PPFD and DLI.';
    }
   }else if(state==='failed')message='Phone sensor unavailable or permission denied. Retry or use another measurement option.';
   else if(state==='stopped'&&!running)message='Phone sensor disconnected. Reconnect for a fresh reading.';
   else if(state==='unstable'||state==='stale')message='Waiting for a fresh, stable light signal. Uncover the sensor and hold still.';
   else message='Connecting to phone sensor and checking signal…';
  }else if(quickConnectRoute(inspectWebCapabilities(env))==='manual'){
   message=camera?.available
    ?'This browser cannot read a phone light sensor. Enter a meter PPFD, or use phone options for manual lux. Camera images cannot provide calibrated PPFD.'
    :'No compatible automatic sensor detected. Enter a meter reading below.';
  }
  // Do not repeatedly announce identical status on every sensor event.
  if(status.textContent!==message)status.textContent=message;
 }
 function render(){
  const plan=assessment.report();
  recommended=plan.recommendedRoute;
  if(root.open||!list.children.length){
   list.replaceChildren(...plan.routes.map(r=>{
    const li=doc.createElement('li');li.dataset.route=r.id;li.dataset.state=r.state;
    li.textContent=r.label+': '+r.status+' — '+r.scope;return li;
   }));
   next.textContent='Suggested next step: '+plan.routes.find(r=>r.id===recommended).label+'.';
  }
  renderQuick(plan);
 }
 doc.addEventListener(EVENT,e=>{assessment.observe(e.detail?.id,e.detail?.state);render()});
 root.addEventListener('toggle',()=>{if(root.open)render()});
 element('lightLabDeviceRefresh').addEventListener('click',render);
 action.addEventListener('click',()=>{
  const route=recommended;
  if(route==='hardware-lux'||route==='camera-diagnostic'){
   element('phoneOptions').open=true;
   if(route==='camera-diagnostic')element('phoneCameraDiagnostics').open=true;
   else pickPhone();
  }
  const target=element({'hardware-lux':'startPhoneLux','camera-diagnostic':'startPhoneCamera',
   'external-ble':'externalMeterPanel',manual:'ppfd'}[route]);
  const link=doc.querySelector('a[href="#'+(route==='external-ble'?'externalMeterPanel':route==='manual'?'ppfd':'phone-light-meter')+'"]');
  if(link)link.click();
  target?.scrollIntoView({block:'center'});target?.focus();
 });
 if(quick&&connect&&status&&calibrate){
  quick.hidden=false;
  connect.addEventListener('click',()=>{
   if(element('stopPhoneLux')?.disabled===false){
    element('stopPhoneLux').click();render();return;
   }
   const route=quickConnectRoute(inspectWebCapabilities(env));
   if(route==='hardware-lux'){
    phoneRequested=true;lightTypePrompted=false;
    pickPhone();
    element('startPhoneLux').click();
    render();
   }else if(route==='external-ble'){
    phoneRequested=false;
    // Preserve the browser's user gesture for its Bluetooth chooser.
    // Open the existing instrument disclosure and navigate, then invoke the
    // same connection handler synchronously (no extra permission prompts).
    element('instrumentsOptions').open=true;
    env.location.hash='#externalMeterPanel';
    element('externalMeterPanel').querySelector('[data-ble-connect]').click();
   }else{
    phoneRequested=false;render();
    element('phoneOptions').open=true;
    element('ppfd').focus();
   }
  });
  quickType?.addEventListener('change',()=>applyLightType(quickType.value));
  element('phoneLightType')?.addEventListener('change',syncQuickType);
  cameraCheck?.addEventListener('click',()=>{
   element('phoneOptions').open=true;
   element('phoneCameraDiagnostics').open=true;
   element('startPhoneCamera')?.click();
  });
 }
 env.setInterval(()=>{if(!doc.hidden)render()},1000);
 render();
}
