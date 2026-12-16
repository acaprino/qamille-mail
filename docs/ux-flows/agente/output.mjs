import fs from 'node:fs';
import path from 'node:path';

function checkName(name) {
  if (typeof name !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) ||
      /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(name)) {
    throw new Error(`Invalid file name: ${name}`);
  }
}

export function select(flows, args) {
  const ids = new Set();
  for (const { id, steps, init, initArg } of flows) {
    if ((init !== undefined && typeof init !== 'function') ||
        (initArg !== undefined && (!init || typeof initArg === 'function'))) {
      throw new Error(`Invalid initialization in ${id}`);
    }
    checkName(id);
    if (ids.has(id) || !steps.length) throw new Error(`Duplicate or empty flow: ${id}`);
    ids.add(id);
    for (const step of steps) {
      if (step.shot !== undefined) checkName(step.shot);
      if (step.settle !== undefined && (!Number.isSafeInteger(step.settle) || step.settle < 0)) {
        throw new Error(`Invalid settle time in ${id}`);
      }
      if (typeof step.run !== 'function') throw new Error(`Missing action in ${id}`);
    }
  }
  if (!ids.size) throw new Error('No flows');
  const requested = new Set();
  for (const arg of args) {
    if (arg === '--no-docs') continue;
    const matches = ids.has(arg) ? [arg] : [...ids].filter((id) => arg && id.startsWith(arg));
    if (!matches.length) throw new Error(`Unknown option or flow: ${arg}`);
    for (const match of matches) requested.add(match);
  }
  return flows.filter(({ id }) => !requested.size || requested.has(id));
}

// Only generated files are replaced. Never remove an entire existing screenshot directory.
function target(root, name) {
  const parts = name.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || /[:\\]/.test(part))) {
    throw new Error(`Invalid output path: ${name}`);
  }
  let file = root;
  for (const part of parts) {
    file = path.join(file, part);
    if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`Refusing link: ${file}`);
  }
  return file;
}

export async function transaction(root, generate) {
  // Same filesystem for renames. A surviving lock after interruption also protects the backups.
  const stage = path.join(root, '.ux-staging');
  fs.mkdirSync(stage);
  const files = new Map();
  const replaced = [];
  let keep = false;
  try {
    await generate((name, remove = false) => {
      if (files.has(name)) throw new Error(`Duplicate output: ${name}`);
      const file = target(root, name);
      const next = path.join(stage, 'new', name);
      fs.mkdirSync(path.dirname(next), { recursive: true });
      files.set(name, { file, next: remove ? null : next });
      return next;
    });
    try {
      for (const [name, { file, next }] of files) {
        target(root, name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const backup = path.join(stage, 'previous', name);
        const exists = fs.existsSync(file);
        if (exists) {
          if (!fs.statSync(file).isFile()) throw new Error(`Not a file: ${file}`);
          fs.mkdirSync(path.dirname(backup), { recursive: true });
          fs.renameSync(file, backup);
        }
        const item = { file, backup: exists ? backup : null, installed: false };
        replaced.push(item);
        if (next) {
          fs.renameSync(next, file);
          item.installed = true;
        }
      }
    } catch (error) {
      const failures = [];
      for (const { file, backup, installed } of replaced.reverse()) {
        try {
          if (installed) fs.unlinkSync(file);
          if (backup) fs.renameSync(backup, file);
        } catch (failure) {
          failures.push(failure);
        }
      }
      if (failures.length) {
        keep = true;
        throw new AggregateError([error, ...failures], `Restore incomplete. Backups retained in ${stage}`);
      }
      throw error;
    }
  } finally {
    if (!keep) fs.rmSync(stage, { recursive: true, force: true });
  }
}
