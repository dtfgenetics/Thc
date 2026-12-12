#!/usr/bin/env node
// Import only validated per-raster ledger decisions. Rebuild rather than
// maintaining a second, weaker interpretation of reviewer input.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
for(const name of [
  'validate-encyclopedia-visual-review-packets.mjs',
  'build-encyclopedia-visual-review-ledger.mjs',
  'build-encyclopedia-independent-review-manifest.mjs',
  'validate-encyclopedia-independent-review-manifest.mjs'
]){
  const result=spawnSync(process.execPath,[fileURLToPath(new URL('./'+name,import.meta.url))],{cwd:process.cwd(),stdio:'inherit'});
  if(result.error)throw result.error;
  if(result.status!==0)process.exit(result.status??1);
}
