// The inbox is one list and the groups of «Da fare» start open, so nothing is closed at the start.
// A test that needs every row on screen still calls this: it opens whatever a step before it closed. The loop re-reads the headings each time: opening one moves the others.
export async function openAllGroups(page) {
  await page.locator('.mail-row').first().waitFor();
  const closed = page.locator('[data-slot=item-group-heading] button[aria-expanded="false"]');
  while (await closed.count()) await closed.first().click();
}
