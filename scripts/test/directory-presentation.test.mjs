import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {renderDirectoryGrid,renderDirectoryHeader} from '../lib/directory-presentation.mjs';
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
