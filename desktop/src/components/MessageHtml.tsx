import { useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { call, desktop } from '../lib/api';
import { cleanLink } from '../lib/clean-link';
import { tr } from '../lib/i18n';
import { contentId, messageDocument } from '../lib/message-html';
import { externalAddress, fragmentOf, installBrowserGuards, linkHref } from '../lib/browser-guards';
import { openExternal } from '../lib/external-link';
import { isMailto, parseMailto, requestCompose } from '../lib/mailto';
import { Reading } from '../lib/reading';
import { forwardFrameActivity } from '../lib/window-idle';
import { linkMenuEntries, showRowMenu } from '../lib/row-menu';
import type { InlinePicture } from '../lib/types';
import Button from '../ui/Button';
import Note from '../ui/Note';

const SVG = 'http://www.w3.org/2000/svg';
const MATHML = 'http://www.w3.org/1998/Math/MathML';
// The keys that read and select stay in the frame, where they scroll the message and move the selection.
const READING_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Tab']);
/** How many answers the pictures of one message can take: how many it asks for is up to its sender. */
const PICTURE_ANSWERS = 20;
/** How many characters of pictures one document takes, about 100 MB of them: each place reads the whole address of its picture
 *  again, and a large one named in thousands of places would stop the window. */
const PICTURE_CHARACTERS = 128 * 1024 * 1024;
/** How many times a message may grow by itself at one width: one laid out on the height of its own frame, in a way that
 *  `onFixedWindow` does not see, would grow without end. */
const OWN_GROWTHS = 50;
/** How far the frame follows what the message places on its window. A card in the middle comes to rest in about ten growths,
 *  each half of the one before. */
const FOLLOWED = 13;

/** A fixed card does not count towards scrollHeight. An absolute one on a positioned body can start above its top.
 *  Keep their anchors: making a fixed header absolute inside another box would put it over the title. */
function messageCards(body: HTMLElement) {
  const fixed: Element[] = [];
  const placed: Element[] = [];
  const onPage = getComputedStyle(body).position !== 'static';
  const parts = body.ownerDocument.createTreeWalker(body, NodeFilter.SHOW_ELEMENT);
  // shortcut: inspect the first 1024 nodes and track 16 cards to keep large logs responsive, revisit for longer layouts.
  for (let i = 0; i < 1024 && fixed.length + placed.length < 16; i++) {
    const part = parts.nextNode() as Element | null;
    if (!part) break;
    const position = getComputedStyle(part).position;
    if (position === 'fixed') fixed.push(part);
    if (position === 'absolute' && onPage && 'offsetParent' in part && part.offsetParent === body) placed.push(part);
  }
  return { fixed, placed };
}

/** Grow only for a tall card already in sight, never for what is parked offscreen. Roll back a layout that runs away. */
function fitCards(cards: Element[], box: HTMLElement, page: boolean) {
  if (!cards.length) return;
  const start = box.clientHeight;
  const width = box.clientWidth;
  const missing = () => {
    const top = page ? box.getBoundingClientRect().top + box.clientTop : 0;
    const height = box.clientHeight;
    let more = 0;
    for (const card of cards) {
      const rect = card.getBoundingClientRect();
      if (rect.height <= start || rect.right <= 0 || rect.left >= width || rect.bottom <= top || rect.top >= top + Math.max(1, height)) continue;
      more = Math.max(more, rect.height - height, rect.bottom - top - height, top - rect.top);
    }
    return Math.ceil(more);
  };
  let gap = missing();
  if (!gap) return;
  const property = page ? 'min-height' : 'height';
  const before = box.style.getPropertyValue(property);
  const priority = box.style.getPropertyPriority(property);
  let pixels = Number.parseFloat(getComputedStyle(box).height);
  if (!Number.isFinite(pixels)) return;
  for (let i = 0; i < FOLLOWED; i++) {
    pixels += gap;
    box.style.setProperty(property, `${pixels}px`, priority);
    const next = missing();
    if (!next) return;
    if (next >= gap) break;
    gap = next;
  }
  box.style.setProperty(property, before, priority);
}

/** A link to a part of the message, as the browser would follow it: the element whose `id` is the
 *  fragment, else the `a` it names with `name`, else the top (an empty fragment, or `top`). The
 *  frame is as tall as its message, so this scrolls the reader around it. */
function scrollToFragment(doc: Document, fragment: string) {
  let decoded = fragment;
  try {
    decoded = decodeURIComponent(fragment);
  } catch {
    // Not percent-encoded text: the fragment as written.
  }
  const named = (name: string) => Array.from(doc.getElementsByName(name)).find((element) => element.localName === 'a');
  const top = fragment === '' || decoded.toLowerCase() === 'top' ? doc.documentElement : undefined;
  const target = doc.getElementById(fragment) ?? doc.getElementById(decoded) ?? named(fragment) ?? named(decoded) ?? top;
  target?.scrollIntoView();
}

export type MessageHtmlProps = {
  html: string;
  /** What is read in place of a message that would stop the window: its text. */
  text: ReactNode;
  /** Whose text it is, to ask for the pictures it carries: a message, or the one attached to it there. */
  source: { emailId: number; attachmentId?: number; path?: number[] };
  notify: (message: string, error?: boolean) => void;
  dark: boolean;
};

export default function MessageHtml({ html, text, source, notify, dark }: MessageHtmlProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const choices = useContext(Reading);
  // The text whose remote images the person asked for. It lasts as long as this view of it: another message, level or
  // revision starts protected, and so does this one when the block is turned off and on again.
  const [asked, setAsked] = useState<string | null>(null);
  if (asked !== null && (asked !== html || !choices.block_remote_images)) setAsked(null);
  const remote = !choices.block_remote_images ? 'all' : asked === html ? 'images' : 'none';
  const page = useMemo(() => messageDocument(html, dark, remote), [html, dark, remote]);
  const wired = useRef<Document | null>(null);
  // What became of the pictures the message carries, by Content-ID (`null`: not there, or not drawn). A change of scheme
  // makes another document, and they are not asked again.
  const pictures = useRef(new Map<string, string | null>());
  const waiting = useRef(0);
  const notifyRef = useRef(notify);
  notifyRef.current = notify;
  // The listeners of the frame read the latest choice.
  const reading = useRef(choices);
  reading.current = choices;

  const cards = useRef<ReturnType<typeof messageCards> | null>(null);
  const growths = useRef(new Map<number, number>());
  /** Makes the frame as tall as its message. `arrived`: an image did, which makes the message grow for a reason. */
  function measure(arrived: boolean) {
    const host = frame.current;
    const root = host?.contentDocument?.documentElement;
    if (!host || !root || root.ownerDocument !== wired.current) return;
    const { body } = root.ownerDocument;
    // The reader's overflow-x:auto makes a second vertical scrollbar for text taller than the last box.
    if (body.scrollHeight > body.clientHeight && !body.style.overflowX) {
      const style = getComputedStyle(body);
      if (style.position === 'static' && style.overflowX === 'auto') body.style.overflowX = 'visible';
    }
    if (cards.current) {
      fitCards(cards.current.placed, body, true);
      fitCards(cards.current.fixed, host, false);
    }
    const missing = () => root.scrollHeight - root.clientHeight;
    // On the element, not in a state: what comes next depends on the layout this gives.
    const grow = () => { host.style.height = `${host.clientHeight + missing()}px`; };
    if (missing() <= 0) return;
    const times = arrived ? 1 : (growths.current.get(root.clientWidth) ?? 0) + 1;
    if (times > OWN_GROWTHS) return;
    growths.current.set(root.clientWidth, times);
    const before = host.style.height;
    let last = missing();
    grow();
    // What is placed on the window (a card in its middle, a coloured sheet behind the words) moves with the frame, until
    // both rest. What still runs ahead of it (`top:100%`), or faster every time (`top:200%`), is placed on the page instead.
    for (let followed = 1; missing() > 0 && root.style.position !== 'relative'; followed++) {
      if (followed === FOLLOWED || missing() > last) {
        root.style.setProperty('position', 'relative', 'important');
        host.style.height = before;
      }
      last = missing();
      grow();
    }
  }
  // The link the mouse button went down on, whose tooltip was on screen. A click falls on what holds both that place and the
  // one where the button came up, and a style on the pressed link can make that another link.
  const pressed = useRef<string | null>(null);
  /** Where a link of the message leads: what its tooltip says, a click opens and «Copia link» copies. */
  const destination = (address: string) => (reading.current.strip_link_tracking ? cleanLink(address) : address);
  function follow(address: string) {
    void openExternal({ preventDefault() {}, currentTarget: { href: address } }, (message) => notifyRef.current(message, true));
  }
  function openLink(event: MouseEvent) {
    const target = event.target as Element | null;
    const href = target ? linkHref(target) : null;
    if (!target || href === null) return;
    // The frame never navigates, whatever kind of link was clicked (`a`, an image map's `area`, an
    // SVG link). A link to a part of the message scrolls to it: left to the frame it would resolve
    // against the app's own address, and the frame would end in the browser's error page. An absolute
    // web address opens in the system browser, a mail address in Qamille's composer (rule 32);
    // anything else does nothing, a relative address included: it would only resolve against the app's own.
    event.preventDefault();
    // `detail`: with the keyboard nothing is pressed.
    if (event.detail > 0 && href !== pressed.current) return;
    const fragment = fragmentOf(href);
    if (fragment !== null) {
      scrollToFragment(target.ownerDocument, fragment);
      return;
    }
    const address = externalAddress(href);
    if (address === null) return;
    if (isMailto(address)) {
      const fields = parseMailto(address);
      if (fields) requestCompose(fields);
      else notifyRef.current(tr('Questo link di posta non si può aprire.', 'This mail link cannot be opened.'), true);
      return;
    }
    follow(destination(address));
  }
  /** The tooltip of a link says where it leads, whatever its sender wrote there. */
  function sayDestination(event: Event) {
    let target = event.target as Element;
    const address = externalAddress(linkHref(target) ?? '');
    if (address === null) return;
    // A formula has no tooltip: the browser shows the one of what it stands in.
    while (target.namespaceURI === MATHML && target.parentElement) target = target.parentElement;
    if (target.namespaceURI !== SVG) {
      target.setAttribute('title', destination(address));
      return;
    }
    // In a drawing the tooltip is an element, and none of its sender's is left (message-html.ts).
    const own = target.querySelector(':scope > title') ?? target.ownerDocument.createElementNS(SVG, 'title');
    own.textContent = destination(address);
    target.prepend(own);
  }
  async function copy(text: string, copied: string) {
    try {
      await navigator.clipboard.writeText(text);
      notifyRef.current(copied);
    } catch {
      notifyRef.current(tr('Non sono riuscito a copiare.', 'Couldn’t copy.'), true);
    }
  }
  /** The menu of a web link (docs/aspetto-nativo.md, rule 34). Anything else keeps the menu of WebView2. */
  async function openLinkMenu(event: MouseEvent) {
    const target = event.target as Element | null;
    const host = frame.current;
    const href = event.button === 2 ? pressed.current : target && linkHref(target);
    const address = externalAddress(href ?? '');
    if (!target || !host || address === null || isMailto(address)) return;
    event.preventDefault();
    const selection = target.ownerDocument.getSelection()?.toString() ?? '';
    const box = host.getBoundingClientRect();
    const at = { x: box.left + event.clientX, y: box.top + event.clientY };
    const choice = await showRowMenu(linkMenuEntries(tr, selection !== ''), at);
    if (choice === 'open') follow(destination(address));
    else if (choice === 'open-original') follow(address);
    else if (choice === 'copy') await copy(destination(address), tr('Link copiato', 'Link copied'));
    else if (choice === 'copy-original') await copy(address, tr('Link originale copiato', 'Original link copied'));
    else if (choice === 'copy-text') await copy(selection, tr('Testo copiato', 'Text copied'));
  }
  // A key pressed in the message body stays in the frame and never reaches the app's shortcuts
  // (App.tsx keyboard(): zoom, Ctrl+K, Ctrl+Z, N, R, E). A copy goes to the frame element, so it
  // bubbles through the page like any key and the app's own checks on the target still apply.
  function forwardKey(event: KeyboardEvent) {
    const host = frame.current;
    const command = event.ctrlKey || event.metaKey;
    if (!host || READING_KEYS.has(event.key) || (command && ['a', 'c', 'insert'].includes(event.key.toLowerCase()))) return;
    const copy = new KeyboardEvent('keydown', {
      key: event.key,
      code: event.code,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      metaKey: event.metaKey,
      repeat: event.repeat,
      bubbles: true,
      cancelable: true,
    });
    host.dispatchEvent(copy);
    if (copy.defaultPrevented) event.preventDefault();
  }
  /** Puts the pictures the message carries in their places, after its text. One that does not arrive leaves its place empty, as a
   *  remote one would, and is asked again when the message is opened again. */
  async function showPictures(doc: Document) {
    const known = pictures.current;
    let places = Array.from(doc.images).flatMap((image) => {
      const cid = contentId(image.getAttribute('src'));
      return cid === null ? [] : [{ image, cid }];
    });
    let room = PICTURE_CHARACTERS;
    for (let answers = 0; ; answers++) {
      places = places.filter(({ image, cid }) => {
        const src = known.get(cid);
        if (src && src.length <= room) {
          image.src = src;
          room -= src.length;
        }
        return src === undefined;
      });
      if (!places.length || answers === PICTURE_ANSWERS) return;
      const cids = [...new Set(places.map(({ cid }) => cid))];
      const found = await call<InlinePicture[]>('message_pictures', { ...source, cids }).catch(() => null);
      if (!found) return;
      for (const { cid, src } of found) known.set(cid, src);
      // An empty answer: the message has none of these.
      if (!found.length) for (const cid of cids) known.set(cid, null);
      // Another document is in the frame by now, or none.
      if (frame.current?.contentDocument !== doc) return;
    }
  }
  function wire() {
    const doc = frame.current?.contentDocument;
    if (!doc?.body || wired.current === doc) return;
    wired.current = doc;
    growths.current.clear();
    cards.current = /fixed|absolute/i.test(html) ? messageCards(doc.body) : null;
    doc.addEventListener('mousedown', (event) => {
      pressed.current = linkHref(event.target as Element);
    });
    doc.addEventListener('click', openLink);
    doc.addEventListener('mouseover', sayDestination);
    // With the keyboard: a screen reader says it.
    doc.addEventListener('focusin', sayDestination);
    doc.addEventListener('contextmenu', (event) => void openLinkMenu(event));
    doc.addEventListener('keydown', forwardKey);
    // Images and fonts change the height after the first layout.
    doc.addEventListener('load', () => measure(true), true);
    const view = frame.current?.contentWindow as (Window & typeof globalThis) | null;
    // The page's guards never see the frame's events: mouse Back would show the previous message
    // (each srcdoc is a history entry), a dropped file would load in the frame.
    if (view) installBrowserGuards(view);
    if (view && desktop) forwardFrameActivity(view, window);
    if (view?.ResizeObserver) new view.ResizeObserver(() => measure(false)).observe(doc.documentElement);
    measure(false);
    void showPictures(doc);
  }
  // The frame's `load` waits for every remote image: until a slow one answers, the message would be cut at
  // its first height and a link would navigate the frame. It is wired as soon as its document is parsed.
  useLayoutEffect(() => {
    if (!page) return;
    const before = frame.current?.contentDocument;
    function ready() {
      const doc = frame.current?.contentDocument;
      if (doc && doc !== before && doc.readyState !== 'loading') wire();
      else waiting.current = requestAnimationFrame(ready);
    }
    waiting.current = requestAnimationFrame(ready);
    return () => cancelAnimationFrame(waiting.current);
  }, [page]);
  function loaded() {
    cancelAnimationFrame(waiting.current);
    wire();
    measure(true);
  }

  if (!page)
    return (
      <>
        <Note announce={false} title={tr('Solo il testo', 'Text only')}>
          {tr('Con la sua impaginazione questo messaggio bloccherebbe la finestra.', 'With its layout this message would stop the window.')}
        </Note>
        {text}
      </>
    );
  return (
    <>
      {page.blocked && (
        <Note
          announce={false}
          title={tr('Immagini remote bloccate', 'Remote images blocked')}
          actions={
            <Button
              variant="text"
              onClick={() => {
                setAsked(html);
                // The button goes away with its note: the reading goes on from the message.
                frame.current?.focus();
              }}
            >
              {tr('Carica immagini', 'Load images')}
            </Button>
          }
        >
          {tr('Se le carichi, il mittente può sapere che hai aperto il messaggio.', 'If you load them, the sender can tell that you opened the message.')}
        </Note>
      )}
      <div className="message-body html-body">
        <iframe
          ref={frame}
          title={tr('Contenuto del messaggio', 'Message content')}
          sandbox="allow-same-origin"
          srcDoc={page.srcDoc}
          style={{ height: 160 }}
          onLoad={loaded}
        ></iframe>
      </div>
    </>
  );
}
