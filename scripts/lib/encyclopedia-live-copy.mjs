import { splitMisconceptionPair } from './encyclopedia-copy-pair.mjs';
import { prose } from './encyclopedia-instructional-depth.mjs';

const namedEntities = {
  amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',
  lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”',hellip:'…',minus:'−',
  times:'×',micro:'µ',deg:'°',middot:'·',thinsp:' ',ensp:' ',emsp:' '
};
export function visibleLessonText(html) {
  return String(html??'')
    .replace(/<!--[\s\S]*?-->/g,' ')
    .replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
    .replace(/<\/?(?:address|article|aside|blockquote|br|dd|div|dl|dt|figcaption|figure|footer|h[1-6]|header|hr|li|main|nav|ol|p|section|table|td|th|tr|ul)\b[^>]*>/gi,' ')
    .replace(/<[^>]+>/g,'')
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
