import {useEffect,useState} from 'react';
import {measureAnnotatedPhoto} from './diagnostics/guidance/annotatedArea';
import type {NormalizedRegion} from './diagnostics/vision/regionSelection';
const full:NormalizedRegion={left:0,top:0,right:1,bottom:1};
export type Result=Awaited<ReturnType<typeof measureAnnotatedPhoto>>;
export function AnnotationEditor({url,onMeasurement}:{url:string;onMeasurement:(result:Result|null)=>void}){
 const [tissue,setTissue]=useState(full);
 const [regions,setRegions]=useState<NormalizedRegion[]>([]);
 const [confirmed,setConfirmed]=useState(false);
 const [result,setResult]=useState<Result|null>(null);
 const [status,setStatus]=useState('');
 useEffect(()=>{
  let active=true;
  setResult(null);onMeasurement(null);setStatus('Measuring…');
  fetch(url).then(r=>{if(!r.ok)throw new Error('Photo unavailable');return r.blob();})
   .then(blob=>measureAnnotatedPhoto(blob,tissue,regions,confirmed))
   .then(value=>{if(active){setResult(value);onMeasurement(value);setStatus('Measurement updated');}})
   .catch(()=>{if(active)setStatus('Measurement unavailable. Check the image and region bounds.');});
  return ()=>{active=false;};
 },[url,tissue,regions,confirmed,onMeasurement]);
 function controls(region:NormalizedRegion,change:(r:NormalizedRegion)=>void){
  return (['left','top','right','bottom'] as const).map(key=><label key={key}>{key} ({Math.round(region[key]*100)}%)<input type="range" min={key==='right'?region.left+.01:key==='bottom'?region.top+.01:0} max={key==='left'?region.right-.01:key==='top'?region.bottom-.01:1} step={.01} value={region[key]} onChange={e=>change({...region,[key]:Number(e.target.value)})}/></label>);
 }
 return <fieldset><legend>Manual affected-area measurement</legend>
 <p>Select tissue and mark visibly affected regions. Rectangles are approximate, not a diagnosis or whole-plant severity.</p>
 <div style={{position:'relative',maxWidth:480}}><img src={url} alt="Annotation preview" style={{display:'block',width:'100%',height:'auto'}}/>
 {[tissue,...regions].map((r,i)=><div key={i} aria-hidden="true" style={{position:'absolute',pointerEvents:'none',left:r.left*100+'%',top:r.top*100+'%',width:(r.right-r.left)*100+'%',height:(r.bottom-r.top)*100+'%',outline:i?'2px solid orange':'2px dashed white',boxShadow:'0 0 0 1px black'}}/>)}</div>
 <fieldset><legend>Reference tissue</legend>{controls(tissue,setTissue)}</fieldset>
 {regions.map((r,i)=><fieldset key={i}><legend>Affected region {i+1}</legend>{controls(r,next=>setRegions(old=>old.map((v,j)=>i===j?next:v)))}<button type="button" onClick={()=>setRegions(old=>old.filter((_,j)=>j!==i))}>Remove region {i+1}</button></fieldset>)}
 <button type="button" disabled={regions.length>=32} onClick={()=>{setConfirmed(false);setRegions(old=>[...old,{...tissue}]);}}>Add affected region</button>
 <label><input type="checkbox" disabled={regions.length>0} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I inspected this tissue and found no affected area</label>
 <p role="status">{status} {result?.fraction!=null?((result.fraction*100).toFixed(1)+'% of reference region affected.'):'Affected fraction unknown.'}</p>
 {result&&result.outsidePixels>0&&<p>Some marked pixels lie outside the reference region and are excluded.</p>}
 </fieldset>;
}
