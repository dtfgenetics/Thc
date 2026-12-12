import fs from 'node:fs';

const path='.github/workflows/public-suite-build-qualification.yml';
const text=fs.readFileSync(path,'utf8');
const errors=[];
const ok=(value,message)=>{ if(!value) errors.push(message); };
const count=(token)=>text.split(token).length-1;

for (const [name, expected] of [
  ['Checkout branch qualification source',1],
  ['Restrict branch dispatch to this repository',1],
  ['Test exact-build observation without dispatching',1],
  ['Reuse or observe the exact branch build',1],
  ['Download qualified branch artifact',1],
  ['Verify packaged Light Lab in Chrome',1],
  ['Verify Grow Doc pinned source and reviewed-media payload',1],
  ['Package production archive and enforce protected size limit',1],
  ['Report production package qualification',1],
]) ok(count(`- name: ${name}`)===expected,`expected exactly ${expected} step named "${name}", found ${count(`- name: ${name}`)}`);

ok(count('jobs:')===1,'workflow must contain exactly one jobs mapping');
ok(count('qualify:')===1,'workflow must contain exactly one qualify job');
const observer='run: python3 scripts/qualify-public-suite-build.py';
const download='gh run download "${{ steps.build.outputs.run_id }}"';
ok(count(observer)===1,'qualification must observe one exact build before downloading');
ok(count(download)===1,'qualification must download the observed artifact exactly once');
ok(text.indexOf(observer)<text.indexOf(download),'exact build observation must run before artifact download');
ok(count('--name "dtfseeds-public-suite-$EXPECTED_HEAD_SHA"')===1,'artifact download must name the reviewed commit');
ok(count('EXPECTED_HEAD_SHA: ${{ github.event.pull_request.head.sha }}')===1,'the observer must be bound to the reviewed commit');
ok(count('if [ "$actual_sha" != "$expected_sha" ]')===1,'artifact metadata must independently match the reviewed commit');
ok(!text.includes('gh run watch'),'the workflow must use the bounded exact-run observer');
ok(!/status="\$\{state%%\s*\n\s*- name:/.test(text),'workflow step content is spliced into shell parameter expansion');
ok(!/conclusion="\$\{state#\*\s*\n\s*- name:/.test(text),'workflow step content is spliced into conclusion parsing');
ok(!text.includes('\\t\'*}'), 'workflow contains leaked shell/YAML corruption token');
ok(text.trimEnd().endsWith('} >> "$GITHUB_STEP_SUMMARY"'),'workflow has unexpected trailing duplicated content after report step');

const lightLabStep=text.split('- name: Verify packaged Light Lab in Chrome')[1]?.split('\n      - name:')[0]||'';
for (const fragment of ['packaged == candidate','hashlib.sha256(packaged)','data-lightlab-qa="passed"','1280,800 390,844','meterSaveReading','rm -f "$fixture"']) ok(lightLabStep.includes(fragment),'Light Lab package qualification missing: '+fragment);
ok(text.indexOf('- name: Verify packaged Light Lab in Chrome')<text.indexOf('- name: Package production archive and enforce protected size limit'),'Light Lab fixture must be removed before packaging');
if(errors.length){
  console.error(`Public Suite qualification workflow integrity failed with ${errors.length} issue(s):`);
  for(const error of errors) console.error(' - '+error);
  process.exit(1);
}
console.log('Public Suite qualification workflow integrity passed.');
