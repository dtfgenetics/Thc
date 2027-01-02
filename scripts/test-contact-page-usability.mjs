import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html=readFileSync(new URL('../site/wordpress/pages/contact.html',import.meta.url),'utf8');
// Index scanning instead of regex tag stripping: regex removal of
// <style>/<details> elements is the incomplete-sanitization pattern
// CodeQL flags (js/bad-tag-filter), and this test only needs the
// markup outside those elements.
function stripElements(markup,tag){
  const lower=markup.toLowerCase();
  let out='',cursor=0;
  for(;;){
    const open=lower.indexOf('<'+tag,cursor);
    if(open===-1){out+=markup.slice(cursor);break;}
    const after=markup[open+tag.length+1];
    if(after!=='>'&&!/\s/.test(after||'')){out+=markup.slice(cursor,open+1);cursor=open+1;continue;}
    out+=markup.slice(cursor,open);
    let depth=1,scan=open+tag.length+1;
    while(depth>0){
      const nextOpen=lower.indexOf('<'+tag,scan);
      const nextClose=lower.indexOf('</'+tag,scan);
      if(nextClose===-1){scan=markup.length;break;}
      if(nextOpen!==-1&&nextOpen<nextClose){depth+=1;scan=nextOpen+tag.length+1;}
      else{depth-=1;scan=nextClose+tag.length+2;}
    }
    const closeEnd=markup.indexOf('>',scan);
    cursor=closeEnd===-1?markup.length:closeEnd+1;
  }
  return out;
}
const body=stripElements(html,'style');
const hrefs=markup=>[...markup.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)].map(m=>m[1]);
const discord='https://discord.gg/xJbUeHFPMt';
assert.deepEqual(hrefs(body),[discord,'/community/','/seeds/','/learn/','/games/',discord,'/tools/',discord],'Preserve all eight established contact links, in order');
assert.equal((body.match(/<h1\b/gi)||[]).length,1,'Source must contain one primary heading');
assert.match(body,/data-dtf-layout="contact-visual-v2"/,'Preserve ownership marker');
assert.doesNotMatch(body,/contact-mini-path|contact-router-preview/,'Do not expose decorative faux links');
const cards=[...body.matchAll(/<article class="route-card">([\s\S]*?)<\/article>/g)].map(m=>m[1]);
assert.equal(cards.length,6);
for(const card of cards){
 const optional=card.match(/<details>([\s\S]*?)<\/details>/);
 assert.ok(optional,'Each topic must expose optional native guidance collapsed by default');
 assert.match(optional[1],/^<summary aria-label="What to include — [^"]+">/,'Disclosure must have a contextual accessible name');
 assert.equal(hrefs(optional[1]).length,0,'No direct contact link may be hidden');
 assert.equal(hrefs(card.replace(optional[0],'')).length,1,'Exactly one visible destination per topic');
}
assert.equal((body.match(/<details>/g)||[]).length,7,'Six topic disclosures and one privacy guidance disclosure');
assert.doesNotMatch(body,/<details\b[^>]*\bopen\b/i);
const visible=stripElements(body,'details');
assert.match(visible,/Adults only; no sales or trades\./);
assert.match(visible,/Never share passwords, recovery codes, private keys or payment-card details/);
assert.match(html,/\.contact-v2 \.route-copy summary\{[^}]*min-height:44px/);
assert.match(html,/\.contact-v2 :is\(a,summary\):focus-visible/);
assert.match(html,/@media\(max-width:700px\)\{\.contact-v2 \.route-grid\{grid-template-columns:1fr\}/);
console.log('Contact usability: 8 existing visible destinations, 6 direct topic links, 7 native collapsed disclosures, visible safety guidance, mobile and focus CSS contracts.');
