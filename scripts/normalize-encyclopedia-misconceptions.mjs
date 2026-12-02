#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {splitMisconceptionPair,hasEmbeddedMisconceptionLabel} from './lib/encyclopedia-copy-pair.mjs';

// A punctuation-only migration. Do not invent corrections or guess at
// ambiguous sentence boundaries. The independent quality gate remains strict.
export function normalizeMisconception(value) {
  if (typeof value !== 'string') return {value,status:'review'};
  if (hasEmbeddedMisconceptionLabel(value)) return {value,status:'review'};
  if (splitMisconceptionPair(value)) return {value,status:'unchanged'};
  const match = value.match(/^([^.!?]+)\.\s+([A-Z][\s\S]+)$/);
  if (!match) return {value,status:'review'};
  const claim=match[1].trim(), correction=match[2].trim();
  if (claim.length<12 || correction.length<25 ||
      /^(?:see|refer to|consult|review) (?:the )?(?:lesson|evidence|context)\b/i.test(correction) ||
      !/\b(?:not|cannot|doesn't|does not|isn't|is not|aren't|are not|rather than|depends on|instead|may|can)\b/i.test(correction)) {
    return {value,status:'review'};
  }
  return {value:claim+': '+correction,status:'candidate'};
}

export function migrate(root,{write=false,approved=[]}={}) {
  if(!Array.isArray(approved)) throw Error('Approval file must be an array');
  const allowed=new Map();
  for(const entry of approved){
    if(!entry || typeof entry.lessonId!=='string' || !/^THC-ENC-\d{3}$/.test(entry.lessonId) ||
       !Number.isSafeInteger(entry.index) || entry.index<0 ||
       typeof entry.before!=='string' || typeof entry.after!=='string'){
      throw Error('Invalid approval entry');
    }
    const key=entry.lessonId+':'+entry.index;
    if(allowed.has(key)) throw Error('Duplicate approval entry: '+key);
    allowed.set(key,entry);
  }
  const report={schemaVersion:1,write,candidates:[],review:[],written:0};
  const enc=path.join(root,'content','encyclopedia');
  const files=[];
  for(let i=1;i<=21;i++){
    const dir=path.join(enc,'volume-'+String(i).padStart(2,'0'),'lessons');
    if(!fs.existsSync(dir)) continue;
    for(const name of fs.readdirSync(dir).filter(x=>/^thc-enc-\d{3}\.json$/.test(x)).sort()){
      const file=path.join(dir,name),lesson=JSON.parse(fs.readFileSync(file,'utf8'));
      let changed=false;
      for(const [index,before] of (Array.isArray(lesson.misconceptions)?lesson.misconceptions:[]).entries()){
        const result=normalizeMisconception(before);
        if(result.status==='unchanged') continue;
        const row={lessonId:lesson.id,index,before,after:result.value};
        const key=lesson.id+':'+index;
        if(result.status==='review'){report.review.push(row);continue;}
        report.candidates.push(row);
        const approval=allowed.get(key);
        if(write&&approval&&approval.before===before&&approval.after===result.value){
          lesson.misconceptions[index]=result.value;changed=true;report.written++;allowed.delete(key);
        }
      }
      if(changed)files.push({file,content:JSON.stringify(lesson,null,2)+'\n'});
    }
  }
  if(write&&allowed.size)throw Error('Stale or unmatched approval entries; no files written');
  for(const item of files)fs.writeFileSync(item.file,item.content);
  return report;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const args=process.argv.slice(2),write=args.includes('--write');
  const i=args.indexOf('--approved');
  if(write&&(i<0||!args[i+1]))throw Error('--write requires --approved <reviewed JSON array>');
  const approved=write?JSON.parse(fs.readFileSync(args[i+1],'utf8')):[];
  if(!Array.isArray(approved))throw Error('Approval file must be an array');
  console.log(JSON.stringify(migrate(process.cwd(),{write,approved}),null,2));
}
