#!/usr/bin/env node
// Read-only reconciliation of a downloaded encyclopedia publisher rollback artifact.
// This command never authorizes or performs a mutation.
import {readdir,readFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {assessRecovery} from './lib/wordpress-verified-page.mjs';

const argv=process.argv.slice(2);
if(argv.length!==1){console.error('Usage: node scripts/reconcile-wordpress-publisher-journal.mjs <journal-directory>');process.exit(2);}
const dir=argv[0];
const site=new URL(process.env.WP_SITE_URL||'https://dtfseeds.com');
if(site.protocol!=='https:'||site.username||site.password||site.pathname!=='/'||site.search||site.hash)throw Error('WP_SITE_URL must be an HTTPS origin');
const user=process.env.WP_API_USERNAME,pass=process.env.WP_API_PASSWORD;
if(!user||!pass)throw Error('WordPress read credentials required');
const auth='Basic '+Buffer.from(user+':'+pass).toString('base64');
const files=new Set(await readdir(dir));
const hashPayload=p=>createHash('sha256').update(JSON.stringify(p)).digest('hex');
async function json(name){return JSON.parse(await readFile(path.join(dir,name),'utf8'));}
async function optional(name){return files.has(name)?json(name):null;}
async function get(endpoint,{missing=false}={}){
  const url=new URL('/wp-json/wp/v2'+endpoint,site);
  url.searchParams.set('dtf_reconcile',Date.now().toString());
  const response=await fetch(url,{method:'GET',redirect:'error',headers:{Authorization:auth,Accept:'application/json','Cache-Control':'no-cache, no-store, max-age=0'},signal:AbortSignal.timeout(30000)});
  const data=await response.json();
  if(missing&&response.status===404&&data?.code==='rest_post_invalid_id')return null;
  if(!response.ok)throw Error('WordPress read failed: HTTP '+response.status);
  return data;
}
const preparedNames=[...files].filter(f=>/^operation-thc-enc-\d{3,}-prepared\.json$/.test(f)).sort();
if(!preparedNames.length)throw Error('No prepared operations in journal directory');
const expectedNames=new Set(preparedNames.flatMap(f=>['prepared','acknowledged','verified'].map(stage=>f.replace(/-prepared\.json$/,'-'+stage+'.json'))));
for(const f of files)if(f.startsWith('operation-')&&!expectedNames.has(f))throw Error('Unexpected or orphaned operation record: '+f);
const results=[];
for(const file of preparedNames){
  const prepared=await json(file);
  const slug=file.slice('operation-'.length,-'-prepared.json'.length);
  if(prepared.slug!==slug)throw Error('Journal filename does not match operation slug');
  const acknowledged=await optional('operation-'+slug+'-acknowledged.json');
  const verified=await optional('operation-'+slug+'-verified.json');
  // Validate identity before using journal values in REST paths.
  assessRecovery({prepared,acknowledged,verified,candidates:[],hashPayload});
  const id=acknowledged?.pageId??prepared.pageId;
  const snapshot=prepared.operation==='update'?await optional('pre-write-page-'+prepared.pageId+'.json'):null;
  let candidates;
  if(id!==null){
    const page=await get('/pages/'+id+'?context=edit',{missing:true});
    candidates=page===null?[]:[page];
  }else{
    const query=new URLSearchParams({slug,context:'edit',status:'any',parent:String(prepared.parent),per_page:'100'});
    candidates=await get('/pages?'+query);
  }
  results.push(assessRecovery({prepared,acknowledged,verified,candidates,snapshot,hashPayload}));
}
const needsReview=results.filter(r=>r.requiresReview).length;
console.log(JSON.stringify({schemaVersion:1,readOnly:true,operations:results.length,needsReview,results},null,2));
if(needsReview)process.exitCode=1;
