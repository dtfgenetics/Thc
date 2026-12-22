#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {renderVisualCredit} from './lib/encyclopedia-visual-attribution.mjs';

const root=fs.mkdtempSync(path.join(os.tmpdir(),'thc-wordpress-visual-parity-'));
const script=path.join(path.dirname(fileURLToPath(import.meta.url)),'audit-wordpress-encyclopedia-visual-parity.mjs');
const publisher=fs.readFileSync(new URL('./attach-wordpress-encyclopedia-visuals.mjs',import.meta.url),'utf8');
const figureTemplate=publisher.slice(publisher.indexOf('function visualBlock('),publisher.indexOf('function nextContent('));
assert.match(figureTemplate,/<img\b[^>]*src="\$\{src\}"[^>]*loading="lazy"[^>]*data-no-lazy="1"/,
  'Encyclopedia figures must keep their native lazy loading and direct, script-independent image source.');

const filename='THC-ENC-041_Scientific_Root_Anatomy.jpg';
const source=Buffer.from('ffd8ff0046495854555245','hex');
const hash=crypto.createHash('sha256').update(source).digest('hex');
const asset=path.join(root,'site/wordpress/assets/infographics',filename);
const report=path.join(root,'publisher.json');
const evidence=path.join(root,'audit.json');
const map=path.join(root,'map.json');
const alt='Root tip & division zones';
const placeholder='data:image/gif;base64,R0lGODdhAQABAPAAAMPDwwAAACwAAAAAAQABAAACAkQBADs=';
fs.mkdirSync(path.dirname(asset),{recursive:true});
fs.writeFileSync(asset,source);
let imageBytes=source,imageMime='image/jpeg',markerEnabled=true,imageStatus=200,render=null;
const server=http.createServer((req,res)=>{
  if(req.url==='/uploads/'+filename){
    res.writeHead(imageStatus,{'Content-Type':imageMime});res.end(imageBytes);return;
  }
  if(req.url==='/learn/encyclopedia/thc-enc-041/'){
    const marker=markerEnabled?'data-thc-lesson-visual-id="THC-ENC-041"':'';
    res.writeHead(200,{'Content-Type':'text/html'});
    const url='http://127.0.0.1:'+server.address().port+'/uploads/'+filename;
    res.end('<html><figure '+marker+'>'+(render?.(url)??'<img src="'+url+'" alt="Root tip &amp; division zones">')+'</figure></html>');
    return;
  }
  res.writeHead(404);res.end();
});
const run=env=>new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[script],{cwd:root,env:{...process.env,...env}});
  let stdout='',stderr='';
  child.stdout.on('data',x=>stdout+=x);
  child.stderr.on('data',x=>stderr+=x);
  child.on('error',reject);
  child.on('close',code=>resolve({code,stdout,stderr}));
});
try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const record={id:'THC-ENC-041',assetPath:filename,assetSha256:hash,link:base+'/learn/encyclopedia/thc-enc-041/',mediaSourceUrl:base+'/uploads/'+filename,storedContentVerified:true};
  const save=(updated)=>fs.writeFileSync(report,JSON.stringify({updated,lessonVisualsAttached:updated.length}));
  fs.writeFileSync(map,JSON.stringify({items:[{id:record.id,assetPath:filename,altText:alt}]}));
  const env={ENCYCLOPEDIA_VISUAL_MAP:map,ENCYCLOPEDIA_VISUAL_PUBLICATION_REPORT:report,ENCYCLOPEDIA_VISUAL_ALLOW_LOCALHOST:'1',ENCYCLOPEDIA_VISUAL_LIVE_AUDIT_REPORT:evidence};
  save([record]);
  let result=await run(env);
  assert.equal(result.code,0,`Expected full page and image verification PASS: ${result.stderr} ${result.stdout}`);

  let audit=JSON.parse(fs.readFileSync(evidence,'utf8'));
  assert.deepEqual(audit.summary,{expected:1,verified:1,failures:0,passed:true});

  const attribution={title:'Reference & Plate',creator:'A < B',sourcePage:'https://commons.wikimedia.org/wiki/File:Reference.jpg',
    licenseId:'CC-BY-SA-3.0',modifications:'Resized and encoded as WebP.',caption:'Comparative example; not a cannabis specimen.'};
  const approved={id:record.id,assetPath:filename,altText:alt,attribution};
  fs.writeFileSync(map,JSON.stringify({items:[approved]}));
  assert.notEqual((await run(env)).code,0,'Publisher must not certify a missing credit');
  const credit=renderVisualCredit(approved);
  const renderPublisherFigure=new Function('esc','renderVisualCredit',figureTemplate+'\nreturn visualBlock;')(
    s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;'),renderVisualCredit);
  const rendered=renderPublisherFigure({item:{...approved,title:'Root tip'},media:{source_url:record.mediaSourceUrl}});
  assert.ok(rendered.includes(credit+'</figcaption>'),'Publisher must place credit in visitor-facing figcaption');
  assert.match(credit,/Reference &amp; Plate/);
  assert.match(credit,/A &lt; B/);
  assert.ok(credit.includes('<a href="https://creativecommons.org/licenses/by-sa/3.0/">'));
  const img=url=>'<img src="'+url+'" alt="Root tip &amp; division zones">';
  render=url=>img(url)+'<figcaption>Comparison'+credit+'</figcaption>';
  assert.equal((await run(env)).code,0,'Exact credit inside figure caption failed');
  render=url=>img(url)+credit+'<figcaption>Credit outside the caption</figcaption>';
  assert.notEqual((await run(env)).code,0,'Credit outside figcaption passed');
  render=url=>img(url)+'<figcaption>'+credit.replace('A &lt; B','Another author')+'</figcaption>';
  assert.notEqual((await run(env)).code,0,'Wrong creator passed');
  render=url=>img(url)+'<figcaption>'+credit.replace('Resized and encoded as WebP.','')+'</figcaption>';
  assert.notEqual((await run(env)).code,0,'Missing change notice passed');
  assert.throws(()=>renderVisualCredit({...approved,attribution:{...attribution,sourcePage:'https://untrusted.invalid/wiki/File:Reference.jpg'}}),/Wikimedia Commons/);
  assert.throws(()=>renderVisualCredit({...approved,attribution:{...attribution,licenseId:'unknown'}}),/unsupported/);
  assert.match(renderVisualCredit({...approved,attribution:{...attribution,licenseId:'PD-author'}}),/Public domain/);
  assert.ok(renderVisualCredit({...approved,attribution:{...attribution,licenseId:'CC0-1.0'}}).includes('<a href="https://creativecommons.org/publicdomain/zero/1.0/">'));
  assert.ok(renderVisualCredit({...approved,attribution:{...attribution,licenseId:'CC-BY-SA-4.0'}}).includes('<a href="https://creativecommons.org/licenses/by-sa/4.0/">'));
  assert.ok(renderVisualCredit({...approved,attribution:{...attribution,licenseId:'CC-BY-4.0'}}).includes('<a href="https://creativecommons.org/licenses/by/4.0/">'));
  render=null;
  fs.writeFileSync(map,JSON.stringify({items:[{id:record.id,assetPath:filename,altText:alt}]}));
  render=url=>'<img data-lazyloaded="1" src="'+placeholder+'" data-src="'+url+'" alt="Root tip &amp; division zones">';
  assert.notEqual((await run(env)).code,0,'A script-dependent placeholder is not proof that an approved image is displayed');
  render=url=>'<img src="'+url+'" alt="Generic diagram">';
  assert.notEqual((await run(env)).code,0,'Wrong alternative text passed');
  render=url=>'<img src="'+placeholder+'" data-src="'+url+'" alt="Root tip &amp; division zones">';
  assert.notEqual((await run(env)).code,0,'Unverified placeholder pattern passed');
  render=url=>'<img data-lazyloaded="1" src="'+placeholder+'" data-src="'+url+'.different" alt="Root tip &amp; division zones">';
  assert.notEqual((await run(env)).code,0,'Wrong lazy-loaded image passed');
  render=url=>'<img src="'+url+'" srcset="'+url+'.different 2x" alt="Root tip &amp; division zones">';
  assert.notEqual((await run(env)).code,0,'Unverified image candidate passed');
  render=null;
  fs.writeFileSync(map,JSON.stringify({items:[{id:record.id,assetPath:'different.jpg',altText:alt}]}));
  assert.notEqual((await run(env)).code,0,'A different asset in the approved map passed');
  fs.writeFileSync(map,JSON.stringify({items:[]}));
  assert.notEqual((await run(env)).code,0,'An incomplete approved map passed');
  fs.writeFileSync(map,JSON.stringify({items:[{id:record.id,assetPath:filename,altText:alt}]}));
  imageBytes=Buffer.concat([source,Buffer.from('tampered')]);
  assert.notEqual((await run(env)).code,0,'Modified public image passed');
  imageBytes=source;imageMime='text/html';
  assert.notEqual((await run(env)).code,0,'Bad MIME passed');
  imageMime='image/jpeg';imageStatus=404;
  assert.notEqual((await run(env)).code,0,'Missing image passed');
  imageStatus=200;markerEnabled=false;
  assert.notEqual((await run(env)).code,0,'Missing lesson figure marker passed');
  markerEnabled=true;
  save([{...record,assetSha256:'0'.repeat(64)}]);
  assert.notEqual((await run(env)).code,0,'Forged publication SHA passed');
  save([record,record]);
  assert.notEqual((await run(env)).code,0,'Duplicate publisher rows passed');
  save([{...record,mediaSourceUrl:'https://attacker.example/uploads/'+filename}]);
  assert.notEqual((await run(env)).code,0,'Untrusted image origin passed');
  save([]);
  assert.notEqual((await run(env)).code,0,'Empty publication proof passed');
  console.log('WordPress visual live parity PASS: direct images, exact descriptions, and visible credits matched; missing or altered credits, placeholders, wrong alternative text or sources, tampered bytes, missing image/figure, bad MIME, forged hash, duplicate rows, untrusted host and empty proof rejected.');
}finally{
  await new Promise(resolve=>server.close(resolve));
  fs.rmSync(root,{recursive:true,force:true});
}
