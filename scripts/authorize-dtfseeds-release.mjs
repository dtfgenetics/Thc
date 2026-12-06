import { appendFileSync, readFileSync } from 'node:fs';

const [planFile, eventName, request, expectedHead] = process.argv.slice(2);
const laneNames = ['publicSuite', 'wordpress', 'education', 'harvestOutdoor'];
const plan = JSON.parse(readFileSync(planFile, 'utf8'));
function requireValid(ok, message) {
  if (!ok) throw new Error('Release admission: ' + message);
}
requireValid(eventName === 'workflow_dispatch' || (eventName === 'push' && request === 'auto'),
  'only a manual dispatch may request a non-automatic release');
requireValid(['preview', 'auto', 'full', ...laneNames].includes(request), 'unknown release mode');
requireValid(expectedHead && plan.head === expectedHead, 'plan source does not match the checked-out revision');
requireValid(plan.mode === (request === 'preview' ? 'auto' : request), 'planner mode does not match the request');
requireValid(typeof plan.forceFull === 'boolean' && typeof plan.deploy === 'boolean' &&
  plan.lanes && laneNames.every(name => typeof plan.lanes[name] === 'boolean') &&
  Object.keys(plan.lanes).length === laneNames.length, 'invalid lane plan');
const selected = laneNames.filter(name => plan.lanes[name]);
requireValid(plan.deploy === (selected.length > 0), 'inconsistent deployment flag');
if (plan.forceFull || request === 'full') {
  requireValid(plan.forceFull && selected.length === laneNames.length, 'full plan did not select every lane');
}
if (laneNames.includes(request)) {
  requireValid(!plan.forceFull && selected.length === 1 && selected[0] === request, 'manual release escaped the selected lane');
}

let decision = 'approved';
if (request === 'preview') decision = 'preview';
else if (!plan.deploy) decision = 'no-changes';
else if (request === 'auto' && plan.forceFull) decision = 'full-review-required';

if (decision === 'full-review-required') {
  console.log('::warning::Automatic release requested a full reconciliation. No production job was admitted. Review the plan and explicitly select a lane or full.');
}
appendFileSync(process.env.GITHUB_OUTPUT, `deploy=${decision === 'approved'}\ndecision=${decision}\n`);
