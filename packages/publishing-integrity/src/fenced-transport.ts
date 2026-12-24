import type { RemoteTransport, PutMeta, PutResult } from './remote-types.js';
/** Server-side contract: activateFence must atomically advance a durable
 * monotonic high-water mark (strictly greater than previous). putFenced MUST
 * atomically compare the fence against that mark at the actual mutation,
 * not merely at request admission. Rejection means no mutation occurred.
 * The same global publishing domain must use one epoch authority. */
export interface FencedRemoteTransport extends RemoteTransport {
 activateFence(fence:number,signal?:AbortSignal):Promise<boolean>;
 putFenced(fence:number,route:string,content:Uint8Array,meta:PutMeta,signal?:AbortSignal):Promise<PutResult>;
}
export function supportsFencing(transport:RemoteTransport):transport is FencedRemoteTransport {
 const t=transport as Partial<FencedRemoteTransport>;
 return typeof t.activateFence==='function'&&typeof t.putFenced==='function';
}
