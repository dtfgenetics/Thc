import {createWebExternalMeter} from './thc-light-lab-external-meter-v1.mjs';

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

export function mountExternalMeterUI(root,{doc=root?.ownerDocument,win=doc?.defaultView,bluetooth=win?.navigator?.bluetooth,createMeter=createWebExternalMeter}={}){
 if(!root||!doc||!win)return null;
 const start=root.querySelector('[data-ble-connect]'),stop=root.querySelector('[data-ble-stop]'),value=root.querySelector('[data-ble-value]'),unit=root.querySelector('[data-ble-unit]'),status=root.querySelector('[data-ble-status]');
 if(!start||!stop||!value||!unit||!status)return null;
 const supported=win.isSecureContext===true&&typeof bluetooth?.requestDevice==='function';
 let connecting=false,disposed=false;
 const refresh=()=>{start.disabled=!supported||connecting||meter.connected;stop.disabled=!connecting&&!meter.connected};
 const clear=()=>{value.textContent='—';unit.textContent='No current reading'};
 const meter=createMeter({bluetooth:supported?bluetooth:null,onReading:packet=>{
  if(disposed)return;
  if(!packet){clear();return}
  value.textContent=packet.value.toLocaleString(undefined,{maximumFractionDigits:3});
  unit.textContent=packet.basis.toUpperCase()+' · '+packet.unit;
 },onStatus:key=>{if(!disposed){status.textContent=messages[key]||'Instrument unavailable.';refresh()}}});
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
 start.addEventListener('click',connect);stop.addEventListener('click',disconnect);
 doc.addEventListener('visibilitychange',visibility);doc.addEventListener('lightlab:viewchange',viewchange);
 win.addEventListener('pagehide',disconnect);disclosure?.addEventListener('toggle',toggle);
 clear();status.textContent=messages[supported?'disconnected':'unsupported'];refresh();
 return {disconnect,dispose(){
  if(disposed)return;meter.stop();disposed=true;
  start.removeEventListener('click',connect);stop.removeEventListener('click',disconnect);
  doc.removeEventListener('visibilitychange',visibility);doc.removeEventListener('lightlab:viewchange',viewchange);
  win.removeEventListener('pagehide',disconnect);disclosure?.removeEventListener('toggle',toggle);
  start.disabled=true;stop.disabled=true;clear();
 }};
}
if(typeof document!=='undefined'){
 const root=document.getElementById('externalMeterPanel');
 if(root)mountExternalMeterUI(root);
}
