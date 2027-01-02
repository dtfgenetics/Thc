export const OWNED_HEADER_STYLE_IDS=[
  'dtf-sitewide-header-v5-style',
  'dtf-sitewide-header-v6-style',
  'dtf-content-density-v1-style',
  'dtf-sitewide-visual-repair-v2-style',
  'dtf-responsive-layout-v1',
  'dtf-sitewide-ux-polish-v1',
  'dtf-sitewide-mobile-polish-v1-style',
  'dtf-shared-footer-v6-style',
];

export const OWNED_HEADER_SCRIPT_IDS=[
  'dtf-sitewide-header-v5-script',
  'dtf-sitewide-header-v6-script',
  'dtf-content-density-v1-script',
  'dtf-sitewide-visual-repair-v2-script',
];

const CANONICAL_HEADER_SCRIPT_IDS=[
  'dtf-sitewide-header-v6-script',
  'dtf-content-density-v1-script',
  'dtf-sitewide-visual-repair-v2-script',
];

const escapeRegExp=value=>String(value).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

export function stripOwnedHeaderAssets(original){
  let output=original;
  for(const id of OWNED_HEADER_STYLE_IDS) output=output.replace(new RegExp(`<style\\b[^>]*id=["']${escapeRegExp(id)}["'][^>]*>[\\s\\S]*?<\\/style>\\s*`,'gi'),'');
  for(const id of OWNED_HEADER_SCRIPT_IDS) output=output.replace(new RegExp(`<script\\b[^>]*id=["']${escapeRegExp(id)}["'][^>]*>[\\s\\S]*?<\\/script>\\s*`,'gi'),'');
  return output;
}

