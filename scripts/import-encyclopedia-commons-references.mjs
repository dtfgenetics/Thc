#!/usr/bin/env node
// Staging only: no scientific or publication approval.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
const sources=[
  [
    "THC-ENC-017-FIG01",
    "File:Cannabis female.jpg",
    "Public domain",
    "Rotbuche",
    "female-flower-thc-enc-017.json"
  ],
  [
    "THC-ENC-017-FIG02",
    "File:Cannabis bloom.JPG",
    "CC0",
    "Rob Duval",
    "female-flower-thc-enc-017.json"
  ],
  [
    "THC-ENC-018-FIG01",
    "File:Marijuana Pistil.jpg",
    "Public domain",
    "Psychonaught",
    "wind-pollination-thc-enc-018.json"
  ],
  [
    "THC-ENC-019-FIG01",
    "File:Trichomes.jpg",
    "Public domain",
    "Psychonaught",
    "trichome-classes-thc-enc-019.json"
  ]
];
function selectImage(body,title,license){
 const pages=body?.query?.pages;
 if(!Array.isArray(pages)||pages.length!==1||pages[0].missing||pages[0].title!==title)throw Error("Unexpected file identity");
 const i=pages[0].imageinfo?.[0];
 if(!i||i.extmetadata?.LicenseShortName?.value!==license)throw Error("License mismatch");
 if(typeof i.url!=="string"||!/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/[0-9a-f]\/[0-9a-f]{2}\/[A-Za-z0-9_.%()-]+$/.test(i.url))throw Error("Unexpected download URL");
 if(i.mime!=="image/jpeg"||!Number.isSafeInteger(i.size)||i.size<5||i.size>8*1024*1024||!Number.isSafeInteger(i.width)||!Number.isSafeInteger(i.height)||i.width<1||i.height<1||i.width*i.height>25000000)throw Error("Invalid image metadata");
 return i;
}
function validateBytes(bytes,size){
 if(bytes.length!==size||bytes.length<5||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)throw Error("JPEG signature or byte count mismatch");
}
function test(){
 const title="File:test.jpg",license="CC0";
 const fixture=()=>({query:{pages:[{title,imageinfo:[{url:"https://upload.wikimedia.org/wikipedia/commons/a/ab/test.jpg",mime:"image/jpeg",size:5,width:5,height:5,extmetadata:{LicenseShortName:{value:license}}}]}]}});
 let passed=0;const ok=v=>{if(!v)throw Error("Assertion failed");passed++};
 const rejects=f=>{let caught=false;try{f()}catch{caught=true}ok(caught)};
 ok(selectImage(fixture(),title,license).size===5);
 for(const [key,value] of [["url","https://evil.example/image.jpg"],["url","http://upload.wikimedia.org/wikipedia/commons/a/ab/a.jpg"],["url","https://upload.wikimedia.org:444/wikipedia/commons/a/ab/a.jpg"],["mime","text/html"],["size",9000000],["width",0],["height",99999999],["extmetadata",{LicenseShortName:{value:"CC BY-NC"}}]]){const j=fixture();j.query.pages[0].imageinfo[0][key]=value;rejects(()=>selectImage(j,title,license))}
 const j=fixture();j.query.pages[0].title="File:wrong.jpg";rejects(()=>selectImage(j,title,license));
 validateBytes(Uint8Array.from([255,216,255,255,217]),5);ok(true);
 rejects(()=>validateBytes(Uint8Array.from([255,216,255,255,217]),6));
 rejects(()=>validateBytes(Uint8Array.from([0,216,255,255,217]),5));
 rejects(()=>validateBytes(Uint8Array.from([255,216,255,255,0]),5));
 return passed;
}
async function retrieve(url,max,accept){
 const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(45000),headers:{'User-Agent':'DTFSeeds-Education-Reference-Importer/1.0 (https://dtfseeds.com/)',Accept:accept}});
 if(!r.ok||!r.body)throw Error('HTTP '+r.status);
 const reader=r.body.getReader(),chunks=[];let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max)throw Error('Response exceeds byte limit');chunks.push(value);}}
 finally{await reader.cancel().catch(()=>{});}
 return Buffer.concat(chunks);
}
async function main(){
 if(process.argv.includes('--self-test')){console.log(test()+' fixture assertions passed');return;}
 const root=process.cwd(),parent=path.join(root,'build','encyclopedia-open-references'),target=path.join(parent,'commons-017-019');
 await fs.mkdir(parent,{recursive:true});const stage=await fs.mkdtemp(path.join(parent,'.import-'));const rows=[];
 try{
  for(const [id,title,license,credit,recordName] of sources){
   const record=JSON.parse(await fs.readFile(path.join(root,'content','encyclopedia','visual-placement-candidates',recordName),'utf8'));
   const fig=record.figures.find(f=>f.id===id);
   if(!fig||fig.credit!==credit||record.lessonId!==id.split('-FIG')[0])throw Error('Placement mismatch: '+id);
   const api=new URL('https://commons.wikimedia.org/w/api.php');
   api.search=new URLSearchParams({action:'query',format:'json',formatversion:'2',prop:'imageinfo',iiprop:'url|size|mime|extmetadata',titles:title});
   const info=selectImage(JSON.parse(await retrieve(api,1024*1024,'application/json')),title,license);
   const bytes=await retrieve(info.url,8*1024*1024,'image/jpeg');validateBytes(bytes,info.size);
   const name=id+'.jpg';await fs.writeFile(path.join(stage,name),bytes,{flag:'wx'});
   rows.push({id,file:name,source:fig.source,downloadUrl:info.url,credit,license,licenseUrl:info.extmetadata?.LicenseUrl?.value||null,bytes:bytes.length,width:info.width,height:info.height,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),caption:fig.caption,alt:fig.alt,placement:fig.placement,scientificAccuracyApproved:false,publicationAuthorized:false});
  }
  await fs.writeFile(path.join(stage,'manifest.json'),JSON.stringify({schemaVersion:1,stage:'external-reference-candidate',publicationAuthorized:false,assets:rows},null,2)+'\n',{flag:'wx'});
  await fs.rename(stage,target);console.log('Staged '+rows.length+' source images in '+target);
 }catch(e){await fs.rm(stage,{recursive:true,force:true});throw e;}
}
await main();
