import assert from 'node:assert/strict';
import test from 'node:test';
import { mutatedVisualPages, publishVisualPage } from './lib/encyclopedia-visual-page-write.mjs';

const page={id:41,link:'https://dtfseeds.com/learn/encyclopedia/thc-enc-041/',status:'publish',content:{raw:'existing approved body'}};
const row={page,raw:page.content.raw,item:{id:'THC-ENC-041',assetPath:'THC-ENC-041_Root_Tip.jpg'},
  media:{id:null,source_url:'https://dtfseeds.com/wp-content/uploads/root-tip.jpg'},
  mediaSourceType:'wordpress-media',mediaSlug:'root-tip',assetHash:'test-canonical-hash'};

test('the first change writes once; an exact replay only reads and stays in the audit',async()=>{
  let stored=page,posts=0,reads=0;
  const io={post:async (x,content)=>{posts++;stored={...stored,content:{raw:content}};return stored;},
    readVerified:async()=>{reads++;return stored;}};
  const records=[];
  await publishVisualPage(row,'approved body with direct image and alt text',records,io);
  const fresh={...row,page:stored,raw:stored.content.raw};
  await publishVisualPage(fresh,stored.content.raw,records,io);
  assert.equal(posts,1);
  assert.equal(reads,2);
  assert.deepEqual(records.map(x=>[x.writeState,x.storedContentVerified]),[['written',true],['unchanged',true]]);
  assert.deepEqual(mutatedVisualPages(records),[records[0]]);
  assert.equal(records[1].assetPath,row.item.assetPath);
});

test('a changed page after preflight never becomes a false no-op or a write',async()=>{
  const records=[];
  await assert.rejects(publishVisualPage(row,row.raw,records,{
    post:async()=>assert.fail('unexpected post'),
    readVerified:async()=>({...page,content:{raw:'edited by someone else'}}),
  }),/changed after preflight/);
  assert.deepEqual(records,[]);
});

test('only a recorded write remains eligible for rollback after a verification failure',async()=>{
  const records=[];
  await publishVisualPage(row,row.raw,records,{post:async()=>assert.fail('unexpected post'),readVerified:async()=>page});
  await assert.rejects(publishVisualPage(row,'new body',records,{
    post:async()=>page,readVerified:async()=>{throw new Error('verification unavailable');},
  }),/verification unavailable/);
  assert.equal(records[0].writeState,'unchanged');
  assert.equal(records[1].storedContentVerified,false);
  assert.deepEqual(mutatedVisualPages(records),[records[1]]);
});

test('publisher CLI never POSTs a second time for an identical approved map',async()=>{
  const [{mkdtemp,mkdir,writeFile,rm},{tmpdir},{default:path},{createServer},{execFile},{promisify},{fileURLToPath}]=await Promise.all([
    import('node:fs/promises'),import('node:os'),import('node:path'),import('node:http'),
    import('node:child_process'),import('node:util'),import('node:url'),
  ]);
  const tmp=await mkdtemp(path.join(tmpdir(),'thc-encyclopedia-replay-'));
  const publisher=fileURLToPath(new URL('./attach-wordpress-encyclopedia-visuals.mjs',import.meta.url));
  const itemIds=['THC-ENC-041','THC-ENC-042'];
  const map={schemaVersion:1,batch:'isolated-approved-test',items:itemIds.map(id=>({
    id,title:'Fixture for '+id,assetPath:id+'_fixture.jpg',altText:'Reviewed fixture '+id,
  }))};
  const pages=new Map(itemIds.map((id,i)=>[i+41,{
    id:i+41,slug:id.toLowerCase(),status:'publish',link:'http://127.0.0.1/learn/encyclopedia/'+id.toLowerCase()+'/',
    content:{raw:'<main data-thc-encyclopedia-id="'+id+'">Lesson body\n<!-- THC-ENC-VISUAL-ANCHOR --></main>'},
  }]));
  let posts=0;
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    const json=(body,code=200)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(body));};
    if(req.method==='GET'&&url.pathname==='/wp-json/wp/v2/pages'){
      return json([...pages.values()].filter(row=>row.slug===url.searchParams.get('slug')));
    }
    if(req.method==='GET'&&url.pathname==='/wp-json/wp/v2/media') return json([]);
    const match=/^\/wp-json\/wp\/v2\/pages\/(\d+)$/.exec(url.pathname);
    const key=Number(match?.[1]);
    if(!pages.has(key)) return json({error:'unexpected route'},404);
    if(req.method==='GET') return json(pages.get(key));
    if(req.method==='POST'){
      posts++;
      let text='';for await(const chunk of req) text+=chunk;
      const body=JSON.parse(text),current=pages.get(key);
      pages.set(key,{...current,status:body.status,content:{raw:body.content}});
      return json(pages.get(key));
    }
    return json({error:'unexpected mutation'},404);
  });
  try{
    const assetPath=path.join(tmp,'site/wordpress/assets/infographics');
    await mkdir(assetPath,{recursive:true});
    for(const item of map.items) await writeFile(path.join(assetPath,item.assetPath),'local fixture '+item.id);
    const mapPath=path.join(tmp,'map.json');
    await writeFile(mapPath,JSON.stringify(map));
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const env={...process.env,WP_SITE_URL:'http://127.0.0.1:'+server.address().port,
      WP_API_USERNAME:'fixture',WP_API_PASSWORD:'fixture',BACKUP_ROOT:path.join(tmp,'backups'),
      ENCYCLOPEDIA_VISUAL_MAP:mapPath,ENCYCLOPEDIA_VISUAL_WP_WRITE_DELAY_MS:'0'};
    const run=async(extra={})=>JSON.parse((await promisify(execFile)(process.execPath,[publisher],{cwd:tmp,env:{...env,...extra},timeout:15000})).stdout);
    const canary={ENCYCLOPEDIA_VISUAL_RELEASE_MODE:'root-tip'};
    await assert.rejects(run(canary),/root-tip writer accepts exactly one/);
    assert.equal(posts,0);
    const rootTip={...map.items[0],assetKind:'existing-canonical-raster'};
    await writeFile(mapPath,JSON.stringify({...map,items:[rootTip]}));
    const scoped=await run(canary),scopedReplay=await run(canary);
    assert.equal(scoped.lessonVisualPageWrites,1);
    assert.equal(scopedReplay.lessonVisualPageWrites,0);
    assert.equal(scopedReplay.lessonVisualsAttached,1);
    assert.equal(posts,1);
    assert.doesNotMatch(pages.get(42).content.raw,/data-thc-lesson-visual-id/);
    await writeFile(mapPath,JSON.stringify(map));
    const first=await run(),second=await run();
    assert.equal(posts,2,'only the first run can write');
    assert.equal(first.lessonVisualPageWrites,1);
    assert.equal(first.newMediaUploads,0);
    assert.equal(second.lessonVisualPageWrites,0);
    assert.equal(second.lessonVisualsUnchanged,2);
    assert.equal(second.lessonVisualsAttached,2);
    assert.ok(second.updated.every(row=>row.storedContentVerified&&row.writeState==='unchanged'));
    for(const row of pages.values()) assert.equal(row.content.raw.split('data-thc-lesson-visual-id=').length-1,1);
  }finally{
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await rm(tmp,{recursive:true,force:true});
  }
});
