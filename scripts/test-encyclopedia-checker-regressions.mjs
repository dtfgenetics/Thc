import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {curatedVisualInventory, mergeCuratedVisuals} from './lib/encyclopedia-curated-visuals.mjs';
import {buildProductionQueue} from './lib/encyclopedia-production-queue.mjs';

const scripts = path.dirname(fileURLToPath(import.meta.url));
const id = n => 'THC-ENC-' + String(n).padStart(3, '0');
const words = n => Array.from({length:n}, (_,i) => 'word' + i).join(' ');

function fixture(fn) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'thc-checker-')));
  fs.mkdirSync(path.join(root, 'data'));
  const abs = p => path.join(root, p);
  const put = (p, value) => {
    fs.mkdirSync(path.dirname(abs(p)), {recursive:true});
    fs.writeFileSync(abs(p), Buffer.isBuffer(value) ? value : JSON.stringify(value, null, 2));
  };
  const get = p => JSON.parse(fs.readFileSync(abs(p), 'utf8'));
  const run = (name, args = [], env = {}) => {
    const clean = {...process.env};
    delete clean.ENCYCLOPEDIA_VISUAL_BATCH;
    return spawnSync(process.execPath, [path.join(scripts, name), ...args], {
      cwd:root, encoding:'utf8', env:{...clean, ...env}
    });
  };
  const snapshot = () => {
    const result = {};
    const walk = dir => {
      for (const item of fs.readdirSync(dir, {withFileTypes:true})) {
        const full = path.join(dir, item.name);
        if (item.isDirectory()) walk(full);
        else result[path.relative(root, full)] = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
      }
    };
    walk(root);
    return result;
  };
  try { fn({root,abs,put,get,run,snapshot}); }
  finally { fs.rmSync(root, {recursive:true,force:true}); }
}

function lessons(f, count = 2) {
  const entries = [];
  for (let n=1; n<=count; n++) {
    const entry = {id:id(n),number:n,part:1,title:'Lesson '+n};
    entries.push(entry);
    const long = n === 1;
    f.put('content/encyclopedia/volume-01/lessons/' + id(n).toLowerCase() + '.json', {
      ...entry,
      objective:'Explain how to observe and record plant growth under controlled conditions.',
      terms:[{term:'One',definition:'First term'},{term:'Two',definition:'Second term'},{term:'Three',definition:'Third term'}],
      coreScience:[words(long?60:10), words(long?60:10), words(long?60:10)],
      cultivationRelevance:[words(long?40:5) + '\n\t' + words(long?40:5)],
      measureAndRecord:[
        {field:'Measurement one',requirement:words(long?40:12)},
        {field:'Measurement two',requirement:words(long?40:12)}
      ],
      misconceptions:['First misconception','Second misconception','Third misconception'],
      evidenceLimits:[words(long?40:5)],
      crossLinks:id(3)+', '+id(4),
      sourceNotes:['Source one','Source two','Source three'],
      visuals:[{assetId:'pending-'+n,qaStatus:'review_pending'}],
      publicationAuthorized:true
    });
  }
  f.put('content/encyclopedia/current-controlled-registry.json',{entries});
  f.put('configuration/encyclopedia-topics.json',{topics:[{part:1,title:'Topic',slug:'topic'}]});
  return entries;
}

function curated(f, n=1) {
  const filename=id(n)+'_Curated_Figure.jpg';
  const repositoryPath='site/wordpress/assets/infographics/'+filename;
  f.put(repositoryPath,Buffer.from('ffd8ffe000104a464946','hex'));
  const map='site/wordpress/education/encyclopedia/volume01-visual-map.json';
  const bindingPath='data/encyclopedia-approved-visual-alt-sources.json';
  const altPath='site/wordpress/education/test-v6-visual-map.json';
  const doc=fs.existsSync(f.abs(map))?f.get(map):{schemaVersion:1,items:[]};
  const bindings=fs.existsSync(f.abs(bindingPath))?f.get(bindingPath):{schemaVersion:1,items:[]};
  const alts=fs.existsSync(f.abs(altPath))?f.get(altPath):{schemaVersion:1,chapters:{test:[]}};
  doc.items.push({id:id(n),title:'Lesson '+n,assetPath:filename});
  bindings.items.push({id:id(n),assetPath:filename,altSourceMap:'test-v6-visual-map.json'});
  alts.chapters.test.push({file:filename,alt:'Reviewed description of the figure.'});
  f.put(map,doc); f.put(bindingPath,bindings); f.put(altPath,alts);
  return {filename,repositoryPath,map,bindingPath,altPath};
}

