// The advertising parameters of the web links of a message (docs/specs/2026-12-27-posta-uso-quotidiano-design.md, 7).
// Pure, and decided on the address alone: nothing is asked of the network. In doubt the whole address stays.

/** What advertising adds to an address, and nothing else: a generic `ref` or `source` may be the page's own. */
const ADVERTISING = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id', 'gclid', 'fbclid', 'msclkid',
]);

// Mail protection services that rewrite the links they pass on: the address is theirs, and often signed.
const REWRITERS =
  /(?:^|\.)(?:safelinks\.protection\.outlook\.com|urldefense\.com|urldefense\.proofpoint\.com|mimecast\.com|mimecastprotect\.com|cudasvc\.com|secure-web\.cisco\.com|protection\.sophos\.com|fireeye\.com|esvalabs\.com|avanan\.click)$/;

// Signs of a signed, private or personal address: sign-in, recovery, unsubscribing, payment, protected files. The first
// list is of whole words (`key`, not `monkey`), and those at its end count only as the name of a parameter: in a path they
// are a page (`/weekly-digest`, `/mac`). The second is of parts long enough to mean it anywhere.
const PRIVATE_WORD =
  /(?<![a-z0-9])(?:sig|sign(?:ed)?|sign[-_ ]?(?:in|up)|log[-_ ]?[io]n|accedi|accesso|access|auth|sso|saml|oidc|session|sid|jwt|otp|nonce|hmac|hash|key|code|pwd|expires|invite|invito|magic|reset|reimposta|recover|recovery|recupera|recupero|attiva|optout|opt[-_ ]out|unsub|pay|paga|cassa|scarica|(?:pin|ticket|h|mac|digest|checksum)(?==))(?![a-z0-9])/;
const PRIVATE_PART =
  /token|signature|credential|password|passwd|oauth|apikey|x-amz-|verif|confirm|conferm|activat|attivazion|unsubscri|disiscri|cancellami|payment|pagament|checkout|download/;

/** A long run without words: a token or a signature, even when nothing names it. */
function opaque(text: string): boolean {
  if (text.length < 20) return false;
  if (/^[0-9a-f-]+$/i.test(text) || (text.match(/[a-z0-9]{20,}/gi) ?? []).some((run) => /\d/.test(run))) return true;
  return /^[\w.~+-]+$/.test(text) && /\d/.test(text) && /[a-z]/.test(text) && /[A-Z]/.test(text);
}

/**
 * `address`, the normalized web address of a link, without its advertising parameters: every other byte, the order and the
 * repetitions stay as they are. Any other address, and one that may be signed, personal or not what it seems, comes back whole.
 */
export function cleanLink(address: string): string {
  const [, origin, host, path, query, fragment = ''] =
    /^(https?:\/\/([^/?#]*))([^?#]*)\?([^#]*)(#.*)?$/s.exec(address) ?? [];
  if (query === undefined) return address;
  const segments = query.split('&');
  const kept = segments.filter((segment) => !ADVERTISING.has(segment.split('=', 1)[0].toLowerCase()));
  if (kept.length === segments.length) return address;

  const rest = kept.join('&');
  let whole: string;
  let staying: string;
  try {
    whole = decodeURIComponent(address.slice(origin.length));
    staying = decodeURIComponent(`${path}?${rest}${fragment}`);
  } catch {
    // Not UTF-8, or not percent-encoded: another reader may split it in another way.
    return address;
  }
  const ambiguous = host.includes('@') || query.includes(';') || /%[0-9a-f]{2}/i.test(whole);
  const nested = /\/\/|[=/]www\./i.test(whole);
  const words = `${host}${staying.replace(/([a-z0-9])([A-Z])/g, '$1 $2')}`.toLowerCase();
  if (
    ambiguous || nested || REWRITERS.test(host.replace(/:\d*$/, '')) || PRIVATE_WORD.test(words) || PRIVATE_PART.test(words) ||
    staying.split(/[/?&=#]+/).some(opaque)
  )
    return address;

  const clean = `${origin}${path}${rest && `?${rest}`}${fragment}`;
  // The same place, read again as the browser will: only the query may differ.
  const before = new URL(address);
  const after = new URL(clean);
  const same = after.origin === before.origin && after.pathname === before.pathname && after.hash === before.hash;
  return same && after.href === clean ? clean : address;
}
