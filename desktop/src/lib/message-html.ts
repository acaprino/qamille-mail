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

// The tags that the parser opens again in every block after the one where they were left open, each with its attributes. Its
// white space is not all that `\s` takes.
const REOPENED =
  /<(big|code|em|font|nobr|small|strike|strong|tt|[bisu])(?=[\t\n\f\r />])(?:[\t\n\f\r /]+|[^\t\n\f\r />][^\t\n\f\r />=]*(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"[^"]*"|'[^']*'|[^\t\n\f\r >]*))?)*/gi;
const OPENING = /<(?:big|code|em|font|nobr|small|strike|strong|tt|[bisu])[\t\n\f\r />]/gi;

/** Whether the message holds more than the reader can go through: elements, attributes on one tag (it looks for each among the
 *  ones before it, and with 25,000 that takes seconds) or forms (for each it lists again the fields of them all). `left`: what
 *  the whole message may still have, its templates included. */
function laden(part: ParentNode, left = { elements: 500_000, forms: 1000 }): boolean {
  for (const element of part.querySelectorAll('*')) {
    if (--left.elements < 0 || element.attributes.length > 1000) return true;
    if (element instanceof HTMLFormElement && --left.forms < 0) return true;
    if (element instanceof HTMLTemplateElement && laden(element.content, left)) return true;
  }
  return false;
}

/** Whether the parser of the browser would stop the window on `html`. What a message never closes costs it more with every tag
 *  that follows: 25 KB are enough for a minute. So it reads the message a little at a time, and may be too late. */
function tangled(html: string): boolean {
  // How many can be open at once: of the same tag, three. One that is closed right after its words is not open any more.
  const times = new Map<string, number>();
  let open = 0;
  for (const match of html.matchAll(REOPENED)) {
    const [tag, name] = match;
    // A quote opened where the parser reads no tag, as in a comment, hides the tags up to the next one: they are open too.
    open += `${tag.slice(1)}>`.match(OPENING)?.length ?? 0;
    if (open > 1000) return true;
    const before = times.get(tag) ?? 0;
    if (before === 3 || html.startsWith(`</${name}>`, html.indexOf('<', match.index + tag.length))) continue;
    times.set(tag, before + 1);
    // With a thousand open, a single tag takes most of a second.
    if (++open > 1000) return true;
  }
  const doc = document.implementation.createHTMLDocument('');
  doc.open();
  // An ordinary message takes a tenth of this at most.
  const end = performance.now() + 300 + html.length / 2000;
  // Each piece costs about the same whatever its length: in pieces of 512, a log of 2 MB took all the time it is allowed.
  const piece = Math.max(512, html.length >> 10);
  for (let from = 0, to = 0; from < html.length; from = to) {
    to = open > 150 ? html.indexOf('<', from + 1) : from + piece;
    if (to < 0) to = html.length;
    doc.write(html.slice(from, to));
    if (performance.now() > end) return true;
  }
  return laden(doc);
}

type MessageDocument = { srcDoc: string; blocked: boolean };

/** The document of a received message (`wrap`), or `null` for one that would stop the window. */
export function messageDocument(html: string, dark: boolean, remote: RemoteContent): MessageDocument | null {
  try {
    // Asked again before giving up: the first time the computer may have been busy with something else. Not for a long one,
    // where the time allowed is enough for that too, and the second wait would be as long as the first.
    return tangled(html) && (html.length > 500_000 || tangled(html)) ? null : wrap(html, dark, remote);
  } catch (error) {
    // An expression may give up on a tag or a style of a few megabytes, and an error while drawing empties the whole window.
    console.warn('Message shown as text only', error);
    return null;
  }
}

/**
 * Sanitize received HTML and wrap it as the complete document of a sandboxed `srcdoc` frame.
 * Scripts never run: the frame has no `allow-scripts`, and the policy below allows
 * no script source. `remote` says what the frame may ask of the web; the parsers used here make a document without a
 * window, which asks for nothing. `blocked`: a remote picture was kept out.
 */
function wrap(html: string, dark: boolean, remote: RemoteContent): MessageDocument {
  const clean = DOMPurify.sanitize(html, {
    WHOLE_DOCUMENT: true,
    // `title`, and `xlink:title`: in a drawing they are the tooltip, which says where a link leads (MessageHtml.tsx).
    FORBID_TAGS: ['form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'base', 'meta', 'link', 'title'],
    FORBID_ATTR: ['action', 'formaction', 'xlink:title'],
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
  // The same for its parts.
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
