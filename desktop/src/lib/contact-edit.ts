import type { ContactFields } from './types';

/** Only controls shown in ContactFieldsEditor can produce a change. */
export function contactPatch(before: ContactFields, after: ContactFields): Partial<ContactFields> {
  const keys = ['name', 'org', 'title', 'birthday', 'emails', 'phones', 'addresses', 'notes'] as const;
  return Object.fromEntries(keys
    .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
    .map((key) => [key, after[key]]));
}

/** The text of a `.vcf` file. One received by mail has the alphabet it was sent in: UTF-8, or the one of Windows. */
export function vcfText(bytes: BufferSource): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
    if (text.startsWith('\uFEFF')) return text; // The mark of UTF-8, which the reader of the cards leaves out.
    // As `decode_text` in app/src/domain/text.rs: a few broken bytes among UTF-8 accents do not make it a Windows file.
    const count = (sign: RegExp) => text.match(sign)?.length ?? 0;
    return count(/\uFFFD/g) > count(/[\u0080-\uFFFC]/g) ? new TextDecoder('windows-1252').decode(bytes) : text;
  }
}
