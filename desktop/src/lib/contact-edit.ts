import type { ContactFields } from './types';

/** Only controls shown in ContactFieldsEditor can produce a change. */
export function contactPatch(before: ContactFields, after: ContactFields): Partial<ContactFields> {
  const keys = ['name', 'org', 'title', 'birthday', 'emails', 'phones', 'addresses', 'notes'] as const;
  return Object.fromEntries(keys
    .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
    .map((key) => [key, after[key]]));
}
