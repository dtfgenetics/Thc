import { readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { loadDirectoryPresentation, renderDirectorySection } from './lib/directory-presentation.mjs';

// This is a build-time transform in the existing public-suite assembly, never a
// deployment or WordPress writer. The staged assets must already be copied.
const root = resolve(process.argv[2] || 'release');
const check = process.argv.includes('--check');
const presentation = await loadDirectoryPresentation({ assetRoot: root });
const sources = [['learn/index.html', 'thcLab'], ['games/index.html', 'gameHub']];
const plan = [];
for (const [path, kind] of sources) {
  const file = join(root, path);
  const source = await readFile(file, 'utf8');
  const output = renderDirectorySection(source, kind, presentation);
  if (check && source !== output) throw new Error('Stale directory artwork in ' + path);
  plan.push({ file, source, output });
}
if (!check) for (const { file, source, output } of plan) {
  if (source !== output) await writeFile(file, output, 'utf8');
}
console.log('Validated ' + Object.keys(presentation.artwork).length + ' staged directory images and ' + plan.length + ' public directory pages');
