import { invoke, isTauri } from '@tauri-apps/api/core';
import { backendText, failureText } from './i18n';
import { SIGN_IN_COMMANDS, VAULT_LOCKED_EVENT } from './vault';
export const desktop = isTauri();
export class CommandError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
    this.name = 'CommandError';
  }
}
export async function call<T>(command: string, args: Record<string, unknown> | Uint8Array = {}): Promise<T> {
  try {
    if (desktop) return await invoke<T>(command, args);
    const { previewCommand } = await import('./preview');
    return (await previewCommand(command, args as Record<string, unknown>)) as T;
  } catch (e) {
    if (e && typeof e === 'object' && 'message' in e) {
      const error = new CommandError(String(e.message), 'code' in e ? String(e.code) : undefined);
      if (error.code === 'vault_locked' && SIGN_IN_COMMANDS.has(command)) window.dispatchEvent(new Event(VAULT_LOCKED_EVENT));
      throw error;
    }
    throw new CommandError(String(e));
  }
}
export function errorText(error: unknown): string {
  if (!error || typeof error !== 'object' || !('message' in error)) return backendText(String(error));
  const message = String(error.message);
  // Only what comes from Rust has a code. An Error without one is a sentence of the interface, already in its language,
  // and so are those of the preview.
  return desktop && 'code' in error ? failureText(message, error.code ? String(error.code) : undefined) : backendText(message);
}
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase();
}
export { shortDate, fullDate } from './regional';
