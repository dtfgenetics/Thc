import {createSession,saveArchive,readArchive,clearArchive} from './thc-light-lab-calibration-session-v1.mjs?v=1381883215cb98e7';
const el=id=>document.getElementById(id);
const get=id=>el(id).value.trim();
const fields=['luxCalSpectrum','luxCalDiffuser','luxCalGeometry','luxCalInstrument','luxCalReferenceId'];
const say=message=>{el('luxCalStatus').textContent=message};
const now=()=>performance.now();
let session=null,token=null,timeout=null,startedAt=0,lastResult=null,expiry=null;
let sensorGeneration=0,localId=null;
const sensorRunning=()=>el('phoneLightSource').value==='sensor'&&!el('stopPhoneLux').disabled&&!document.hidden;
function clearResult(){
 if(expiry!==null){clearTimeout(expiry);expiry=null}
 lastResult=null;el('luxCalResult').textContent='No experimental measurement.';
}
function render(){
 const s=session?.state();
 el('luxCalProgress').textContent='Fit '+(s?.fitCount||0)+' / 3 · Validation '+(s?.holdoutCount||0)+' / 5'+(s?.phase==='ready'?' · screened':s?.phase==='holdout'?' · validation session':'');
 for(const field of fields)el(field).disabled=!!s;
 el('luxCalBegin').disabled=!!s||!sensorRunning();
 el('luxCalCapture').disabled=!s||!!token||!sensorRunning()||!el('luxCalConfirm').checked;
 el('luxCalCapture').textContent=s?.phase==='ready'?'Collect experimental PPFD':'Collect stable sample';
 el('luxCalReference').disabled=s?.phase==='ready'||!!token;
 el('luxCalHoldout').disabled=!s||!!token||s.phase!=='fit'||s.fitCount<3;
 el('luxCalValidate').disabled=!s||!!token||s.phase!=='holdout'||s.holdoutCount<5;
 el('luxCalUse').disabled=!lastResult||!sensorRunning()||now()-lastResult.at>5000;
 el('luxCalSave').disabled=s?.phase!=='ready';
}
function cancelCapture(){
 if(timeout!==null){clearTimeout(timeout);timeout=null}
 token=null;session?.cancel();el('luxCalConfirm').checked=false;
}
function reset(message='Calibration reset. Start a new session with the same setup.'){
 cancelCapture();session=null;localId=null;clearResult();say(message);render();
}
function archiveStatus(){
 try{
  const r=readArchive(window.localStorage);
  el('luxCalArchiveStatus').textContent=!r.ok?'Stored evidence unavailable or invalid.':r.archive?'Screened evidence saved locally. Restart calibration for a new live session.':'No saved evidence. Saved evidence is not live calibration after reload.';
 }catch{el('luxCalArchiveStatus').textContent='Local storage unavailable.'}
}
el('luxCalBegin').addEventListener('click',()=>{
 if(!sensorRunning()||session)return;
 if(fields.some(id=>!get(id))){say('Complete every setup field before beginning.');return}
 if(typeof globalThis.crypto?.randomUUID!=='function'){say('Secure session identifiers unavailable in this browser.');return}
 localId=crypto.randomUUID();
 const ctx={localDeviceId:localId,sensorId:'browser-ambient-sensor-session-'+sensorGeneration,browserBuild:navigator.userAgent.slice(0,160)||'unknown-browser',diffuserId:get('luxCalDiffuser'),spectrumId:get('luxCalSpectrum'),geometryId:get('luxCalGeometry'),referenceInstrument:get('luxCalInstrument'),referenceCalibrationId:get('luxCalReferenceId'),method:'ambient-lux@1'};
 session=createSession(ctx,{clock:now,id:()=>crypto.randomUUID()});
 say(session?'Collect three or more distinct paired reference measurements.':'Unable to initialize calibration.');render();
});
el('luxCalReset').addEventListener('click',()=>reset());
el('luxCalConfirm').addEventListener('change',render);
el('luxCalCapture').addEventListener('click',()=>{
 if(!session||token||!sensorRunning())return;
 clearResult();
 const r=session.start({reference:get('luxCalReference')===''?null:Number(get('luxCalReference')),sameSetupConfirmed:el('luxCalConfirm').checked});
 if(!r.ok){say('Confirm the setup and enter a valid reference PPFD.');render();return}
 token=r.token;startedAt=now();say('Hold still. Collecting fresh ambient sensor events…');render();
 timeout=setTimeout(()=>{cancelCapture();say('Not enough distinct fresh sensor events. Some on-change sensors cannot supply a calibration window; use a reference instrument or a supported acquisition method. Cached readings are not repeated.');render()},12000);
});
document.addEventListener('lightlab:lux-reading',event=>{
 if(!sensorRunning())return;
 if(token&&session){
  const r=session.append(token,event.detail?.lux,event.detail?.evidence);
  if(!r.ok){cancelCapture();say('Invalid sensor window. Capture again.');}
  else if(r.count>=5&&now()-startedAt>=1000){
   const result=session.finish(token);cancelCapture();
   if(!result.ok)say('Capture rejected: '+result.reason+'. Try again.');
   else if(result.result){
    lastResult={value:result.result.value,at:now()};
    el('luxCalResult').textContent=Math.round(lastResult.value)+' µmol/m²/s · experimental estimate, not certified';
    expiry=setTimeout(()=>{clearResult();render()},5000);
    say('Experimental estimate ready. Transfer explicitly before it expires.');
   }else{el('luxCalReference').value='';say('Paired capture recorded. Change intensity before the next capture.')}
  }else say('Collecting fresh events: '+r.count+' / 5.');
 }
 render();
});
document.addEventListener('lightlab:lux-stop',()=>{sensorGeneration++;reset('Sensor stopped or changed. Active calibration cleared. Saved evidence is retained.')});
el('luxCalHoldout').addEventListener('click',()=>{
 if(!session)return;const r=session.beginHoldout();el('luxCalConfirm').checked=false;
 say(r.ok?'Use separate validation measurements at five distinct or repeated test intensities, with at least three distinct signals.':'Collect at least three fit measurements first.');render();
});
el('luxCalValidate').addEventListener('click',()=>{
 if(!session)return;const r=session.validate();const score=r.profile?.holdout||r.state?.profile?.holdout;
 say(r.ok?'Screening passed. MAPE '+score.mape.toFixed(1)+'%, P95 '+score.p95.toFixed(1)+'%. This is not instrument certification.':score?'Screening failed. MAPE '+score.mape.toFixed(1)+'%, P95 '+score.p95.toFixed(1)+'%. Reset and repeat if necessary.':'Validation incomplete or incompatible.');render();
});
el('luxCalUse').addEventListener('click',()=>{
 if(!lastResult||!sensorRunning()||now()-lastResult.at>5000){clearResult();render();return}
 el('ppfd').value=String(Math.round(lastResult.value));el('method').value='estimate';
 el('logMeasurementType').value='ppfd';el('logMeasurementType').dispatchEvent(new Event('change'));
 el('sensorModel').value='Experimental multipoint ambient-lux reference estimate';
 el('ppfd').dispatchEvent(new Event('input',{bubbles:true}));
 document.dispatchEvent(new CustomEvent('lightlab:measurement-transfer',{detail:{id:'ambient-'+lastResult.at,source:'ambient-lux',basis:'ppfd',value:lastResult.value,label:'Multipoint ambient-lux reference',receivedAt:lastResult.at,expiresAt:lastResult.at+5000,capturedAt:new Date(Date.now()-(now()-lastResult.at)).toISOString()}}));
 clearResult();say('Experimental PPFD transferred. Not a direct quantum measurement.');render();
});
el('luxCalSave').addEventListener('click',()=>{
 try{const r=saveArchive(window.localStorage,session?.exportEvidence());say(r.ok?'Calibration evidence saved on this browser.':'Could not save valid evidence.');archiveStatus()}catch{say('Storage unavailable.')}
});
el('luxCalDelete').addEventListener('click',()=>{
 try{const r=clearArchive(window.localStorage);say(r.ok?'Saved calibration evidence deleted.':'Could not delete saved evidence.');archiveStatus()}catch{say('Storage unavailable.')}
});
el('luxCalibrationWizard').addEventListener('toggle',()=>{if(!el('luxCalibrationWizard').open)reset();else render()});
el('phoneOptions').addEventListener('toggle',()=>{if(!el('phoneOptions').open){if(sensorRunning())el('stopPhoneLux').click();else reset()}});
document.addEventListener('lightlab:viewchange',event=>{if(event.detail?.view!=='meter')reset()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()});
window.addEventListener('pagehide',()=>reset());
archiveStatus();render();