const ok = r => assert.equal(r.status,0,r.stdout+'\n'+r.stderr);

test('scorecard counts whitespace-separated words and still flags short lessons',()=>fixture(f=>{
  lessons(f);
  ok(f.run('build-encyclopedia-completion-scorecard.mjs'));
  let rows=f.get('data/encyclopedia-completion-scorecard.json').lessons;
  assert.equal(rows[0].depthMetrics.coreScienceWords,180);
  assert.equal(rows[0].depthMetrics.cultivationRelevanceWords,80);
  assert.equal(rows[0].depthMetrics.measurementGuidanceWords,84);
  assert.equal(rows[0].depthMetrics.evidenceLimitsWords,40);
  assert.equal(rows[0].contentContractComplete,true);
  assert.equal(rows[1].contentContractComplete,false);
  assert.ok(rows[1].missing.includes('core science'));
  assert.ok(rows[0].missing.includes('approved teaching visual'));

  curated(f,1);
  ok(f.run('build-encyclopedia-completion-scorecard.mjs'));
  rows=f.get('data/encyclopedia-completion-scorecard.json').lessons;
  assert.ok(!rows[0].missing.includes('approved teaching visual'));
  assert.ok(rows[1].missing.includes('approved teaching visual'));
}));

function evidence(f, mapped) {
  f.put('data/encyclopedia-source-resolution-queue.json',{references:[{
    referenceId:'ref-1',traceabilityRequired:true,traceable:true,resolvedAuthoritativeSourceIds:['source-1']
  }]});
  f.put('data/encyclopedia-claim-evidence-candidates.json',{lessons:[{
    lessonId:id(1),claims:[{claimKind:'core science',candidateClaim:'A test claim.',sourceReferenceIds:['ref-1']}]
  }]});
  f.put('data/encyclopedia-evidence-tracking.json',{lessons:[{id:id(1),evidence:{claimEvidenceCount:mapped?1:0}}]});
  f.put('content/encyclopedia/evidence/evidence-batch-001.json',{
    batchId:'ENC-EVID-BATCH-001',claimEvidence:[{evidenceId:'ENC-EVID-0001',lessonId:id(2)}]
  });
  f.put('data/encyclopedia-candidate-evidence-batch-report.json',{generatedBatch:'ENC-EVID-BATCH-001',mappedLessons:1});
}

test('candidate evidence builder leaves files unchanged when nothing can be added',()=>{
  for(const mapped of [true,false]) fixture(f=>{
    evidence(f,mapped);
    if(!mapped) f.put('data/encyclopedia-source-resolution-queue.json',{references:[]});
    const before=f.snapshot();
    const r=f.run('build-encyclopedia-candidate-evidence-batch.mjs');
    ok(r);
    const result=JSON.parse(r.stdout);
    assert.equal(result.status,'nothing_to_add');
    assert.equal(result.generatedBatch,null);
    assert.equal(result.mappedLessons,0);
    assert.equal(result.skippedLessons,mapped?0:1);
    assert.deepEqual(f.snapshot(),before);
  });
});

test('candidate evidence builder still writes a review-pending batch when candidates exist',()=>fixture(f=>{
  evidence(f,false);
  ok(f.run('build-encyclopedia-candidate-evidence-batch.mjs'));
  const batch=f.get('content/encyclopedia/evidence/evidence-batch-002.json');
  assert.equal(batch.claimEvidence.length,1);
  assert.equal(batch.claimEvidence[0].evidenceId,'ENC-EVID-0002');
  assert.equal(batch.claimEvidence[0].reviewState,'source_collected_needs_science_review');
  assert.equal(batch.publicationEffect,'none_review_state_unchanged');
}));

