import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { parseOptions, repositoryFromRemote, validateCandidate, executeJob, runCommand, buildPrompt, standaloneWorkerEnvironment } from './run-orchestrator-codex.mjs'
import { terminateWindowsChild } from './run-orchestrator-codex.mjs'

test('Windows timeout falls back when taskkill fails rather than waiting forever', () => {
  for (const failure of ['exit', 'error', 'success']) {
    const killer = new EventEmitter(), signals = []
    terminateWindowsChild({ pid: 123, kill: signal => signals.push(signal) }, (file, args) => {
      assert.equal(file, 'taskkill.exe')
      assert.deepEqual(args, ['/PID', '123', '/T', '/F'])
      return killer
    })
    if (failure === 'error') { killer.emit('error', new Error('unavailable')); killer.emit('exit', 1) }
    else killer.emit('exit', failure === 'exit' ? 1 : 0)
    assert.deepEqual(signals, failure === 'success' ? [] : ['SIGKILL'])
  }
})

test('standalone worker drops desktop runtime identities without changing parent auth or tools', () => {
  const parent = { CODEX_HOME: '/private/config', CODEX_APP_TOOLS_PIPE_PATH: 'parent-pipe', CODEX_THREAD_ID: 'parent-chat', codex_session_id: 'parent-session', CODEX_PERMISSION_PROFILE: 'parent-profile', PATH: '/tools', GH_TOKEN: 'test-placeholder', GITHUB_REPOSITORY: 'old/repo' }
  const child = standaloneWorkerEnvironment(parent, 'dtfgenetics/Tools')
  assert.deepEqual(child, { CODEX_HOME: '/private/config', PATH: '/tools', GH_TOKEN: 'test-placeholder', GITHUB_REPOSITORY: 'dtfgenetics/Tools' })
  assert.equal(standaloneWorkerEnvironment({ CODEX_API_KEY: 'test-placeholder' }, 'owner/repo').CODEX_API_KEY, 'test-placeholder')
  assert.equal(parent.CODEX_THREAD_ID, 'parent-chat')
  assert.equal(parent.GITHUB_REPOSITORY, 'old/repo')
})

const packet = () => ({
  jobId: 'job-1', repository: 'dtfgenetics/Tools', state: 'LEASED', branchProvisioned: true,
  branch: { name: 'work/tools/fix/session', base: 'main', baseSha: 'abc' },
  worker: { kind: 'code', productionAccess: false }, scope: { acceptanceCriteria: ['Reproduce and fix a bug'] }, verification: { profile: 'tools' },
})
const job = () => ({ attempt: 0, maxAttempts: 3, lease: { leaseId: 'lease-1', workerId: 'dispatcher', expiresAt: new Date(Date.now() + 3600_000).toISOString() } })
const local = { remote: 'https://github.com/dtfgenetics/Tools.git', branch: 'work/tools/fix/session', status: '', head: 'abc', remoteHead: 'abc', controlRoot: '/control' }

test('CLI is dry-run by default and rejects missing isolation and unsafe limits', () => {
  assert.equal(parseOptions(['--issue', '12']).execute, false)
  assert.throws(() => parseOptions(['--issue=12', '--execute']), /isolated/)
  assert.throws(() => parseOptions(['--issue=12', '--timeout-minutes=999']), /between/)
  assert.throws(() => parseOptions(['--issue=12', '--executor-id=../escape']), /executor-id/)
  assert.throws(() => parseOptions(['--issue=12', '--unknown']), /Unknown/)
})

test('remote identity accepts GitHub clone forms and rejects unrelated hosts', () => {
  for (const remote of ['git@github.com:dtfgenetics/Tools.git', 'https://github.com/dtfgenetics/Tools.git', 'ssh://git@github.com/dtfgenetics/Tools.git']) assert.equal(repositoryFromRemote(remote), 'dtfgenetics/tools')
  assert.equal(repositoryFromRemote('https://example.org/dtfgenetics/Tools.git'), null)
})

test('candidate validation protects dirty work, wrong owners/branches, expired leases and retries', () => {
  const opts = { checkout: '/job' }
  assert.doesNotThrow(() => validateCandidate(packet(), job(), opts, local))
  for (const [change, expected] of [[{ status: '?? user.txt' }, /uncommitted/], [{ remote: 'https://github.com/dtfgenetics/Thc.git' }, /remote/], [{ branch: 'main' }, /branch/], [{ remoteHead: 'other' }, /HEAD/]]) assert.throws(() => validateCandidate(packet(), job(), opts, { ...local, ...change }), expected)
  assert.throws(() => validateCandidate(packet(), { ...job(), attempt: 3 }, opts, local), /attempt limit/)
  assert.throws(() => validateCandidate(packet(), { ...job(), lease: { expiresAt: 'invalid' } }, opts, local), /expired/)
  assert.throws(() => validateCandidate({ ...packet(), worker: { productionAccess: true } }, job(), opts, local), /production/)
})

