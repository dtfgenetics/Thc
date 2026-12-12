import {createWebExternalMeter} from './thc-light-lab-external-meter-v1.mjs';
import {normalizeLightReading} from './thc-light-lab-reading-v1.mjs';

const messages=Object.freeze({
 'unsupported':'Web Bluetooth is unavailable in this browser. Use manual entry or a compatible native app.',
 'select-device':'Choose a compatible THC protocol instrument.',
 'connecting':'Connecting to instrument…',
 'connected':'Connected. Waiting for a fresh reading.',
 'instrument-reported':'Instrument-reported value; calibration and physical accuracy are not independently verified.',
 'invalid-or-stale-reading':'No valid fresh sample. Waiting for the instrument.',
 'reading-expired':'Reading expired. Waiting for a fresh sample.',
 'read-timeout':'Instrument did not respond. Reconnect to try again.',
 'connection-timeout':'Connection timed out. Reconnect to try again.',
 'read-failed':'Instrument read failed. Reconnect to try again.',
 'connection-failed':'Connection unavailable or cancelled.',
 'disconnected':'Disconnected. No current reading.'
});

export function mountExternalMeterUI(root,{doc=root?.ownerDocument,win=doc?.defaultView,bluetooth=win?.navigator?.bluetooth,createMeter=createWebExternalMeter,now=()=>performance.now()}={}){
 if(!root||!doc||!win)return null;
 const start=root.querySelector('[data-ble-connect]'),stop=root.querySelector('[data-ble-stop]'),value=root.querySelector('[data-ble-value]'),unit=root.querySelector('[data-ble-unit]'),status=root.querySelector('[data-ble-status]');
 if(!start||!stop||!value||!unit||!status)return null;
 const supported=win.isSecureContext===true&&typeof bluetooth?.requestDevice==='function';
 const use=root.querySelector('[data-ble-use]');
 let connecting=false,disposed=false,pending=null,unsupportedBasis=null;
 const refresh=()=>{start.disabled=!supported||connecting||meter.connected;stop.disabled=!connecting&&!meter.connected};
 const clear=()=>{pending=null;unsupportedBasis=null;if(use)use.disabled=true;value.textContent='—';unit.textContent='No current reading'};
 const meter=createMeter({bluetooth:supported?bluetooth:null,onReading:(packet,timing)=>{
  if(disposed)return;
  if(!packet){clear();return}
  value.textContent=packet.value.toLocaleString(undefined,{maximumFractionDigits:3});
  unit.textContent=packet.basis.toUpperCase()+' · '+packet.unit;
  unsupportedBasis=packet.basis!=='ppfd'?packet.basis:null;
  pending=normalizeLightReading({...timing,id:'ble-'+timing?.receivedAt+'-'+packet.sequence,source:'bluetooth',basis:packet.basis,value:packet.value,label:String(timing?.instrumentLabel||'THC protocol instrument').slice(0,160),capturedAt:new Date(Date.now()-(now()-(timing?.sampledAt??now()))).toISOString()},now());
  if(use)use.disabled=!pending;
 },onStatus:key=>{if(!disposed){status.textContent=key==='instrument-reported'&&unsupportedBasis?'This instrument reports '+unsupportedBasis.toUpperCase()+'. Meter transfer currently requires PPFD (400–700 nm); no conversion is assumed.':messages[key]||'Instrument unavailable.';refresh()}}});
 async function connect(){
  if(disposed||!supported||connecting||meter.connected)return;
  connecting=true;refresh();
  try{await meter.connect()}catch{meter.stop('connection-failed')}
  finally{connecting=false;if(!disposed)refresh()}
 }
 const disconnect=()=>{meter.stop(supported?'disconnected':'unsupported');refresh()};
 const visibility=()=>{if(doc.hidden)disconnect()};
 const viewchange=event=>{if(event.detail?.view!=='more')disconnect()};
 const disclosure=root.closest('details');
 const toggle=()=>{if(disclosure&&!disclosure.open)disconnect()};
 const transfer=()=>{
  const reading=normalizeLightReading(pending,now());
  if(!reading){clear();status.textContent='Reading expired or is not supported for PPFD transfer. Collect a fresh PPFD (400–700 nm) sample.';return}
  doc.dispatchEvent(new win.CustomEvent('lightlab:measurement-transfer',{detail:reading}));
  pending=null;if(use)use.disabled=true;
  win.location.hash='#meter';
 };
 use?.addEventListener('click',transfer);
 start.addEventListener('click',connect);stop.addEventListener('click',disconnect);
 doc.addEventListener('visibilitychange',visibility);doc.addEventListener('lightlab:viewchange',viewchange);
 win.addEventListener('pagehide',disconnect);disclosure?.addEventListener('toggle',toggle);
 clear();status.textContent=messages[supported?'disconnected':'unsupported'];refresh();
 return {disconnect,dispose(){
  if(disposed)return;meter.stop();disposed=true;
  start.removeEventListener('click',connect);stop.removeEventListener('click',disconnect);
  use?.removeEventListener('click',transfer);
  doc.removeEventListener('visibilitychange',visibility);doc.removeEventListener('lightlab:viewchange',viewchange);
  win.removeEventListener('pagehide',disconnect);disclosure?.removeEventListener('toggle',toggle);
  start.disabled=true;stop.disabled=true;clear();
 }};
}
if(typeof document!=='undefined'){
 const root=document.getElementById('externalMeterPanel');
 if(root)mountExternalMeterUI(root);
}