test('visual candidate builder is a non-destructive no-op only when no artwork is pending',()=>fixture(f=>{
  const index='content/encyclopedia/visual-production-batches/index.json';
  const packet='content/encyclopedia/visual-production-batches/batch-001.json';
  const existing='build/encyclopedia-visual-candidates/batch-001/previous.svg';
  f.put(existing,Buffer.from('previous staging file'));

  assert.notEqual(f.run('build-encyclopedia-visual-candidates.mjs').status,0,'missing index and packet must fail');

  f.put(index,{batchCount:0,visualTaskCount:0,artworkNeededCount:0,batches:[]});
  let before=f.snapshot();
  let r=f.run('build-encyclopedia-visual-candidates.mjs');
  ok(r);
  assert.match(r.stdout,/Nothing to add/);
  assert.deepEqual(f.snapshot(),before);

  f.put(index,{batchCount:1,visualTaskCount:1,artworkNeededCount:1,batches:[{batchId:'batch-001'}]});
  before=f.snapshot();
  r=f.run('build-encyclopedia-visual-candidates.mjs');
  assert.notEqual(r.status,0,'a missing pending packet must still fail');
  assert.match(r.stderr,/Production packet not found/);
  assert.deepEqual(f.snapshot(),before);

  f.put(packet,{batchId:'batch-001',items:[]});
  before=f.snapshot();
  r=f.run('build-encyclopedia-visual-candidates.mjs');
  ok(r);
  assert.match(r.stdout,/Nothing to add/);
  assert.deepEqual(f.snapshot(),before);

  f.put(packet,{batchId:'batch-001',items:[{lessonId:id(1),title:'Lesson 1',purpose:'Show a process.'}]});
  ok(f.run('build-encyclopedia-visual-candidates.mjs',['1']));
  const manifest=f.get('build/encyclopedia-visual-candidates/batch-001/manifest.json');
  assert.equal(manifest.items.length,1);
  assert.equal(manifest.publicationEffect,'none');
  assert.ok(fs.existsSync(f.abs('build/encyclopedia-visual-candidates/batch-001/'+id(1)+'_review-candidate-v1.svg')));
}));

test('learning and readiness reports count only verified curated visuals',()=>fixture(f=>{
  const entries=lessons(f);
  const c=curated(f,1);
  f.put('site/wordpress/assets/infographics/'+id(2)+'_01_core-concept-overview.png',Buffer.from('89504e470d0a1a0a','hex'));
  f.put('content/encyclopedia/visual-production-queue-v1.json',{items:entries.map(e=>({lessonId:e.id,queueId:e.id}))});
  f.put('data/encyclopedia-visual-approved-assets.json',{assets:[]});
  f.put('data/encyclopedia-assessment-rationale-package.json',{lessons:[]});
  f.put('data/encyclopedia-evidence-tracking.json',{lessons:entries.map(e=>({
    id:e.id,evidence:{claimEvidenceCount:1,reviewState:'source_collected_needs_independent_review'},
    publicationState:{publicationAuthorized:true}
  }))});
  f.put('data/encyclopedia-source-resolution-queue.json',{lessons:entries.map(e=>({
    id:e.id,resolutionState:'source_traceable_authority_review_pending'
  }))});

  const approvedLedger=fs.readFileSync(f.abs('data/encyclopedia-visual-approved-assets.json'),'utf8');
  const strict=f.run('audit-encyclopedia-learning-quality.mjs',['--strict']);
  assert.equal(strict.status,1,'lessons without approved visuals must still fail strict audit');
  assert.match(strict.stderr,/1 lesson\(s\) lack an approved teaching visual/);
  const audit=f.get('data/encyclopedia-learning-quality-audit.json');
  assert.equal(audit.summary.visualComplete,1);
  assert.equal(audit.summary.curatedVisuals,1);
  assert.equal(audit.lessons[0].approvedVisual,true);
  assert.equal(audit.lessons[0].curatedVisualAsset.repositoryPath,c.repositoryPath);
  assert.equal(audit.lessons[1].approvedVisual,false);

  ok(f.run('build-encyclopedia-completion-scorecard.mjs'));
  ok(f.run('build-encyclopedia-production-readiness.mjs'));
  const readiness=f.get('data/encyclopedia-production-readiness.json');
  assert.equal(readiness.summary.visualApproved,1);
  assert.equal(readiness.lessons[0].visual.approved,true);
  assert.equal(readiness.lessons[0].visual.approvedRepositoryPath,c.repositoryPath);
  assert.equal(readiness.lessons[0].visual.approvedAssetSha256,readiness.lessons[0].visual.currentAssetSha256);
  assert.equal(readiness.lessons[1].visual.approved,false);
  assert.ok(readiness.lessons[0].blockers.includes('claim_evidence_incomplete'));
  assert.equal(fs.readFileSync(f.abs('data/encyclopedia-visual-approved-assets.json'),'utf8'),approvedLedger);

  const item=curatedVisualInventory(f.root,entries).get(id(1));
  assert.equal(mergeCuratedVisuals([item],item).length,1);

  const queueAudit=structuredClone(audit);
  queueAudit.summary.visualLedgerStatus='missing';
  const queue=buildProductionQueue(queueAudit);
  assert.ok(!queue.items.find(item=>item.lessonId===id(1)).gaps.includes('visual_verification_unavailable'));
  assert.ok(queue.items.find(item=>item.lessonId===id(2)).gaps.includes('visual_verification_unavailable'));
}));

