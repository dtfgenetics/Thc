#!/usr/bin/env node
// Staging only; SVG originals are never executed or embedded.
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
  ],
  [
    "THC-ENC-061-FIG01",
    "File:Elodea cells under microscope.jpg",
    "CC BY-SA 4.0",
    "~delta",
    "plant-cells-thc-enc-061.json"
  ],
  [
    "THC-ENC-062-FIG01",
    "File:Chloroplast in leaf of Anemone sp TEM 12000x.png",
    "CC BY-SA 3.0",
    "and3k and caper437",
    "chloroplasts-thc-enc-062.json"
  ],
  [
    "THC-ENC-062-FIG02",
    "File:Chloroplast in leaf of Anemone sp TEM 85000x.png",
    "CC BY-SA 3.0",
    "and3k and caper437",
    "chloroplasts-thc-enc-062.json"
  ],
  [
    "THC-ENC-063-FIG01",
    "File:Light reaction.png",
    "CC BY-SA 4.0",
    "ELaurent (EunLau)",
    "light-reactions-thc-enc-063.json"
  ],
  [
    "THC-ENC-064-FIG01",
    "File:Calvin cycle.svg",
    "CC BY-SA 3.0",
    "Yikrazuul",
    "calvin-cycle-thc-enc-064.json"
  ],
  [
    "THC-ENC-066-FIG01",
    "File:Simplified photorespiration diagram.svg",
    "CC BY-SA 3.0",
    "Rachel Purdon; vectorized by GKFX",
    "photorespiration-thc-enc-066.json"
  ],
  [
    "THC-ENC-067-FIG01",
    "File:Mitochondrial ETC.svg",
    "CC0",
    "CheckNineEight",
    "cellular-respiration-thc-enc-067.json"
  ],
  [
    "THC-ENC-068-FIG01",
    "File:Stomata labeled image.png",
    "CC0",
    "Zero5043",
    "stomata-thc-enc-068.json"
  ],
  [
    "THC-ENC-068-FIG02",
    "File:Stoma with Accompanying Guard Cells.jpg",
    "CC BY-SA 3.0",
    "Charles Tschirhart",
    "stomata-thc-enc-068.json"
  ],
  [
    "THC-ENC-041-FIG01",
    "File:Microscope image.jpg",
    "CC BY 4.0",
    "Kalsums",
    "root-meristem-thc-enc-041.json"
  ],
  [
    "THC-ENC-042-FIG01",
    "File:Arabidopsis root hairs.jpg",
    "CC BY 4.0",
    "G Lens Microscopist, Megan Gerber",
    "root-hairs-thc-enc-042.json"
  ],
  [
    "THC-ENC-044-FIG01",
    "File:Iris sp. root cross-sectional preparation in the microscope.jpg",
    "CC0",
    "Mariabrbr",
    "root-water-pathways-thc-enc-044.json"
  ],
  [
    "THC-ENC-048-FIG01",
    "File:Vesicular Arbuscular Mycorrhizae 40X0031 01.jpg",
    "CC BY 4.0",
    "Rajarshi Rit",
    "mycorrhizal-associations-thc-enc-048.json"
  ],
  [
    "THC-ENC-010-FIG04",
    "File:Xylem and phloem tissue.jpg",
    "CC BY 4.0",
    "Ranya Kaushik",
    "stem-vascular-thc-enc-010.json"
  ]
];
function canonicalMediaUrl(title,thumbnail=false){
 if(typeof title!=="string"||!title.startsWith("File:"))throw Error("Invalid Commons file title");
 const file=title.slice(5).replaceAll(" ","_");
 if(!file||/[\/\\\x00-\x1f:#?%]/.test(file)||!/\.(jpe?g|png|svg)$/i.test(file))throw Error("Unsafe Commons file title");
 if(thumbnail&&!file.toLowerCase().endsWith(".svg"))throw Error("Expected SVG title");
 const hash=crypto.createHash("md5").update(file,"utf8").digest("hex");
 const name=encodeURIComponent(file),dir=hash[0]+"/"+hash.slice(0,2)+"/"+name;
 const base="https://upload.wikimedia.org/wikipedia/commons/";
 return thumbnail?base+"thumb/"+dir+"/1280px-"+name+".png":base+dir;
}
function selectImage(body,title,license){
 const pages=body?.query?.pages;
 if(!Array.isArray(pages)||pages.length!==1||pages[0].missing||pages[0].title!==title)throw Error("Unexpected file identity");
 const i=pages[0].imageinfo?.[0];
 if(!i||i.extmetadata?.LicenseShortName?.value!==license)throw Error('License mismatch: expected '+license+'; received '+String(i?.extmetadata?.LicenseShortName?.value||'missing').slice(0,80));
 if(!["Public domain","CC0","CC BY-SA 3.0","CC BY-SA 4.0","CC BY 4.0"].includes(license))throw Error("Disallowed license");
 const originalUrl=canonicalMediaUrl(title);
 const mime=title.toLowerCase().endsWith(".svg")?"image/svg+xml":title.toLowerCase().endsWith(".png")?"image/png":"image/jpeg";
 if(i.mime!==mime||!Number.isSafeInteger(i.size)||i.size<5||i.size>8*1024*1024||!Number.isSafeInteger(i.width)||!Number.isSafeInteger(i.height)||i.width<1||i.height<1||i.width*i.height>25000000)throw Error("Invalid image metadata");
 const thumburl=mime==="image/svg+xml"?canonicalMediaUrl(title,true):undefined;
 return {...i,url:originalUrl,thumburl};
}
function validateRaster(bytes,mime,size){
 if((size!==undefined&&bytes.length!==size)||bytes.length<5)throw Error("Byte count mismatch");
 if(mime==="image/jpeg"){
  if(bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)throw Error("JPEG signature mismatch");
 }else if(mime==="image/png"){
  const sig=[137,80,78,71,13,10,26,10],end=[0,0,0,0,73,69,78,68,174,66,96,130];
  if(bytes.length<45||!sig.every((v,i)=>bytes[i]===v)||!end.every((v,i)=>bytes[bytes.length-12+i]===v)||String.fromCharCode(...bytes.slice(12,16))!=="IHDR")throw Error("PNG signature mismatch");
  const width=bytes[16]*16777216+bytes[17]*65536+bytes[18]*256+bytes[19],height=bytes[20]*16777216+bytes[21]*65536+bytes[22]*256+bytes[23];
  if(width<1||height<1||width*height>25000000)throw Error("PNG dimensions exceed limit");
 }else throw Error("Unsupported raster");
}
function test(){
 let passed=0;const ok=x=>{if(!x)throw Error("Assertion failed");passed++};const rejects=f=>{let caught=false;try{f()}catch{caught=true}ok(caught)};
 const title="File:test.jpg",license="CC0";
 const fixture=(name=title,mime="image/jpeg")=>({query:{pages:[{title:name,imageinfo:[{url:"http://upload.wikimedia.org/wikipedia/commons/a/ab/test.jpg?download=1",mime,size:5,width:5,height:5,extmetadata:{LicenseShortName:{value:license}}}]}]}});
 ok(selectImage(fixture(),title,license).size===5);
 for(const [key,value] of [["mime","text/html"],["size",9000000],["width",0],["height",99999999],["extmetadata",{LicenseShortName:{value:"CC BY-NC"}}]]){const j=fixture();j.query.pages[0].imageinfo[0][key]=value;rejects(()=>selectImage(j,title,license))}
 const j=fixture();j.query.pages[0].title="File:wrong.jpg";rejects(()=>selectImage(j,title,license));
 validateRaster(Uint8Array.from([255,216,255,255,217]),"image/jpeg",5);ok(true);
 rejects(()=>validateRaster(Uint8Array.from([255,216,255,255,217]),"image/jpeg",6));
 rejects(()=>validateRaster(Uint8Array.from([0,216,255,255,217]),"image/jpeg",5));
 rejects(()=>validateRaster(Uint8Array.from([255,216,255,255,0]),"image/jpeg",5));
 const png=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,8,2,0,0,0,0,0,0,0,0,0,0,0,73,69,78,68,174,66,96,130]);
 validateRaster(png,"image/png",png.length);ok(true);
 const bad=png.slice();bad[16]=255;rejects(()=>validateRaster(bad,"image/png"));
 rejects(()=>validateRaster(png.slice(0,-1),"image/png"));
 const svg=fixture("File:test.svg","image/svg+xml");
 svg.query.pages[0].imageinfo[0].thumburl="https://evil.example/test.png";
 const selected=selectImage(svg,"File:test.svg",license);
 ok(selected.mime==="image/svg+xml");ok(selected.thumburl.startsWith("https://upload.wikimedia.org/wikipedia/commons/thumb/"));ok(selected.thumburl.endsWith("/1280px-test.svg.png"));
 ok(selectImage(fixture("File:test.png","image/png"),"File:test.png",license).mime==="image/png");
 ok(canonicalMediaUrl("File:Spelterini Blüemlisalp.jpg")==="https://upload.wikimedia.org/wikipedia/commons/a/ae/Spelterini_Bl%C3%BCemlisalp.jpg");
 const malicious=fixture();malicious.query.pages[0].imageinfo[0].url="https://evil.example/image.jpg";
 ok(selectImage(malicious,title,license).url===canonicalMediaUrl(title));
 ok(selectImage(fixture(),title,license).url===canonicalMediaUrl(title));
 ok(!selectImage(fixture(),title,license).url.includes("?"));
 rejects(()=>canonicalMediaUrl("File:../test.jpg"));
 rejects(()=>canonicalMediaUrl("File:foo%2fbar.jpg"));
 rejects(()=>canonicalMediaUrl("File:test.jpg?redirect=evil"));
 rejects(()=>canonicalMediaUrl("File:https://evil.example/test.jpg"));
 rejects(()=>canonicalMediaUrl("File:test.html"));
 rejects(()=>canonicalMediaUrl("File:test.jpg",true));
 ok(canonicalMediaUrl("File:Arabidopsis root hairs.jpg")==="https://upload.wikimedia.org/wikipedia/commons/0/03/Arabidopsis_root_hairs.jpg");
 return passed;
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function retrieve(url,max,accept){
 const host=new URL(url).hostname;
 for(let attempt=0;attempt<4;attempt++){
  await delay(1000);
  let r;
  try {r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(45000),headers:{'User-Agent':'DTFSeeds-Education-Reference-Importer/1.0 (https://dtfseeds.com/)',Accept:accept}});} catch(e){throw Error('Request to '+host+' failed: '+(e.cause?.code||e.name||'unknown'));}
  if(r.status===429||r.status===503){
   const raw=r.headers.get('retry-after');
   const ms=raw&&/^\d+$/.test(raw)?Number(raw)*1000:raw?Math.max(0,Date.parse(raw)-Date.now()):10000*2**attempt;
   await r.body?.cancel().catch(()=>{});
   if(attempt===3||!Number.isFinite(ms)||ms>120000)throw Error(host+' HTTP '+r.status+' (retry deferred)');
   await delay(Math.max(10000,ms));continue;
  }
  if(!r.ok||!r.body)throw Error(host+' HTTP '+r.status);
  const reader=r.body.getReader(),chunks=[];let n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max)throw Error('Response exceeds byte limit');chunks.push(value);}}
  finally{await reader.cancel().catch(()=>{});}
  return Buffer.concat(chunks);
 }
 throw Error('Retry budget exhausted');
}
async function main(){
 if(process.argv.includes('--self-test')){console.log(test()+' fixture assertions passed');return;}
 const resumeArg=process.argv.find(x=>x.startsWith('--resume='));
 const resume=resumeArg?path.resolve(resumeArg.slice(9)):null;
 const previous=resume?JSON.parse(await fs.readFile(path.join(resume,'manifest.json'),'utf8')):null;
 const root=process.cwd(),parent=path.join(root,'build','encyclopedia-open-references'),target=path.join(parent,'commons-017-068');
 await fs.mkdir(parent,{recursive:true});const stage=await fs.mkdtemp(path.join(parent,'.import-'));const rows=[],failures=[];
 try{
  for(const [id,title,license,credit,recordName] of sources){
   try{
    const record=JSON.parse(await fs.readFile(path.join(root,'content','encyclopedia','visual-placement-candidates',recordName),'utf8'));
    const fig=record.figures.find(f=>f.id===id);
    if(!fig||fig.credit!==credit||record.lessonId!==id.split('-FIG')[0]||(fig.commonsFile&&fig.commonsFile!==title))throw Error('Placement mismatch: '+id);
    const prior=previous?.assets?.find(x=>x.id===id);
    if(prior&&prior.source===fig.source&&prior.credit===credit&&prior.license===license&&prior.originalUrl===canonicalMediaUrl(title)&&prior.file===id+(title.toLowerCase().endsWith('.jpg')||title.toLowerCase().endsWith('.jpeg')?'.jpg':'.png')){
     const bytes=await fs.readFile(path.join(resume,prior.file));
     if(bytes.length===prior.bytes&&bytes.length<=8*1024*1024&&crypto.createHash('sha256').update(bytes).digest('hex')===prior.sha256){
      validateRaster(bytes,prior.file.endsWith('.jpg')?'image/jpeg':'image/png',prior.bytes);
      await fs.writeFile(path.join(stage,prior.file),bytes,{flag:'wx'});
      rows.push({...prior,caption:fig.caption,alt:fig.alt,placement:fig.placement,scientificAccuracyApproved:false,publicationAuthorized:false});
      console.log('Reused hash-verified source '+id);continue;
     }
    }
    const api=new URL('https://commons.wikimedia.org/w/api.php');
    api.search=new URLSearchParams({action:'query',format:'json',formatversion:'2',prop:'imageinfo',iiprop:'url|size|mime|extmetadata',iiurlwidth:'1280',titles:title});
    const metadata=JSON.parse(await retrieve(api,1024*1024,'application/json'));
    if(metadata.error)throw Error('Commons API error: '+String(metadata.error.code||'unknown').slice(0,80));
    const info=selectImage(metadata,title,license);
    const vector=info.mime==='image/svg+xml',mime=vector?'image/png':info.mime;
    const downloadUrl=vector?info.thumburl:info.url;
    const bytes=await retrieve(downloadUrl,8*1024*1024,mime);validateRaster(bytes,mime,vector?undefined:info.size);
    const name=id+(mime==='image/png'?'.png':'.jpg');await fs.writeFile(path.join(stage,name),bytes,{flag:'wx'});
    rows.push({id,file:name,source:fig.source,originalUrl:info.url,downloadUrl,credit,license,licenseUrl:fig.licenseUrl||info.extmetadata?.LicenseUrl?.value||null,bytes:bytes.length,sourceWidth:info.width,sourceHeight:info.height,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),modifications:vector?'Commons raster rendering of source SVG; adaptation retains source license':'None; original raster',caption:fig.caption,alt:fig.alt,placement:fig.placement,scientificAccuracyApproved:false,publicationAuthorized:false});
   }catch(e){const error=String(e.message||e);failures.push({id,error});console.error(id+': '+error);}
  }
  await fs.writeFile(path.join(stage,'manifest.json'),JSON.stringify({schemaVersion:1,stage:'external-reference-candidate',publicationAuthorized:false,complete:failures.length===0,assets:rows,failures},null,2)+'\n',{flag:'wx'});
  await fs.rename(stage,target);console.log('Staged '+rows.length+' references; '+failures.length+' failures in '+target);
  if(failures.length)process.exitCode=1;
 }catch(e){await fs.rm(stage,{recursive:true,force:true});throw e;}
}
await main();
