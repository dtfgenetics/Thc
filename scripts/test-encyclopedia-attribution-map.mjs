#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root=fs.mkdtempSync(path.join(os.tmpdir(),'encyclopedia-visual-intake-fixture-'));
const scripts=['build-encyclopedia-teaching-visuals.mjs','filter-encyclopedia-visual-map-for-publication.mjs','lib/encyclopedia-visual-attribution.mjs','lib/encyclopedia-visual-release-scope.mjs'];
const mapDir='site/wordpress/education/encyclopedia';
const assets='site/wordpress/assets/infographics';
const generated=mapDir+'/all-visual-map-v1.json';
const output=mapDir+'/publishable-visual-map.generated.json';
const lessonId=n=>'THC-ENC-'+String(n).padStart(3,'0');
const lessons=Array.from({length:100},(_,i)=>({id:lessonId(i+1),number:i+1,title:'Fixture lesson '+(i+1)}));
const raster=n=>lessonId(n)+'_fixture.webp';
const put=(f,v)=>{
 const file=path.join(root,f);
 fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,typeof v==='string'?v:JSON.stringify(v));
};
const read=f=>JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));
const run=s=>spawnSync(process.execPath,['scripts/'+s],{cwd:root,encoding:'utf8',env:{...process.env,ENCYCLOPEDIA_VISUAL_RELEASE_MODE:'full'}});
try{
 for(const s of scripts)put('scripts/'+s,fs.readFileSync(new URL('./'+s,import.meta.url),'utf8'));
 put('scripts/lib/encyclopedia-registry.mjs','export function loadEncyclopediaRegistry(){return {totalCount:100};}');
 put('scripts/lib/encyclopedia-canonical-lessons.mjs','export function readCanonicalEncyclopediaLessons(){return '+JSON.stringify(lessons)+';}');
 const attribution={title:'Sample plate',creator:'Fixture author',sourcePage:'https://commons.wikimedia.org/wiki/File:Sample.jpg',
   licenseId:'CC-BY-4.0',modifications:'Resized.',caption:'Comparative species, not cannabis.'};
 const approved=lessons.slice(0,2).map((x,i)=>({id:x.id,title:x.title,assetPath:raster(i+1),...(i===0?{attribution}:{})}));
 for(let i=1;i<=100;i++)put(assets+'/'+raster(i),'Fixture raster bytes; only path presence is evaluated by these map scripts.');
 const mapFile=mapDir+'/volume01-visual-map.json';
 put(mapFile,{schemaVersion:1,items:approved});
 put('data/encyclopedia-approved-visual-alt-sources.json',{schemaVersion:1,items:approved.map(x=>({id:x.id,assetPath:x.assetPath,altSourceMap:'fixture-v6-visual-map.json'}))});
 put('site/wordpress/education/fixture-v6-visual-map.json',{schemaVersion:1,chapters:{fixture:approved.map(x=>({file:x.assetPath,alt:'Exact approved alt for '+x.id}))}});
 put(mapDir+'/full-420-production-batch.generated.json',{lessonFiles:lessons.map(x=>x.id.toLowerCase()+'.json')});
 const build=run(scripts[0]); assert.equal(build.status,0,build.stderr);
 const rows=read(generated).items;
 assert.equal(rows.length,100);
 assert.deepEqual(rows[0].attribution,attribution,'Exact attribution was lost between curated and generated maps');
 assert.equal(Object.hasOwn(rows[1],'attribution'),false,'Legacy first-party row gained a credit');
 assert.equal(rows.slice(2).filter(r=>r.assetKind==='generated-raster-review-pending').length,98);
 const filter=run(scripts[1]); assert.equal(filter.status,0,filter.stderr);
 assert.deepEqual(read(output).items.map(x=>[x.id,x.attribution]),[[lessonId(1),attribution],[lessonId(2),undefined]]);
 put(mapFile,{schemaVersion:1,items:[{...approved[0],attribution:{...attribution,licenseId:'unsupported'}},approved[1]]});
 fs.unlinkSync(path.join(root,generated));
 const bad=run(scripts[0]); assert.notEqual(bad.status,0);
 assert.match(bad.stderr,/unsupported visual attribution license/);
 assert.equal(fs.existsSync(path.join(root,generated)),false);
 console.log('PASS: 100 fixture lessons; 2 curated allowed, 98 held, exact credit survives both maps and invalid credit fails.');
} finally { fs.rmSync(root,{recursive:true,force:true}); }
