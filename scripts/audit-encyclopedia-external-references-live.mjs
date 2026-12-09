#!/usr/bin/env node
// Read-only verification of exact approved supplementary reference figures.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {loadApprovedReferences} from './lib/encyclopedia-external-references.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const unescapeHtml=s=>String(s).replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
const attr=(tag,key)=>tag.match(new RegExp('\\s'+key+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27)','i'))?.slice(1).find(v=>v!==undefined);
export function expectedReferenceUrl(row){
 const expected='site/wordpress/assets/infographics/external-references/'+row.lessonId+'/'+row.id+'.webp';
 if(!/^THC-ENC-\d{3}-FIG\d{2}$/.test(row.id)||row.lessonId!==row.id.split('-FIG')[0]||row.canonicalPath!==expected)throw Error('Invalid canonical reference path');
 return 'https://raw.githubusercontent.com/dtfgenetics/Thc/main/'+expected;
}
export function verifyReferenceFigure(html,row){
 const marker=/\bdata-thc-reference-id\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
 const ids=[...html.matchAll(marker)].map(m=>m[1]||m[2]);
 if(ids.filter(x=>x===row.id).length!==1)throw Error(row.id+': expected exactly one reference marker');
 const figures=[...html.matchAll(/<figure\b([^>]*)>([\s\S]*?)<\/figure\s*>/gi)].filter(m=>attr(m[1],'data-thc-reference-id')===row.id);
 if(figures.length!==1)throw Error(row.id+': missing marked figure');
 const inner=figures[0][2],imgs=inner.match(/<img\b[^>]*>/gi)||[];
 if(imgs.length!==1||unescapeHtml(attr(imgs[0],'src'))!==expectedReferenceUrl(row))throw Error(row.id+': unexpected displayed image URL');
 if(unescapeHtml(attr(imgs[0],'alt'))!==row.alt)throw Error(row.id+': image alt mismatch');
 const cap=inner.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption\s*>/i);
 if(!cap)throw Error(row.id+': missing caption');
 const visible=unescapeHtml(cap[1].replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ');
 for(const value of [row.caption,row.credit,row.license])if(!visible.includes(String(value).replace(/\s+/g,' ')))throw Error(row.id+': missing caption or attribution');
 const links=[...cap[1].matchAll(/<a\b[^>]*>/gi)].map(m=>unescapeHtml(attr(m[0],'href')));
 if(!links.includes(row.source)||(row.licenseHref&&!links.includes(row.licenseHref)))throw Error(row.id+': missing provenance link');
 return true;
}
export function verifyReferenceBytes(bytes,type,row){
 if(!String(type).toLowerCase().startsWith('image/webp')||bytes.subarray(0,4).toString()!=='RIFF'||bytes.subarray(8,12).toString()!=='WEBP')throw Error(row.id+': invalid public image type');
 if(bytes.length!==row.bytes||sha(bytes)!==row.sha256)throw Error(row.id+': public image bytes differ from approved source');
 return true;
}
async function get(url,max,type){
 const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000),headers:{Accept:type,'Cache-Control':'no-cache'}});
 if(!r.ok||!r.body)throw Error('HTTP '+r.status);
 const declared=Number(r.headers.get('content-length')||0);
 if(declared>max)throw Error('Response exceeds size limit');
 const chunks=[];let size=0;
 const reader=r.body.getReader();
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw Error('Response exceeds size limit');chunks.push(value);}}
 finally{await reader.cancel().catch(()=>{});}
 return {bytes:Buffer.concat(chunks),type:r.headers.get('content-type')||''};
}
async function main(){
 const args=process.argv.slice(2);
 if(args.some(a=>a!=='--live'))throw Error('Supported flag: --live');
 const groups=loadApprovedReferences(),rows=[...groups.values()].flat();
 const report={schemaVersion:1,mode:args.includes('--live')?'live':'plan',sourceRevision:process.env.GITHUB_SHA||null,expected:rows.length,verified:0,passed:false,status:'held_no_approved_assets',items:[],errors:[]};
 if(rows.length){
  report.status='ready_for_live_verification';
  if(args.includes('--live')){
   for(const [id,figures] of groups){
    const pageUrl='https://dtfseeds.com/learn/encyclopedia/'+id.toLowerCase()+'/';
    let html;
    try{
     const page=await get(pageUrl,5*1024*1024,'text/html');
     if(!page.type.toLowerCase().startsWith('text/html'))throw Error('Unexpected lesson response type');
     html=page.bytes.toString('utf8');
     if(!html.includes('data-thc-encyclopedia-id="'+id+'"'))throw Error('Missing canonical lesson identity');
    }catch(error){for(const row of figures)report.errors.push({id:row.id,error:String(error.message)});continue;}
    for(const row of figures){
     try{
      verifyReferenceFigure(html,row);
      const image=await get(expectedReferenceUrl(row),8*1024*1024,'image/webp');
      verifyReferenceBytes(image.bytes,image.type,row);
      report.items.push({id:row.id,lessonUrl:pageUrl,imageUrl:expectedReferenceUrl(row),sha256:row.sha256,bytes:row.bytes});
     }catch(error){report.errors.push({id:row.id,error:String(error.message)});}
    }
   }
   report.verified=report.items.length;
   report.passed=report.verified===report.expected&&report.errors.length===0;
   report.status=report.passed?'verified_live':'live_verification_failed';
  }
 }
 const out=process.env.ENCYCLOPEDIA_REFERENCE_LIVE_REPORT;
 if(out){fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');}
 console.log(JSON.stringify(report,null,2));
 if(args.includes('--live')&&!report.passed)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)await main();
