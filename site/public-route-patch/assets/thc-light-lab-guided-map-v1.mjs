// Explicit, serpentine canopy sampling; no automatic sensor claims.
export function createGuidedSurvey(rows,cols,source,setup){
 if(!Number.isInteger(rows)||!Number.isInteger(cols)||rows<3||cols<3||rows>9||cols>9||!['quantum','estimate'].includes(source)||typeof setup!=='string'||!setup.trim()||setup.length>2000)return null;
 const order=Array.from({length:rows*cols},(_,i)=>{const row=Math.floor(i/cols),offset=i%cols;return row*cols+(row%2?cols-1-offset:offset)});
 const values=Array(rows*cols).fill(null);
 let cursor=0;
 function state(){const index=order[cursor];return {rows,cols,source,setup,count:cursor,total:order.length,complete:cursor===order.length,next:index===undefined?null:{index,row:Math.floor(index/cols)+1,col:index%cols+1},values:[...values]}}
 function capture({value,confirmed=false,source:actualSource,setup:actualSetup,index}={}){
  if(cursor>=order.length||confirmed!==true||actualSource!==source||actualSetup!==setup||index!==order[cursor]||typeof value!=='number'||!Number.isFinite(value)||value<0||value>3000)return null;
  values[index]=value;cursor++;return state();
 }
 function undo(){if(!cursor)return null;cursor--;values[order[cursor]]=null;return state()}
 return {state,capture,undo};
}
