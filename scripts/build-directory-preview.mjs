import {writeFile,mkdir,cp} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {loadDirectoryPresentation,renderDirectoryGrid,directoryCSS,renderDirectoryHeader,directoryHeaderCSS} from './lib/directory-presentation.mjs';
const { directory: d, artwork } = await loadDirectoryPresentation();
const out=resolve(process.argv[2]||'.artifacts/directory-preview');
const escape=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const pages=[['home','DTF Seeds',[{tiles:d.home}]],['thc-lab','THC Lab',d.thcLab.groups],['game-hub','Game Hub',[{tiles:d.gameHub.tiles}]],['genetics','Genetics',[{tiles:d.genetics.tiles}]],['community','Community',[{tiles:d.community.tiles}]]];
await mkdir(out,{recursive:true});
await cp(new URL('../site/public-route-patch/directory-artwork/', import.meta.url), join(out, 'directory-artwork'), { recursive: true });
for(const [id,title,groups] of pages){
 const body=groups.map(g=>(g.label?'<h2>'+escape(g.label)+'</h2>':'')+renderDirectoryGrid(g.tiles,artwork)).join('');
 const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title><style>body{background:#061008;color:#f4f8f4;font:16px system-ui;margin:0}main,header{max-width:1200px;margin:auto;padding:16px}header{display:flex;align-items:center;justify-content:space-between;gap:12px}header a{color:#e2d19a;min-height:44px;display:inline-flex;align-items:center}h1{font-size:1.5rem;color:#e2d19a}h2{font-size:1rem;color:#a3b8a6}'+directoryCSS+directoryHeaderCSS+'</style>'+renderDirectoryHeader(title,d.header.searchRoute)+'<main>'+body+(id==='genetics'?'<p>Genetics subdirectories pending route verification.</p>':'')+'</main></html>';
 await writeFile(join(out,id+'.html'),html);
}
console.log('Generated '+pages.length+' directory previews in '+out);
