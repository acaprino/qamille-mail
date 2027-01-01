import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnv, promisify } from 'node:util';
import { bash } from '../vm/bash.mjs';
import { Stop } from './outcome.mjs';

const capabilities = {
  GOOGLE: ['desktop', 'mouse', 'keyboard', 'auat'],
  AWS: ['wsl2', 'linux', 'powershell', 'install', 'screen'],
};

function settings(dir, env) {
  // Never fill gaps in a project's file with credentials from another environment.
  const file = path.join(dir, 'machines.env');
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) {
    // Unprefixed VM_WINDOWS_* variables also exist in shared administration sessions.
    // Cloud jobs must never select a login cached on the host.
    const keys = Object.keys(env).filter(key => key.startsWith('AUAT_VM_WINDOWS_') && key !== 'AUAT_VM_WINDOWS_GOOGLE_ACCOUNT');
    return Object.fromEntries(keys.map(key => [key.slice('AUAT_'.length), env[key]]));
  }
  if (!stat.isFile()) throw new Stop('MACHINES_ENV_UNREADABLE');
  try { return parseEnv(fs.readFileSync(file, 'utf8')); }
  catch { throw new Stop('MACHINES_ENV_UNREADABLE'); }
}

function required(config, name) {
  const value = config[name]?.trim();
  if (!value) throw new Stop('MISSING_' + name);
  return value;
}

function connection(provider, config) {
  if (provider === 'AWS') {
    const url = URL.parse(required(config, 'VM_WINDOWS_AWS_URL'));
    if (url?.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Stop('INVALID_VM_WINDOWS_AWS_URL');
    }
    return { url, key: required(config, 'VM_WINDOWS_AWS_CHIAVE') };
  }
  const project = required(config, 'VM_WINDOWS_GOOGLE_PROGETTO');
  const zone = config.VM_WINDOWS_GOOGLE_ZONE?.trim() || 'europe-west8-b';
  const name = config.VM_WINDOWS_GOOGLE_NAME?.trim() || 'test-windows';
  if (![project, zone, name].every(value => /^[a-z0-9][a-z0-9-]*$/.test(value))) throw new Stop('INVALID_GOOGLE_TARGET');
  const account = config.VM_WINDOWS_GOOGLE_ACCOUNT?.trim();
  if (account) {
    if (config.VM_WINDOWS_GOOGLE_CHIAVE?.trim()) throw new Stop('AMBIGUOUS_GOOGLE_AUTH');
    if (!/^[a-z0-9][a-z0-9._%+-]*@[a-z0-9.-]+$/i.test(account)) throw new Stop('INVALID_VM_WINDOWS_GOOGLE_ACCOUNT');
    return { project, zone, name, account };
  }
  const key = Buffer.from(required(config, 'VM_WINDOWS_GOOGLE_CHIAVE'), 'base64');
  let credentials;
  try { credentials = JSON.parse(key); }
  catch { throw new Stop('INVALID_VM_WINDOWS_GOOGLE_CHIAVE'); }
  if (credentials?.type !== 'service_account') throw new Stop('INVALID_VM_WINDOWS_GOOGLE_CHIAVE');
  return { project, zone, name, key };
}

async function awsStatus({ url, key }) {
  const response = await fetch(new URL('/status', url), {
    method: 'POST', headers: { authorization: 'Bearer ' + key }, body: '{}',
    redirect: 'error', signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Stop('AWS_STATUS_FAILED');
  // The gateway returns human-readable text. Only report known states, never the body.
  const text = await response.text();
  if (text.startsWith('The VM is running but Windows is not responding yet.')) return 'booting';
  const state = /^The VM is (ready|stopped|stopping|starting)\./.exec(text)?.[1];
  if (!state) throw new Stop('UNKNOWN_AWS_STATUS');
  return state;
}

async function googleStatus({ project, zone, name, key, account }, env) {
  const dir = key && fs.mkdtempSync(path.join(os.tmpdir(), 'auat-gcloud-'));
  try {
    const file = key && path.join(dir, 'key.json');
    if (key) fs.writeFileSync(file, key, { mode: 0o600 });
    const { stdout } = await promisify(execFile)(bash, [
      '-c', 'exec gcloud "$@"', 'gcloud', '--quiet', '--project=' + project,
      // Ignore credential overrides or impersonation in the active gcloud configuration.
      ...(account ? ['--configuration=NONE', '--account=' + account] : []),
      'compute', 'instances', 'describe', name, '--zone=' + zone, '--format=value(status)',
    ], {
      // On Windows a gcloud helper can keep the working directory locked after exit.
      cwd: os.tmpdir(), timeout: 30_000, windowsHide: true,
      env: {
        PATH: env.PATH, SystemRoot: env.SystemRoot, USERPROFILE: env.USERPROFILE, HOME: env.HOME,
        TEMP: env.TEMP, TMP: env.TMP,
        ...(account ? { APPDATA: env.APPDATA } : { CLOUDSDK_CONFIG: dir, CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE: file }),
      },
    });
    const state = stdout.trim();
    if (state === 'TERMINATED') return 'stopped';
    if (!/^(RUNNING|PROVISIONING|STAGING|STOPPING|SUSPENDING|SUSPENDED|REPAIRING)$/.test(state)) {
      throw new Stop('UNKNOWN_GOOGLE_STATUS');
    }
    return state.toLowerCase();
  } finally {
    if (dir) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

/** List only the project's enabled VMs. The result is safe to print or pass to an agent. */
export async function machines(dir, args = [], env = process.env) {
  const check = args.includes('--status');
  const filters = args.filter(arg => arg !== '--status' && arg !== '--env');
  if (filters.length > 1 || filters.some(arg => !arg.trim() || arg.startsWith('-')) || new Set(args).size !== args.length) {
    throw new Stop('INVALID_MACHINE_ARGUMENTS');
  }
  const config = settings(dir, args.includes('--env') ? env : {});
  const enabled = config.VM_WINDOWS_ENABLED?.trim();
  const providers = enabled ? enabled.split(',').map(name => name.trim().toUpperCase()) : [];
  if (providers.some(name => !Object.hasOwn(capabilities, name)) || new Set(providers).size !== providers.length) {
    throw new Stop('INVALID_VM_WINDOWS_ENABLED');
  }
  const need = filters[0]?.toLowerCase();
  const matches = providers.filter(name => !need || name.toLowerCase() === need || capabilities[name].includes(need));
  if (need && !matches.length) throw new Stop('NO_COMPATIBLE_MACHINE');
  const targets = matches.map(provider => ({ provider, access: connection(provider, config) }));
  return Promise.all(targets.map(async ({ provider, access }) => {
    const info = { provider, capabilities: capabilities[provider] };
    if (!check) return { ...info, status: 'configured' };
    try {
      const status = provider === 'AWS' ? await awsStatus(access) : await googleStatus(access, env);
      return { ...info, status };
    } catch (error) {
      const code = error instanceof Stop ? error.code : provider + '_STATUS_FAILED';
      return { ...info, status: 'unavailable', code };
    }
  }));
}
