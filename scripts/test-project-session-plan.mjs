#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { resolveProject } from './project-context.mjs';

function plan(id) {
  return JSON.parse(execFileSync(process.execPath, ['scripts/project-session-plan.mjs', id], { encoding: 'utf8' }));
}

const atlas = plan('plant-atlas');
assert.equal(atlas.ok, true);
assert.equal(atlas.canonicalRepo, 'dtfgenetics/Tools');
assert.equal(atlas.agentExecutionMode, 'external-executor');
assert.equal(atlas.agentContractPath, 'dtf-agent-contract.json');
assert.equal(atlas.branchPattern, 'work/plant-atlas/<task>/<session-id>');
assert.match(atlas.focusedValidationCommand, /validate-plant-atlas-v4/);

const growDoc = plan('grow-doc');
assert.equal(growDoc.canonicalRepo, 'dtfgenetics/Thc-dataset');
assert.equal(growDoc.integration.repo, 'dtfgenetics/Thc');

const academy = plan('academy');
assert.equal(academy.canonicalRepo, 'dtfgenetics/Thc-learning-courses-');

const encyclopedia = plan('encyclopedia');
assert.equal(encyclopedia.canonicalRepo, 'dtfgenetics/thc-grow-hub');

const highIq = plan('high-iq');
assert.equal(highIq.ok, true);
assert.equal(highIq.project, 'high-iq');
assert.equal(highIq.canonicalRepo, 'dtfgenetics/Thc');
assert.equal(highIq.agentExecutionMode, 'local');
assert.equal(highIq.agentContractPath, null);
assert.equal(highIq.branchPattern, 'work/high-iq/<task>/<session-id>');

const weedopolis = plan('weedopolis');
assert.equal(weedopolis.canonicalRepo, 'dtfgenetics/Weedopolis-strain-Edition');
assert.equal(weedopolis.agentExecutionMode, 'external-executor');

const migration = plan('dtf420-migration');
assert.equal(migration.canonicalRepo, 'dtfgenetics/Dtf420');
assert.equal(migration.agentExecutionMode, 'migration-only');

const toolsAlias = plan('cultivation-tools');
assert.equal(toolsAlias.project, 'tools');
assert.equal(toolsAlias.canonicalRepo, 'dtfgenetics/Tools');

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const execution = read('data/project-execution-registry.json');
const projects = read('data/project-registry.json');
const games = read('data/game-registry-v2.json');
for (const [query, id, repo, route] of [
  ['high-land', 'high-land', 'dtfgenetics/Thc', '/games/high-land/'],
  ['  High Land  ', 'high-land', 'dtfgenetics/Thc', '/games/high-land/'],
  ['burn-buds', 'protect-the-plants', 'dtfgenetics/Thc', '/games/protect-the-plants/'],
  ['crossword', 'crossword', 'dtfgenetics/Thc-crossword-', '/games/crossword/'],
  ['thc-crossword', 'crossword', 'dtfgenetics/Thc-crossword-', '/games/crossword/'],
  ['kush-kings', 'kush-kings', 'dtfgenetics/Thc-chess-git', '/games/kush-kings-chess/'],
  ['thc chess', 'kush-kings', 'dtfgenetics/Thc-chess-git', '/games/kush-kings-chess/']
]) {
  const actual = plan(query);
  const resolved = resolveProject(query, execution, projects, games);
  assert.equal(actual.ok, true);
  assert.equal(actual.project, id);
  assert.equal(actual.canonicalRepo, repo);
  assert.equal(actual.branchPattern, `work/${id}/<task>/<session-id>`);
  assert.deepEqual(actual.sourcePaths, resolved.sourcePaths);
  assert.equal(actual.sourceOfTruth, resolved.source_of_truth_doc);
  assert.equal(actual.validationCommand, resolved.validationCommand);
  assert.equal(actual.buildCommand, resolved.buildCommand);
  assert.deepEqual(actual.integration, resolved.integration);
  assert.equal(actual.integration.publicRoute, route);
  assert.equal(actual.agentExecutionMode, repo === 'dtfgenetics/Thc' ? 'local' : 'external-executor');
  assert.equal(actual.agentContractPath, repo === 'dtfgenetics/Thc' ? null : 'dtf-agent-contract.json');
}
const highLand = plan('high-land');
assert.deepEqual(highLand.sourcePaths, ['apps/high-land-web']);
assert.equal(highLand.sourceOfTruth, 'docs/HIGH_LAND_SOURCE_OF_TRUTH.md');
assert.match(highLand.validationCommand, /npm run test:high-land/);
assert.match(highLand.buildCommand, /npm run build:high-land/);

// Non-game execution aliases retain their existing fields and values.
for (const id of ['platform', 'plant-atlas', 'grow-doc', 'academy', 'encyclopedia', 'tools', 'dtf420-migration']) {
  const entry = execution.projects.find(project => project.id === id || project.aliases?.includes(id));
  const expected = plan(entry.id);
  assert.deepEqual(expected.sourcePaths, entry.sourcePaths);
  assert.equal(expected.validationCommand, entry.validationCommand);
  assert.equal(expected.focusedValidationCommand, entry.focusedValidationCommand || null);
  assert.equal(expected.buildCommand, entry.buildCommand || null);
  assert.deepEqual(expected.integration, entry.integration);
  assert.equal(expected.notes, entry.notes);
  for (const alias of entry.aliases || []) assert.deepEqual(plan(alias), expected);
}

const unknown = spawnSync(process.execPath, ['scripts/project-session-plan.mjs', 'definitely-not-a-project'], { encoding: 'utf8' });
assert.notEqual(unknown.status, 0);
assert.match(unknown.stderr, /Unknown project/);

console.log('Project session planner regression tests passed.');
