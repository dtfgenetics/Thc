import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const source = await readFile(new URL('../publish-wordpress-encyclopedia-canonical-batch.mjs', import.meta.url), 'utf8');
const workflow = await readFile(new URL('../../.github/workflows/wordpress-encyclopedia-production.yml', import.meta.url), 'utf8');
const start = source.indexOf('const sleep=');
const end = source.indexOf('const toolLinksFor=', start);
assert.ok(start >= 0 && end > start);

function page(id, content) {
  return { id, slug: 'lesson-' + id, parent: 42, status: 'publish', comment_status: 'closed',
    title: { raw: 'Lesson ' + id }, content: { raw: content }, excerpt: { raw: '' }, password: 'do-not-export' };
}

async function fixture(fetchImpl, run, writeSnapshot = writeFile) {
  const backupDir = await mkdtemp(path.join(os.tmpdir(), 'dtf-ency-rollback-'));
  try {
    const api = vm.runInNewContext(source.slice(start, end) + '\n({upsertPage, request, backups})', {
      process: { env: { WP_WRITE_DELAY_MS: '0' } }, setTimeout: fn => fn(), AbortSignal, Response,
      fetch: fetchImpl, site: 'https://example.invalid', auth: 'fixture', console: { warn() {} },
      backupDir, path, writeFile: writeSnapshot, preserveExistingLessonVisual: ({content}) => content
    });
    await run(api, backupDir);
  } finally { await rm(backupDir, { recursive: true, force: true }); }
}

test('A succeeds, B fails once, and both originals are already durably written', async () => {
  const states = new Map([[1, page(1, 'original A')], [2, page(2, 'original B')]]);
  const posts = [];
  await fixture(async (url, options) => {
    const id = Number(url.match(/lesson-(\d+)/)?.[1] ?? url.split('?')[0].split('/').at(-1));
    if (options.method === 'GET') return Response.json(url.includes('slug=') ? [states.get(id)] : states.get(id));
    posts.push(id);
    if (id === 2) return Response.json({ code: 'db_update_error' }, { status: 500 });
    states.set(id, page(id, JSON.parse(options.body).content));
    return Response.json(states.get(id));
  }, async ({upsertPage, backups}, dir) => {
    for (const id of [1, 2]) {
      const upsert = upsertPage({slug: 'lesson-' + id, title: 'Lesson ' + id, parent: 42, content: 'changed'});
      if (id === 1) await upsert;
      else await assert.rejects(upsert, /500 after 1 attempt.*db_update_error/);
    }
    assert.deepEqual(posts, [1, 2]);
    for (const [id, old] of [[1, 'original A'], [2, 'original B']]) {
      const snapshot = JSON.parse(await readFile(path.join(dir, 'pre-write-page-' + id + '.json'), 'utf8'));
      assert.equal(snapshot.content.raw, old);
      assert.equal(snapshot.password, undefined);
      assert.deepEqual(JSON.parse(JSON.stringify(backups.find(entry => entry.id === id))), snapshot);
    }
    assert.equal(states.get(1).content.raw, 'changed');
  });
});

test('unchanged publish produces no writes or snapshots', async () => {
  const state = page(1, 'same');
  await fixture(async (_url, options) => {
    assert.equal(options.method, 'GET');
    return Response.json([state]);
  }, async ({upsertPage}, dir) => {
    await upsertPage({slug: 'lesson-1', title: 'Lesson 1', parent: 42, content: 'same'});
    assert.deepEqual(await readdir(dir), []);
  });
});

test('ambiguous writes do not replay; transient reads still do', async () => {
  let posts = 0, reads = 0;
  await fixture(async (_url, {method}) => {
    if (method === 'POST') { posts++; throw new Error('timeout after socket closed'); }
    if (++reads < 2) return Response.json({}, {status: 429});
    return Response.json({id: 1});
  }, async ({request}) => {
    await assert.rejects(request('/pages/1', {method:'POST', body:{}}), /after 1 attempt/);
    assert.equal(posts, 1);
    assert.equal((await request('/pages/1')).data.id, 1);
    assert.equal(reads, 2);
  });
});

