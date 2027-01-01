// Shared static directory renderer; no browser JS required.
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderDirectoryGrid(tiles, artwork = {}) {
  return '<nav class="dtf-directory-grid" aria-label="Directory">'+tiles.map(tile=>{
    const url=new URL(tile.route,'https://dtfseeds.com');
    if(url.origin!=='https://dtfseeds.com' && url.origin!=='https://discord.gg') throw new Error('Unapproved directory destination');
    const image=Object.hasOwn(artwork,tile.artwork)?artwork[tile.artwork]:null;
    if(image && !/^\/[a-zA-Z0-9/_-]+\.webp$/.test(image)) throw new Error('Invalid artwork path');
    return '<a class="dtf-directory-tile" href="'+esc(tile.route)+'" data-artwork="'+esc(tile.artwork)+'">'+(image?'<img src="'+esc(image)+'" alt="" width="128" height="128" decoding="async">':'')+'<span>'+esc(tile.label)+'</span></a>';
  }).join('')+'</nav>';
}
export const directoryCSS = '.dtf-directory-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.dtf-directory-tile{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;min-height:100px;padding:12px;background:#0b1b0f;color:#f4f8f4;border:1px solid #29452d;border-radius:12px;text-decoration:none;text-align:center;overflow-wrap:normal}.dtf-directory-tile img{width:72px;height:72px;object-fit:contain}.dtf-directory-tile:focus-visible{outline:3px solid #7ee02c;outline-offset:3px}@media(max-width:389px){.dtf-directory-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(min-width:1000px){.dtf-directory-grid{grid-template-columns:repeat(6,minmax(0,1fr))}}';

export function renderDirectoryHeader(title, searchRoute='/learn/search/') {
  if(searchRoute!=='/learn/search/') throw new Error('Use canonical search route');
  return '<header class="dtf-directory-header"><a href="'+searchRoute+'" aria-label="Search directory"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg></a><h1>'+esc(title)+'</h1><a href="/" aria-label="Home">Home</a></header>';
}
export const directoryHeaderCSS='.dtf-directory-header{display:grid;grid-template-columns:44px minmax(0,1fr) 44px;align-items:center;gap:12px}.dtf-directory-header h1{text-align:center;color:#e2d19a;font-size:clamp(1.2rem,4vw,1.8rem);margin:0}.dtf-directory-header a{display:flex;align-items:center;justify-content:center;min-height:44px;color:#e2d19a}.dtf-directory-header a:focus-visible{outline:3px solid #7ee02c;outline-offset:2px}';
