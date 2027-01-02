import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,cp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {loadDirectoryPresentation,renderDirectorySection,renderDirectoryGrid,renderDirectoryHeader,directoryCSS,renderLabOverview} from '../lib/directory-presentation.mjs';
const registry=JSON.parse(await readFile(new URL('../../data/public-navigation.json',import.meta.url),'utf8'));
test('home has six distinct public destinations and no commerce',()=>{
 const tiles=registry.directoryPresentation.home;
 assert.equal(tiles.length,6);
 assert.equal(new Set(tiles.map(t=>t.route)).size,6);
 assert.ok(tiles.every(t=>t.parent==='home'&&t.keywords.length&& !/^\/(shop|cart|checkout|product)\b/.test(t.route)));
});
test('public game directory preserves registry status and routes',()=>{
 const expected=registry.games.filter(g=>g.public===true&&g.route).map(g=>g.route).sort();
 assert.deepEqual(registry.directoryPresentation.gameHub.tiles.map(t=>t.route).sort(),expected);
});
test('renderer escapes text and separates decorative image from label',()=>{
 const html=renderDirectoryGrid([{label:'A & B',route:'/learn/',artwork:'lab'}],{lab:'/assets/lab.webp'});
 assert.ok(html.includes('A &amp; B'));
 assert.ok(html.includes('alt=""'));
 assert.ok(html.includes('href="/learn/"'));
 assert.throws(()=>renderDirectoryGrid([{label:'Bad',route:'javascript:alert(1)'}]));
});

test('all directory headers use canonical search and accessible navigation',()=>{
 for(const title of ['DTF Seeds','THC Lab','Game Hub','Genetics','Community']){
  const html=renderDirectoryHeader(title,registry.directoryPresentation.header.searchRoute);
  assert.match(html, /href="\/learn\/search\/" aria-label="Search directory"/);
  assert.ok(html.indexOf('Search directory')<html.indexOf('<h1>'));
  assert.ok(html.includes('<h1>'+title+'</h1>'));
  assert.match(html,/href="\/" aria-label="Home"/);
 }
 assert.throws(()=>renderDirectoryHeader('Invalid','https://example.com'));
});
test('artwork paths reject external and non-WebP sources',()=>{
 const tiles=[{label:'Lab',route:'/learn/',artwork:'lab'}];
 for(const path of ['https://example.com/lab.webp','/assets/lab.png','/assets/../lab.webp']){
  assert.throws(()=>renderDirectoryGrid(tiles,{lab:path}));
 }
});

test('canonical manifest is complete for assigned tiles; five directories retain their original routes', async () => {
 const { directory, artwork } = await loadDirectoryPresentation();
 assert.ok(Object.keys(artwork).length >= 31);
 const groups = [directory.home,...directory.thcLab.groups.map(g=>g.tiles),directory.gameHub.tiles,directory.genetics.tiles,directory.community.tiles];
 for (const tiles of groups) {
  const html=renderDirectoryGrid(tiles,artwork);
  assert.equal((html.match(/<a class="dtf-directory-tile"/g)||[]).length,tiles.length);
  assert.equal((html.match(/<img src="\/directory-artwork\//g)||[]).length,tiles.filter(t=>t.artwork).length);
 }
 assert.equal(directory.home.filter(tile=>tile.artwork).length,6);
});

test('all canonical section owners replace exactly once, with idempotent output', async () => {
 const presentation=await loadDirectoryPresentation();
 for (const [kind,path] of [['thcLab','site/public-route-patch/learn/index.html'],['gameHub','site/public-route-patch/games/index.html'],['community','site/wordpress/pages/community.html']]) {
  const source=await readFile(new URL('../../'+path,import.meta.url),'utf8');
  const result=renderDirectorySection(source,kind,presentation);
  assert.match(result,/<img src="\/directory-artwork\//);
  assert.equal(renderDirectorySection(result,kind,presentation),result);
  assert.throws(()=>renderDirectorySection(source+source,kind,presentation),/exactly one/);
  assert.throws(()=>renderDirectorySection('<main></main>',kind,presentation),/exactly one/);
 }
});

test('missing or malformed staged artwork fails closed instead of silently dropping images', async () => {
 const root=await mkdtemp(join(tmpdir(),'dtf-artwork-test-'));
 try {
  await cp(new URL('../../site/public-route-patch/directory-artwork/',import.meta.url),join(root,'directory-artwork'),{recursive:true});
  await loadDirectoryPresentation({assetRoot:root});
  const asset=join(root,'directory-artwork/thc-lab.webp');
  await writeFile(asset,'not a WebP');
  await assert.rejects(loadDirectoryPresentation({assetRoot:root}),/Invalid WebP/);
  await rm(asset);
  await assert.rejects(loadDirectoryPresentation({assetRoot:root}),/ENOENT/);
 } finally { await rm(root,{recursive:true,force:true}); }
});

 test('mobile directory keeps three columns on standard phones and two on narrow phones',()=>{
  assert.match(directoryCSS, /@media\(max-width:359px\)\{[^{}]+\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(directoryCSS, /@media\(min-width:360px\) and \(max-width:700px\)\{[^{}]+\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(directoryCSS, /overflow-wrap:anywhere/);
 });

test('simplified THC Lab overview preserves every registered destination', async () => {
 const {directory,artwork}=await loadDirectoryPresentation();
 const html=renderLabOverview(directory,artwork);
 const primary=html.match(/aria-label="Main categories">([\s\S]*?)<\/nav>/)[1];
 const recommended=html.match(/<nav class="dtf-directory-grid" aria-label="Recommended tools">([\s\S]*?)<\/nav>/)[1];
 assert.equal((primary.match(/<a /g)||[]).length,5);
 assert.equal((recommended.match(/<a /g)||[]).length,6);
 assert.equal((primary.match(/<img /g)||[]).length,5);
 assert.match(html,/<details class="dtf-lab-all"><summary>/);
 for(const tile of directory.thcLab.groups.flatMap(g=>g.tiles)) assert.ok(html.includes('href="'+tile.route+'"'),tile.route);
 assert.ok(primary.includes('href="/games/"'));
});
