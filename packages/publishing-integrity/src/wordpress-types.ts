/** Proposed custom server protocol; not WordPress core REST. */
export const WORDPRESS_PROTOCOL_VERSION=1 as const;
export const WORDPRESS_API_NAMESPACE='thc-publishing/v1';
export type ProtocolVersion=typeof WORDPRESS_PROTOCOL_VERSION;
export interface ContentIdentity {readonly hash:string;readonly byteLength:number;readonly contentType:string|null}
export interface ServerIdentity {readonly serverInstanceId:string;readonly publishingDomain:string}
export interface WordPressCapabilities extends ServerIdentity {
 readonly protocolVersion:1;readonly generatedAt:string;
 readonly capabilities:Readonly<Record<'ownership'|'fencing'|'idempotency'|'conditionalPublish'|'receipts'|'authoritativeRead'|'inventory'|'prepare'|'commit',boolean>>;
 readonly limits:{readonly maxContentBytes:number;readonly maxInventoryPageSize:number;readonly leaseTtlSecondsMax:number;readonly preconditionTtlSecondsMax:number};
}
export type LeaseState='active'|'expired'|'released'|'superseded'|'unknown';
export interface WordPressLease extends ServerIdentity {readonly protocolVersion:1;readonly leaseId:string;readonly ownerId:string;readonly fencingToken:string;readonly state:'active';readonly acquiredAt:string;readonly expiresAt:string}
export interface WordPressLeaseStatus extends ServerIdentity {readonly protocolVersion:1;readonly leaseId:string;readonly ownerId:string|null;readonly fencingToken:string|null;readonly state:LeaseState;readonly expiresAt:string|null}
export interface ReleaseLeaseResponse extends ServerIdentity {readonly protocolVersion:1;readonly leaseId:string;readonly state:'released'|'already-released'|'expired'|'superseded';readonly releasedAt:string|null}
export interface WordPressInventoryEntry {readonly route:string;readonly postId:number;readonly contentHash:string;readonly byteLength:number;readonly contentType:string|null;readonly modifiedGmt:string;readonly revision:string}
export interface WordPressAuthoritativeContent extends WordPressInventoryEntry,ServerIdentity {readonly protocolVersion:1;readonly authoritative:true;readonly source:'database';readonly cacheBypass:true;readonly contentKind:'raw';readonly status:string;readonly rawContentBase64:string}
export interface VerifiedAuthoritativeContent extends WordPressInventoryEntry,ServerIdentity {readonly content:Uint8Array;readonly status:string}
export interface WordPressInventoryPage extends ServerIdentity {readonly protocolVersion:1;readonly authoritative:true;readonly source:'database';readonly cacheBypass:true;readonly snapshotId:string;readonly entries:readonly WordPressInventoryEntry[];readonly hasMore:boolean;readonly nextCursor:string|null;readonly complete:boolean}
export type InventoryIncompleteReason='page-limit'|'entry-limit'|'cursor-repeat'|'duplicate-route'|'duplicate-post'|'malformed-route'|'page-too-large'|'server-incomplete'|'server-changed'|'snapshot-changed'|'timeout'|'cancelled'|'unverified-page';
export interface AuthoritativeInventory {readonly entries:readonly WordPressInventoryEntry[];readonly complete:boolean;readonly pages:number;readonly reason?:InventoryIncompleteReason}
export interface AcquireLeaseRequest {readonly protocolVersion:1;readonly ownerId:string;readonly ttlSeconds:number}
export interface ReleaseLeaseRequest {readonly protocolVersion:1;readonly leaseId:string;readonly ownerId:string;readonly fencingToken:string}
export interface RenewLeaseRequest extends ReleaseLeaseRequest {readonly ttlSeconds:number}
export interface GetLeaseStatusRequest {readonly leaseId:string}
export interface PreparePublicationRequest {readonly protocolVersion:1;readonly transactionId:string;readonly idempotencyKey:string;readonly leaseId:string;readonly fencingToken:string;readonly route:string;readonly postId:number|null;readonly expectedPrior:ContentIdentity|null;readonly candidate:ContentIdentity}
export interface PreparePublicationResponse extends ServerIdentity {readonly protocolVersion:1;readonly transactionId:string;readonly idempotencyKey:string;readonly route:string;readonly postId:number|null;readonly state:'prepared'|'committed';readonly preconditionToken:string|null;readonly preconditionExpiresAt:string|null;readonly expectedPrior:ContentIdentity|null;readonly candidate:ContentIdentity;readonly receiptId:string|null}
/** Creation keeps postId null until the commit; prepare must not insert a post. */
export interface CommitPublicationRequest extends PreparePublicationRequest {readonly preconditionToken:string;readonly contentBase64:string}
export interface WordPressPublicationReceipt extends WordPressInventoryEntry,ServerIdentity {readonly protocolVersion:1;readonly receiptId:string;readonly transactionId:string;readonly idempotencyKey:string;readonly committedAt:string;readonly leaseId:string;readonly fencingToken:string;readonly preconditionToken:string}
export interface CommitPublicationResponse extends ServerIdentity {readonly protocolVersion:1;readonly state:'committed'|'already-committed';readonly receipt:WordPressPublicationReceipt}
export interface VerifiedPublication {readonly receipt:WordPressPublicationReceipt;readonly content:VerifiedAuthoritativeContent}
export type PublicationState='prepared'|'committed'|'failed'|'uncertain'|'expired'|'unknown';
export interface PublicationStatus extends ServerIdentity {readonly protocolVersion:1;readonly transactionId:string;readonly idempotencyKey:string;readonly route:string|null;readonly postId:number|null;readonly state:PublicationState;readonly receiptId:string|null;readonly candidate:ContentIdentity|null;readonly expectedPrior:ContentIdentity|null;readonly updatedAt:string;
 /** True only for a durable terminal refusal guaranteeing no pending worker can mutate. */
 readonly definitiveNotApplied:boolean}
export type ReconciliationOutcome={readonly kind:'committed';readonly publication:VerifiedPublication}|{readonly kind:'not-applied';readonly content:VerifiedAuthoritativeContent|null}|{readonly kind:'uncertain';readonly reason:string;readonly status?:PublicationStatus};
export interface WordPressApiErrorBody {readonly ok:false;readonly code:string;readonly definitive:boolean;readonly mutationApplied:boolean;readonly permanent:boolean;readonly serverInstanceId:string;readonly publishingDomain:string;readonly transactionId:string|null;readonly idempotencyKey:string|null;readonly route:string|null;readonly authoritative:boolean;readonly source:string|null;readonly cacheBypass:boolean}