test('curated visual inventory rejects missing, mismatched, duplicate, unsafe, and invalid assets',()=>{
  const variants={
    missing: (f,c)=>fs.unlinkSync(f.abs(c.repositoryPath)),
    invalidImage:(f,c)=>f.put(c.repositoryPath,Buffer.from('not an image')),
    missingAlt:(f,c)=>f.put(c.bindingPath,{schemaVersion:1,items:[]}),
    mismatchedAlt:(f,c)=>{const d=f.get(c.bindingPath);d.items[0].assetPath='other.jpg';f.put(c.bindingPath,d);},
    wrongLesson:(f,c)=>{const d=f.get(c.map);d.items[0].assetPath='THC-ENC-002_Curated_Figure.jpg';f.put(c.map,d);},
    traversal:(f,c)=>{const d=f.get(c.map);d.items[0].assetPath='THC-ENC-001_../../outside.jpg';f.put(c.map,d);},
    duplicate:(f,c)=>{const d=f.get(c.map);d.items.push({...d.items[0]});f.put(c.map,d);},
    title:(f,c)=>{const d=f.get(c.map);d.items[0].title='Different lesson';f.put(c.map,d);},
    hash:(f,c)=>{const d=f.get(c.map);d.items[0].sha256='0'.repeat(64);f.put(c.map,d);},
    retired:(f,c)=>{const d=f.get(c.map);d.items[0].retired=true;f.put(c.map,d);},
    symlink:(f,c)=>{fs.renameSync(f.abs(c.repositoryPath),f.abs('original.jpg'));fs.symlinkSync(f.abs('original.jpg'),f.abs(c.repositoryPath));}
  };
  for(const [name,mutate] of Object.entries(variants)) fixture(f=>{
    const entries=lessons(f);
    const c=curated(f,1);
    assert.equal(curatedVisualInventory(f.root,entries).size,1);
    mutate(f,c);
    assert.equal(curatedVisualInventory(f.root,entries).size,0,name);
  });
});

test('discovery index distinguishes curated visuals from unapproved candidates',()=>fixture(f=>{
  lessons(f,2);
  const first='content/encyclopedia/volume-01/lessons/thc-enc-001.json';
  for(const n of [1,2]){
    const p='content/encyclopedia/volume-01/lessons/'+id(n).toLowerCase()+'.json';
    const d=f.get(p);d.reviewControl={publicationAuthorized:true};f.put(p,d);
  }
  f.put('configuration/encyclopedia-topics.json',{topics:[{part:1,title:'Topic',slug:'topic',range:[1,2]}]});
  f.put('configuration/encyclopedia-search-language.json',{schemaVersion:1,rules:[]});
  f.put('content/encyclopedia/evidence/authoritative-sources.json',{sources:[]});
  f.put('site/wordpress/education/encyclopedia/current-production-batch.json',{
    publicationAuthorized:true,lessonFiles:[first,'content/encyclopedia/volume-01/lessons/thc-enc-002.json']
  });
  const c=curated(f,1);
  f.put('site/wordpress/assets/infographics/'+id(2)+'_01_core-concept-overview.png',Buffer.from('89504e470d0a1a0a','hex'));
  ok(f.run('build-encyclopedia-discovery-index.mjs'));
  const index=f.get('site/public-route-patch/learn/encyclopedia/encyclopedia-index.json');
  assert.equal(index.lessons[0].visual.state,'curated');
  assert.equal(index.lessons[0].visual.assetFile,c.filename);
  assert.equal(index.lessons[1].visual.state,'candidate');
  assert.equal(index.lessons[1].visual.assetKind,'review-pending');
}));
