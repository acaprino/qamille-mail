// The little of MIME a mail server knows: where the headers and the parts of a message are, its
// BODYSTRUCTURE and its text for a search.
const CRLF = '\r\n';

/** `raw` (Buffer) as headers, body and, for a multipart or an attached message, its parts. */
export function parseMime(raw) {
  const split = raw.indexOf('\r\n\r\n');
  const headerBytes = split < 0 ? raw : raw.subarray(0, split + 4);
  const body = split < 0 ? Buffer.alloc(0) : raw.subarray(split + 4);
  const headers = [];
  for (const line of headerBytes.toString('latin1').replace(/\r\n[ \t]+/g, ' ').split(CRLF)) {
    const colon = line.indexOf(':');
    if (colon > 0) headers.push([line.slice(0, colon).toLowerCase(), Buffer.from(line.slice(colon + 1).trim(), 'latin1').toString('utf8')]);
  }
  const get = (name) => headers.find(([key]) => key === name.toLowerCase())?.[1] ?? '';
  const type = value(get('content-type') || 'text/plain; charset=us-ascii');
  const part = { raw, headerBytes, body, get, type: type.value.toLowerCase(), params: type.params, disposition: value(get('content-disposition')), parts: [] };
  if (part.type.startsWith('multipart/')) part.parts = split_parts(body, type.params.boundary).map(parseMime);
  else if (part.type === 'message/rfc822') part.message = parseMime(body);
  return part;
}

function value(header) {
  const [first, ...rest] = header.match(/(?:"(?:\\.|[^"])*"|[^;"])+/g) ?? [''];
  const params = {};
  for (const item of rest) {
    const at = item.indexOf('=');
    if (at > 0) params[item.slice(0, at).trim().toLowerCase()] = item.slice(at + 1).trim().replace(/^"(.*)"$/s, '$1').replace(/\\(.)/g, '$1');
  }
  return { value: first.trim(), params };
}

function split_parts(body, boundary) {
  const marker = Buffer.from(`--${boundary}`);
  const parts = [];
  let from = -1;
  for (let at = body.indexOf(marker); at >= 0; at = body.indexOf(marker, at + marker.length)) {
    if (at !== 0 && body.toString('latin1', at - 2, at) !== CRLF) continue;
    if (from >= 0) parts.push(body.subarray(from, Math.max(from, at - 2)));
    if (body.toString('latin1', at + marker.length, at + marker.length + 2) === '--') break;
    from = body.indexOf(CRLF, at) + 2;
  }
  return parts;
}

/** The part `1.2` of a message (RFC 3501: the only part of a message that has none is 1). */
export function partAt(message, path) {
  let part = message;
  for (const number of path) {
    const parts = part.message?.parts.length ? part.message.parts : part.parts;
    if (parts.length) part = parts[number - 1];
    else if (number !== 1) return undefined;
    if (!part) return undefined;
  }
  return part;
}

export function decoded(part) {
  const encoding = part.get('content-transfer-encoding').toLowerCase();
  if (encoding === 'base64') return Buffer.from(part.body.toString('latin1'), 'base64');
  if (encoding === 'quoted-printable') {
    return Buffer.from(part.body.toString('latin1').replace(/=\r\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))), 'latin1');
  }
  return part.body;
}

/** Every leaf of the message, attached messages counted as one. */
export const leaves = (part) => (part.parts.length ? part.parts.flatMap(leaves) : [part]);
export const attachments = (part) => leaves(part).filter((leaf) => leaf.disposition.value.toLowerCase() === 'attachment' || leaf.params.name);
export const text = (part) => leaves(part).filter((leaf) => leaf.type.startsWith('text/')).map((leaf) => decoded(leaf).toString('utf8')).join('\n');

/** An encoded header (`=?utf-8?B?…?=`) as text. */
export const words = (header) => header
  .replace(/(\?=)\s+(=\?)/g, '$1$2')
  .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, _charset, encoding, data) => (encoding.toUpperCase() === 'B'
    ? Buffer.from(data, 'base64')
    : Buffer.from(data.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (_all, hex) => String.fromCharCode(parseInt(hex, 16))), 'latin1')).toString('utf8'));

const quote = (item) => (item ? `"${item.replace(/[\\"]/g, '\\$&')}"` : 'NIL');
const list = (params) => {
  const items = Object.entries(params).flatMap(([key, item]) => [quote(key.toUpperCase()), quote(item)]);
  return items.length ? `(${items.join(' ')})` : 'NIL';
};
/** The name of an attached file, also when a long or accented one is split over `filename*0`, `filename*1`… */
export const fileName = ({ disposition: { params } }) => (params.filename !== undefined ? words(params.filename)
  : Object.keys(params).filter((key) => key.startsWith('filename*')).map((key) => (key.endsWith('*') ? decodeURIComponent(params[key].replace(/^utf-8''/i, '')) : params[key])).join(''));
export const addresses = (header) => [...header.matchAll(/(?:"((?:\\.|[^"])*)"|([^<,"]*))\s*<([^>]+)>|([^\s,<>]+@[^\s,<>]+)/g)]
  .map((m) => ({ name: words((m[1] ?? m[2] ?? '').trim()), email: (m[3] ?? m[4]).trim() }));

function envelope(message) {
  const people = (name) => {
    const found = addresses(message.get(name));
    return found.length ? `(${found.map(({ name: shown, email }) => `(${quote(shown)} NIL ${quote(email.split('@')[0])} ${quote(email.split('@')[1])})`).join('')})` : 'NIL';
  };
  const from = people('from');
  return `(${quote(message.get('date'))} ${quote(message.get('subject'))} ${from} ${from} ${from} ${people('to')} ${people('cc')} NIL ${quote(message.get('in-reply-to'))} ${quote(message.get('message-id'))})`;
}

export function bodyStructure(part) {
  const disposition = part.disposition.value ? `(${quote(part.disposition.value.toUpperCase())} ${list(part.disposition.params)})` : 'NIL';
  const [type, subtype = ''] = part.type.toUpperCase().split('/');
  if (part.parts.length) return `(${part.parts.map(bodyStructure).join('')} ${quote(subtype)} ${list(part.params)} ${disposition} NIL)`;
  const lines = part.body.toString('latin1').split('\n').length - 1;
  const basic = `${quote(type)} ${quote(subtype)} ${list(part.params)} ${quote(part.get('content-id'))} NIL ${quote((part.get('content-transfer-encoding') || '7BIT').toUpperCase())} ${part.body.length}`;
  if (part.message) return `(${basic} ${envelope(part.message)} ${bodyStructure(part.message)} ${lines} NIL ${disposition} NIL)`;
  return `(${basic}${type === 'TEXT' ? ` ${lines}` : ''} NIL ${disposition} NIL)`;
}
