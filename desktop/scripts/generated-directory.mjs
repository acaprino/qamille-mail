import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';

// Antivirus and indexing can briefly hold a file in a directory just written on Windows.
const TRANSIENT = new Set(['EPERM', 'EACCES', 'EBUSY']);
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function renameRetrying(from, to, { rename = renameSync, wait = pause, attempts = 6 } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return rename(from, to);
    } catch (error) {
      if (attempt >= attempts || !TRANSIENT.has(error.code)) throw error;
      wait(100 * attempt);
    }
  }
}

const discard = (directory) => rmSync(directory, { recursive: true, force: true });
function discardIfUnlocked(directory) {
  try { discard(directory); } catch { /* a later sync can remove a stale, unused directory */ }
}

// Prepare and validate the full replacement before changing the live directory. Both renames are
// on the same volume. If interrupted between them, the next sync restores the previous tree.
export function replaceGeneratedDirectory(target, populate, { rename = renameRetrying, staging = target } = {}) {
  const part = `${staging}.part`;
  const old = `${staging}.old`;
  discard(part);
  mkdirSync(dirname(target), { recursive: true });
  mkdirSync(dirname(staging), { recursive: true });
  let aside = false;
  try {
    populate(part);
    if (existsSync(target)) {
      discard(old);
      rename(target, old);
      aside = true;
    }
    rename(part, target);
  } catch (error) {
    if (aside) {
      try {
        rename(old, target);
      } catch (restoreError) {
        throw new Error(`${error.message}. The previous copy is in ${old} and the next sync puts it back (${restoreError.message})`);
      }
    }
    throw error;
  } finally {
    discardIfUnlocked(part);
  }
  discardIfUnlocked(old);
}

export function restoreGeneratedDirectory(target, staging = target) {
  const old = `${staging}.old`;
  discardIfUnlocked(`${staging}.part`);
  if (!existsSync(old)) return false;
  if (existsSync(target)) {
    discardIfUnlocked(old);
    return false;
  }
  renameRetrying(old, target);
  return true;
}
