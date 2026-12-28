// The frame of a message is as tall as the message, so what is as tall as its window would chase it. Pure.

/** The pixels of `1vh` in a message: its window is 600 pixels tall. */
const WINDOW_PIXELS = 6;
// Where `100vh` is not a length: a comment, an address, a quoted text. One left open goes on to its end.
const ASIDE = /\/\*[\s\S]*?(?:\*\/|$)|url\([^)]*\)?|"[^"\\\n]*(?:\\[\s\S][^"\\\n]*)*"?|'[^'\\\n]*(?:\\[\s\S][^'\\\n]*)*'?/;
// A length measured on the height of the window. After a letter or a hyphen it is part of a name (`.h-100vh`).
const LENGTH = /(?<![\w-])([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)[sld]?v(h|b|min|max)\b/;
const LENGTHS = new RegExp(`${ASIDE.source}|${LENGTH.source}`, 'gi');

/** `css` with the lengths on the height of the window in pixels, as in a window of 600. */
export function onFixedWindow(css: string): string {
  return css.replace(LENGTHS, (text: string, value?: string, unit?: string) => {
    if (value === undefined || unit === undefined) return text;
    const side = unit.toLowerCase();
    if (side === 'min' || side === 'max') return `calc(${value} * ${side}(${WINDOW_PIXELS}px, 1vw))`;
    return `${Number(value) * WINDOW_PIXELS}px`;
  });
}
