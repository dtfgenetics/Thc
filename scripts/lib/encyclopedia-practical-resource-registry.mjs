import fs from 'node:fs';
import path from 'node:path';

// Transitional reader: existing registry plus independently maintained resource files.
export function readPracticalResourceRegistry(root=process.cwd()){
  const dir=path.join(root,'content','encyclopedia','downloads');
  const legacy=path.join(dir,'registry.json');
  const registry=fs.existsSync(legacy)?JSON.parse(fs.readFileSync(legacy,'utf8')):{schemaVersion:'1.0.0',resources:[]};
  if(registry.schemaVersion!=='1.0.0'||!Array.isArray(registry.resources)) throw new Error('Invalid practical resource registry');
  const records=new Map();
  function add(record,source){
    if(!record||typeof record.resourceId!=='string'||!record.resourceId.trim()) throw new Error('Missing resourceId: '+source);
    if(records.has(record.resourceId)) throw new Error('Duplicate resourceId: '+record.resourceId+' in '+source);
    records.set(record.resourceId,record);
  }
  for(const record of registry.resources) add(record,legacy);
  function walk(folder){
    if(!fs.existsSync(folder)) return;
    for(const entry of fs.readdirSync(folder,{withFileTypes:true})){
      const file=path.join(folder,entry.name);
      if(entry.isDirectory()) walk(file);
      else if(entry.isFile()&&entry.name.endsWith('.json')) add(JSON.parse(fs.readFileSync(file,'utf8')),file);
    }
  }
  walk(path.join(dir,'resources'));
  return {...registry,resources:[...records.values()].sort((a,b)=>a.resourceId<b.resourceId?-1:a.resourceId>b.resourceId?1:0)};
}
