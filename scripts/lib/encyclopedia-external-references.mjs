import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';

export const requiredReferenceChecks=['scienceAccuracy','labelingAccuracy','misconceptionSafety','accessibilityQuality','provenanceRights','responsiveLegibility'];
const base='site/wordpress/assets/infographics/external-references';
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const licenses={'CC0':'https://creativecommons.org/publicdomain/zero/1.0/','CC BY 4.0':'https://creativecommons.org/licenses/by/4.0/','CC BY-SA 3.0':'https://creativecommons.org/licenses/by-sa/3.0/','CC BY-SA 4.0':'https://creativecommons.org/licenses/by-sa/4.0/'};
export function paragraphNumber(placement){
  if(placement?.field==='coreScience'&&Number.isInteger(placement.afterParagraph)&&placement.afterParagraph>0) return placement.afterParagraph;
  if(typeof placement==='string'){
    const match=placement.match(/^after coreScience paragraph ([1-9]\d*)$/);
    if(match) return Number(match[1]);
  }
  throw new Error('Unsupported external-reference placement');
}
export function validateReference(asset,decision){
  if(!/^THC-ENC-\d{3}-FIG\d{2}$/.test(asset.id)||asset.lessonId!==asset.id.split('-FIG')[0]||asset.file!==asset.id+'.webp') throw new Error('Invalid figure identity');
  if(asset.repositoryPath!=='content/encyclopedia/review/open-references/assets/'+asset.lessonId+'/'+asset.file) throw new Error('Invalid review asset location');
  if(!/^[a-f0-9]{64}$/.test(asset.sha256)||asset.decodeVerified!==true||!Number.isSafeInteger(asset.bytes)||asset.bytes<1||!Number.isInteger(asset.width)||!Number.isInteger(asset.height)||asset.width<1||asset.height<1||asset.width>1800||asset.height>1800) throw new Error('Invalid image evidence');
  if(!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:[^<>\s]+$/.test(asset.source)||!String(asset.credit||'').trim()||!String(asset.caption||'').trim()||!String(asset.alt||'').trim()||!String(asset.modifications||'').trim()) throw new Error('Incomplete reference provenance');
  if(asset.license!=='Public domain'&&!Object.hasOwn(licenses,asset.license)) throw new Error('Unsupported reference license');
  const paragraph=paragraphNumber(asset.placement);
  if(!decision||decision.decision!=='approved') return null;
  if(decision.id!==asset.id||decision.sha256!==asset.sha256||decision.publicationAuthorized!==true||!String(decision.reviewerId||'').trim()||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(decision.reviewedAt||'')||!Number.isFinite(Date.parse(decision.reviewedAt))||String(decision.reviewNotes||'').trim().length<40||!requiredReferenceChecks.every(k=>decision.checks?.[k]===true)) throw new Error('Incomplete or stale independent approval for '+asset.id);
  return {...asset,paragraph,canonicalPath:base+'/'+asset.lessonId+'/'+asset.file,licenseHref:licenses[asset.license]||null};
}
export function loadApprovedReferences(root=process.cwd(),{promote=false}={}){
  const indexPath=path.join(root,'content/encyclopedia/review/open-references/placement-index.json');
  const reviewPath=path.join(root,'content/encyclopedia/review/open-references/independent-review.json');
  if(!fs.existsSync(indexPath)&&!fs.existsSync(reviewPath))return new Map();
  const index=JSON.parse(fs.readFileSync(indexPath,'utf8'));
  const review=JSON.parse(fs.readFileSync(reviewPath,'utf8'));
  if(index.schemaVersion!==1||review.schemaVersion!==1||!Array.isArray(index.assets)||!Array.isArray(review.items))throw new Error('Invalid external reference ledgers');
  const decisions=new Map();
  for(const d of review.items){if(decisions.has(d.id))throw new Error('Duplicate reference decision '+d.id);decisions.set(d.id,d);}
  const seen=new Set(),approved=[];
  for(const asset of index.assets){
    if(seen.has(asset.id))throw new Error('Duplicate reference '+asset.id);seen.add(asset.id);
    const row=validateReference(asset,decisions.get(asset.id));
    if(!row)continue;
    if(review.publicationAuthorized!==true)throw new Error('Reference batch not publication authorized');
    const bytes=fs.readFileSync(path.join(root,row.repositoryPath));
    if(bytes.length!==row.bytes||sha(bytes)!==row.sha256||bytes.subarray(0,4).toString()!=='RIFF'||bytes.subarray(8,12).toString()!=='WEBP')throw new Error('Reference review bytes mismatch '+row.id);
    const target=path.join(root,row.canonicalPath);
    if(fs.existsSync(target)){
      if(sha(fs.readFileSync(target))!==row.sha256)throw new Error('Canonical reference hash mismatch '+row.id);
    }else if(!promote){throw new Error('Approved reference not promoted '+row.id);}
    approved.push({row,bytes,target});
  }
  for(const id of decisions.keys())if(!seen.has(id))throw new Error('Unknown review figure '+id);
  const byLesson=new Map();
  for(const {row,bytes,target} of approved){
    if(promote&&!fs.existsSync(target)){fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes,{flag:'wx'});}
    if(!byLesson.has(row.lessonId))byLesson.set(row.lessonId,[]);
    byLesson.get(row.lessonId).push(row);
  }
  return byLesson;
}
export function renderCoreScienceWithReferences(lesson,byLesson){
  const rows=byLesson.get(lesson.id)||[];
  for(const row of rows)if(row.paragraph>lesson.coreScience.length)throw new Error('Reference paragraph outside lesson '+row.id);
  return lesson.coreScience.map((p,i)=>'<p>'+esc(p)+'</p>'+rows.filter(r=>r.paragraph===i+1).map(r=>{
    const url='https://raw.githubusercontent.com/dtfgenetics/Thc/main/'+r.canonicalPath;
    const rights=r.licenseHref?'<a href="'+esc(r.licenseHref)+'" rel="noopener noreferrer">'+esc(r.license)+'</a>':esc(r.license);
    return '<figure class="thc-external-reference" data-thc-reference-id="'+esc(r.id)+'"><img loading="lazy" decoding="async" src="'+esc(url)+'" width="'+r.width+'" height="'+r.height+'" style="max-width:100%;height:auto" alt="'+esc(r.alt)+'"><figcaption><p>'+esc(r.caption)+'</p><p><a href="'+esc(r.source)+'" rel="noopener noreferrer">Source image</a> · '+esc(r.credit)+' · '+rights+'</p><p>Modifications: '+esc(r.modifications)+'</p></figcaption></figure>';
  }).join('')).join('');
}
