// The remote content of a message kept out of its document (docs/specs/2026-12-27-posta-uso-quotidiano-design.md, 6). The
// policy of the frame (message-html.ts) is what stops every request; this takes the addresses away as well, so a blocked
// picture is its description and not a broken one, and says whether there was a picture to offer.

/** What the reader lets out of a message: nothing, its web images (asked for by the person), or all it always did. */
export type RemoteContent = 'none' | 'images' | 'all';

// An address of the web, or one relative to its scheme. What no expression sees (an escape in CSS) the policy stops.
const REMOTE = /^[\x00-\x20]*(?:https?:|[\\/]{2})/i;
// Inside CSS and `srcset`, where an address stands among other words. What a `data:` address carries may hold `//`: it goes on
// to the end of its quotes or of its parentheses, and among those of a `srcset` to the next space. A selector on the links
// (`a[href^="https://"]`) and a comment ask for nothing.
const LOCAL_OR_REMOTE =
  /("\s*data:[^"]*"?|'\s*data:[^']*'?|\(\s*data:[^)]*|(?<=^|[\s,])data:[\w.+/;=-]*,\S*|\[[^\][{}]*\]|\/\*[^]*?(?:\*\/|$))|(?:https?:|\/\/)[^\s"'()<>,;]+/gi;
// Rules whose address is not a picture's, and the comments first: one may name such a rule.
const NOT_PICTURES = /\/\*[^]*?(?:\*\/|$)|@import[^;]*;?|@font-face\s*\{[^}]*\}?/gi;

// The URL parser drops a tab or a line break wherever it stands.
export const isRemote = (address: string) => REMOTE.test(address.replace(/[\t\n\r]/g, ''));

const withoutRemote = (text: string) => text.replace(LOCAL_OR_REMOTE, (address, local) => (local ? address : 'about:invalid'));

/** `css` without its remote addresses, and whether one of them was a picture's. */
export function blockCss(css: string): { css: string; pictures: boolean } {
  const pictures = css.replace(NOT_PICTURES, '');
  return { css: withoutRemote(css), pictures: withoutRemote(pictures) !== pictures };
}

/** Takes the remote addresses out of `doc`, which must not be in a window yet. True when it held a remote picture. */
export function blockRemote(doc: Document): boolean {
  let pictures = false;
  for (const style of doc.querySelectorAll('style')) {
    const blocked = blockCss(style.textContent ?? '');
    if (blocked.pictures) pictures = true;
    style.textContent = blocked.css;
  }
  for (const element of doc.querySelectorAll('*')) {
    for (const { name, localName, value } of [...element.attributes]) {
      if (['src', 'poster', 'background', 'href'].includes(localName)) {
        // A link asks for nothing until it is followed.
        if (!isRemote(value) || (localName === 'href' && /^(?:a|area)$/i.test(element.localName))) continue;
        // Sound and film never load, whatever the person allows.
        if (!(localName === 'src' && /^(?:audio|video|track)$/.test(element.localName))) pictures = true;
        element.removeAttribute(name);
      } else if (localName === 'srcset') {
        if (withoutRemote(value) === value) continue;
        pictures = true;
        element.removeAttribute(name);
      } else if (localName === 'style' || /url\(/i.test(value)) {
        const blocked = blockCss(value);
        if (blocked.css === value) continue;
        if (blocked.pictures) pictures = true;
        element.setAttribute(name, blocked.css);
      }
    }
  }
  return pictures;
}

// A grey box of 64 × 48 points. A picture is drawn as well with something after its end: there goes the address of the one the
// box stands for, because the editor of a draft keeps nothing else of ours on it.
const BOX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAAAwAQMAAACbhe5cAAAAA1BMVEWAgICQdD0xAAAAAXRSTlNANjqZ9gAAAA5JREFUeNpjYBgFQwkAAAGwAAGMOF9fAAAAAElFTkSuQmCC';
const BOXES = new RegExp(`${BOX}([\\w+/=]+)`, 'g');
export const boxFor = (address: string) => BOX + btoa(encodeURIComponent(address));

/** The text of a draft for its editor, with a box for every picture the editor would ask the web for, and whether there was one. */
export function holdPictures(html: string): { html: string; held: boolean } {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let held = false;
  for (const image of doc.images) {
    const address = image.getAttribute('src') ?? '';
    if (!isRemote(address)) continue;
    image.setAttribute('src', boxFor(address));
    held = true;
  }
  return { html: held ? doc.body.innerHTML : html, held };
}

/** What the editor wrote, for the draft: every box is the picture it stands for again. */
export const releasePictures = (html: string) =>
  html.replace(BOXES, (box, address: string) => {
    try {
      return decodeURIComponent(atob(address)).replace(/[&"<>]/g, (sign) => `&#${sign.charCodeAt(0)};`);
    } catch {
      return box;
    }
  });

/** Leave simple brackets without an image destination alone (e.g. Rust's vec![1]). For nested, escaped or
 *  ambiguous brackets keep escaping the opening bracket: a sender's backslash could free an escaped bang. */
export const withoutPictures = (markdown: string) => markdown.replace(/!\[(?![^\[\]\\`\r\n]*\](?!\())/g, '!\\[');
