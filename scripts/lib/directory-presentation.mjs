// Shared static directory renderer; no browser JS required.
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url));
const artworkPathPattern = /^\/directory-artwork\/[a-z0-9-]+\.webp$/;

// Verify manifest and binaries before any directory is rendered. The release
// assembler can supply its staged public root, so missing copied assets fail too.
// Unassigned artwork is deliberately visible as a text tile until approved art
// is available. An assigned but missing asset is never silently swallowed.
export async function loadDirectoryPresentation({ root = repositoryRoot, assetRoot = join(root, 'site/public-route-patch') } = {}) {
  const registry = JSON.parse(await readFile(join(root, 'data/public-navigation.json'), 'utf8'));
  const artwork = JSON.parse(await readFile(join(root, 'data/directory-artwork.json'), 'utf8'));
  const directory = registry.directoryPresentation;
  if (!directory || directory.schemaVersion !== 1 || !artwork || Array.isArray(artwork) || typeof artwork !== 'object' || !Object.keys(artwork).length) {
    throw new Error('Invalid directory registry or artwork manifest');
  }
  const paths = new Set();
  for (const [id, path] of Object.entries(artwork)) {
    if (!/^[a-z0-9-]+$/.test(id) || typeof path !== 'string' || !artworkPathPattern.test(path) || path !== '/directory-artwork/' + id + '.webp' || paths.has(path)) {
      throw new Error('Invalid or duplicate directory artwork: ' + id);
    }
    paths.add(path);
    const binary = await readFile(resolve(assetRoot, '.' + path));
    if (binary.length < 16 || binary.toString('ascii', 0, 4) !== 'RIFF' || binary.toString('ascii', 8, 12) !== 'WEBP' || binary.readUInt32LE(4) + 8 !== binary.length) {
      throw new Error('Invalid WebP binary: ' + path);
    }
  }
  const tiles = [...directory.home, ...directory.thcLab.groups.flatMap(group => group.tiles), ...directory.gameHub.tiles, ...directory.genetics.tiles, ...directory.community.tiles];
  for (const tile of tiles) {
    if (tile.artwork && !Object.hasOwn(artwork, tile.artwork)) throw new Error('Unmapped assigned artwork: ' + tile.id);
    // Reuse the renderer's destination validation, even for absent artwork.
    renderDirectoryGrid([tile], artwork);
  }
  if (directory.home.some(tile => !tile.artwork)) throw new Error('Every homepage tile requires assigned artwork');
  return { registry, directory, artwork };
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderDirectoryGrid(tiles, artwork = {}) {
  return '<nav class="dtf-directory-grid" aria-label="Directory">'+tiles.map(tile=>{
    const url=new URL(tile.route,'https://dtfseeds.com');
    if(url.origin!=='https://dtfseeds.com' && url.origin!=='https://discord.gg') throw new Error('Unapproved directory destination');
    const image=Object.hasOwn(artwork,tile.artwork)?artwork[tile.artwork]:null;
    if(image && !/^\/[a-zA-Z0-9/_-]+\.webp$/.test(image)) throw new Error('Invalid artwork path');
    return '<a class="dtf-directory-tile" href="'+esc(tile.route)+'" data-artwork="'+esc(tile.artwork)+'"'+(url.origin==='https://dtfseeds.com'?'':' target="_blank" rel="noopener noreferrer" data-thc-cta="directory"')+'>'+(image?'<img src="'+esc(image)+'" alt="" width="128" height="128" decoding="async">':'')+'<span>'+esc(tile.label)+'</span></a>';
  }).join('')+'</nav>';
}
export const directoryCSS = '.dtf-directory-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.dtf-directory-tile{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;min-height:100px;padding:12px;background:#0b1b0f;color:#f4f8f4;border:1px solid #29452d;border-radius:12px;text-decoration:none;text-align:center;overflow-wrap:anywhere;min-width:0;box-sizing:border-box}.dtf-directory-tile img{width:min(100%,144px);height:auto;aspect-ratio:1;object-fit:contain}.dtf-directory-tile:focus-visible{outline:3px solid #7ee02c;outline-offset:3px}@media(max-width:359px){.dtf-directory-grid,.dtf-hub-directory .dtf-directory-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(min-width:360px) and (max-width:700px){.dtf-directory-grid,.dtf-hub-directory .dtf-directory-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.dtf-directory-grid .dtf-directory-tile{padding:8px 4px;gap:6px;min-height:100px;font-size:.8rem;line-height:1.25}.dtf-directory-grid .dtf-directory-tile img{width:min(100%,88px)}}@media(min-width:1000px){.dtf-directory-grid{grid-template-columns:repeat(6,minmax(0,1fr))}}';

export function renderDirectoryHeader(title, searchRoute='/learn/search/') {
  if(searchRoute!=='/learn/search/') throw new Error('Use canonical search route');
  return '<header class="dtf-directory-header"><a href="'+searchRoute+'" aria-label="Search directory"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg></a><h1>'+esc(title)+'</h1><details class="dtf-directory-menu"><summary aria-label="Open navigation menu"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg></summary><nav aria-label="Main destinations"><a href="/" aria-label="Home">Home</a><a href="/learn/">THC Lab</a><a href="/games/">Game Hub</a><a href="/seeds/">Genetics</a><a href="/community/">Community</a><a href="/gallery/">Media</a><a href="/about/">About DTF</a></nav></details></header>';
}
export const directoryHeaderCSS='.dtf-directory-header{display:grid;grid-template-columns:44px minmax(0,1fr) 44px;align-items:center;gap:12px}.dtf-directory-header h1{text-align:center;color:#e2d19a;font-size:clamp(1.2rem,4vw,1.8rem);margin:0}.dtf-directory-header a{display:flex;align-items:center;justify-content:center;min-height:44px;color:#e2d19a}.dtf-directory-header a:focus-visible{outline:3px solid #7ee02c;outline-offset:2px}.dtf-directory-menu{position:relative}.dtf-directory-menu summary{display:flex;align-items:center;justify-content:center;min-height:44px;cursor:pointer;color:#e2d19a;list-style:none}.dtf-directory-menu summary::-webkit-details-marker{display:none}.dtf-directory-menu summary:focus-visible{outline:3px solid #7ee02c}.dtf-directory-menu nav{position:absolute;right:0;top:100%;z-index:50;width:min(240px,80vw);background:#0b1b0f;border:1px solid #29452d;border-radius:12px;padding:8px;box-shadow:0 8px 24px #0008}.dtf-directory-menu nav a{justify-content:flex-start;padding:0 12px}';

// Replace just the owned directory section, leaving the legacy feature content
// and shared sitewide shell untouched. Reapplying the same data is idempotent.
export function renderDirectorySection(source, kind, presentation) {
  const { directory, artwork } = presentation;
  const specs = {
    thcLab: { title: 'THC Lab directory', groups: directory.thcLab.groups },
    gameHub: { title: 'Game Hub directory', groups: [{ label: 'Game Hub', tiles: directory.gameHub.tiles }] },
    community: { title: 'Community directory', groups: [{ label: 'Community', tiles: directory.community.tiles }] },
  };
  const spec = specs[kind];
  if (!spec) throw new Error('Unknown directory section: ' + kind);
  const pattern = new RegExp('<section class="dtf-hub-directory" aria-label="' + spec.title + '">[\\s\\S]*?<\\/section>', 'g');
  if ([...source.matchAll(pattern)].length !== 1) throw new Error('Expected exactly one canonical ' + spec.title + ' section');
  const groups = spec.groups.map(group => (spec.groups.length > 1 ? '<h3>' + esc(group.label) + '</h3>' : '') +
    renderDirectoryGrid(group.tiles, artwork).replace('aria-label="Directory"', 'aria-label="' + esc(group.label) + '"')).join('');
  const section = '<section class="dtf-hub-directory" aria-label="' + spec.title + '"><style>' + directoryCSS + '</style><h2>' + esc(spec.title) + '</h2>' + groups + '</section>';
  return source.replace(pattern, () => section);
}

/** Keep the main THC Lab entry points visible and tuck the complete directory below. */
export function renderLabOverview(directory, artwork) {
  const tiles = directory.thcLab.groups.flatMap(group => group.tiles);
  const byId = id => {
    const tile = [...tiles, ...directory.home].find(item => item.id === id);
    if (!tile) throw new Error('Missing THC Lab destination: ' + id);
    return tile;
  };
  const primary = [byId('encyclopedia'), byId('academy'), {...byId('tools'), label:'Tools', artwork:'light-lab'}, byId('atlas'), {...byId('game-hub'), label:'Games'}];
  const recommended = ['growlens','grow-doc','ph-meter','tds-meter','vpd-chart','ppfd-chart'].map(byId);
  const grid = (items,label) => renderDirectoryGrid(items,artwork).replace('aria-label="Directory"','aria-label="'+esc(label)+'"');
  const all = directory.thcLab.groups.map(group => '<h3>'+esc(group.label)+'</h3>'+grid(group.tiles,group.label)).join('');
  return '<section class="dtf-lab-overview" aria-label="Explore THC Lab"><h2>Explore THC Lab</h2>'+grid(primary,'Main categories')+'</section><section class="dtf-lab-recommended" aria-label="Recommended tools"><h2>Recommended tools</h2>'+grid(recommended,'Recommended tools')+'</section><details class="dtf-lab-all"><summary>Browse all learning resources and tools</summary>'+all+'</details>';
}
export const labOverviewCSS = '.dtf-lab-all{max-width:1200px;margin:24px auto;border:1px solid #29452d;border-radius:12px;padding:12px}.dtf-lab-all summary{cursor:pointer;color:#e2d19a;min-height:44px;display:list-item;padding:10px 4px}.dtf-lab-all summary:focus-visible{outline:3px solid #7ee02c}.dtf-lab-all h3{margin-top:24px}.dtf-lab-overview h2,.dtf-lab-recommended h2{color:#e2d19a}@media(min-width:1000px){.dtf-lab-overview .dtf-directory-grid{grid-template-columns:repeat(5,minmax(0,1fr))}}';
