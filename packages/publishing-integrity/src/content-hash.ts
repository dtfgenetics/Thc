export interface PublishRecord { readonly route:string; readonly hash:string; readonly size:number; readonly publishedAt:string; readonly contentType?:string }
export interface PublishManifest { readonly version:1; readonly updatedAt:string; readonly entries:Readonly<Record<string,PublishRecord>> }
export interface PublishCandidate { readonly route:string; readonly content:string|Uint8Array; readonly contentType?:string }
export interface PublicationReceipt { readonly route:string; readonly hash:string; readonly size:number; readonly confirmedAt:string; readonly verificationMethod:string; readonly contentType?:string }
export type PublishDecision = Readonly<{action:'publish'|'skip';route:string;hash:string;size:number;contentType?:string; bytes:()=>Uint8Array}>;
export interface PublishPlan { readonly decisions:readonly PublishDecision[]; readonly manifestFingerprint:string }
const digest=/^[a-f0-9]{64}$/;
export const routeValid=(s:unknown):s is string=>typeof s==='string'&&s.length<=2048&&s.startsWith('/')&&!s.includes('//')&&!/[\x00-\x20\x7f?#\\%]/.test(s)&&!s.split('/').some(x=>x==='.'||x==='..');
const timestamp=(s:unknown):s is string=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
const sizeValid=(s:unknown)=>typeof s==='number'&&Number.isSafeInteger(s)&&s>=0;
const plain=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
export function validateManifest(m:unknown):m is PublishManifest {
 if(!plain(m)||m.version!==1||!timestamp(m.updatedAt)||!plain(m.entries))return false;
 return Object.entries(m.entries).every(([k,v])=>routeValid(k)&&plain(v)&&v.route===k&&typeof v.hash==='string'&&digest.test(v.hash)&&sizeValid(v.size)&&timestamp(v.publishedAt)&&(v.contentType===undefined||typeof v.contentType==='string'));
}
export class PublishingGuard {
 private readonly plans=new WeakSet<PublishPlan>();
 async hash(content:string|Uint8Array):Promise<string>{if(content instanceof Uint8Array&&content.buffer instanceof SharedArrayBuffer)throw new Error('shared mutable bytes unsupported');const bytes=typeof content==='string'?new TextEncoder().encode(content):new Uint8Array(content);return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');}
 async computeManifestFingerprint(m:PublishManifest|null):Promise<string>{if(m===null)return this.hash('null');if(!validateManifest(m))throw new Error('invalid manifest');return this.hash(JSON.stringify([m.version,m.updatedAt,Object.keys(m.entries).sort().map(k=>{const r=m.entries[k]!;return [k,r.hash,r.size,r.publishedAt,r.contentType??null];})]));}
 async plan(candidates:readonly PublishCandidate[],manifest:PublishManifest|null):Promise<PublishPlan>{
  if(manifest!==null&&!validateManifest(manifest))throw new Error('invalid manifest');
  const snapshot=manifest===null?null:structuredClone(manifest);const seen=new Set<string>();
  const inputs=candidates.map(c=>{if(!routeValid(c.route)||seen.has(c.route))throw new Error('invalid or duplicate route');seen.add(c.route);if(typeof c.content!=='string'&&(!(c.content instanceof Uint8Array)||c.content.buffer instanceof SharedArrayBuffer))throw new Error('invalid bytes');if(c.contentType!==undefined&&typeof c.contentType!=='string')throw new Error('invalid content type');return {route:c.route,bytes:typeof c.content==='string'?new TextEncoder().encode(c.content):new Uint8Array(c.content),contentType:c.contentType};});
  const decisions:PublishDecision[]=[];
  for(const c of inputs){const hash=await this.hash(c.bytes);const old=snapshot&&Object.hasOwn(snapshot.entries,c.route)?snapshot.entries[c.route]:undefined;decisions.push(Object.freeze({action:old?.hash===hash&&old.size===c.bytes.length&&old.contentType===c.contentType?'skip':'publish',route:c.route,hash,size:c.bytes.length,...(c.contentType===undefined?{}:{contentType:c.contentType}),bytes:()=>new Uint8Array(c.bytes)}));}
  const plan=Object.freeze({decisions:Object.freeze(decisions),manifestFingerprint:await this.computeManifestFingerprint(snapshot)});this.plans.add(plan);return plan;
 }
 async apply(plan:PublishPlan,receipts:readonly PublicationReceipt[],current:PublishManifest|null):Promise<PublishManifest|null>{
  if(!this.plans.has(plan))throw new Error('unknown plan');const snapshot=current===null?null:structuredClone(current);const copies=structuredClone(receipts);
  if(await this.computeManifestFingerprint(snapshot)!==plan.manifestFingerprint)throw new Error('stale plan');
  const entries:Record<string,PublishRecord>=Object.assign(Object.create(null),snapshot?.entries??{});const seen=new Set<string>();
  for(const r of copies){const d=plan.decisions.find(x=>x.route===r.route&&x.action==='publish');if(!d||seen.has(r.route)||d.hash!==r.hash||d.size!==r.size||d.contentType!==r.contentType||!timestamp(r.confirmedAt)||typeof r.verificationMethod!=='string'||!r.verificationMethod.trim())throw new Error('invalid receipt');seen.add(r.route);entries[r.route]={route:r.route,hash:r.hash,size:r.size,publishedAt:r.confirmedAt,...(r.contentType===undefined?{}:{contentType:r.contentType})};}
  if(!copies.length)return snapshot;return {version:1,updatedAt:new Date().toISOString(),entries};
 }
}

