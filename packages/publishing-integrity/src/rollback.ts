import { ArtifactStore, type ArtifactRef } from './artifact-store.js';
import { PublishingGuard, validateManifest, type PublishCandidate, type PublishManifest } from './content-hash.js';

export interface RollbackPlan {
 readonly currentFingerprint:string;
 readonly snapshot:ArtifactRef;
 readonly candidates:readonly PublishCandidate[];
 readonly unchangedRoutes:readonly string[];
}
function checkedCopy(manifest:PublishManifest):PublishManifest {
 if(!validateManifest(manifest))throw new Error('invalid rollback manifest');
 return structuredClone(manifest);
}
export class RollbackBlockedError extends Error {
 constructor(readonly routes:readonly string[]){super('rollback would need unsupported deletion: '+routes.join(', '));this.name='RollbackBlockedError';}
}
/**
 * Store immutable manifest snapshots only if every referenced content object
 * is available and matches its recorded SHA-256 and size.
 * Does not attest remote state, publish, delete, or update the live manifest.
 */
export class RollbackSnapshots {
 constructor(private readonly artifacts:ArtifactStore){}
 async save(manifest:PublishManifest):Promise<ArtifactRef>{
  const snapshot=checkedCopy(manifest);
  for(const record of Object.values(snapshot.entries))await this.artifacts.get(record);
  return this.artifacts.put(new TextEncoder().encode(JSON.stringify({kind:'publishing-rollback-v1',manifest:snapshot})));
 }
 async load(ref:ArtifactRef):Promise<PublishManifest>{
  const raw=await this.artifacts.get(ref);
  const envelope:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
  if(!envelope||typeof envelope!=='object'||!('kind' in envelope)||envelope.kind!=='publishing-rollback-v1'||!('manifest' in envelope)||!validateManifest(envelope.manifest))throw new Error('invalid rollback snapshot');
  return checkedCopy(envelope.manifest);
 }
 /** Full preflight, no side effects. Recheck currentFingerprint under the publishing
  * lock and verify authoritative remote state before any future rollback execution.
  * Newly added routes cannot be deleted by RemoteTransport; refuse the entire plan.
  * Snapshot bytes are integrity-checked even for unchanged routes.
  */
 async plan(ref:ArtifactRef,current:PublishManifest):Promise<RollbackPlan>{
  const source=Object.freeze({...ref});const live=checkedCopy(current);
  const target=await this.load(source);
  const removals=Object.keys(live.entries).filter(route=>!Object.hasOwn(target.entries,route)).sort();
  if(removals.length)throw new RollbackBlockedError(Object.freeze(removals));
  const candidates:PublishCandidate[]=[];const unchangedRoutes:string[]=[];
  for(const route of Object.keys(target.entries).sort()){
   const record=target.entries[route]!;const bytes=await this.artifacts.get(record);
   const old=Object.hasOwn(live.entries,route)?live.entries[route]:undefined;
   if(old?.hash===record.hash&&old.size===record.size&&old.contentType===record.contentType){unchangedRoutes.push(route);continue;}
   // Return fresh copies on every access so callers cannot alter prepared bytes.
   candidates.push(Object.freeze({route,get content(){return new Uint8Array(bytes);},...(record.contentType===undefined?{}:{contentType:record.contentType})}));
  }
  return Object.freeze({currentFingerprint:await new PublishingGuard().computeManifestFingerprint(live),snapshot:source,candidates:Object.freeze(candidates),unchangedRoutes:Object.freeze(unchangedRoutes)});
 }
}
