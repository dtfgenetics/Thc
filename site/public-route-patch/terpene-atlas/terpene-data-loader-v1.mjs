// Isolate dataset failures; a rejected optional resource never discards successful responses.
export async function loadAtlasDatasets(specs,request){
  const entries=Object.entries(specs);
  const results=await Promise.allSettled(entries.map(async ([key,spec])=>{
    const value=await request(spec.path);
    if(!value||typeof value!=='object'||Array.isArray(value)||!spec.valid(value))throw new Error('Invalid '+key+' dataset');
    return value;
  }));
  const data={},failures={};
  results.forEach((result,i)=>{const key=entries[i][0];if(result.status==='fulfilled')data[key]=result.value;else failures[key]=String(result.reason?.message||result.reason||'Unavailable');});
  return {data,failures};
}
