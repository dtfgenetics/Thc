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
// This disclosure reads API availability and existing quality events. It does
// not start sensors, ask permission, initiate pairing, or produce a number.
export function mountWebDeviceAssessment(doc=document,env=globalThis){
 const root=doc.getElementById('lightLabDeviceCheck');
 if(!root)return;
 const list=doc.getElementById('lightLabDeviceRoutes'),next=doc.getElementById('lightLabDeviceNext');
 const action=doc.getElementById('lightLabDeviceAction');
 const assessment=createWebDeviceAssessment(env);
 let recommended='manual';
 function render(){
  const plan=assessment.report();
  recommended=plan.recommendedRoute;
  list.replaceChildren(...plan.routes.map(r=>{
   const li=doc.createElement('li');li.dataset.route=r.id;li.dataset.state=r.state;
   li.textContent=r.label+': '+r.status+' — '+r.scope;return li;
  }));
  next.textContent='Suggested next step: '+plan.routes.find(r=>r.id===recommended).label+'.';
 }
 doc.addEventListener(EVENT,e=>{assessment.observe(e.detail?.id,e.detail?.state);if(root.open)render()});
 root.addEventListener('toggle',()=>{if(root.open)render()});
 doc.getElementById('lightLabDeviceRefresh').addEventListener('click',render);
 action.addEventListener('click',()=>{
  const route=recommended;
  if(route==='hardware-lux'||route==='camera-diagnostic'){
   doc.getElementById('phoneOptions').open=true;
   if(route==='camera-diagnostic')doc.getElementById('phoneCameraDiagnostics').open=true;
   else {
    const source=doc.getElementById('phoneLightSource');
    if(source&&source.value!=='sensor'){source.value='sensor';source.dispatchEvent(new Event('change',{bubbles:true}));}
   }
  }
  const target=doc.getElementById({'hardware-lux':'startPhoneLux','camera-diagnostic':'startPhoneCamera',
   'external-ble':'externalMeterPanel',manual:'ppfd'}[route]);
  // Use existing page navigation for sections located in another view.
  const link=doc.querySelector('a[href="#'+(route==='external-ble'?'externalMeterPanel':route==='manual'?'ppfd':'phone-light-meter')+'"]');
  if(link)link.click();
  target?.scrollIntoView({block:'center'});target?.focus();
 });
 env.setInterval(()=>{if(root.open&&!doc.hidden)render()},1000);
 render();
}