function fixture(t, { code = 0, dirty = false, heartbeatFailure = false, claimChange = value => value } = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-adapter-'))
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
  const calls = [], writes = new Map(), writeHistory = []
  const options = parseOptions(['--issue=12', '--execute', `--checkout=${directory}`, '--executor-id=test-executor'])
  const run = async (file, args, opts) => {
    calls.push({ file, args, opts })
    const success = stdout => ({ code: 0, stdout: typeof stdout === 'string' ? stdout : JSON.stringify(stdout), stderr: '' })
    if (file === 'gh') return args.includes('--jq') ? success('abc') : success({ body: `<!-- worker-orchestrator:${JSON.stringify(job())} -->` })
    if (file === 'git') {
      if (args[0] === 'remote') return success(local.remote)
      if (args[0] === 'branch') return success(local.branch)
      if (args[0] === 'status') return success(dirty ? '?? user.txt' : '')
      if (args.includes('--git-path')) return success(path.join(directory, 'git-metadata'))
      if (args[0] === 'diff') return success('candidate patch')
      return success('abc')
    }
    if (file === 'codex') return args[0] === 'login' ? success('Logged in') : { code, stdout: '', stderr: '' }
    const command = args[1]
    if (command === 'packet') return success({ packet: packet() })
    if (command === 'claim') return success(claimChange({ job: { ...job(), state: 'RUNNING', lease: { ...job().lease, workerId: options.executorId }, executor: { executorId: options.executorId } }, packet: { ...packet(), state: 'RUNNING', executor: { executorId: options.executorId } } }))
    if (command === 'heartbeat' && heartbeatFailure) return { code: 1, stdout: '', stderr: 'lease was lost' }
    return success({ ok: true })
  }
  return { options, calls, writes, writeHistory, deps: { run, controlRoot: path.join(directory, 'control'), loadRetryPolicies: () => ({ defaultPolicy: 'implementation', policies: { implementation: { maxAttempts: 3 } } }), timers: { setInterval: () => 1, clearInterval: () => {} }, write: (file, value) => { writes.set(file, value); writeHistory.push({ file, value }) } } }
}

test('cross-repository prompt names the real control issue and requires its full acceptance and handoff', () => {
  const input = buildPrompt({ ...packet(), issueNumber: 2713 }, { repository: 'dtfgenetics/Thc', issue: 2713 })
  assert.match(input, /Target implementation repository: dtfgenetics\/Tools/)
  assert.match(input, /Control issue: https:\/\/github.com\/dtfgenetics\/Thc\/issues\/2713/)
  assert.match(input, /full acceptance criteria and latest handoff before editing/)
  assert.match(input, /rather than expanding the job or its permissions/)
  assert.doesNotMatch(input, /https:\/\/github.com\/dtfgenetics\/Tools\/issues\/2713/)
})

