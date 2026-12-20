import { open, rename, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

export class PersistenceUncertainError extends Error {
  constructor(cause) {
    super('Replacement occurred but durability could not be confirmed', { cause });
    this.name = 'PersistenceUncertainError';
  }
}

// POSIX local filesystem only. Parent must already exist durably.
// This is atomic replacement, NOT compare-and-swap or a lock.
export async function durableReplace(target, bytes) {
  const snapshot = Buffer.from(bytes);
  const dir = dirname(target);
  const temp = join(dir, '.publishing-' + randomUUID() + '.tmp');
  let created = false;
  let replaced = false;
  try {
    const handle = await open(temp, 'wx', 0o600);
    created = true;
    try {
      await handle.writeFile(snapshot);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temp, target);
    replaced = true;
    const parent = await open(dir, 'r');
    try { await parent.sync(); } finally { await parent.close(); }
  } catch (error) {
    if (replaced) throw new PersistenceUncertainError(error);
    if (created) {
      try { await unlink(temp); }
      catch (cleanup) {
        if (cleanup.code !== 'ENOENT') throw new AggregateError([error, cleanup], 'Persistence and cleanup failed');
      }
    }
    throw error;
  }
}
