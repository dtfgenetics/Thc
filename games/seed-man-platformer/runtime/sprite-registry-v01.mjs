// Additive sprite runtime; existing approved renderer remains authoritative.
const finite = Number.isFinite;
export function validateManifest(manifest) {
  if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.entities)) throw new TypeError('Invalid sprite manifest');
  const ids = new Set();
  for (const e of manifest.entities) {
    if (!e || typeof e.id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(e.id) || ids.has(e.id)) throw new TypeError('Invalid or duplicate entity ID');
    ids.add(e.id);
    if (!['ground','flying','boss','player'].includes(e.type)) throw new TypeError('Invalid entity type');
    if (typeof e.texture !== 'string' || !/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.(png|webp)$/.test(e.texture)) throw new TypeError('Unsafe texture path');
    const expected = e.type === 'boss' ? .9 : e.type === 'flying' ? .5 : .85;
    if (e.pivot?.x !== .5 || e.pivot?.y !== expected) throw new TypeError('Invalid pivot');
    if (!finite(e.renderScale) || e.renderScale <= 0) throw new TypeError('Invalid scale');
    const b=e.collisionBox;
    if (!b || ![b.x,b.y,b.width,b.height].every(finite) || b.width<=0 || b.height<=0) throw new TypeError('Invalid collision box');
  }
  return manifest;
}
export function createSpriteRegistry(manifest, {loadImage, baseURL}) {
  validateManifest(manifest);
  if(typeof loadImage !== 'function') throw new TypeError('Image loader required');
  const base = new URL(baseURL);
  if (!base.pathname.endsWith('/') || !['http:','https:'].includes(base.protocol)) throw new TypeError('Invalid asset base');
  const records = new Map(manifest.entities.map(e=>[e.id, structuredClone(e)]));
  const cache = new Map();
  return Object.freeze({
    get(id) { const e=records.get(id); return e ? structuredClone(e) : null; },
    async load(id) {
      const e=records.get(id); if(!e) throw new Error('Unknown sprite: '+id);
      const url=new URL(e.texture,base).href;
      if(!cache.has(url)) cache.set(url,Promise.resolve().then(()=>loadImage(url)).catch(err=>{cache.delete(url);throw err;}));
      return cache.get(url);
    }
  });
}
export function drawSprite(ctx,image,entity,{x,y,width,height,facing=1}) {
  if (![x,y,width,height].every(finite) || width<=0 || height<=0 || ![1,-1].includes(facing)) throw new TypeError('Invalid draw geometry');
  const w=width*entity.renderScale,h=height*entity.renderScale;
  ctx.save();
  try { ctx.translate(x,y);ctx.scale(facing,1);ctx.drawImage(image,-w*entity.pivot.x,-h*entity.pivot.y,w,h); }
  finally {ctx.restore();}
}
