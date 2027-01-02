import { splitMisconceptionPair } from './encyclopedia-copy-pair.mjs';
import { prose } from './encyclopedia-instructional-depth.mjs';
import { hasArticle, inline } from './encyclopedia-article.mjs';

const namedEntities = {
  amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',
  lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”',hellip:'…',minus:'−',
  times:'×',micro:'µ',deg:'°',middot:'·',thinsp:' ',ensp:' ',emsp:' '
};
// This extracts plain text for comparison only; it is not an HTML sanitizer.
// Tokenize the original input once rather than deleting substrings that can
// join into a new tag. Never interpret decoded entity text as markup.
const blockTags=new Set('address article aside blockquote br dd div dl dt figcaption figure footer h1 h2 h3 h4 h5 h6 header hr li main nav ol p section table td th tr ul'.split(' '));
const hiddenTags=new Set(['script','style','template']);
export function visibleLessonText(html) {
  const input=String(html??'');
  const parts=[];
  const hidden=[];
  const tokens=/<!--[\s\S]*?(?:-->|$)|<![^>]*>|<\/?[a-z][a-z0-9:-]*(?:\s+(?:"[^"]*"|'[^']*'|[^"'<>])*)?\s*\/?>|[^<]+|</gi;
  for(const match of input.matchAll(tokens)){
    const token=match[0];
    if(token.startsWith('<!--')||token.startsWith('<!')) continue;
    const tag=/^<(\/?)([a-z][a-z0-9:-]*)(?=[\s/>])/i.exec(token);
    if(tag){
      const name=tag[2].toLowerCase(),closing=tag[1]==='/';
      if(hidden.length){
        const current=hidden.at(-1);
        if(closing&&name===current){hidden.pop();if(!hidden.length)parts.push(' ');}
        else if(!closing&&current==='template'&&hiddenTags.has(name))hidden.push(name);
        continue;
      }
      if(!closing&&hiddenTags.has(name)){hidden.push(name);parts.push(' ');continue;}
      if(blockTags.has(name))parts.push(' ');
      continue;
    }
    if(!hidden.length)parts.push(token);
  }
  return parts.join('')
    .replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z][a-z0-9]*);/gi,(whole,entity)=>{
      if(entity[0]!=='#')return Object.hasOwn(namedEntities,entity)?namedEntities[entity]:whole;
      const hex=entity[1].toLowerCase()==='x';
      const code=Number.parseInt(entity.slice(hex?2:1),hex?16:10);
      return Number.isInteger(code)&&code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)?String.fromCodePoint(code):whole;
    })
    .replace(/\s+/gu,' ').trim();
}
export function normalizeLessonCopy(value) {
  return prose(value).toLowerCase()
    .replace(/[\u2018\u2019]/g,"'")
    .replace(/[\u201c\u201d]/g,'"')
    .replace(/[\u2013\u2014\u2212]/g,'-')
    .replace(/[\u200b\u00ad]/g,'')
    .replace(/\s+/gu,' ').trim();
}
export function canonicalContentDefects(lesson,text) {
  if(!lesson)return [];
  const haystack=normalizeLessonCopy(text);
  const missing=[];
  const check=(value,id)=>{
    const needle=normalizeLessonCopy(value);
    if(needle&&!haystack.includes(needle))missing.push(id);
  };
  // Article pages show the article text in place of the lesson worksheet.
  if(hasArticle(lesson)){
    const shown=value=>visibleLessonText(inline(value));
    lesson.article.lead.forEach((p,i)=>check(shown(p),'article-lead-'+(i+1)+'-missing'));
    for(const section of lesson.article.sections) section.blocks.forEach((block,i)=>{
      for(const value of block.p?[block.p]:block.ul||[]) check(shown(value),'article-'+section.id+'-'+(i+1)+'-missing');
    });
    lesson.article.references.forEach(r=>check(shown(r.text),'article-reference-'+r.n+'-missing'));
    return missing;
  }
  for(const [index,paragraph] of (Array.isArray(lesson.coreScience)?lesson.coreScience:[]).entries()){
    check(paragraph,'core-science-'+(index+1)+'-missing');
  }
  for(const [index,row] of (Array.isArray(lesson.misconceptions)?lesson.misconceptions:[]).entries()){
    const pair=typeof row==='string'?splitMisconceptionPair(row):row&&typeof row==='object'?{
      claim:row.claim||row.misconception,correction:row.correction||row.explanation
    }:null;
    if(!pair){missing.push('misconception-'+(index+1)+'-invalid-pair');continue;}
    check(pair.claim,'misconception-'+(index+1)+'-claim-missing');
    check(pair.correction,'misconception-'+(index+1)+'-correction-missing');
  }
  return missing;
}