test('failure artifacts do not depend on the success report output', () => {
  const step = workflow.split('name: Upload failure-path encyclopedia rollback snapshots')[1].split('- name:')[0];
  assert.match(step, /always\(\).*steps\.publish\.outcome == 'failure'/);
  assert.match(step, /BACKUP_ROOT.*pre-write-page-\*\.json/);
  assert.doesNotMatch(step, /steps\.publish\.outputs/);
});

test('write redirects are rejected before any replay and GET redirects remain supported', async () => {
  const methods=[];
  await fixture(async (_url, options) => {
    methods.push([options.method,options.redirect]);
    if(options.redirect==='error') throw new Error('redirect refused');
    return Response.json({id:1});
  }, async ({request}) => {
    for(const method of ['POST','PATCH','PUT','DELETE']){
      await assert.rejects(request('/pages/1',{method,body:{}}),/after 1 attempt.*redirect refused/);
    }
    assert.equal((await request('/pages/1')).data.id,1);
  });
  assert.deepEqual(methods,[['POST','error'],['PATCH','error'],['PUT','error'],['DELETE','error'],['GET','follow']]);
});

test('rendered-only edit values cannot be mistaken for an unchanged page', async () => {
  for(const field of ['title','content','excerpt']){
    const state=page(1,'same');
    state[field]={rendered:state[field].raw};
    await fixture(async (_url,options) => {
      assert.equal(options.method,'GET');
      return Response.json([state]);
    }, async ({upsertPage},dir) => {
      await assert.rejects(upsertPage({slug:'lesson-1',title:'Lesson 1',parent:42,content:'same'}),new RegExp('Cannot snapshot raw '+field));
      assert.deepEqual(await readdir(dir),[]);
    });
  }
});

test('snapshot persistence failure prevents the POST', async () => {
  const state = page(1, 'old');
  let posts = 0;
  await fixture(async (_url, options) => {
    if (options.method === 'POST') posts++;
    return Response.json([state]);
  }, async ({upsertPage, backups}, dir) => {
    await assert.rejects(upsertPage({slug:'lesson-1',title:'Lesson 1',parent:42,content:'new'}), /snapshot disk failure/);
    assert.equal(posts, 0);
    assert.equal(backups.length, 0);
    assert.deepEqual(await readdir(dir), []);
  }, async () => { throw new Error('snapshot disk failure'); });
});

for (const mode of ['exact','wrong-id','wrong-read-id','wrong-content','wrong-title','wrong-excerpt','wrong-parent','wrong-status','wrong-slug','wrong-comments','rendered-only','new-exact','new-invalid-id','read-fails','post-fails']) {
  test('authoritative read-back: '+mode, async () => {
    let posts=0, reads=0;
    const original=page(1,'old'), desired=page(1,'new');
    await fixture(async (url, options) => {
      if(options.method==='POST'){
        posts++;
        if(mode==='post-fails') return Response.json({}, {status:500});
        return Response.json({id:mode==='wrong-id'?2:mode==='new-invalid-id'?null:1});
      }
      reads++;
      if(url.includes('slug=')) return Response.json(mode.startsWith('new-')?[]:[original]);
      if(mode==='read-fails') return Response.json({}, {status:400});
      const fresh=JSON.parse(JSON.stringify(desired));
      if(mode==='wrong-read-id') fresh.id=2;
      if(mode==='wrong-content') fresh.content.raw='old';
      if(mode==='wrong-title') fresh.title.raw='wrong';
      if(mode==='wrong-excerpt') fresh.excerpt.raw='wrong';
      if(mode==='wrong-parent') fresh.parent=43;
      if(mode==='wrong-status') fresh.status='draft';
      if(mode==='wrong-slug') fresh.slug='other';
      if(mode==='wrong-comments') fresh.comment_status='open';
      if(mode==='rendered-only') fresh.content={rendered:'new'};
      return Response.json(fresh);
    },async ({upsertPage},dir)=>{
      const op=upsertPage({slug:'lesson-1',title:'Lesson 1',parent:42,content:'new'});
      if(mode==='exact'||mode==='new-exact') assert.equal((await op).content.raw,'new');
      else await assert.rejects(op,/do not replay|failed 400|failed 500/);
      assert.equal(posts,1);
      assert.equal(reads,['wrong-id','new-invalid-id','post-fails'].includes(mode)?1:2);
      assert.equal((await readdir(dir)).length,mode.startsWith('new-')?0:1);
    });
  });
}
