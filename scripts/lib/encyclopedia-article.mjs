// Renders a lesson's optional `article` block as a reference-style encyclopedia page.
// Inline syntax: **bold**, ~italic~, [[1,2]] citations, {{THC-ENC-019|link text}}.
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const LESSON=/^THC-ENC-\d{3,}$/;
export const ARTICLE_FORMAT='encyclopedia-article-v1';
export const hasArticle=lesson=>lesson?.article?.format===ARTICLE_FORMAT;
const citePattern=/\[\[([\d,\s]+)\]\]/g;
const numbers=s=>s.split(',').map(x=>Number(x.trim()));

export function inline(text){
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>')
    .replace(/~(.+?)~/g,'<em>$1</em>')
    .replace(/\{\{(THC-ENC-\d{3,})\|(.+?)\}\}/g,(_,id,label)=>`<a href="/learn/encyclopedia/${id.toLowerCase()}/">${label}</a>`)
    .replace(citePattern,(_,ns)=>'<sup class="enc-cite">'+numbers(ns).map(n=>`<a href="#ref-${n}" aria-label="Reference ${n}">[${n}]</a>`).join('')+'</sup>');
}

export function validateArticle(lesson,registryIds){
  const a=lesson.article,errors=[],cited=new Set(),shown=new Set([a.infobox?.figure]);
  const refs=new Set((a.references||[]).map(r=>r.n));
  const body=JSON.stringify([a.lead,a.infobox,a.sections,(a.figures||[]).map(f=>f.caption)]);
  for(const m of body.matchAll(citePattern))for(const n of numbers(m[1])){cited.add(n);if(!refs.has(n))errors.push(`citation [${n}] has no reference`);}
  for(const n of refs)if(!cited.has(n))errors.push(`reference ${n} is never cited`);
  for(const r of a.references||[])if(!/^10\.\d{4,}\/\S+$/.test(r.doi||'')&&!/^https:\/\//.test(r.url||''))errors.push(`reference ${r.n} needs a DOI or https URL`);
  const figures=new Map((a.figures||[]).map(f=>[f.id,f]));
  for(const s of a.sections||[])for(const b of s.blocks)if(b.figure)shown.add(b.figure);
  for(const id of shown)if(id&&!figures.has(id))errors.push(`figure ${id} is not defined`);
  for(const f of figures.values()){
    if(!shown.has(f.id))errors.push(`figure ${f.id} is never shown`);
    if(!f.alt||!f.caption||!f.credit||!f.width||!f.height)errors.push(`figure ${f.id} needs alt, caption, credit and dimensions`);
    if(f.sourceUrl&&(!f.license||!f.licenseUrl))errors.push(`figure ${f.id} needs a licence`);
  }
  const ids=[...(a.seeAlso||[]),...[...body.matchAll(/\{\{([^|]+)\|/g)].map(m=>m[1])];
  for(const id of ids)if(!LESSON.test(id)||(registryIds&&!registryIds.has(id)))errors.push(`unknown linked lesson ${id}`);
  for(const s of a.sections||[])for(const b of s.blocks)if(b.p&&b.p.length>900)errors.push(`paragraph too long in ${s.id}`);
  return errors;
}

export const articleCss=`<style>
.enc{--ink:#202122;--line:#a2a9b1;--soft:#f8f9fa;--link:#1b5e9b;color:var(--ink);background:#fff;font:16px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;max-width:1120px;margin:auto;padding:24px 22px 48px}
.enc *{box-sizing:border-box}.enc a{color:var(--link);text-decoration:none}.enc a:hover{text-decoration:underline}.enc a:focus-visible,.enc summary:focus-visible{outline:3px solid #1d6b3a;outline-offset:2px}
.enc .enc-crumbs{font-size:.85rem;color:#54595d;margin-bottom:12px}
.enc h1,.enc h2{font-family:Georgia,"Times New Roman",serif;font-weight:400;color:#111;border-bottom:1px solid var(--line);line-height:1.25}
.enc h1{font-size:clamp(1.75rem,5vw,2.2rem);margin:0 0 4px;padding-bottom:6px}.enc h2{font-size:1.55rem;margin:1.5em 0 .5em;padding-bottom:3px}.enc h3{font-size:1.1rem;font-weight:700;color:#111;margin:1.2em 0 .3em}
.enc :is(h2,li)[id]{scroll-margin-top:calc(var(--dtf-global-header-height,80px) + 16px)}
.enc .enc-tag{font-size:.85rem;color:#54595d;margin:0 0 16px}.enc p{margin:.5em 0 .9em}.enc ul{margin:.4em 0 1em;padding-left:1.5em}.enc li{margin:.35em 0}
.enc sup.enc-cite{font-size:.72em;line-height:0;white-space:nowrap}
.enc .enc-info{float:right;clear:right;width:310px;margin:0 0 16px 24px;border:1px solid var(--line);background:var(--soft);font-size:.875rem;line-height:1.45;padding:6px}
.enc .enc-info h2{font:700 1rem/1.4 system-ui,sans-serif;text-align:center;border:0;margin:0;padding:6px;background:#dbe9cf}
.enc .enc-info figure{margin:6px 0}.enc .enc-info dl{margin:0}.enc .enc-info dl>div{display:grid;grid-template-columns:38% 1fr;gap:8px;padding:5px 4px;border-top:1px solid #dfe2e5}.enc dt{font-weight:700}.enc dd{margin:0}
.enc img{display:block;width:100%;height:auto;max-width:100%;background:#fff}
.enc .enc-fig{float:right;clear:right;width:310px;margin:6px 0 16px 24px;border:1px solid #c8ccd1;background:var(--soft);padding:5px}.enc .enc-fig.wide{float:none;clear:none;width:min(100%,680px);margin:16px 0}
.enc figcaption{font-size:.82rem;line-height:1.45;padding:6px 4px 2px}.enc figcaption small{display:block;font-size:.95em;color:#54595d;margin-top:4px}
.enc .enc-toc{display:inline-block;border:1px solid var(--line);background:var(--soft);padding:8px 16px;font-size:.92rem;margin:4px 0 8px}.enc .enc-toc summary{cursor:pointer;font-weight:700}.enc .enc-toc ol{margin:.4em 0 .2em;padding-left:1.5em}
.enc .enc-table{overflow-x:auto;margin:1em 0;clear:none}.enc table{border-collapse:collapse;width:100%;font-size:.9rem;line-height:1.45}.enc caption{font-weight:700;text-align:left;padding:4px 0}.enc th,.enc td{border:1px solid var(--line);padding:7px 9px;text-align:left;vertical-align:top}.enc thead th{background:#eaecf0}.enc tbody th{background:var(--soft)}
.enc section{display:flow-root}.enc section.enc-flow{display:block}.enc .enc-refs{font-size:.88rem;line-height:1.5}.enc .enc-refs li{overflow-wrap:anywhere}.enc .enc-refs li:target{background:#eaf3ff}
.enc .enc-foot{clear:both;border-top:1px solid var(--line);margin-top:2em;padding-top:10px;font-size:.85rem;color:#54595d}.enc .enc-nav{display:flex;justify-content:space-between;gap:16px;margin-top:14px;font-size:.95rem}
@media screen and (max-width:760px){.enc{padding:16px 16px 36px}.enc .enc-info,.enc .enc-fig,.enc .enc-fig.wide{float:none;width:100%;margin:14px 0}.enc .enc-table.many table{min-width:520px}.enc .enc-nav a,.enc .enc-toc a{display:inline-block;padding:6px 0}}
@media print{.enc .enc-nav,.enc .enc-toc{display:none}.enc{max-width:none;padding:0}}
</style>`;

export function encyclopediaArticleHtml(lesson,{titleOf=id=>id,assetBase,fingerprint='',structuredData='',navHtml=''}={}){
  const a=lesson.article,figures=new Map(a.figures.map(f=>[f.id,f]));
  const figure=(id,cls='enc-fig')=>{
    const f=figures.get(id),src=esc(assetBase+f.file);
    const licence=f.license?`, <a href="${esc(f.licenseUrl)}" rel="license noopener">${esc(f.license)}</a>`:'';
    const credit=f.sourceUrl?`<a href="${esc(f.sourceUrl)}" rel="noopener">${esc(f.credit)}</a>`:esc(f.credit);
    return `<figure class="${cls}${f.wide?' wide':''}"><a href="${src}" aria-label="Open full-size image"><img src="${src}" width="${f.width}" height="${f.height}" alt="${esc(f.alt)}" loading="lazy" decoding="async"></a><figcaption>${inline(f.caption)}<small>Image: ${credit}${licence}${f.changes?`; ${esc(f.changes)}`:''}.</small></figcaption></figure>`;
  };
  const table=t=>`<div class="enc-table${t.head.length>3?' many':''}" tabindex="0" role="region" aria-label="${esc(t.caption.replace(citePattern,''))}"><table><caption>${inline(t.caption)}</caption><thead><tr>${t.head.map(h=>`<th scope="col">${inline(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.map(r=>`<tr>${r.map((c,i)=>i?`<td>${inline(c)}</td>`:`<th scope="row">${inline(c)}</th>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const block=b=>b.p?`<p>${inline(b.p)}</p>`:b.h3?`<h3>${inline(b.h3)}</h3>`:b.figure?figure(b.figure):b.table?table(b.table):b.ul?`<ul>${b.ul.map(x=>`<li>${inline(x)}</li>`).join('')}</ul>`:'';
  const toc=[...a.sections.map(s=>[s.id,s.title]),['see-also','See also'],['references','References']];
  const info=a.infobox?`<aside class="enc-info" aria-label="Summary"><h2>${inline(a.infobox.title)}</h2>${a.infobox.figure?figure(a.infobox.figure,''):''}<dl>${a.infobox.rows.map(([k,v])=>`<div><dt>${inline(k)}</dt><dd>${inline(v)}</dd></div>`).join('')}</dl></aside>`:'';
  return `${articleCss}${structuredData}<main class="enc" data-thc-encyclopedia-id="${esc(lesson.id)}" data-thc-lesson-layout="${ARTICLE_FORMAT}" data-thc-source-fingerprint="${esc(fingerprint)}"><nav class="enc-crumbs" aria-label="Breadcrumb"><a href="/learn/">Learning Center</a> › <a href="/learn/encyclopedia/">Encyclopedia</a> › <span aria-current="page">${esc(lesson.title)}</span></nav><article><h1>${esc(lesson.title)}</h1><p class="enc-tag">From the THC Plant Science Encyclopedia</p>${info}${a.lead.map(p=>`<p>${inline(p)}</p>`).join('')}<details class="enc-toc" open><summary>Contents</summary><ol>${toc.map(([id,t])=>`<li><a href="#${id}">${esc(t)}</a></li>`).join('')}</ol></details>${a.sections.map(s=>`<section class="enc-flow"><h2 id="${esc(s.id)}">${esc(s.title)}</h2>${s.blocks.map(block).join('')}</section>`).join('')}<section><h2 id="see-also">See also</h2><ul>${a.seeAlso.map(id=>`<li><a href="/learn/encyclopedia/${id.toLowerCase()}/">${esc(titleOf(id))}</a></li>`).join('')}</ul></section><section><h2 id="references">References</h2><ol class="enc-refs">${a.references.map(r=>{const url=r.doi?`https://doi.org/${r.doi}`:r.url;return `<li id="ref-${r.n}" value="${r.n}">${inline(r.text)} <a href="${esc(url)}" rel="noopener">${esc(r.doi?`doi:${r.doi}`:url)}</a></li>`;}).join('')}</ol></section></article><footer class="enc-foot">${esc(lesson.id)} · Sources checked ${esc(a.checkedOn)}${navHtml}</footer></main>`;
}
