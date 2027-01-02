import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {encyclopediaArticleHtml,hasArticle,inline,validateArticle} from '../lib/encyclopedia-article.mjs';
import {canonicalContentDefects,visibleLessonText} from '../lib/encyclopedia-live-copy.mjs';
import {fingerprintOf} from '../lib/encyclopedia-source-fingerprint.mjs';
const lessons=readdirSync('content/encyclopedia',{recursive:true}).map(String).filter(f=>/lessons\/thc-enc-\d+\.json$/.test(f)).map(f=>JSON.parse(readFileSync(`content/encyclopedia/${f}`,'utf8')));
const ids=new Set(lessons.map(l=>l.id));
const articles=lessons.filter(hasArticle);
test('article lessons are complete and every figure file exists',()=>{
  assert.ok(articles.length);
  for(const l of articles){
    assert.deepEqual(validateArticle(l,ids),[],l.id);
    for(const f of l.article.figures) assert.ok(existsSync(`content/encyclopedia/${f.file}`),f.file);
  }
});
test('validation catches missing references, figures and links',()=>{
  const l=structuredClone(articles[0]);
  l.article.lead.push('Bad.[[99]] {{THC-ENC-999|x}}');l.article.sections[0].blocks.push({figure:'missing'});
  const errors=validateArticle(l,ids).join('\n');
  assert.match(errors,/\[99\]/);assert.match(errors,/THC-ENC-999/);assert.match(errors,/figure missing/);
});
test('inline text is escaped',()=>assert.equal(inline('<b>~x~'),'&lt;b&gt;<em>x</em>'));
test('every in-page link has a target',()=>{
  const html=encyclopediaArticleHtml(articles[0],{assetBase:'/'});
  for(const [,id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(html.includes(`id="${id}"`),id);
});
test('the fingerprint tracks article edits and is unchanged for other lessons',()=>{
  const l=structuredClone(articles[0]),before=fingerprintOf(l);
  l.article.lead[0]+=' Edit.';assert.notEqual(fingerprintOf(l),before);
  delete l.article;assert.equal(fingerprintOf(l),'6a5c15e6142dd2a1941e99d2');
});
test('the live copy audit checks article text',()=>{
  const l=structuredClone(articles[0]),text=visibleLessonText(encyclopediaArticleHtml(l,{assetBase:'/'}));
  assert.deepEqual(canonicalContentDefects(l,text),[]);
  l.article.sections[0].blocks.push({p:'Text that was never published.'});
  assert.equal(canonicalContentDefects(l,text).length,1);
});
