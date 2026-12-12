#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {inspectApprovedVisual, approvedVisualInventory, uniqueApprovedVisuals} from './lib/encyclopedia-approved-visuals.mjs';

const script=path.join(path.dirname(fileURLToPath(import.meta.url)),'verify-encyclopedia-approved-visual-hashes.mjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'encyclopedia-visual-hash-'));
const outside=fs.mkdtempSync(path.join(os.tmpdir(),'encyclopedia-visual-outside-'));
const rel='site/wordpress/assets/infographics/THC-ENC-001_01_anatomy.png';
const file=path.join(root,rel);
const sample=Buffer.from('89504e470d0a1a0a00000000','hex');
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const asset={lessonId:'THC-ENC-001',visualRole:'anatomy',visualOrdinal:1,repositoryPath:rel,sha256:digest(sample),bytes:sample.length};
const ledger=assets=>fs.writeFileSync(path.join(root,'data/encyclopedia-visual-approved-assets.json'),JSON.stringify({assets}));
const run=()=>spawnSync(process.execPath,[script],{cwd:root,encoding:'utf8'});
const report=()=>JSON.parse(fs.readFileSync(path.join(root,'data/encyclopedia-approved-visual-repository-integrity.json')));
let cases=0;
function rejects(label,assets){ledger(assets);const result=run();assert.equal(result.status,1,label);assert.ok(report().summary.failures>0,label);cases++;}
try{
  fs.mkdirSync(path.join(root,'data'),{recursive:true});
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,sample);
  ledger([asset]);
  assert.equal(run().status,0,'matching bytes');
  assert.equal(report().summary.checked,1);
  assert.equal(report().summary.failures,0);
  assert.equal(report().items[0].repositoryMatch,true);
  cases++;
  for(const [label,changed] of [
    ['tampered hash',{...asset,sha256:'0'.repeat(64)}],
    ['wrong bytes',{...asset,bytes:999}],
    ['path escape',{...asset,repositoryPath:'site/wordpress/assets/infographics/../../../../wrong.png'}],
    ['wrong role path',{...asset,visualRole:'roots'}],
    ['malformed record',null]
  ]) rejects(label,[changed]);
  rejects('duplicate identity',[asset,asset]);
  const invalid=Buffer.from('not a PNG');
  fs.writeFileSync(file,invalid);
  rejects('matching hash of non-PNG bytes',[{...asset,sha256:digest(invalid),bytes:invalid.length}]);
  assert.equal(report().items[0].repositoryMatch,false);
  assert.equal(report().items[0].pngSignatureValid,false);
  fs.unlinkSync(file);
  rejects('missing file',[asset]);
  fs.mkdirSync(file);
  rejects('directory instead of file',[asset]);
  fs.rmdirSync(file);
  fs.writeFileSync(path.join(outside,'sample.png'),sample);
  fs.symlinkSync(path.join(outside,'sample.png'),file);
  rejects('outside-root symlink with matching bytes',[asset]);
  fs.unlinkSync(file);
  fs.writeFileSync(path.join(root,'sample.png'),sample);
  fs.symlinkSync(path.join(root,'sample.png'),file);
  rejects('inside-root symlink with matching bytes',[asset]);
  fs.unlinkSync(file);
  // A symlinked ancestor must not authorize an otherwise matching raster.
  const parent=path.dirname(file), moved=parent+'-real';
  fs.renameSync(parent,moved);
  fs.writeFileSync(path.join(moved,path.basename(file)),sample);
  fs.symlinkSync(moved,parent);
  rejects('symlinked ancestor with matching bytes',[asset]);
  fs.unlinkSync(parent);
  fs.renameSync(moved,parent);
  fs.writeFileSync(file,sample);
  const approved={...asset,approvedAssetId:'fixture-approved',assetQaStatus:'approved',publicationAuthorized:false};
  assert.equal(inspectApprovedVisual(root,approved).approved,true);
  assert.equal(inspectApprovedVisual(root,asset).approved,false);
  const groups=approvedVisualInventory(root,[approved,approved,null]);
  assert.equal(uniqueApprovedVisuals(groups.get(asset.lessonId)).length,1);
  cases++;
  console.log(`Approved asset SHA-256 reconciliation regression PASS (${cases} cases)`);
}finally{fs.rmSync(root,{recursive:true,force:true});fs.rmSync(outside,{recursive:true,force:true});}
