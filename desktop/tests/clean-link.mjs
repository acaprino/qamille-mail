// The advertising parameters a web link of a message loses when it is opened or copied (src/lib/clean-link.ts, playbook
// PU19–PU21): what is taken out, what stays byte for byte, and the addresses left whole. All synthetic: nothing is visited.
import assert from 'node:assert/strict';
import test from 'node:test';
import { externalAddress } from '../src/lib/browser-guards.ts';
import { cleanLink } from '../src/lib/clean-link.ts';

/** Cleans `address`, and once more: the second time changes nothing. */
function cleaned(address) {
  const once = cleanLink(address);
  assert.equal(cleanLink(once), once, `cleaning ${address} twice is cleaning it once`);
  return once;
}
const untouched = (addresses) => {
  for (const address of addresses) assert.equal(cleaned(address), address);
};

test('PU19 the advertising parameters go, the rest of the address keeps its bytes and its order', () => {
  assert.equal(
    cleaned('https://negozio.example/a%2Fb?id=1&utm_source=x&id=2&gclid=y#r'),
    'https://negozio.example/a%2Fb?id=1&id=2#r',
  );
  for (const name of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id', 'gclid', 'fbclid', 'msclkid']) {
    assert.equal(cleaned(`https://negozio.example/p?${name}=1&id=2`), 'https://negozio.example/p?id=2', name);
    assert.equal(cleaned(`https://negozio.example/p?id=2&${name.toUpperCase()}=1`), 'https://negozio.example/p?id=2', name);
  }
  assert.equal(
    cleaned('https://negozio.example:8443/P%C3%A0/?q=a+b%20c&utm_source=x&vuoto=&solo&Q=%2f#utm_source=x'),
    'https://negozio.example:8443/P%C3%A0/?q=a+b%20c&vuoto=&solo&Q=%2f#utm_source=x',
  );
});

test('PU19 a query of advertising only leaves no question mark', () => {
  assert.equal(cleaned('https://negozio.example/?utm_source=x&utm_medium=mail'), 'https://negozio.example/');
  assert.equal(cleaned('https://negozio.example/p?utm_source=x&#dopo'), 'https://negozio.example/p#dopo');
  assert.equal(cleaned('http://negozio.example/p?utm_source'), 'http://negozio.example/p');
});

test('a click identifier as long as the real ones goes, whatever its letters spell', () => {
  assert.equal(
    cleaned('https://negozio.example/p?id=1&gclid=Cj0KCQiA_key-token.pay0123456789abcdefABCDEF'),
    'https://negozio.example/p?id=1',
  );
});

test('PU20 a generic parameter stays, and so does a name that only looks like advertising', () => {
  untouched([
    'https://negozio.example/p?ref=mail&source=newsletter&id=7',
    'https://negozio.example/p?utm_sourceful=1&my_utm_source=2&utm%5Fsource=3',
    'https://negozio.example/p',
    'https://negozio.example/p?',
  ]);
  assert.equal(
    cleaned('https://negozio.example/p?ref=mail&utm_source=x&source=newsletter'),
    'https://negozio.example/p?ref=mail&source=newsletter',
  );
});

test('PU19 a page is not private for the name it has', () => {
  for (const page of [
    'https://notizie.example/weekly-digest', 'https://www.apple.com/it/mac/', 'https://www.pinterest.it/pin/1234567/',
    'https://assistenza.example/how-to-pin-a-tab', 'https://notizie.example/h/abc', 'https://eventi.example/ticket/123',
  ]) assert.equal(cleaned(`${page}?utm_medium=email`), page);
});

