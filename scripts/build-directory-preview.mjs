import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {renderDirectoryGrid,directoryCSS} from './lib/directory-presentation.mjs';
const registry=JSON.parse(await readFile(new URL('../data/public-navigation.json',import.meta.url),'utf8'));
const d=registry.directoryPresentation;
const out=resolve(process.argv[2]||'.artifacts/directory-preview');
const escape=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const artworkPath=new URL('../data/directory-artwork.json',import.meta.url);
let artwork={};
try{artwork=JSON.parse(await readFile(artworkPath,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
const pages=[['home','DTF Seeds',[{tiles:d.home}]],['thc-lab','THC Lab',d.thcLab.groups],['game-hub','Game Hub',[{tiles:d.gameHub.tiles}]],['genetics','Genetics',[{tiles:d.genetics.tiles}]],['community','Community',[{tiles:d.community.tiles}]]];
await mkdir(out,{recursive:true});
for(const [id,title,groups] of pages){
 const body=groups.map(g=>(g.label?'<h2>'+escape(g.label)+'</h2>':'')+renderDirectoryGrid(g.tiles,artwork)).join('');
 const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title><style>body{background:#061008;color:#f4f8f4;font:16px system-ui;margin:0}main,header{max-width:1200px;margin:auto;padding:16px}header{display:flex;align-items:center;justify-content:space-between;gap:12px}header a{color:#e2d19a;min-height:44px;display:inline-flex;align-items:center}h1{font-size:1.5rem;color:#e2d19a}h2{font-size:1rem;color:#a3b8a6}'+directoryCSS+'</style><header><a href="/learn/search/" aria-label="Search directory"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg></a><h1>'+escape(title)+'</h1><a href="/">Home</a></header><main>'+body+(id==='genetics'?'<p>Genetics subdirectories pending route verification.</p>':'')+'</main></html>';
 await writeFile(join(out,id+'.html'),html);
}
console.log('Generated '+pages.length+' directory previews in '+out);
