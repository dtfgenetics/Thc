// THC external meter v1; instrument-reported, not a calibration certificate.
export const SERVICE='a1892c20-5f10-4c12-ae9d-8e24c4200010';
export const READING='a1892c20-5f10-4c12-ae9d-8e24c4200011';

export function decodeExternalMeterPacket(data){
 if(!(data instanceof DataView)||data.byteLength!==16)return null;
 const type=data.getUint8(1),basis=['','ppfd','eppfd','lux'][type];
 const sequence=data.getUint32(4,true),milli=data.getUint32(8,true),ageMillis=data.getUint32(12,true);
 if(data.getUint8(0)!==1||!basis||data.getUint8(2)!==1||data.getUint8(3)!==0||
    ageMillis>1500||milli>(type===3?200000000:20000000))return null;
 return {basis,sequence,ageMillis,value:milli/1000,unit:type===3?'lx':'µmol/m²/s',status:'instrument-reported-unverified'};
}

function remainingMillis(packet,elapsed){
 return Number.isFinite(elapsed)&&elapsed>=0?1500-packet.ageMillis-elapsed:0;
}

export function createExternalMeterStream(){
 let last=-1,basis=null;
 return {accept(data,elapsed=0){
  const packet=decodeExternalMeterPacket(data);
  if(!packet||remainingMillis(packet,elapsed)<=0||packet.sequence<=last||(basis!==null&&basis!==packet.basis))return null;
  last=packet.sequence;basis=packet.basis;return packet;
 }};
}

// User gesture required for connect(). No automatic pairing, writes, or background polling.
// Consumers must call stop on view dismissal, visibility loss and competing camera acquisition.
export function createWebExternalMeter({bluetooth,onReading=()=>{},onStatus=()=>{},
 schedule=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id),now=()=>performance.now()}={}){
 let active=null,busy=false;
 const status=message=>onStatus(message);
 const release=device=>{try{if(device?.gatt?.connected)device.gatt.disconnect()}catch{}};
 function stop(message='disconnected'){
  const session=active;active=null;
  if(session){
   if(session.timer!==null)cancel(session.timer);
   if(session.deadline!==null)cancel(session.deadline);
   if(session.expiry!==null)cancel(session.expiry);
   if(session.device&&session.disconnected)session.device.removeEventListener('gattserverdisconnected',session.disconnected);
   if(session.onNotification)session.characteristic.removeEventListener('characteristicvaluechanged',session.onNotification);
   release(session.device);
  }
  onReading(null);status(message);
 }
 function publishReading(session,data,elapsed){
  if(session.expiry!==null)cancel(session.expiry);session.expiry=null;
  const packet=session.stream.accept(data,elapsed);
  if(!packet){
   onReading(null);status('invalid-or-stale-reading');
  }else{
   const receivedAt=now();
   onReading(packet,{receivedAt,sampledAt:receivedAt-packet.ageMillis-elapsed,expiresAt:receivedAt+remainingMillis(packet,elapsed),instrumentLabel:session.device?.name||'THC protocol instrument'});status('instrument-reported');
   if(active===session)session.expiry=schedule(()=>{if(active===session){session.expiry=null;onReading(null);status('reading-expired')}},remainingMillis(packet,elapsed));
  }
 }
 async function poll(session){
  if(active!==session)return;
  const started=now();
  session.deadline=schedule(()=>{if(active===session)stop('read-timeout')},3000);
  try{
   const data=await session.characteristic.readValue();
   if(active!==session)return;
   cancel(session.deadline);session.deadline=null;
   publishReading(session,data,now()-started);
   if(active===session)session.timer=schedule(()=>poll(session),1000);
  }catch{if(active===session)stop('read-failed')}
 }
 async function connect(){
  if(active||busy)return false;
  if(typeof bluetooth?.requestDevice!=='function'){stop('unsupported');return false}
  const session={device:null,characteristic:null,disconnected:null,onNotification:null,timer:null,deadline:null,expiry:null,stream:createExternalMeterStream()};
  active=session;busy=true;onReading(null);status('select-device');
  try{
   const device=await bluetooth.requestDevice({filters:[{services:[SERVICE]}]});
   if(active!==session){release(device);return false}
   session.device=device;
   session.disconnected=()=>{if(active===session)stop('disconnected')};
   device.addEventListener('gattserverdisconnected',session.disconnected);
   status('connecting');
   session.deadline=schedule(()=>{if(active===session)stop('connection-timeout')},10000);
   const server=await device.gatt.connect();
   if(active!==session){release(device);return false}
   const service=await server.getPrimaryService(SERVICE);
   if(active!==session){release(device);return false}
   session.characteristic=await service.getCharacteristic(READING);
   if(active!==session){release(device);return false}
   const characteristic=session.characteristic;
   const properties=characteristic.properties;
   // Keep polling for existing read accessories. Subscribe only when the meter pushes its readings.
   if(!properties?.read){
    if(!(properties?.notify||properties?.indicate)||typeof characteristic.startNotifications!=='function'){
     throw Error('reading transport not supported');
    }
    session.onNotification=event=>{
     if(active!==session)return;
     publishReading(session,event.target.value,0);
    };
    characteristic.addEventListener('characteristicvaluechanged',session.onNotification);
    await characteristic.startNotifications();
    if(active!==session){release(device);return false}
   }
   cancel(session.deadline);session.deadline=null;
   if(session.expiry===null)status('connected');
   if(properties?.read)void poll(session);
   return true;
  }catch{if(active===session)stop('connection-failed');else release(session.device);return false}
  finally{busy=false}
 }
 return {connect,stop,get connected(){return Boolean(active?.characteristic)},get pending(){return busy}};
}