test('legacy or incomplete prompt provenance stays unresolved without fabricated URLs', () => {
  for (const options of [undefined, {}, { repository: 'dtfgenetics/Thc' }, { issue: 2713 }, { repository: '../invalid', issue: 2713 }, { repository: 'dtfgenetics/Thc', issue: -1 }]) {
    const input = buildPrompt({ ...packet(), issueNumber: 2713 }, options)
    assert.match(input, /Control issue: unresolved/)
    assert.doesNotMatch(input, /https:\/\/github.com\/.+\/issues\//)
  }
})

test('saved preclaim and postclaim prompts and actual child input retain caller control provenance', async t => {
  const f = fixture(t)
  f.options.issue = 2713
  await executeJob(f.options, f.deps)
  const saved = f.writeHistory.filter(entry => entry.file.endsWith('prompt.md'))
  const actual = f.calls.find(call => call.file === 'codex' && call.args[0] === 'exec').opts.input
  assert.equal(saved.length, 2)
  for (const input of [...saved.map(entry => entry.value), actual]) {
    assert.match(input, /https:\/\/github.com\/dtfgenetics\/Thc\/issues\/2713/)
    assert.doesNotMatch(input, /https:\/\/github.com\/dtfgenetics\/Tools\/issues\//)
  }
  assert.equal(actual, saved.at(-1).value)
  assert.equal(JSON.parse(saved[0].value.split('\n\n').at(-1)).state, 'LEASED')
  assert.equal(JSON.parse(actual.split('\n\n').at(-1)).state, 'RUNNING')
})

test('dry-run reads durable packet but cannot claim, provision or launch a worker', async t => {
  const f = fixture(t)
  const report = await executeJob({ ...f.options, execute: false, provision: true }, f.deps)
  assert.equal(report.mode, 'dry-run')
  assert.equal(f.calls.length, 2)
  assert.equal(f.calls.some(c => c.file === 'codex'), false)
})

test('dirty checkout fails before claiming a lease', async t => {
  const f = fixture(t, { dirty: true })
  await assert.rejects(executeJob(f.options, f.deps), /uncommitted/)
  assert.equal(f.calls.some(c => c.args[1] === 'claim'), false)
})

test('successful worker sends heartbeat and records handoff without claiming verification', async t => {
  const f = fixture(t)
  const report = await executeJob(f.options, f.deps)
  assert.equal(report.state, 'handoff-recorded')
  assert.equal(report.verified, false)
  assert.equal(report.prCreated, false)
  assert.equal(f.calls.filter(c => c.file === 'codex' && c.args[0] === 'exec').length, 1)
  const commands = f.calls.filter(c => c.file === process.execPath).map(c => c.args[1])
  assert.deepEqual(commands, ['packet', 'claim', 'heartbeat', 'handoff'])
  assert.match(f.calls.find(c => c.file === 'codex' && c.args[0] === 'exec').opts.input, /Do not merge, deploy/)
  assert.equal(JSON.parse(f.calls.find(c => c.file === 'codex' && c.args[0] === 'exec').opts.input.split('\n\n').at(-1)).state, 'RUNNING')
  assert.equal([...f.writes.keys()].some(file => file.endsWith('candidate.patch')), true)
  assert.equal(f.calls.filter(c => c.file === process.execPath).every(c => c.opts.env.GITHUB_REPOSITORY === 'dtfgenetics/Thc'), true)
})

test('claim assignment races stop before worker/heartbeat without overwriting current job ownership', async t => {
  for (const change of [
    claimed => { claimed.packet.repository = 'dtfgenetics/Thc' },
    claimed => { claimed.packet.branch.name = 'work/tools/other/session' },
    claimed => { claimed.packet.scope.acceptanceCriteria = ['A different goal'] },
    claimed => { claimed.packet.verification.profile = 'a-different-profile' },
    claimed => { claimed.job.lease.leaseId = 'a-new-lease' },
    claimed => { claimed.job.lease.expiresAt = new Date(Date.now() - 1000).toISOString() },
  ]) {
    const f = fixture(t, { claimChange: claimed => { change(claimed); return claimed } })
    await assert.rejects(executeJob(f.options, f.deps), /no worker launched.*reconcile/)
    assert.equal(f.calls.some(c => c.file === 'codex' && c.args[0] === 'exec'), false)
    assert.equal(f.calls.some(c => ['heartbeat', 'result', 'handoff'].includes(c.args[1])), false)
    assert.equal([...f.writes.keys()].some(file => file.endsWith('claim-mismatch.json')), true)
  }
})

test('failed worker preserves evidence and enters existing retry lifecycle without looping', async t => {
  const f = fixture(t, { code: 7 })
  await assert.rejects(executeJob(f.options, f.deps), /Codex execution failed/)
  assert.equal(f.calls.filter(c => c.file === 'codex' && c.args[0] === 'exec').length, 1)
  assert.equal(f.calls.some(c => c.args.includes('--outcome=failed')), true)
  assert.equal([...f.writes.keys()].some(file => file.endsWith('result.json')), true)
})

test('lease loss stops execution and leaves state for reconciliation instead of overwriting another owner', async t => {
  const f = fixture(t, { heartbeatFailure: true })
  await assert.rejects(executeJob(f.options, f.deps), /Lease heartbeat failed/)
  assert.equal(f.calls.some(c => c.file === 'codex' && c.args[0] === 'exec'), false)
  assert.equal(f.calls.some(c => ['result', 'handoff'].includes(c.args[1])), false)
})

test('missing Codex credentials fails before claiming a job', async t => {
  const f = fixture(t)
  const original = f.deps.run
  f.deps.run = async (file, args, opts) => file === 'codex' && args[0] === 'login' ? { code: 1, stdout: '', stderr: 'Not logged in' } : original(file, args, opts)
  await assert.rejects(executeJob(f.options, f.deps), /Not logged in/)
  assert.equal(f.calls.some(c => c.args[1] === 'claim'), false)
})

test('loss of heartbeat while worker is running aborts the process and preserves ownership state', async t => {
  const f = fixture(t)
  const original = f.deps.run
  let tick, beats = 0
  f.deps.timers = { setInterval: callback => { tick = callback; return 1 }, clearInterval: () => {} }
  f.deps.run = async (file, args, opts) => {
    if (file === process.execPath && args[1] === 'heartbeat' && ++beats > 1) return { code: 1, stdout: '', stderr: 'lease ownership changed' }
    if (file === 'codex' && args[0] === 'exec') return new Promise(resolve => {
      opts.signal.addEventListener('abort', () => resolve({ code: null, stdout: '', stderr: '', stopReason: 'cancelled' }), { once: true })
      tick()
    })
    return original(file, args, opts)
  }
  await assert.rejects(executeJob(f.options, f.deps), /Lease heartbeat failed/)
  assert.equal(beats, 2)
  assert.equal(f.calls.some(c => ['result', 'handoff'].includes(c.args[1])), false)
  assert.equal([...f.writes.keys()].some(file => file.endsWith('result.json')), true)
})

test('configured policy caps a larger job-specific attempt limit', async t => {
  const f = fixture(t)
  const original = f.deps.run
  f.deps.run = async (file, args, opts) => file === 'gh' && !args.includes('--jq') ? { code: 0, stdout: JSON.stringify({ body: `<!-- worker-orchestrator:${JSON.stringify({ ...job(), attempt: 3, maxAttempts: 99 })} -->` }), stderr: '' } : original(file, args, opts)
  await assert.rejects(executeJob(f.options, f.deps), /attempt limit/)
  assert.equal(f.calls.some(c => c.args[1] === 'claim'), false)
})

test('real process runner enforces a time budget', async () => {
  const result = await runCommand(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { timeoutMs: 100 })
  assert.equal(result.stopReason, 'timeout')
  assert.notEqual(result.code, 0)
})

test('Windows trusted cmd commands actually execute quoted Node programs and preserve failure exit codes', { skip: process.platform !== 'win32' }, async () => {
  const shell = process.env.ComSpec || 'cmd.exe'
  const executable = process.execPath.includes(' ') ? `"${process.execPath}"` : process.execPath
  const run = program => runCommand(shell, ['/d', '/s', '/c', `"${executable} -e "${program}""`], { windowsVerbatimArguments: true })
  const passing = await run("console.log('verification-actually-ran')")
  assert.equal(passing.code, 0)
  assert.match(passing.stdout, /verification-actually-ran/)
  const failing = await run("throw new Error('verification-must-fail')")
  assert.notEqual(failing.code, 0)
  assert.match(failing.stderr, /verification-must-fail/)
  const profileStyle = await runCommand(shell, ['/d', '/s', '/c', '"node -e "console.log(123)""'], { windowsVerbatimArguments: true })
  assert.equal(profileStyle.code, 0)
  assert.match(profileStyle.stdout, /123/)
})

test('prompt carries immutable assignment and truthful evidence requirements', () => {
  assert.match(buildPrompt(packet()), /work\/tools\/fix\/session/)
  assert.match(buildPrompt(packet()), /Do not claim tests passed unless actually run/)
})


test('local provider requires explicit model and rejects unknown providers', () => {
  assert.throws(() => parseOptions(['--issue=12', '--provider=ollama']), /explicit/)
  assert.throws(() => parseOptions(['--issue=12', '--provider=unknown']), /Unsupported/)
  assert.throws(() => parseOptions(['--issue=12', '--provider=ollama', '--model=bad model']), /Invalid/)
  assert.equal(parseOptions(['--issue=12', '--provider=ollama', '--model=qwen2.5-coder:7b']).model, 'qwen2.5-coder:7b')
})

test('local provider preflights installed model and launches explicit local coding mode', async t => {
  const f = fixture(t)
  Object.assign(f.options, { provider: 'ollama', model: 'qwen2.5-coder:7b' })
  const report = await executeJob(f.options, f.deps)
  assert.equal(report.provider, 'ollama')
  assert.equal(report.model, f.options.model)
  const probe = f.calls.find(c => c.file === 'ollama')
  assert.deepEqual(probe.args, ['show', f.options.model])
  assert.equal(probe.opts.env.OLLAMA_HOST, 'http://127.0.0.1:11434')
  assert.equal(f.calls.some(c => c.file === 'codex' && c.args[0] === 'login'), false)
  const worker = f.calls.find(c => c.file === 'codex' && c.args[0] === 'exec')
  assert.deepEqual(worker.args.slice(1, 6), ['--oss', '--local-provider', 'ollama', '--model', f.options.model])
  assert.equal(worker.opts.env.OLLAMA_HOST, 'http://127.0.0.1:11434')
  assert.equal(f.calls.some(c => c.args.includes('--provider=codex-cli-ollama')), true)
  assert.equal(report.verified, false)
})

test('unavailable local model stops before claim without hosted fallback', async t => {
  const f = fixture(t)
  Object.assign(f.options, { provider: 'ollama', model: 'missing:7b' })
  const original = f.deps.run
  f.deps.run = async (file, args, opts) => file === 'ollama' ? { code: 1, stdout: '', stderr: 'model not found' } : original(file, args, opts)
  await assert.rejects(executeJob(f.options, f.deps), /model not found/)
  assert.equal(f.calls.some(c => c.args[1] === 'claim' || c.file === 'codex'), false)
})
