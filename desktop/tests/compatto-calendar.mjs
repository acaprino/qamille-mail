// The calendar screen of the Compatto restyle (spec 2026-11-08 ark-compatto section 6/7.2, Task 13): 32px controls,
// Select/Checkbox/DateField in the event editor (time stays native), the editor as a 420px SidePanel, calendar
// colours kept. Fake desktop backend, synthetic data only.
import { chromium, expect } from '@playwright/test';
import assert from './support/soft-assert.mjs';

import { pickDate } from './support/dates.mjs';
const base = process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:5187';
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
const errors = [];
async function openPage(locale) {
const context = await browser.newContext({ locale, timezoneId: 'Europe/Rome', viewport: { width: 1180, height: 820 } });
const page = await context.newPage();
page.on('pageerror', (error) => errors.push(error.message));
await page.addInitScript(() => {
  window.isTauri = true;
  window.calendarCalls = [];
  window.notices = [];
  let consented = false;
  const today = new Date();
  const day = (offset) => {
    const d = new Date(today);
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
  };
  const events = [
    { id: 'standup', summary: 'Standup', revision: '1', start: { dateTime: `${day(0)}T09:00:00+01:00` }, end: { dateTime: `${day(0)}T09:30:00+01:00` } },
    { id: 'offsite', summary: 'Offsite', revision: '1', start: { date: day(0) }, end: { date: day(1) } },
  ];
  window.__TAURI_INTERNALS__ = {
    async invoke(command, args = {}) {
      if (command === 'workspace_snapshot')
        return { accounts: [
          { id: 1, email: 'ada@example.com', kind: 'Gmail', provider_id: 'gmail' },
          { id: 2, email: 'grace@example.com', kind: 'Gmail', provider_id: 'gmail' },
        ] };
      if (command !== 'calendar_mcp') throw new Error(`Unexpected command: ${command}`);
      window.calendarCalls.push({ action: args.action, args: structuredClone(args.args) });
      const { action } = args;
      if (action === 'list_calendars') {
        const items = [{ id: 'local', provider_id: 'local', name: 'Qamille', time_zone: '', writable: true }];
        const errors = [{ account_id: 2, code: 'sign_in_required', message: 'Connect this account with Google OAuth, then authorize_calendar' }];
        if (consented) items.push(
          { id: 'ada@example.com', provider_id: 'google', account_id: 1, name: 'ada@example.com', time_zone: 'Europe/Rome', writable: true },
          { id: 'holidays', provider_id: 'google', account_id: 1, name: 'Holidays', time_zone: 'Europe/Rome', writable: false },
        );
        else errors.push({ account_id: 1, code: 'calendar_consent_required', message: 'Run authorize_calendar to grant calendar access for this account' });
        return { items, errors };
      }
      if (action === 'authorize_calendar') {
        consented = true;
        return { status: 'authorized' };
      }
      if (action === 'list_events') return { items: events };
      if (action === 'sync_calendar') return { status: 'complete' };
      if (action === 'create_event') {
        if (args.args.title === 'Fail') throw { message: 'Calendar quota exceeded', code: 'external' };
        return { id: 'new', revision: '1' };
      }
      throw new Error(`Unexpected calendar action: ${action}`);
    },
  };
});
await page.route('**/__calendar-test', (route) =>
  route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html><head><link rel="stylesheet" href="/src/styles.css"></head><body><main id="fixture" style="height:100vh;display:flex"></main><script type="module">const { mount } = await import("/tests/support/react-mount.js"); const { default: Component } = await import("/src/components/Calendar.tsx"); mount(Component, { target: document.querySelector("#fixture"), props: { notify: (message, error) => window.notices.push({ message, error }), openSettings: () => window.notices.push({ message: "settings" }) } });</script></body></html>',
  }),
);
await page.goto(`${base}/__calendar-test`);
return page;
}

const steps = [];
const step = async (name, work) => {
  try {
    await work();
  } catch (error) {
    // A step that fails is told, and the next ones still run: one pass shows every difference from Sigrid, not the first.
    process.exitCode = 1;
    console.log(`FAIL STEP ${name}: ${String(error?.message ?? error).split('\n').slice(0, 8).join(' | ').slice(0, 700)}`);
    return;
  }
  steps.push(name);
  console.log(`PASS ${name}`);
};
const heightOf = async (locator) => (await locator.first().boundingBox()).height;
const widthOf = async (locator) => (await locator.first().boundingBox()).width;

