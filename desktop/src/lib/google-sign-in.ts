import { call } from './api';
import type { MailboxConnection } from './types';

// Navigation can unmount Settings while the browser is still signing in.
// Reuse that request when the user returns instead of opening another browser tab.
let pending: Promise<MailboxConnection> | null = null;

// `loginHint` is the address typed so far, so Google's page opens on that account.
export function connectGoogle(loginHint = ''): Promise<MailboxConnection> {
  if (!pending) {
    pending = call<MailboxConnection>('connect_google', { loginHint: loginHint.trim() }).finally(() => {
      pending = null;
    });
  }
  return pending;
}

// Ends a sign-in that is still waiting for the browser; the pending request then fails with "Sign-in stopped."
export function cancelGoogle(): Promise<void> {
  return call<void>('cancel_google_sign_in');
}

/** The person stopped the wait for Google: nothing went wrong, so nothing is reported. */
export function signInStopped(error: unknown): boolean {
  return error instanceof Error && error.message === 'Sign-in stopped.';
}

// The Google page the sign-in waits on (null when none waits): for a browser window that never appeared.
export function googleSignInPage(): Promise<string | null> {
  return call<string | null>('google_sign_in_page');
}
