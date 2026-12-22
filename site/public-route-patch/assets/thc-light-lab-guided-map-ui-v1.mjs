import {createGuidedSurvey} from './thc-light-lab-guided-map-v1.mjs';
const el=id=>document.getElementById(id);
const cells=()=>Array.from(el('ppfdGrid').querySelectorAll('input'));
const value=id=>el(id).value;
const setupIds=['rows','cols','width','depth','unitSystem','fixtureModel','fixtureCount','mountHeight','dimmer','sensorModel','method'];
const setup=()=>JSON.stringify(setupIds.map(value));
const source=()=>value('guidedMapSource');
let session=null,writing=false,paused=false;
const say=message=>{el('guidedMapStatus').textContent=message};
function render(){
 const s=session?.state(),active=!!s,ready=active&&!paused&&!s.complete;
 el('guidedMapBegin').disabled=active;
 el('guidedMapStop').disabled=!active;
 el('guidedMapSource').disabled=active;el('guidedMapInstrument').disabled=active;
 el('guidedMapReading').disabled=!ready;el('guidedMapConfirm').disabled=!ready;
 el('guidedMapCapture').disabled=!ready||!el('guidedMapConfirm').checked||value('guidedMapReading').trim()==='';
 el('guidedMapUndo').disabled=!active||paused||!s.count;
 el('guidedMapPosition').textContent=!s?'Choose a grid and start a survey.':paused?'Survey paused · '+s.count+' of '+s.total+' points recorded. Return to Map and reopen this panel to continue.':s.complete?'Complete: '+s.count+' of '+s.total+' points recorded. Save your survey below.':'Point '+(s.count+1)+' of '+s.total+' · Row '+s.next.row+', column '+s.next.col;
 cells().forEach((input,i)=>{if(ready&&i===s.next.index)input.setAttribute('aria-current','step');else input.removeAttribute('aria-current')});
}
function resetInput(){el('guidedMapReading').value='';el('guidedMapConfirm').checked=false}
function end(message){session=null;paused=false;resetInput();say(message);render()}
function updateVisibility(){
 if(!session)return;
 const visible=!el('map').hidden&&el('guidedMapOptions').open;
 if(!visible&&!paused){paused=true;resetInput();say('Survey paused. Recorded points are retained; enter a fresh reading when you return.');render();}
 else if(visible&&paused&&validate()){paused=false;resetInput();say('Survey resumed. Confirm a fresh reading at the indicated point.');render();}
}
function matches(){
 const s=session?.state(),inputs=cells();
 return s&&setup()===s.setup&&inputs.length===s.total&&inputs.every((x,i)=>s.values[i]===null?x.value==='':x.value!==''&&Number(x.value)===s.values[i]);
}
function validate(){if(session&&!matches()){end('Grid or setup changed. Guidance stopped; existing values retained. Clear the map to start a new guided survey.');return false}return !!session}
function put(index,value){
 const input=cells()[index];if(!input)return false;
 writing=true;try{input.value=value===null?'':String(value);input.dispatchEvent(new Event('input',{bubbles:true}));return true}finally{writing=false}
}
el('guidedMapBegin').addEventListener('click',()=>{
 if(session)return;
 paused=false;
 const instrument=value('guidedMapInstrument').trim();
 if(!instrument){say('Identify the instrument or experimental estimate setup.');return}
 if(cells().some(x=>x.value!=='')){say('Start with an empty grid; existing readings were not changed.');return}
 if(!['quantum','estimate'].includes(source()))return;
 const w=el('width'),d=el('depth');
 if(!w.value||!d.value||!w.checkValidity()||!d.checkValidity()){say('Enter valid map dimensions before starting.');return}
 el('method').value=source();el('method').dispatchEvent(new Event('change',{bubbles:true}));
 el('sensorModel').value=instrument;el('sensorModel').dispatchEvent(new Event('input',{bubbles:true}));
 session=createGuidedSurvey(Number(value('rows')),Number(value('cols')),source(),setup());
 if(!session){say('Invalid survey setup.');return}
 resetInput();say('Move to the indicated point. Record only a new reading from your chosen source.');render();
});
el('guidedMapReading').addEventListener('input',render);el('guidedMapConfirm').addEventListener('change',render);
el('guidedMapCapture').addEventListener('click',()=>{
 if(paused||!validate())return;
 const s=session.state(),raw=value('guidedMapReading').trim();
 if(!s.next||!raw)return;
 const result=session.capture({index:s.next.index,value:Number(raw),confirmed:el('guidedMapConfirm').checked,source:source(),setup:setup()});
 if(!result){say('Invalid reading or missing confirmation.');return}
 if(!put(s.next.index,result.values[s.next.index])){end('Grid changed before capture could be written.');return}
 resetInput();say(result.complete?'Survey complete. Save or export the map using the existing survey tools.':'Reading recorded. Move to the next point before entering a fresh reading.');render();
});
el('guidedMapUndo').addEventListener('click',()=>{
 if(paused||!validate())return;
 const result=session.undo();if(!result)return;
 if(!put(result.next.index,null)){end('Grid changed before undo.');return}
 resetInput();say('Last point removed. Measure it again.');render();
});
el('guidedMapStop').addEventListener('click',()=>end('Guidance ended. Recorded values remain in the heatmap.'));
for(const id of setupIds)for(const event of ['input','change'])el(id).addEventListener(event,()=>{if(!writing&&session)validate()});
el('ppfdGrid').addEventListener('input',()=>{if(!writing&&session)validate()});
new MutationObserver(()=>{if(!writing&&session){if(validate())render()}}).observe(el('ppfdGrid'),{childList:true});
document.addEventListener('lightlab:viewchange',updateVisibility);
el('guidedMapOptions').addEventListener('toggle',updateVisibility);
render();