export function assertCanonicalHeaderAssets(content){
  for(const id of CANONICAL_HEADER_SCRIPT_IDS){
    const scripts=[...content.matchAll(new RegExp(`<script\\b[^>]*id=["']${escapeRegExp(id)}["'][^>]*>([\\s\\S]*?)<\\/script>`,'gi'))];
    if(scripts.length!==1) throw new Error(`Expected exactly one ${id} in rebuilt header; found ${scripts.length}`);
    const source=scripts[0][1];
    if(/&#0*38;|&#x0*26;|&amp;/i.test(source)) throw new Error(`${id} contains HTML-entity corruption`);
    try{new Function(source);}catch(error){throw new Error(`${id} is not valid JavaScript: ${error.message}`);}
  }
}

export function replaceShell(original,type,replacement){
  const tag=type==='header'?'header':'footer';
  const source=type==='header'?stripOwnedHeaderAssets(original):original;
  const block=new RegExp(`<!-- wp:html -->\\s*(?:<style[\\s\\S]*?<\\/style>\\s*)*<${tag}[\\s\\S]*?<\\/${tag}>[\\s\\S]*?<!-- \\/wp:html -->`,'i');
  if(block.test(source)) return source.replace(block,replacement);
  const bare=new RegExp(`<${tag}[\\s\\S]*?<\\/${tag}>`,'i');
  if(bare.test(source)) return source.replace(bare,replacement.replace(/^<!-- wp:html -->|<!-- \/wp:html -->$/g,''));
  throw new Error(`Could not safely locate existing ${tag} shell block`);
}

export const PUBLIC_HEADER_NAV = Object.freeze([
  ['/','Home'], ['/learn/','THC Lab'], ['/learn/encyclopedia/','Encyclopedia'], ['/courses/','Academy'],
  ['/tools/','Tools'], ['/atlas/','Atlases'], ['/games/','Games'], ['/seeds/','Genetics'], ['/community/','Community'],
].map(Object.freeze));

export const PUBLIC_HEADER_DROPDOWNS = Object.freeze([
  ['THC Lab', [['/learn/start-here/','Start here'],['/learn/infographics/','Visual library'],['/learn/search/','Search learning resources']]],
  ['Academy', [['/learn/learning-hub/cultivation-technician-i/','Cultivation Technician I'],['/learn/learning-hub/cultivation-technician-ii/','Cultivation Technician II'],['/courses/#credentials','Credentials']]],
  ['Tools', [['/tools/#choose-tool','Find a tool'],['/tools/#measure','Measurement tools'],['/tools/#diagnose','Diagnostic tools'],['/tools/#learn','Learning tools']]],
  ['Atlases', [['/atlas/','Plant Atlas'],['/terpene-atlas/','Terpene Atlas']]],
  ['Genetics', [['/seeds/','Seeds'],['/breeder-pedigree/','Breeding &amp; Pedigree Builder'],['/learn/genetics-breeding/','Genetics &amp; Breeding Education']]],
  ['Community', [['/gallery/','Photo gallery'],['/contact/','Contact us']]],
].map(([label,links])=>Object.freeze([label,Object.freeze(links.map(Object.freeze))])));

export function assertPublicHeaderNavigation(content,{siteUrl}={}){
  const header=String(content).match(/<header\b[^>]*data-dtf-shell=["']header-v6["'][^>]*>[\s\S]*?<\/header>/i)?.[0];
  if(!header) throw new Error('Canonical header-v6 is missing');
  const nav=header.match(/<nav\b[^>]*id=["']dtf-global-primary-nav["'][^>]*>([\s\S]*?)<\/nav>/i)?.[1]||'';
  const normalizeHref=href=>{
    if(!siteUrl||!href)return href;
    const url=new URL(href,siteUrl);
    if(url.origin!==new URL(siteUrl).origin)return href;
    const path=url.pathname.endsWith('/')?url.pathname:url.pathname+'/';
    return path+url.search+url.hash;
  };
  // Label text via index scanning, not regex tag stripping (the
  // incomplete-sanitization pattern CodeQL flags as js/bad-tag-filter).
  const labelText=markup=>{
    let out='',cursor=0;
    for(;;){
      const open=markup.indexOf('<',cursor);
      if(open===-1){out+=markup.slice(cursor);break;}
      out+=markup.slice(cursor,open);
      const close=markup.indexOf('>',open);
      if(close===-1) break;
      cursor=close+1;
    }
    return out.trim();
  };
  const readAnchors=markup=>[...markup.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(m=>({
    href:normalizeHref(m[1].match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1]||''),
    label:labelText(m[2]),
    secondary:/\bdata-dtf-nav-secondary\s*=\s*["']true["']/i.test(m[1]),
  }));
  // Validate actual nested groups rather than ignoring any link bearing a secondary marker.
  const groups=[...nav.matchAll(/<div class=["']dtf-global-nav-group["']>\s*(<a\b[^>]*>[\s\S]*?<\/a>)\s*<details class=["']dtf-global-nav-disclosure["']>\s*<summary aria-label=["']More ([^"']+) destinations["']>[\s\S]*?<\/summary>\s*<div class=["']dtf-global-nav-panel["']>([\s\S]*?)<\/div>\s*<\/details>\s*<\/div>/gi)];
  const actualGroups=groups.map(([,parent,label,panel])=>{
    const root=readAnchors(parent);
    if(root.length!==1||root[0].label!==label||root[0].secondary)throw new Error('Invalid dropdown parent: '+label);
    const children=readAnchors(panel);
    if(children.some(link=>!link.secondary))throw new Error('Unmarked dropdown destination: '+label);
    return [label,children.map(link=>[link.href,link.label])];
  });
  let primaryMarkup=nav;
  for(const [group,parent] of groups)primaryMarkup=primaryMarkup.replace(group,parent);
  const primary=readAnchors(primaryMarkup);
  const anchors=primary.map(link=>[link.href,link.label]);
  if(primary.some(link=>link.secondary)||JSON.stringify(anchors)!==JSON.stringify(PUBLIC_HEADER_NAV)) throw new Error('Unexpected canonical primary navigation: '+JSON.stringify(anchors));
  if(JSON.stringify(actualGroups)!==JSON.stringify(PUBLIC_HEADER_DROPDOWNS))throw new Error('Unexpected canonical dropdown navigation: '+JSON.stringify(actualGroups));
  for(const match of header.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)){
    const url=new URL(match[1],siteUrl||'https://dtfseeds.com');
    if(/^\/(?:shop|cart|checkout|my-account|product)(?:\/|$)/i.test(url.pathname)||url.searchParams.has('add-to-cart')) throw new Error('Sales-hold header contains commerce navigation');
  }
  if(/aria-label\s*=\s*["']Cart["']/i.test(header)) throw new Error('Sales-hold header contains Cart utility');
  for(const utility of ['Search DTF Genetics']){
    if(!header.includes('aria-label="'+utility+'"')) throw new Error('Missing header utility: '+utility);
  }
  return anchors;
}
