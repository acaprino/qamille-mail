// Temporary: which step of a11y-native marks the unread answer as read.
import fs from 'node:fs/promises';
import path from 'node:path';
import { IDS, SUBJECT, withConversation } from './support/conversation-fixture.mjs';
import { openAllGroups } from './support/groups.mjs';
import { delay, launchNative, root } from './support/native-app.mjs';
const fixture = withConversation(JSON.parse(await fs.readFile(path.join(root, 'desktop/src/lib/sample.json'), 'utf8')));
for (const email of fixture.emails) email.reminder_at = null;
const app = await launchNative('unread-probe', { store: fixture });
const { page } = app;
const say = async (step) => {
  await delay(3000);
  const all = await app.invoke('list_mail', { query: { search: 'in:anywhere', offset: 0, limit: 100, threads: false } });
  const read = Object.fromEntries(all.items.filter((m) => Object.values(IDS).includes(m.id)).map((m) => [m.id, m.read]));
  console.log(step, JSON.stringify(read), 'open:', await page.locator('.message-body').first().innerText().catch(() => '-'));
};
await page.locator('.mail-row').first().waitFor();
await say('start');
await page.getByRole('button', { name: 'Threads', exact: true }).click();
await say('threads');
await openAllGroups(page);
await page.locator('.mail-row', { hasText: SUBJECT }).locator('.thread-toggle').click();
await say('unfolded');
await page.locator(`[data-reply-id="${IDS.a}"] [data-reply-open]`).click();
await say('answer A opened');
await app.stop();
process.exit(0);
