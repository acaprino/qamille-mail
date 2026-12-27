import DOMPurify from 'dompurify';
import { onFixedWindow } from './message-height';
import { blockRemote, type RemoteContent } from './remote-images';

// The sheet a received message is drawn on, which is the message's content and not Qamille's interface: mail is
// written for a white page with dark text and blue links, and the dark scheme inverts that whole sheet (below) rather
// than recolouring it. The frame is sandboxed and cannot read the app's tokens either.
// design-check-ignore-next-line color-value: the default ink of received mail, which is content inverted as a whole in the dark scheme
const MAIL_INK = '#1f2328';
// design-check-ignore-next-line color-value: the default link colour of received mail, which is content inverted as a whole in the dark scheme
const MAIL_LINK = '#2563eb';

// Preserve the width of words in auto-sized table columns while still wrapping long URLs in the reader.
const BASE_STYLE = `html{background:#fff;color:${MAIL_INK};overflow-y:hidden;color-scheme:light}
body{margin:0;padding:16px;font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;overflow-wrap:break-word;overflow-x:auto}
img{max-width:100%;height:auto}
pre{white-space:pre-wrap}
a{color:${MAIL_LINK}}
html[data-scheme="dark"]{color-scheme:dark;filter:invert(1) hue-rotate(180deg)}
html[data-scheme="dark"] img,html[data-scheme="dark"] video,html[data-scheme="dark"] svg{filter:invert(1) hue-rotate(180deg)}`;

/** What may leave the frame, besides what the message carries. */
const REMOTE_SOURCES: Record<RemoteContent, string> = {
  none: 'img-src data: cid:; font-src data:',
  images: 'img-src data: cid: https: http:; font-src data:',
  all: 'img-src data: cid: https: http:; font-src data: https:',
};

/**
 * Sanitize received HTML and wrap it as the complete document of a sandboxed `srcdoc` frame.
 * Scripts never run: the frame has no `allow-scripts`, and the policy below allows
 * no script source. `remote` says what the frame may ask of the web; both parsers used here make a document without a
 * window, which asks for nothing. `blocked`: a remote picture was kept out.
 */
export function messageDocument(html: string, dark: boolean, remote: RemoteContent): { srcDoc: string; blocked: boolean } {
  const clean = DOMPurify.sanitize(html, {
    WHOLE_DOCUMENT: true,
    FORBID_TAGS: ['form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'base', 'meta', 'link'],
    FORBID_ATTR: ['action', 'formaction'],
  });
  const parsed = new DOMParser().parseFromString(clean, 'text/html');
  const blocked = remote === 'none' && blockRemote(parsed);
  parsed.documentElement.dataset.scheme = dark ? 'dark' : 'light';
  // The frame takes its height from the message: a page as tall as its window (height:100%, min-height:100vh) would
  // take it back from the frame, which then never grows, or never stops. Inline, because the sender may say !important.
  for (const page of [parsed.documentElement, parsed.body]) {
    page.style.setProperty('height', 'auto', 'important');
    page.style.setProperty('min-height', '0', 'important');
    page.style.setProperty('max-height', 'none', 'important');
  }
  // The same for its parts, and for what is placed below the window (`position:absolute; top:100%`): here, below the page.
  parsed.documentElement.style.setProperty('position', 'relative', 'important');
  for (const style of parsed.querySelectorAll('style')) style.textContent = onFixedWindow(style.textContent ?? '');
  for (const element of parsed.querySelectorAll('[style]')) {
    const css = element.getAttribute('style') ?? '';
    const fixed = onFixedWindow(css);
    if (fixed !== css) element.setAttribute('style', fixed);
  }
  const policy = parsed.createElement('meta');
  policy.setAttribute('http-equiv', 'Content-Security-Policy');
  policy.setAttribute('content', `default-src 'none'; style-src 'unsafe-inline'; ${REMOTE_SOURCES[remote]}`);
  // The sender's server learns that an image was asked for, not which app asked.
  const referrer = parsed.createElement('meta');
  referrer.name = 'referrer';
  referrer.content = 'no-referrer';
  // Nor are the names in its links looked up before one is followed: a name of its own would tell the sender.
  const lookups = parsed.createElement('meta');
  lookups.setAttribute('http-equiv', 'x-dns-prefetch-control');
  lookups.content = 'off';
  const style = parsed.createElement('style');
  style.textContent = BASE_STYLE;
  // The policy must precede everything that can load a resource.
  parsed.head.prepend(policy, referrer, lookups, style);
  return { srcDoc: `<!doctype html>${parsed.documentElement.outerHTML}`, blocked };
}

/** The part of the message a picture asks for (`cid:`), named as its Content-ID; `null` for any other address. */
export function contentId(src: string | null): string | null {
  const name = /^\s*cid:(.*\S)/is.exec(src ?? '')?.[1];
  if (!name) return null;
  try {
    return decodeURIComponent(name);
  } catch {
    // Not percent-encoded: the name as written.
    return name;
  }
}
