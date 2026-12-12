import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const workflow = fs.readFileSync('.github/workflows/sync-canonical-tools.yml', 'utf8');

test('canonical mirror sync uses explicit remote lease and verifies pushed revision', () => {
  assert.match(workflow, /expected_remote_sha="\$\(git ls-remote --heads origin/);
  assert.match(workflow, /--force-with-lease=\$\{remote_ref\}:\$\{expected_remote_sha\}/);
  assert.match(workflow, /pushed_sha="\$\(git ls-remote --heads origin/);
  assert.match(workflow, /git show "FETCH_HEAD:site\/public-route-patch\/assets\/release-source-revisions\/tools\.txt"/);
  assert.doesNotMatch(workflow, /git push --force-with-lease origin/);
  assert.match(workflow, /git fetch --no-tags origin "\$\{remote_ref\}"/);
});

test('explicit compare-and-swap rejects another writer and works with no local tracking ref', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dtf-tools-lease-'));
  const run = (dir, ...args) => {
    const p = spawnSync('git', args, { cwd:dir, encoding:'utf8' });
    assert.equal(p.status, 0, `git ${args.join(' ')}: ${p.stderr}`);
    return p.stdout.trim();
  };
  try {
    const bare = path.join(tmp,'remote.git');
    fs.mkdirSync(bare);
    run(bare,'init','--bare');
    const local = path.join(tmp,'writer');
    fs.mkdirSync(local);
    run(local,'init');
    run(local,'config','user.email','ci@example.invalid');
    run(local,'config','user.name','CI fixture');
    run(local,'remote','add','origin',bare);
    fs.writeFileSync(path.join(local,'state.txt'),'original');
    run(local,'add','state.txt');
    run(local,'commit','-m','original');
    const ref='refs/heads/work/platform/canonical-tools-sync/automation';
    const initial=run(local,'rev-parse','HEAD');
    // A new remote branch must succeed with an explicitly empty expected SHA.
    run(local,'push',`--force-with-lease=${ref}:`, 'origin', `HEAD:${ref}`);
    fs.writeFileSync(path.join(local,'state.txt'),'next');
    run(local,'commit','-am','next');
    const newer=run(local,'rev-parse','HEAD');
    assert.notEqual(newer,initial);
    // Two competing sessions each saw the same old remote SHA.
    run(local,'push',`--force-with-lease=${ref}:${initial}`,'origin',`HEAD:${ref}`);
    // A stale proposal must differ from the current remote tip. A no-op push
    // of the already-published commit can succeed even with an expired lease.
    fs.writeFileSync(path.join(local,'state.txt'),'competing-change');
    run(local,'commit','-am','competing-change');
    const stale=spawnSync('git',['push',`--force-with-lease=${ref}:${initial}`,'origin',`HEAD:${ref}`],{cwd:local,encoding:'utf8'});
    assert.notEqual(stale.status,0,'stale remote lease must be rejected');
    assert.equal(run(local,'ls-remote','--heads','origin',ref).split(/\s+/)[0],newer);
  } finally {
    fs.rmSync(tmp,{recursive:true,force:true});
  }
});

const prUpdate = workflow.slice(workflow.indexOf('          sync_branch="work/'));
const pinPath = 'site/public-route-patch/assets/release-source-revisions/tools.txt';
const syncRef = 'refs/heads/work/platform/canonical-tools-sync/automation';
const firstPin = 'a'.repeat(40);
const secondPin = 'b'.repeat(40);

for (const scenario of [
  { name: 'same merge tree on an advanced main', preserve: true },
  { name: 'same pin cannot overwrite different reviewed files', diverged: true },
  { name: 'same pin cannot overwrite a conflicting reviewed PR', conflict: true },
  { name: 'stale PR branch observation fails closed', stale: true },
  { name: 'failed GitHub PR lookup leaves remote untouched', lookupFailure: true },
  { name: 'a new Tools pin updates the existing PR', newPin: true, push: true },
  { name: 'missing PR allows a new review request', newPR: true, push: true },
]) {
  test(scenario.name, t => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dtf-tools-preserve-'));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const repo = path.join(tmp, 'repo');
    const bare = path.join(tmp, 'remote.git');
    fs.mkdirSync(repo);
    fs.mkdirSync(bare);
    const git = (dir, ...args) => {
      const result = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
      assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
      return result.stdout.trim();
    };
    const write = (filename, contents) => {
      const target = path.join(repo, filename);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, contents + '\n');
    };
    const commit = message => {
      git(repo, 'add', '-A');
      git(repo, 'commit', '-m', message);
      return git(repo, 'rev-parse', 'HEAD');
    };
    const pin = value => write(pinPath, 'commit=' + value);
    git(repo, 'init', '-b', 'main');
    git(bare, 'init', '--bare');
    git(repo, 'remote', 'add', 'origin', bare);
    git(repo, 'config', 'user.email', 'fixture@example.invalid');
    git(repo, 'config', 'user.name', 'CI fixture');
    pin('0'.repeat(40));
    write('atlas.js', 'old interactive controls');
    commit('prior production mirror');
    git(repo, 'switch', '-c', 'previous-review');
    pin(firstPin);
    write('atlas.js', scenario.diverged ? 'review-specific Atlas change' : 'new interactive controls');
    const reviewed = commit('previous review commit');
    const remoteHead = () => git(repo, 'ls-remote', '--heads', 'origin', syncRef).split(/\s+/)[0];
    if (!scenario.newPR) git(repo, 'push', 'origin', `HEAD:${syncRef}`);

    git(repo, 'switch', 'main');
    write('unrelated.txt', 'an unrelated update landed on main');
    if (scenario.conflict) write('atlas.js', 'competing controls shipped to main');
    commit('advance main');
    pin(scenario.newPin ? secondPin : firstPin);
    write('atlas.js', 'new interactive controls');
    const candidate = commit('locally prepared candidate');
    assert.notEqual(reviewed, candidate);

    const summary = path.join(tmp, 'summary');
    const api = scenario.newPR ? [] : [{ number: 2749, headRefOid: scenario.stale ? secondPin : reviewed }];
    const result = spawnSync('bash', ['-c', `
      set -euo pipefail
      gh() {
        case "$1 $2" in
          'pr list') [ "$GH_LOOKUP_FAIL" = no ] || return 1; printf '%s\\n' "$GH_FIXTURE_JSON" ;;
          'pr create') echo 'https://github.com/dtfgenetics/Thc/pull/2749' ;;
          *) return 2 ;;
        esac
      }
      ${prUpdate}
    `], {
      cwd: repo, encoding: 'utf8', env: {
        ...process.env, GH_FIXTURE_JSON: JSON.stringify(api), GH_LOOKUP_FAIL: scenario.lookupFailure ? 'yes' : 'no',
        expected_tools_sha: scenario.newPin ? secondPin : firstPin,
        GITHUB_STEP_SUMMARY: summary,
      },
    });
    assert.equal(result.status, scenario.preserve || scenario.push ? 0 : 1, result.stderr + result.stdout);
    assert.equal(remoteHead(), scenario.push ? candidate : reviewed);
    if (scenario.preserve) assert.match(fs.readFileSync(summary, 'utf8'), /Existing checks and approvals remain attached/);
    if (scenario.diverged || scenario.conflict) assert.match(result.stdout, /different merged result or a conflict/);
    if (scenario.stale) assert.match(result.stdout, /PR and remote branch disagree/);
    if (scenario.newPin) assert.match(result.stdout, /Updated existing canonical Tools mirror PR/);
    if (scenario.newPR) assert.match(result.stdout, /Opened canonical Tools mirror PR/);
  });
}

