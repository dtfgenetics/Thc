import { open, readFile, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve, dirname } from 'node:path';

export class LockAcquisitionError extends Error {
  constructor(message, options) { super(message, options); this.name = 'LockAcquisitionError'; }
}
export class LockOwnershipLostError extends Error {
  constructor(message, options) { super(message, options); this.name = 'LockOwnershipLostError'; }
}

// All participants must use the same canonical path on a trusted local POSIX
// filesystem. Never steal, expire, or manually remove a live lock.
// Crash recovery requires stopping all publishers before operator intervention.
export class LocalPublishingLock {
  #path;
  #handle = null;
  #releasing = false;
  constructor(path) { this.#path = resolve(path); }
  async acquire() {
    if (this.#handle || this.#releasing) throw new LockAcquisitionError('Already held');
    const token = randomUUID();
    let file;
    try { file = await open(this.#path, 'wx', 0o600); }
    catch (cause) { throw new LockAcquisitionError('Cannot acquire exclusive lock', { cause }); }
    // On initialization failure retain the lock file: fail closed.
    try {
      await file.writeFile(JSON.stringify({ token, pid: process.pid }));
      await file.sync();
    } finally { await file.close(); }
    const dir = await open(dirname(this.#path), 'r');
    try { await dir.sync(); } finally { await dir.close(); }
    this.#handle = Object.freeze({ token, path: this.#path });
    return this.#handle;
  }
  async assertOwned(handle) {
    if (!handle || handle !== this.#handle || this.#releasing) throw new LockOwnershipLostError('Invalid ownership handle');
    try {
      const record = JSON.parse(await readFile(this.#path, 'utf8'));
      if (record.token !== handle.token) throw new Error('Token mismatch');
    } catch (cause) { throw new LockOwnershipLostError('Cannot confirm ownership', { cause }); }
    if (handle !== this.#handle || this.#releasing) throw new LockOwnershipLostError('Ownership changed');
  }
  async release(handle) {
    await this.assertOwned(handle);
    if (this.#releasing || handle !== this.#handle) throw new LockOwnershipLostError('Release already started');
    this.#releasing = true;
    try {
      await unlink(this.#path);
      const dir = await open(dirname(this.#path), 'r');
      try { await dir.sync(); } finally { await dir.close(); }
    } finally {
      this.#handle = null;
      this.#releasing = false;
    }
  }
}
