import { createHash } from 'node:crypto';
export class TransportProtocolError extends Error {
  constructor(message) { super(message); this.name = 'TransportProtocolError'; }
}
export class DefaultContentVerifier {
  constructor(transport) {
    if (typeof transport?.get !== 'function') throw new TypeError('Transport get required');
    this.transport = transport;
  }
  async verify(route, expectedHash, expectedSize, signal) {
    if (typeof route !== 'string' || !route.startsWith('/') || /[\x00-\x1f\x7f]/.test(route)) throw new TypeError('Invalid route');
    if (typeof expectedHash !== 'string' || !/^[a-f0-9]{64}$/.test(expectedHash)) throw new TypeError('Invalid SHA-256');
    if (!Number.isSafeInteger(expectedSize) || expectedSize < 0) throw new TypeError('Invalid size');
    signal?.throwIfAborted();
    let result;
    try { result = await this.transport.get(route, signal); }
    catch (error) {
      signal?.throwIfAborted();
      return {ok:false, reason:'get-error', uncertain:true};
    }
    signal?.throwIfAborted();
    if (!result || typeof result !== 'object' || typeof result.ok !== 'boolean') throw new TransportProtocolError('Invalid GET response');
    if (!result.ok) {
      if (!Object.hasOwn(result,'error') || (result.notFound !== undefined && typeof result.notFound !== 'boolean')) throw new TransportProtocolError('Invalid GET failure');
      return result.notFound === true ? {ok:false, reason:'not-found'} : {ok:false, reason:'get-error', uncertain:true};
    }
    if (!(result.content instanceof Uint8Array)) throw new TransportProtocolError('GET content must be Uint8Array');
    if (result.content.buffer instanceof SharedArrayBuffer) throw new TransportProtocolError('Shared mutable buffers are unsupported');
    const snapshot = Buffer.from(result.content);
    const actualHash = createHash('sha256').update(snapshot).digest('hex');
    const actualSize = snapshot.byteLength;
    signal?.throwIfAborted();
    if (actualHash !== expectedHash) return {ok:false, reason:'hash-mismatch', actualHash, actualSize};
    if (actualSize !== expectedSize) return {ok:false, reason:'size-mismatch', actualHash, actualSize};
    return {ok:true, actualHash, actualSize};
  }
}
