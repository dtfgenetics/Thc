import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root=new URL('../site/wordpress/education/',import.meta.url);
const json=relative=>JSON.parse(fs.readFileSync(new URL(relative,root),'utf8'));
const source=json('encyclopedia/volume03-visual-map.json');
const bindings=JSON.parse(fs.readFileSync(new URL('../data/encyclopedia-approved-visual-alt-sources.json',import.meta.url),'utf8'));
const generated=json('encyclopedia/all-visual-map-v1.json');

test('approved Volume 03 rasters retain their exact subject-map alternative text',()=>{
  assert.equal(source.items.length,20);
  const published=generated.items.filter(item=>item.assetKind==='existing-canonical-raster');
  assert.deepEqual(published.map(item=>item.id),source.items.map(item=>item.id));
  for(const [index,item] of source.items.entries()){
    const binding=bindings.items.find(row=>row.id===item.id);
    assert.equal(binding?.assetPath,item.assetPath,item.id);
    const reference=json(binding.altSourceMap);
    const matches=Object.values(reference.chapters).flat().filter(row=>row.file===item.assetPath);
    assert.equal(matches.length,1,item.id);
    assert.equal(published[index].altText,matches[0].alt,item.id);
    assert.equal(published[index].altSourcePath,path.posix.join('site/wordpress/education',binding.altSourceMap),item.id);
    assert.equal(published[index].assetPath,item.assetPath,item.id);
  }
  assert.equal(published[0].altText,'Educational diagram showing root-cap, division, elongation and differentiation zones in a developing root tip.');
  assert.equal(generated.items.length-published.length,400);
});