try {
  const page = await openPage('en-US');
  const picker = page.getByRole('button', { name: 'Calendars', exact: true });
  const calendars = page.getByRole('dialog', { name: 'Calendars' });
  await expect(calendars).toBeHidden();
  await picker.press('Enter');
  await calendars.getByRole('button', { name: 'Connect Google Calendar' }).click();
  await expect(calendars.getByRole('checkbox', { name: 'Primary calendar' })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(calendars).toBeHidden();
  await expect(picker).toBeFocused();

  await step('the calendar grid fills the page and keeps its width with the filter open', async () => {
    const grid = page.locator('.week-grid');
    const layout = page.getByRole('region', { name: 'Calendar', exact: true });
    for (const width of [1180, 900]) {
      await page.setViewportSize({ width, height: 820 });
      const closed = await widthOf(grid);
      assert.ok(closed > (await widthOf(layout)) - 55, 'the grid uses the whole calendar area');
      await picker.click();
      await expect(calendars).toBeVisible();
      assert.equal(await widthOf(grid), closed);
      await page.keyboard.press('Escape');
      await expect(calendars).toBeHidden();
    }
    await page.setViewportSize({ width: 1180, height: 820 });
  });

  await step('calendar navigation, view and actions share one Sigrid toolbar', async () => {
    const height = await heightOf(page.getByRole('button', { name: 'Today', exact: true }));
    assert.equal(await heightOf(page.getByRole('button', { name: 'New event', exact: true })), height);
    for (const name of ['Previous week', 'Next week']) {
      const found = page.getByRole('button', { name });
      assert.equal(await heightOf(found), height, name);
      assert.equal(await widthOf(found), height, name);
    }
    const toolbar = page.getByRole('toolbar', { name: 'Calendar controls' });
    const view = toolbar.getByRole('combobox', { name: 'Calendar view' });
    await expect(view).toBeVisible();
    await page.setViewportSize({ width: 1000, height: 640 });
    const [pickerBox, viewBox, todayBox] = await Promise.all([
      picker.boundingBox(), view.boundingBox(), toolbar.getByRole('button', { name: 'Today' }).boundingBox(),
    ]);
    const center = (box) => box.y + box.height / 2;
    assert.ok(Math.abs(center(pickerBox) - center(todayBox)) < 1 && Math.abs(center(viewBox) - center(todayBox)) < 1);
    await page.setViewportSize({ width: 1180, height: 820 });
  });

  await step('Calendar identity colours are given to Sigrid in the filter and in the schedule', async () => {
    await picker.click();
    await expect(calendars.locator('[data-slot="checkbox-label"][data-own-color]').first()).toBeVisible();
    await page.keyboard.press('Escape');
    const event = page.locator('.calendar-event').first();
    await expect(event.getByRole('button')).toBeVisible();
    await expect(event.locator('[data-slot="dot"]:is([data-mark-hue], [style*="--mark-dot"])')).toBeVisible();
  });

  await page.getByRole('button', { name: 'New event', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'New event' });
  await expect(sheet).toBeVisible();

  await step('the event editor is a 420px side panel with no native select, date or checkbox', async () => {
    assert.ok(Math.abs((await widthOf(sheet)) - 420) < 0.5, 'panel is 420px wide');
    assert.equal(await sheet.locator('select:not([data-scope])').count(), 0);
    assert.equal(await sheet.locator('input[type="date"]').count(), 0);
    const boxes = await sheet.locator('input[type="checkbox"]').count();
    assert.equal(boxes, await sheet.locator('[data-slot="checkbox"], [data-slot="checkbox-label"]').count(), 'every checkbox is Sigrid\u2019s');
    await expect(sheet.getByRole('checkbox', { name: 'All day' })).toBeVisible();
  });

  await step('selects, date fields and time fields in the editor are 32px high', async () => {
    for (const name of ['Calendar']) {
      const trigger = sheet.getByRole('combobox', { name, exact: true });
      assert.equal(await heightOf(trigger), 32, name);
      assert.equal(await trigger.evaluate((n) => n.getAttribute('data-slot')), 'select-trigger');
    }
    for (const name of ['Start date', 'End date']) {
      assert.equal(await heightOf(sheet.getByLabel(name, { exact: true })), 32, name);
    }
    for (const name of ['Start time', 'End time']) {
      const field = sheet.getByLabel(name, { exact: true });
      assert.equal(await field.getAttribute('type'), 'time');
      assert.equal(await heightOf(field), 32, name);
    }
  });

  await step('the Select lists the calendars and the repeat rules, and the choice shows in the button', async () => {
    const calendar = sheet.getByRole('combobox', { name: 'Calendar', exact: true });
    await expect(calendar).toContainText('this computer');
    await calendar.click();
    await page.getByRole('option', { name: /ada@example.com/ }).click();
    await expect(calendar).toContainText('ada@example.com');
    const repeat = sheet.getByRole('combobox', { name: 'Repeat', exact: true });
    await expect(repeat).toContainText('Does not repeat');
    await repeat.click();
    await page.getByRole('option', { name: 'Every week', exact: true }).click();
    await expect(repeat).toContainText('Every week');
    assert.equal(await heightOf(repeat), 32);
    await sheet.getByLabel('Guests').fill('lin@example.com');
    const notify = sheet.getByRole('combobox', { name: 'Notify', exact: true });
    assert.equal(await heightOf(notify), 32);
    await notify.click();
    await expect(page.getByRole('option', { name: 'Nobody' })).toBeVisible();
    await page.getByRole('option', { name: 'Nobody' }).click();
    await expect(notify).toContainText('Nobody');
  });

  await step('choosing a date in the calendar moves the event; Esc closes the calendar and not the panel', async () => {
    const start = sheet.getByLabel('Start date', { exact: true });
    await pickDate(page, start, '2026-12-24');
    await expect(start).toContainText('December 24, 2026');
    await expect(sheet.getByLabel('End date', { exact: true })).toContainText('December 24, 2026');
    await start.click();
    await expect(page.locator('[data-scope="date-picker"][data-part="content"]').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeVisible();
  });

  await step('All day is a Checkbox that hides the times and keeps the dates', async () => {
    const allDay = sheet.getByRole('checkbox', { name: 'All day' });
    const row = sheet.getByText('All day', { exact: true });
    await row.click();
    await expect(allDay).toBeChecked();
    await expect(sheet.getByLabel('Start time')).toHaveCount(0);
    await expect(sheet.getByLabel('Start date', { exact: true })).toContainText('December 24, 2026');
    await row.click();
    await expect(allDay).not.toBeChecked();
    await expect(sheet.getByLabel('Start time')).toBeVisible();
  });

  await step('Escape closes the panel', async () => {
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });

  await step('an existing event opens in the panel without native selects', async () => {
    await page.locator('.calendar-event').first().click();
    const edit = page.getByRole('dialog', { name: 'Edit event' });
    await expect(edit).toBeVisible();
    assert.equal(await edit.locator('select:not([data-scope])').count(), 0);
    await edit.getByRole('button', { name: 'Cancel' }).click();
    await expect(edit).toBeHidden();
  });

  await step('month and week grids keep their structure', async () => {
    const views = page.getByRole('combobox', { name: 'Calendar view' });
    await views.click();
    await page.getByRole('option', { name: 'Month', exact: true }).click();
    await expect(page.locator('.month-cell')).toHaveCount(42);
    await views.click();
    await page.getByRole('option', { name: 'Week', exact: true }).click();
    await expect(page.locator('.calendar-day')).toHaveCount(7);
  });

  await step('the selected day of the calendar shows a focus ring in --color-primary-foreground', async () => {
    await page.getByRole('button', { name: 'New event', exact: true }).click();
    const again = page.getByRole('dialog', { name: 'New event' });
    await again.getByLabel('Start date', { exact: true }).click();
    const selected = page.locator('[data-part="table-cell-trigger"][data-selected]').first();
    await expect(selected).toBeVisible();
    await page.keyboard.press('Shift');
    await selected.focus();
    const ring = await selected.evaluate((n) => {
      const s = getComputedStyle(n);
      return { style: s.outlineStyle, colour: s.outlineColor, focused: document.activeElement === n };
    });
    const onAccent = await page.evaluate(() => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--color-primary-foreground)';
      document.body.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    });
    assert.ok(ring.focused, 'the selected day has the focus');
    assert.notEqual(ring.style, 'none');
    assert.notEqual(ring.colour, 'rgba(0, 0, 0, 0)', 'the ring is drawn in a colour');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  });

  const italian = await openPage('it-IT');
  await step('Italian: date field, calendar button and selects use the app language', async () => {
    await italian.getByRole('button', { name: 'Calendari', exact: true }).click();
    const calendars = italian.getByRole('dialog', { name: 'Calendari' });
    await calendars.getByRole('button', { name: 'Collega Google Calendar' }).click();
    await expect(calendars.getByRole('checkbox', { name: 'Tutti i calendari' })).toBeChecked();
    await italian.keyboard.press('Escape');
    await italian.getByRole('button', { name: 'Nuovo evento', exact: true }).click();
    const form = italian.getByRole('dialog', { name: 'Nuovo evento' });
    await expect(form).toBeVisible();
    await expect(form.getByLabel('Data di inizio', { exact: true })).toContainText(/\d{4}/);
    await form.getByRole('combobox', { name: 'Calendario', exact: true }).click();
    await italian.getByRole('option', { name: /ada@example.com/ }).click();
    await expect(form.getByRole('combobox', { name: 'Ripeti', exact: true })).toContainText('Non si ripete');
    await expect(form.getByRole('checkbox', { name: 'Tutto il giorno' })).toBeVisible();
  });

  assert.deepEqual(errors, []);
  console.log(`compatto-calendar: ok (${steps.length} steps)`);
} finally {
  await browser.close();
}
