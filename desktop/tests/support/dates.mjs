// Sigrid's date field is a button that shows the date and opens a calendar: a date is chosen there, not typed. `pickDate` opens the
// field, walks the calendar to the month of `iso` (`YYYY-MM-DD`) and clicks that day; the card closes and the field shows the date.
// `dateText` is what the button reads, as written in the field's locale («December 24, 2026»).
const PART = (name) => `[data-scope="date-picker"][data-part="${name}"]`;

export async function pickDate(page, field, iso) {
  await field.click();
  // The card of this field: the open one. The card of a field just chosen may still be in the page, closing, on the same
  // month, and a click there would choose nothing.
  const card = page.locator(`${PART('content')}[data-state="open"]`).last();
  await card.waitFor();
  const cell = card.locator(`${PART('table-cell-trigger')}[data-value="${iso}"]`).first();
  const next = card.locator(PART('next-trigger')).first();
  const previous = card.locator(PART('prev-trigger')).first();
  for (let step = 0; step < 36 && !(await cell.count()); step += 1) await next.click();
  for (let step = 0; step < 72 && !(await cell.count()); step += 1) await previous.click();
  await cell.click();
}

export const dateText = async (field) => ((await field.textContent()) ?? '').replace(/\s+/g, ' ').trim();
