// The words of the recipients' field, in the two languages of the interface. Everything else Sigrid's components say by
// themselves comes from Sigrid in both languages (`WORDS_BY_LANGUAGE`, given in SigridRoot): Qamille translates nothing of
// the toolkit (Sigrid's owner, 2026-12-06).
// The `import type` leaves no trace at run time, so this module loads under plain Node and never pulls Sigrid's bundle in
// by itself.
import type { WordsOverride } from '@acaprino/sigrid';

/**
 * The words of the chips of the recipients' field (`labels`): a chip there is a person or an address, not a label, so the
 * sentences say «recipient». A `WordsProvider` around the field gives them to Sigrid's ChipsInput, which merges them over the
 * app's words.
 */
export function recipientWords(italian: boolean): WordsOverride {
  return italian ? RECIPIENTS_ITALIAN : RECIPIENTS_ENGLISH;
}

const RECIPIENTS_ENGLISH: WordsOverride = {
  labels: {
    remove: (name) => `Remove ${name}`,
    added: (name) => `${name} added`,
    pasted: (count) => `Pasted ${count} recipients`,
    removed: (name) => `${name} removed`,
    selected: (name) => `${name} selected. Press Backspace or Delete to remove it.`,
    noneSelected: 'No recipient selected',
    count: (count) => (count === 1 ? '1 recipient' : `${count} recipients`),
    removeAll: 'Remove all recipients',
    suggestions: 'Suggestions',
    invalid: 'not a valid address',
  },
};

const RECIPIENTS_ITALIAN: WordsOverride = {
  labels: {
    remove: (name) => `Rimuovi ${name}`,
    added: (name) => `${name} aggiunto`,
    pasted: (count) => `Incollati ${count} destinatari`,
    removed: (name) => `${name} rimosso`,
    selected: (name) => `${name} selezionato. Backspace o Canc per rimuoverlo.`,
    noneSelected: 'Nessun destinatario selezionato',
    count: (count) => (count === 1 ? '1 destinatario' : `${count} destinatari`),
    removeAll: 'Rimuovi tutti i destinatari',
    suggestions: 'Suggerimenti',
    invalid: 'indirizzo non valido',
  },
};
