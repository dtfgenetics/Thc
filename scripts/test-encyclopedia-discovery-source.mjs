import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const script = fileURLToPath(new URL('./build-encyclopedia-discovery-index.mjs', import.meta.url));
const destination = 'site/public-route-patch/learn/encyclopedia/encyclopedia-index.json';

function fixture(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'thc-encyclopedia-discovery-'));
  const put = (name, value) => {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value));
  };
  const entry = (number, title, part=1) => ({
    id: 'THC-ENC-' + String(number).padStart(3,'0'), number, part, title,
    primaryFormat: 'Science lesson', teachingVisual: 'Concept diagram'
  });
  const first = entry(1, 'Published example');
  const second = entry(2, 'Review-only example');
  const canonical = {
    ...first, objective: 'Canonical explanation', coreScience: ['Canonical science'],
    measureAndRecord: [{ field: 'Measurement', requirement: 'Record context' }],
    terms: ['Canonical term'], misconceptions: ['Canonical misconception'],
    publicationAuthorized: true, reviewControl: { publicationAuthorized: true }
  };
  const lessonFile = 'content/encyclopedia/volume-01/lessons/thc-enc-001.json';
  put('content/encyclopedia/current-controlled-registry.json', { entries: [first, second] });
  put(lessonFile, canonical);
  put('content/encyclopedia/volume-01/lessons/thc-enc-002.json', {
    ...second, objective: 'PRIVATE REVIEW ONLY', coreScience: ['PRIVATE SCIENCE'],
    publicationAuthorized: false
  });
  put('configuration/encyclopedia-topics.json', { topics: [{ part: 1, title: 'Topic', slug:'topic', range:[1,2] }] });
  put('configuration/encyclopedia-search-language.json', { schemaVersion: 1, rules: [] });
  put('content/encyclopedia/evidence/authoritative-sources.json', { sources: [] });
  put('site/wordpress/education/encyclopedia/current-production-batch.json', {
    publicationAuthorized: true, lessonFiles: [lessonFile]
  });
  const build = () => spawnSync(process.execPath, [script], { cwd: root, encoding: 'utf8' });
  const output = () => JSON.parse(fs.readFileSync(path.join(root,destination),'utf8'));
  try { run({root, put, canonical, first, second, lessonFile, build, output}); }
  finally { fs.rmSync(root, { recursive: true, force: true }); }
}

test('published discovery fields come only from the individual canonical lesson, never an archived draft', () => fixture(({put, canonical, build, output}) => {
  put('content/encyclopedia/zz-archive/draft.json', {
    lessons: [{ ...canonical, objective: 'ARCHIVED DRAFT OBJECTIVE', coreScience: ['ARCHIVED DRAFT SCIENCE'] }]
  });
  const result = build();
  assert.equal(result.status, 0, result.stderr);
  const index = output();
  assert.equal(index.lessons[0].objective, 'Canonical explanation');
  assert.deepEqual(index.lessons[0].coreScience, ['Canonical science']);
  assert.equal(index.lessons[0].status, 'published');
  assert.equal(index.lessons[1].status, 'catalogued-review');
  assert.equal(index.lessons[1].objective, '');
  assert.deepEqual(index.lessons[1].coreScience, []);
  assert.doesNotMatch(JSON.stringify(index), /ARCHIVED DRAFT|PRIVATE REVIEW ONLY|PRIVATE SCIENCE/);
}));

test('a cutoff is not authorization: missing, false, conflicting or held canonical records reject the build', () => fixture(({put, canonical, lessonFile, build}) => {
  for (const variant of [
    {...canonical, publicationAuthorized: undefined, reviewControl: {}},
    {...canonical, publicationAuthorized:false, reviewControl:{publicationAuthorized:false}},
    {...canonical, publicationAuthorized:true, reviewControl:{publicationAuthorized:false}},
    {...canonical, publicationAuthorized:true, reviewControl:{publicationAuthorized:true,safetyHold:true}},
    {...canonical, safetyHold:true}
  ]) {
    put(lessonFile, variant);
    const result = build();
    assert.notEqual(result.status, 0, result.stdout);
    assert.match(result.stderr, /THC-ENC-001.*authorization|THC-ENC-001.*safety hold/i);
  }
}));

test('missing canonical source cannot be substituted with a draft collection', () => fixture(({root,put,canonical,lessonFile,build}) => {
  fs.unlinkSync(path.join(root, lessonFile));
  put('content/encyclopedia/volume-01/draft-lessons-1-1.json', {lessons:[canonical]});
  const result = build();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /THC-ENC-001.*canonical/i);
}));

test('canonical identity drift and duplicate IDs reject the build rather than silently indexing mismatched text', () => fixture(({put,canonical,lessonFile,build}) => {
  put(lessonFile, {...canonical,title:'Different topic'});
  let result=build();
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/THC-ENC-001.*title/i);
  put(lessonFile,canonical);
  put('content/encyclopedia/volume-02/lessons/thc-enc-001.json', canonical);
  result=build();
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/THC-ENC-001.*duplicate|duplicate.*THC-ENC-001/i);
}));

test('failed regeneration preserves the last good output and rejects an unauthorized production pointer', () => fixture(({root,put,lessonFile,canonical,build}) => {
  assert.equal(build().status, 0);
  const previous = fs.readFileSync(path.join(root,destination),'utf8');
  put(lessonFile, {...canonical, publicationAuthorized:false});
  assert.notEqual(build().status,0);
  assert.equal(fs.readFileSync(path.join(root,destination),'utf8'),previous);
  put(lessonFile, canonical);
  put('site/wordpress/education/encyclopedia/current-production-batch.json', {
    publicationAuthorized:false,lessonFiles:[lessonFile]
  });
  const result=build();
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/authorized production pointer/);
  assert.equal(fs.readFileSync(path.join(root,destination),'utf8'),previous);
}));

test('unpublished lessons can remain safely discoverable without an individual lesson file', () => fixture(({root,put,second,build,output}) => {
  fs.unlinkSync(path.join(root,'content/encyclopedia/volume-01/lessons/thc-enc-002.json'));
  put('content/encyclopedia/volume-01/draft-lessons-2-2.json',{
    lessons:[{...second,objective:'PRIVATE UNPUBLISHED DRAFT',coreScience:['PRIVATE UNPUBLISHED DRAFT']}]
  });
  const result=build();
  assert.equal(result.status,0,result.stderr);
  const row=output().lessons.find(x=>x.id===second.id);
  assert.equal(row.status,'catalogued-review');
  assert.equal(row.objective,'');
  assert.deepEqual(row.coreScience,[]);
  assert.doesNotMatch(JSON.stringify(row),/PRIVATE UNPUBLISHED DRAFT/);
}));
