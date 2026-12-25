// Only credited assets opt into this contract. Existing first-party figures
// retain their original markup; an incomplete credit must fail before writes.
const licenses=new Map([
  ['CC-BY-SA-3.0',['CC BY-SA 3.0','https://creativecommons.org/licenses/by-sa/3.0/']],
  ['CC-BY-SA-4.0',['CC BY-SA 4.0','https://creativecommons.org/licenses/by-sa/4.0/']],
  ['CC-BY-4.0',['CC BY 4.0','https://creativecommons.org/licenses/by/4.0/']],
  ['CC0-1.0',['CC0 1.0','https://creativecommons.org/publicdomain/zero/1.0/']],
  ['PD-author',['Public domain (rightsholder release)',null]],
]);
const esc=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const text=(value,id,key)=>{
  if(typeof value!=='string'||!value.trim()||value!==value.trim()||value.length>500||/[\u0000-\u001f\u007f]/.test(value)){
    throw new Error(id+': invalid visual attribution '+key);
  }
  return value;
};
export function renderVisualCredit(item){
  const c=item.attribution;
  if(c===undefined) return '';
  if(!c||typeof c!=='object'||Array.isArray(c)) throw new Error(item.id+': invalid visual attribution');
  const fields=['title','creator','sourcePage','licenseId','modifications','caption'];
  if(Object.keys(c).sort().join(',')!==fields.sort().join(',')) throw new Error(item.id+': incomplete or unknown visual attribution fields');
  for(const key of fields) text(c[key],item.id,key);
  const url=new URL(c.sourcePage);
  if(url.origin!=='https://commons.wikimedia.org'||url.username||url.password||url.search||url.hash||
     !/^\/wiki\/File:[^/]+$/i.test(url.pathname)||decodeURIComponent(url.pathname.slice('/wiki/File:'.length)).includes('/')){
    throw new Error(item.id+': visual attribution needs a Wikimedia Commons file page');
  }
  const license=licenses.get(c.licenseId);
  if(!license) throw new Error(item.id+': unsupported visual attribution license');
  const notice=license[1]?'<a href="'+license[1]+'">'+license[0]+'</a>':license[0];
  return ' <span class="thc-visual-credit">'+esc(c.caption)+' Image: <a href="'+esc(url.href)+'">'+esc(c.title)+
    '</a> by '+esc(c.creator)+' · '+notice+'. Changes: '+esc(c.modifications)+'</span>';
}

export function assertFigureCredit(item,figure){
  const credit=renderVisualCredit(item);
  if(!credit) return;
  const matches=[...figure.matchAll(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption\s*>/gi)];
  if(matches.length!==1||!matches[0][1].endsWith(credit)||
     figure.split('class="thc-visual-credit"').length!==2){
    throw new Error(item.id+': displayed visual attribution differs from the approved figure credit');
  }
}
