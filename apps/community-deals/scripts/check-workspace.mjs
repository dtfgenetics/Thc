import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const manifest = read('../package.json');
const root = read('../../../package.json');
const lock = read('../../../package-lock.json');
const path = 'apps/community-deals';
assert.ok(root.workspaces.includes('apps/*'), 'workspace glob changed');
assert.deepEqual(lock.packages[''].workspaces, root.workspaces, 'root workspace lock mismatch');
assert.deepEqual(lock.packages[path], {
  name: manifest.name, version: manifest.version, engines: manifest.engines
}, 'community deals workspace lock mismatch; regenerate with npm');
assert.deepEqual(lock.packages['node_modules/' + manifest.name], {
  resolved: path, link: true
}, 'community deals workspace link missing');
assert.ok(!Object.keys(manifest.dependencies ?? {}).length && !Object.keys(manifest.devDependencies ?? {}).length, 'dependency addition requires review of lockfile and CI installation');
console.log('Community Deals workspace registration verified.');
