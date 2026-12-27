import DOMPurify from 'dompurify';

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

/**
 * Sanitize received HTML and wrap it as the complete document of a sandboxed `srcdoc` frame.
 * Scripts never run: the frame has no `allow-scripts`, and the policy below allows
 * no script source. Remote images and fonts load as soon as the message opens.
 */
export function messageDocument(html: string, dark = false): string {
  const clean = DOMPurify.sanitize(html, {
    WHOLE_DOCUMENT: true,
    FORBID_TAGS: ['form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'base', 'meta', 'link'],
    FORBID_ATTR: ['action', 'formaction'],
  });
  const parsed = new DOMParser().parseFromString(clean, 'text/html');
  parsed.documentElement.dataset.scheme = dark ? 'dark' : 'light';
  // The frame takes its height from the message: a page as tall as its window (height:100%, min-height:100vh) would
  // take it back from the frame, which then never grows, or never stops. Inline, because the sender may say !important.
  for (const page of [parsed.documentElement, parsed.body]) {
    page.style.setProperty('height', 'auto', 'important');
    page.style.setProperty('min-height', '0', 'important');
    page.style.setProperty('max-height', 'none', 'important');
  }
  const policy = parsed.createElement('meta');
  policy.setAttribute('http-equiv', 'Content-Security-Policy');
  policy.setAttribute(
    'content',
    "default-src 'none'; img-src data: cid: https: http:; style-src 'unsafe-inline'; font-src data: https:",
  );
  // The sender's server learns that an image was asked for, not which app asked.
  const referrer = parsed.createElement('meta');
  referrer.name = 'referrer';
  referrer.content = 'no-referrer';
  const style = parsed.createElement('style');
  style.textContent = BASE_STYLE;
  // The policy must precede everything that can load a resource.
  parsed.head.prepend(policy, referrer, style);
  return `<!doctype html>${parsed.documentElement.outerHTML}`;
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
