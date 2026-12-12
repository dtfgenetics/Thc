import assert from 'node:assert/strict';
import fs from 'node:fs';

// Follow the fail-fast npm script chain rather than requiring every
// orchestrator to repeat a check that its delegated script already runs.
function runsCheck(scripts, entry, target, visiting = new Set()) {
  if (visiting.has(entry) || typeof scripts[entry] !== 'string') return false;
  const next = new Set(visiting).add(entry);
  return scripts[entry].split(/\s*&&\s*/).some(command => {
    const match = /^npm run ([\w:.-]+)$/.exec(command.trim());
    return Boolean(match && (match[1] === target ? typeof scripts[target] === 'string' : runsCheck(scripts, match[1], target, next)));
  });
}

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
for (const scriptName of ['games:preflight', 'verify:project-os']) {
  assert.ok(runsCheck(pkg.scripts, scriptName, 'games:registry:check'), `${scriptName} must run games:registry:check`);
}
assert.ok(runsCheck(pkg.scripts, 'games:preflight', 'games:registry:docs:check'), 'games:preflight must run games:registry:docs:check');

// Regression fixtures: nested checks count; misleading text, missing
// commands, similarly named scripts and cycles do not.
assert.ok(runsCheck({a:'npm run b', b:'npm run check', check:'node check.mjs'}, 'a', 'check'));
assert.ok(!runsCheck({a:'echo check', check:'node check.mjs'}, 'a', 'check'));
assert.ok(!runsCheck({a:'npm run check'}, 'a', 'check'));
assert.ok(!runsCheck({a:'npm run check-extra', check:'node check.mjs', 'check-extra':'echo noop'}, 'a', 'check'));
assert.ok(!runsCheck({a:'npm run b', b:'npm run a', check:'node check.mjs'}, 'a', 'check'));
assert.ok(runsCheck({a:'npm run b && npm run check', b:'npm run a', check:'node check.mjs'}, 'a', 'check'));
console.log('game registry preflight contract passed');