test('PU20 a signed, private or personal address stays whole', () => {
  untouched([
    'https://negozio.example/file?sig=abc&utm_medium=mail',
    'https://negozio.example/file?X-Amz-Signature=ab&X-Amz-Expires=60&utm_medium=mail',
    'https://negozio.example/?accessToken=ab&utm_source=x',
    'https://negozio.example/login?utm_source=x',
    'https://login.negozio.example/?utm_source=x',
    'https://negozio.example/accedi/?utm_source=x',
    'https://negozio.example/reset-password?utm_source=x',
    'https://negozio.example/reimposta?utm_source=x',
    'https://negozio.example/conferma?id=1&utm_source=x',
    'https://negozio.example/unsubscribe?u=1&utm_source=x',
    'https://negozio.example/newsletter/disiscrizione?utm_source=x',
    'https://negozio.example/opt-out?utm_source=x',
    'https://negozio.example/cassa/pagamento?utm_source=x',
    'https://pay.negozio.example/1?utm_source=x',
    'https://negozio.example/checkout?utm_source=x',
    'https://negozio.example/download/listino.pdf?utm_source=x',
    'https://negozio.example/p?utm_source=x#access_token=ab',
    // The names a signature is given: without the parameters it was made on, the page refuses the address.
    ...['h', 'mac', 'digest', 'checksum', 'ticket', 'pin', 'urlMac', 'request_ticket', 'content-digest'].map((name) => `https://negozio.example/p?id=1&${name}=ab12&utm_source=x`),
    // An opaque value that nothing names: it may be a signature of the whole address.
    'https://negozio.example/p?u=Zk3v9QpL0aXw7TtR2bNc&utm_source=x',
    'https://negozio.example/r/550e8400-e29b-41d4-a716-446655440000?utm_source=x',
    'https://utente:segreto@negozio.example/?utm_source=x',
  ]);
});

test('PU20 an ordinary address is not taken for a private one', () => {
  for (const address of [
    'https://negozio.example/blog/index.html',
    'https://negozio.example/notizie/2026/12/le-dieci-idee-regalo-piu-richieste-del-2026',
    'https://negozio.example/monkeys/authors/signs/repayable-hotpot',
    'https://negozio.example/collezione?taglia=42&colore=blu',
  ])
    assert.equal(cleaned(`${address}${address.includes('?') ? '&' : '?'}utm_source=x`), address);
});

test('PU20 another address inside this one, or a rewritten one, stays whole', () => {
  untouched([
    'https://clic.example/?url=https%3A%2F%2Fnegozio.example%2F&utm_source=x',
    'https://clic.example/?url=https://negozio.example/?utm_source=x',
    'https://clic.example/vai/https://negozio.example/?utm_source=x',
    'https://clic.example/?u=%2F%2Fnegozio.example&utm_source=x',
    'https://clic.example/?u=www.negozio.example&utm_source=x',
    'https://clic.example/?id=1&utm_content=https%3A%2F%2Fnegozio.example',
    'https://eur01.safelinks.protection.outlook.com/?data=05&utm_source=x',
    'https://urldefense.com/v3/?utm_source=x',
    'https://protect-eu.mimecast.com/s/ab?utm_source=x',
  ]);
});

test('PU20 an ambiguous encoding stays whole', () => {
  untouched([
    'https://negozio.example/p?a=1;utm_source=x',
    'https://negozio.example/p?a=1&amp;utm_source=x',
    'https://negozio.example/p?a=%zz&utm_source=x',
    'https://negozio.example/p?a=%E0&utm_source=x',
    'https://negozio.example/p?a=%2526&utm_source=x',
  ]);
});

test('PU21 what is not a web address passes as it is', () => {
  untouched(['mailto:a@b.example?subject=utm_source&utm_source=x', '#utm_source=x', 'file:///c:/a?utm_source=x', 'non un indirizzo?utm_source=x', '']);
});

test('the address cleaned is the one the app opens', () => {
  assert.equal(cleaned(externalAddress(' HTTPS://Negozio.Example?UTM_Source=x&è=1 ')), 'https://negozio.example/?%C3%A8=1');
});

test('a long address does not stop the window', () => {
  const [spaces, letters] = [' '.repeat(100_000), 'z'.repeat(100_000)];
  for (const [address, clean] of [
    [`${spaces}https://negozio.example/p${spaces}`, 'https://negozio.example/p'],
    [`x${spaces}x`, null],
    [`https://negozio.example/${letters}?utm_source=x`, `https://negozio.example/${letters}`],
    // One digit makes it opaque, wherever it is.
    [`https://negozio.example/${letters}1?utm_source=x`, `https://negozio.example/${letters}1?utm_source=x`],
    [`https://negozio.example/1${letters}?utm_source=x`, `https://negozio.example/1${letters}?utm_source=x`],
  ]) {
    const started = performance.now();
    const external = externalAddress(address);
    assert.ok((external && cleanLink(external)) === clean, address.trim().slice(0, 40));
    assert.ok(performance.now() - started < 1000, address.trim().slice(0, 40));
  }
});
