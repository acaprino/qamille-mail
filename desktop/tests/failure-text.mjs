// A failure of the backend is never in English alone in the Italian interface (`failureText`).
import assert from 'node:assert/strict';
import test from 'node:test';
import { failureItalian } from '../src/lib/failure-text.ts';

test('a sentence somebody translated stays that translation, whatever its code', () => {
  for (const [message, code, italian] of [
    ['Draft not found', 'not_found', 'Bozza non trovata.'],
    ['The transfer passphrase is not correct.', 'vault_wrong_passphrase', 'La frase di trasferimento non è corretta.'],
    ['Unknown folder posta', 'validation', 'Cartella sconosciuta posta'],
    ['studio@example.com: Reconnect this mail account in Settings', undefined, 'studio@example.com: Riconnetti questo account di posta nelle Impostazioni.'],
    // Rust wrote it in Italian.
    ['Trascrizione non configurata.', 'validation', 'Trascrizione non configurata.'],
    ['Il file non c’è più: è stato spostato o eliminato.', 'not_found', 'Il file non c’è più: è stato spostato o eliminato.'],
    ['Qamille può mostrare il file nella sua cartella. La protezione del download non è verificata.', 'permission_denied', 'Qamille può mostrare il file nella sua cartella. La protezione del download non è verificata.'],
  ]) assert.equal(failureItalian(message, code), italian);
});

test('one nobody translated says what its code means, or that something failed and why', () => {
  assert.equal(failureItalian('The frobnicator is stale', 'revision_conflict'), 'Questo elemento è cambiato nel frattempo. Riaprilo e riprova.');
  assert.equal(failureItalian('The frobnicator is stale.', 'storage'), 'Operazione non riuscita (The frobnicator is stale).');
  assert.equal(failureItalian('Accesso negato. (os error 5)'), 'Operazione non riuscita (Accesso negato. (os error 5)).');
  assert.equal(failureItalian('first line\nsecond line', 'external'), 'Operazione non riuscita (first line\nsecond line).');
  assert.equal(failureItalian('', 'storage'), '');
});

test('each mailbox of a sync keeps its address and has a sentence of its own', () => {
  assert.equal(
    failureItalian('uno@example.com: Account not found\ndue@example.com: connection reset by peer'),
    'uno@example.com: Account non trovato.\ndue@example.com: Operazione non riuscita (connection reset by peer).',
  );
});