test('scheduled no-op gates copying, validation replay and branch writes, not the preservation guards', () => {
  for (const name of ['Synchronize canonical tool routes and shared assets','Run deterministic tool validation','Validate canonical sync branch lease contract','Commit mirror update when changed']) {
    const step=workflow.split('      - name: '+name+'\n')[1];
    assert.ok(step,name);
    assert.ok(step.startsWith("        if: steps.preflight.outputs.repair == 'true'\n"),name);
  }
  assert.ok(workflow.indexOf('Enforce Atlas instructional preservation')<workflow.indexOf('Verify scheduled mirror before copying'));
  assert.ok(workflow.indexOf('Prevent destructive Atlas lesson shortening')<workflow.indexOf('Verify scheduled mirror before copying'));
});

const preflightStep=workflow.split('      - name: Verify scheduled mirror before copying\n')[1].split('      - name: Synchronize canonical tool routes and shared assets\n')[0];
const preflightScript=preflightStep.split('        run: |\n')[1].trimEnd();
for (const scenario of [
  {name:'verified scheduled no-op',event:'schedule',pin:firstPin,canonical:firstPin,parity:'0',repair:'false',checks:1},
  {name:'same pin but drifted bytes',event:'schedule',pin:firstPin,canonical:firstPin,parity:'1',repair:'true',checks:1},
  {name:'new canonical revision',event:'schedule',pin:firstPin,canonical:secondPin,parity:'0',repair:'true',checks:0},
  {name:'missing pin',event:'schedule',pin:'',canonical:firstPin,parity:'0',repair:'true',checks:0},
  {name:'invalid canonical revision',event:'schedule',pin:'invalid',canonical:'invalid',parity:'0',repair:'true',checks:0},
  {name:'manual reconciliation',event:'workflow_dispatch',pin:firstPin,canonical:firstPin,parity:'0',repair:'true',checks:0},
  {name:'event-driven reconciliation',event:'repository_dispatch',pin:firstPin,canonical:firstPin,parity:'0',repair:'true',checks:0},
  {name:'workflow update reconciliation',event:'push',pin:firstPin,canonical:firstPin,parity:'0',repair:'true',checks:0}
]) {
  test('sync preflight: '+scenario.name, t => {
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtf-tools-noop-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const output=path.join(dir,'output'), trace=path.join(dir,'trace');
    const result=spawnSync('bash',['-c',`
      git() { printf '%s\\n' "$FIXTURE_CANONICAL"; }
      sed() { printf '%s\\n' "$FIXTURE_PIN"; }
      npm() {
        [ "$TOOLS_REPO_DIR" = /tmp/tools ] && [ "$*" = 'run verify:cultivation-reference-tools' ] || return 99
        echo verified >> "$FIXTURE_TRACE"
        return "$FIXTURE_PARITY"
      }
      ${preflightScript}
    `],{encoding:'utf8',env:{...process.env,GITHUB_OUTPUT:output,FIXTURE_TRACE:trace,SYNC_EVENT:scenario.event,FIXTURE_PIN:scenario.pin,FIXTURE_CANONICAL:scenario.canonical,FIXTURE_PARITY:scenario.parity}});
    assert.equal(result.status,0,result.stderr+result.stdout);
    assert.equal(fs.readFileSync(output,'utf8').trim(),'repair='+scenario.repair);
    assert.equal(fs.existsSync(trace)?fs.readFileSync(trace,'utf8').trim().split('\n').length:0,scenario.checks);
  });
}
