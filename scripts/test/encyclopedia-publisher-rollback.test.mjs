import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { publishVerifiedPage, wordpressPageMatches } from '../lib/wordpress-verified-page.mjs';

const source = await readFile(new URL('../publish-wordpress-encyclopedia-canonical-batch.mjs', import.meta.url), 'utf8');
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
      backupDir, path, writeFile: writeSnapshot, createHash, publishVerifiedPage, wordpressPageMatches,
      preserveExistingLessonVisual: ({content}) => content
    });
    await run(api, backupDir);
  } finally { await rm(backupDir, { recursive: true, force: true }); }
}

test('A succeeds, B fails once, and both originals are already durably written', async () => {
  const states = new Map([[1, page(1, 'original A')], [2, page(2, 'original B')]]);
  const posts = [];
  await fixture(async (url, options) => {
    const parsed = new URL(url);
    const id = Number(parsed.searchParams.get('slug')?.match(/lesson-(\d+)/)?.[1] ?? parsed.pathname.split('/').at(-1));
    if (options.method === 'GET') return Response.json(parsed.searchParams.has('slug') ? [states.get(id)] : states.get(id));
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
    for (const [slug, stages] of [['lesson-1',['prepared','acknowledged','verified']],['lesson-2',['prepared']]]) {
      for (const stage of stages) {
        const journal = JSON.parse(await readFile(path.join(dir, `operation-${slug}-${stage}.json`), 'utf8'));
        assert.equal(journal.stage, stage);
        assert.equal(journal.slug, slug);
        assert.match(journal.desiredSha256, /^[a-f0-9]{64}$/);
      }
    }
    assert.ok(!(await readdir(dir)).includes('operation-lesson-2-acknowledged.json'));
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

test('authenticated redirects are rejected before any mutation replay', async () => {
  const methods=[];
  await fixture(async (_url, options) => {
    methods.push([options.method,options.redirect]);
    if(options.redirect==='error') throw new Error('redirect refused');
    return Response.json({id:1});
  }, async ({request}) => {
    for(const method of ['POST','PATCH','PUT','DELETE']){
      await assert.rejects(request('/pages/1',{method,body:{}}),/after 1 attempt.*redirect refused/);
    }
    await assert.rejects(request('/pages/1'),/after 3 attempt.*redirect refused/);
  });
  assert.deepEqual(methods,[['POST','error'],['PATCH','error'],['PUT','error'],['DELETE','error'],['GET','error'],['GET','error'],['GET','error']]);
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


test('a successful POST with divergent stored content cannot advance the journal', async () => {
  const state = page(1, 'old');
  let posts = 0, reads = 0;
  await fixture(async (url, options) => {
    if (options.method === 'POST') { posts++; return Response.json(page(1, 'new')); }
    reads++;
    return Response.json(new URL(url).searchParams.has('slug') ? [state] : state);
  }, async ({upsertPage}, dir) => {
    await assert.rejects(upsertPage({slug:'lesson-1',title:'Lesson 1',parent:42,content:'new'}), /read-back mismatch/);
    assert.equal(posts, 1);
    assert.equal(reads, 2);
    const files = await readdir(dir);
    assert.ok(files.includes('operation-lesson-1-prepared.json'));
    assert.ok(files.includes('operation-lesson-1-acknowledged.json'));
    assert.ok(!files.includes('operation-lesson-1-verified.json'));
  });
});

for(const [name,rows,error] of [
  ['duplicate identities',[page(1,'old'),{...page(1,'old'),id:2}],/Ambiguous WordPress page identity/],
  ['existing draft',[{...page(1,'old'),status:'draft'}],/Unpublished WordPress page/],
  ['malformed lookup',{unexpected:true},/Uncertain WordPress page lookup/],
  ['truncated lookup',Array.from({length:100},()=>page(1,'old')), /Uncertain WordPress page lookup/]
]){
  test('no writes after '+name,async()=>{
    await fixture(async(url,options)=>{
      assert.equal(options.method,'GET');
      assert.equal(new URL(url).searchParams.get('status'),'any');
      return Response.json(rows);
    },async({upsertPage},dir)=>{
      await assert.rejects(upsertPage({slug:'lesson-1',title:'Lesson 1',parent:42,content:'new'}),error);
      assert.deepEqual(await readdir(dir),[]);
    });
  });
}
