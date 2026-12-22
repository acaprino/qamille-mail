// The name of a mailbox over the rows that belong to it (the address books and the calendars in the sidebar).

type Named = { name?: string; email: string };

/** The name the person gave to the mailbox; its address when it has none, or shares it with another. */
export function accountLabel(account: Named, accounts: Named[]): string {
  const name = account.name?.trim();
  const shared = accounts.filter((other) => other.name?.trim().toLowerCase() === name?.toLowerCase()).length > 1;
  return name && !shared ? name : account.email;
}

export type BookGroup<Book> = { address: string; heading: string; books: { book: Book; label: string }[] };

/**
 * The address books under the mailbox they belong to. A book is called «Google · altri · a@b.it»: its last part is the
 * mailbox, which the heading says once, and the rest is its name in the group. One without a mailbox is in `own`.
 */
export function bookGroups<Book extends { label: string }>(books: Book[], accounts: Named[]): { own: Book[]; groups: BookGroup<Book>[] } {
  const own: Book[] = [];
  const groups: BookGroup<Book>[] = [];
  for (const book of books) {
    const cut = book.label.lastIndexOf(' · ');
    if (cut < 0) {
      own.push(book);
      continue;
    }
    const address = book.label.slice(cut + 3);
    let group = groups.find((one) => one.address === address);
    if (!group) {
      const account = accounts.find((one) => one.email === address);
      group = { address, heading: account ? accountLabel(account, accounts) : address, books: [] };
      groups.push(group);
    }
    group.books.push({ book, label: book.label.slice(0, cut) });
  }
  return { own, groups };
}
