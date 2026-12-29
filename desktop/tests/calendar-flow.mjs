// Calendar add flows against a fake desktop backend: no real calendars are touched.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';

import { dateText, pickDate } from './support/dates.mjs';
const base = process.env.QAMILLE_PREVIEW_URL || 'http://127.0.0.1:5187';
const shots = process.env.QAMILLE_SHOTS || '';
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
const context = await browser.newContext({ locale: 'en-US', timezoneId: 'Europe/Rome', viewport: { width: 1180, height: 820 } });
const page = await context.newPage();
// The sample timestamps below are Rome winter time. Keep real timers for the periodic refresh.
await page.clock.setFixedTime(new Date('2026-11-02T11:00:00Z'));
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.addInitScript(() => {
  window.isTauri = true;
  // The minute's live read, called by the tests instead of waiting for it.
  const every = window.setInterval;
  window.setInterval = (run, ms, ...rest) => {
    if (ms === 60_000) window.liveRead = run;
    return every(run, ms, ...rest);
  };
  window.calendarCalls = [];
  window.notices = [];
  const invitations = new Map();
  window.invitationRecipients = [];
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
    { id: 'weekly-instance', recurringEventId: 'weekly-master', summary: 'Weekly review', revision: '2', start: { dateTime: `${day(0)}T12:00:00+01:00` }, end: { dateTime: `${day(0)}T12:30:00+01:00` } },
  ];
  window.fakeEvents = events;
  const weekly = events.find((event) => event.id === 'weekly-instance');
  window.fakeSeries = {
    id: 'weekly-master', summary: weekly.summary, revision: 'series-v1',
    start: weekly.start, end: weekly.end, recurrence: ['RRULE:FREQ=WEEKLY'],
  };
  window.__TAURI_INTERNALS__ = {
    async invoke(command, args = {}) {
      if (command === 'workspace_snapshot') {
        if (window.holdPreviousVisit) {
          await new Promise(resolve => { window.releaseAccounts = resolve; });
          return { accounts: [{ id: 1, email: 'previous@example.test', kind: 'Gmail' }] };
        }
        return { accounts: [
          { id: 1, email: 'ada@example.com', kind: 'Gmail', provider_id: 'gmail' },
          { id: 2, email: 'grace@example.com', kind: 'Gmail', provider_id: 'gmail' },
        ] };
      }
      if (command === 'cancel_google_sign_in') return window.stopConsent?.();
      if (command === 'google_sign_in_page') return window.stopConsent ? 'https://accounts.google.com/o/oauth2/v2/auth?state=fake' : null;
      if (command === 'event_join_record') {
        window.recordRequest = structuredClone(args);
        return;
      }
      if (command !== 'calendar_mcp') throw new Error(`Unexpected command: ${command}`);
      window.calendarCalls.push({ action: args.action, args: structuredClone(args.args) });
      const { action } = args;
      if (action === 'list_calendars') {
        if (window.failChoices) throw { message: 'Calendar list unavailable' };
        const items = [{ id: 'local', provider_id: 'local', name: 'Qamille', time_zone: '', writable: true }];
        const errors = [{ account_id: 2, code: 'sign_in_required', message: 'Connect this account with Google OAuth, then authorize_calendar' }];
        if (window.holdPreviousVisit) {
          await new Promise(resolve => { window.releaseCalendars = resolve; });
          errors.push({ account_id: 1, code: 'sign_in_required', message: 'Previous account' });
        } else if ((consented && !window.needsConsent) || window.permissionExpired) items.push(
          // The saved ones, when the permission has ended: nothing can be written there.
          { id: 'ada@example.com', provider_id: 'google', account_id: 1, name: 'ada@example.com', time_zone: 'Europe/Rome', writable: !window.permissionExpired },
          { id: 'holidays', provider_id: 'google', account_id: 1, name: 'Holidays', time_zone: 'Europe/Rome', writable: false },
        );
        if (window.holdPreviousVisit || (consented && !window.needsConsent)) return { items, errors };
        if (window.permissionExpired) errors.push({ account_id: 1, code: 'sign_in_expired', message: 'Google sign-in expired' });
        else errors.push({ account_id: 1, code: 'calendar_consent_required', message: 'Run authorize_calendar to grant calendar access for this account' });
        return { items, errors };
      }
      if (action === 'authorize_calendar') {
        // The first consent never comes back from the browser, as when Google shows an error page.
        if (!window.consentAsked) {
          window.consentAsked = true;
          await new Promise((_, reject) => (window.stopConsent = () => reject({ message: 'Sign-in stopped.' })));
        }
        if (window.holdConsent) await new Promise((resolve) => (window.allowConsent = resolve));
        consented = true;
        return { status: 'authorized' };
      }
      if (action === 'list_events') {
        if (args.args.calendar_id === window.failedCalendar) throw { message: 'Calendar offline' };
        if (args.args.calendar_id !== 'local') {
          if (window.heldReads) await window.heldReads;
          if (window.offline && !args.args.cached) throw { code: 'provider_unavailable', message: 'Calendar request did not complete: no network' };
          if (window.permissionExpired && !args.args.cached) throw { code: 'sign_in_expired', message: 'Google sign-in expired' };
        }
        // A recurring instance and an invitation belong only to the writable Google calendar.
        const items = events.filter((event) => !(event.recurringEventId || event.organizer) || args.args.calendar_id === 'ada@example.com');
        if (window.invitation && args.args.calendar_id === 'ada@example.com') items.push(structuredClone(window.invitation));
        return { items };
      }
      if (action === 'sync_calendar') {
        if (window.failInitialSync) throw { message: 'Initial sync failed' };
        return { status: 'complete' };
      }
      const request = args.args;
      if (request.title === 'Invitation QA' || request.id === 'invitation') {
        if (request.calendar_id !== 'ada@example.com' || request.account_id !== '1') throw new Error('Wrong invitation calendar');
        if (action === 'create_event') {
          // The provider committed the first write but the reply was lost. Only an identical retry is safe.
          const previous = invitations.get(request.idempotency_key);
          if (previous) {
            if (JSON.stringify(previous) !== JSON.stringify(request))
              throw { code: 'idempotency_conflict', message: 'Different invitation content' };
            return structuredClone(window.invitation);
          }
          invitations.set(request.idempotency_key, structuredClone(request));
          if (request.send_updates === 'all') window.invitationRecipients.push(...request.attendees);
          window.invitation = {
            id: 'invitation', revision: 'v1', summary: request.title,
            start: { dateTime: request.start }, end: { dateTime: request.end },
            attendees: request.attendees.map(email => ({ email })),
            hangoutLink: request.online ? 'https://meet.example.test/qa' : null,
          };
          if (invitations.size === 1) {
            await new Promise(resolve => { window.dropInvitationReply = resolve; });
            throw { code: 'external', message: 'Invitation reply lost' };
          }
        } else if (request.expected_revision !== window.invitation.revision) {
          throw new Error('Stale invitation');
        } else if (action === 'update_event') {
          if (!window.updateRetried) {
            window.updateRetried = true;
            throw { code: 'external', message: 'Update temporarily unavailable' };
          }
          window.invitation.summary = request.title;
          window.invitation.revision = 'v2';
        } else if (action === 'delete_event') {
          window.invitation = null;
          return { status: 'deleted' };
        }
        return structuredClone(window.invitation);
      }
      const listed = events.find((event) => event.id === args.args.id);
      if (action === 'read_event' && listed) return structuredClone(listed);
      if (action === 'respond_to_event') {
        if (args.args.expected_revision !== listed.revision) throw { code: 'revision_conflict', message: `Event changed; read it again. Current revision: ${listed.revision}` };
        listed.attendees.find((attendee) => attendee.self).responseStatus = args.args.rsvp;
        listed.revision = `${listed.revision}+`;
        return structuredClone(listed);
      }
      if (args.args.id === window.fakeSeries.id) {
        if (args.args.account_id !== '1' || args.args.calendar_id !== 'ada@example.com')
          throw new Error('Wrong calendar for the series');
        const master = window.fakeSeries;
        if (action === 'read_event') return structuredClone(master);
        if ((action === 'update_event' || action === 'delete_event') && args.args.expected_revision !== master.revision)
          throw { code: 'revision_conflict', message: `Event changed; read it again. Current revision: ${master.revision}` };
        if (action === 'update_event') {
          master.summary = args.args.title ?? master.summary;
          return structuredClone(master);
        }
      }
      if (action === 'delete_event') {
        const at = events.findIndex((event) => event.id === args.args.id || event.recurringEventId === args.args.id);
        if (at >= 0) events.splice(at, 1);
        return { status: 'deleted' };
      }
      if (action === 'create_event') {
        if (args.args.title === 'Fail') throw { message: 'Calendar quota exceeded', code: 'external' };
        if (args.args.title === 'Design review') await new Promise((resolve) => (window.finishEventSave = resolve));
        return { id: 'new', revision: '1' };
      }
      throw new Error(`Unexpected calendar action: ${action}`);
    },
  };
});
await page.route('**/__calendar-test', (route) =>
  route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><html><head><link rel="stylesheet" href="/src/styles.css"></head>
      <body><main id="fixture" style="height:100vh;display:flex"></main><script type="module">
        const { mount } = await import("/tests/support/react-mount.js");
        const { viewSidebar } = await import("/src/lib/view-sidebar.ts");
        window.calendarRows = () => viewSidebar.sections.map(({ id, label, entries }) => ({
          id, label, entries: entries.map(({ id, label, pressed, description }) => ({ id, label, pressed, description })),
        }));
        window.pressRow = (section, id) => viewSidebar.sections.find(s => s.id === section).entries.find(e => e.id === id).onSelect();
        const { default: Component } = await import("/src/components/Calendar.tsx");
        const mounted = mount(Component, { target: document.querySelector("#fixture"), props: {
          notify: (message, error) => { window.notices.push({ message, error }); },
          openSettings: () => window.notices.push({ message: "settings" }),
        } });
        window.setCalendarActive = active => mounted.update({ ...mounted.props, active });
      </script></body></html>`,
  }),
);
const shot = async (name) => shots && (await page.screenshot({ path: `${shots}/${name}.png` }));
// Sigrid's Schedule draws the events: hour blocks, all-day bars and month rows.
const EVENTS = '[data-slot="schedule-time-block"], [data-slot="schedule-span-bar"], [data-slot="schedule-event-item"]';
const block = (text) => page.locator('[data-slot="schedule-time-block"]', { hasText: text });
// The calendars are the sidebar's rows, published by the view (lib/view-sidebar.ts); the fixture has no sidebar, so
// the test reads the rows and presses them as the sidebar would.
const section = (id) => page.evaluate((id) => window.calendarRows().find((s) => s.id === id) ?? null, id);
const press = (sectionId, id) => page.evaluate(([s, e]) => window.pressRow(s, e), [sectionId, id]);
const revisit = async () => {
  await page.evaluate(() => window.setCalendarActive(false));
  await page.evaluate(() => window.setCalendarActive(true));
};
const accountActions = async () => (await section('account-1'))?.entries.map((e) => e.id);
const connectionNotices = () => page.evaluate(() => window.notices.filter(n => n.message === 'Google Calendar connected').length);
try {
  await page.goto(`${base}/__calendar-test`);
  // The fixture's modules come in after the page's own load event.
  await page.waitForFunction(() => window.calendarRows);
  // Each account says what it needs, in words, with the one action that fixes it.
  await expect.poll(async () => (await section('account-1'))?.entries.map((e) => e.label)).toEqual(['Connect Google Calendar']);
  assert.equal((await section('account-1')).entries[0].description, 'Not connected to this account yet');
  assert.deepEqual((await section('account-2')).entries.map((e) => [e.label, e.description]), [['Open account settings', 'Needs Google sign-in']]);
  assert.ok(!JSON.stringify(await page.evaluate(() => window.calendarRows())).includes('authorize_calendar'));
  await shot('1-calendar-rows');
  await press('account-2', 'signin');
  assert.equal(await page.evaluate(() => window.notices.at(-1).message), 'settings');
  await press('account-1', 'connect');
  // A consent the browser never returns can be stopped from the same row, without an error.
  await expect
    .poll(async () => (await section('account-1'))?.entries.map((e) => [e.label, e.description]))
    .toEqual([
      ['Connecting…', 'Allow access in the browser, or press here to cancel'],
      ['Copy the Google link', 'If no browser opened, paste it there'],
    ]);
  // No browser window: Google's page goes to the clipboard, to paste by hand.
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await press('account-1', 'copy-link');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('https://accounts.google.com/o/oauth2/v2/auth?state=fake');
  assert.equal(await page.evaluate(() => window.notices.at(-1).message), 'Link copied: paste it into your browser’s address bar');
  await press('account-1', 'connect');
  await expect.poll(async () => (await section('account-1'))?.entries.map((e) => e.label)).toEqual(['Connect Google Calendar']);
  assert.ok(!(await page.evaluate(() => window.notices.some((n) => n.error))));
  console.log('PASS a stuck calendar consent can be cancelled');
  await page.evaluate(() => { window.failChoices = true; });
  await press('account-1', 'connect');
  await expect.poll(accountActions).toEqual(['retry']);
  await expect.poll(() => page.evaluate(() => window.notices.some(n => n.error && n.message === 'Calendar list unavailable'))).toBe(true);
  assert.equal(await connectionNotices(), 0);
  await page.evaluate(() => { window.failChoices = false; window.needsConsent = true; });
  await press('account-1', 'retry');
  await expect.poll(accountActions).toEqual(['connect']);
  await press('account-1', 'connect');
  await expect.poll(() => page.evaluate(() => window.notices.some(n => n.error && n.message === 'Check access to Google Calendar.'))).toBe(true);
  await expect.poll(accountActions).toEqual(['connect']);
  assert.equal(await connectionNotices(), 0, 'authorization alone is insufficient without a calendar for this account');
  await page.evaluate(() => { window.needsConsent = false; window.failInitialSync = true; });
  await press('account-1', 'connect');
  await expect.poll(() => page.evaluate(() => window.notices.some(n => n.error && n.message === 'Initial sync failed'))).toBe(true);
  assert.equal(await connectionNotices(), 0);
  await page.evaluate(() => { window.failInitialSync = false; window.needsConsent = true; });
  await revisit();
  await expect.poll(accountActions).toEqual(['connect']);
  await page.evaluate(() => { window.needsConsent = false; });
  await press('account-1', 'connect');
  await expect.poll(connectionNotices).toBe(1);
  await expect
    .poll(async () => (await section('account-1'))?.entries.map((e) => [e.label, e.pressed, e.description ?? '']))
    .toEqual([['Primary calendar', true, ''], ['Holidays', true, 'Read-only']]);
  assert.equal((await section('all')).entries[0].pressed, true);
  console.log('PASS connecting an account lists its calendars, all shown together');

  // A permission Google ended is asked for again from the same row, not retried in vain.
  await page.evaluate(() => { window.needsConsent = window.permissionExpired = true; });
  await revisit();
  await expect
    .poll(async () => (await section('account-1'))?.entries.map((e) => [e.id, e.label, e.description]))
    .toEqual([
      ['connect', 'Reconnect Google Calendar', 'Google’s permission expired or was revoked'],
      ['1:ada@example.com', 'Primary calendar', 'Read-only'], ['1:holidays', 'Holidays', 'Read-only'],
    ]);
  // The appointments of the last sync stay, said to be old, and Google is not asked for them again and again.
  const missing = page.getByText('Google Calendar needs your permission');
  await expect(missing).toBeVisible();
  await expect(block('Weekly review')).toHaveCount(1);
  const asked = () => page.evaluate(() => window.calendarCalls.filter(({ action, args }) => action === 'list_events' && args.calendar_id !== 'local' && !args.cached).length);
  const before = await asked();
  await page.evaluate(() => window.liveRead());
  await expect(block('Weekly review')).toHaveCount(1);
  assert.equal(await asked(), before, 'a permission known to be missing is not tried every minute');
  // Given again elsewhere: the button that syncs finds it.
  await page.evaluate(() => { window.needsConsent = window.permissionExpired = false; });
  await page.getByRole('button', { name: 'Sync visible calendars' }).click();
  await expect(missing).toHaveCount(0);
  await expect.poll(accountActions).toHaveLength(2);
  await page.evaluate(() => { window.needsConsent = window.permissionExpired = true; });
  await revisit();
  await expect.poll(accountActions).toHaveLength(3);
  await page.evaluate(() => { window.needsConsent = window.permissionExpired = false; });
  await press('account-1', 'connect');
  await expect.poll(accountActions).toHaveLength(2);
  await expect.poll(connectionNotices).toBe(2);
  await expect(missing).toHaveCount(0);
  console.log('PASS an expired Google permission is renewed from the row of its account');

  // Google ends the permission while the calendar is open: a new read is enough for the row to say it.
  await page.evaluate(() => { window.needsConsent = window.permissionExpired = true; });
  await page.getByRole('button', { name: /^Next (day|week|month)$/ }).click();
  await expect.poll(async () => (await section('account-1'))?.entries.map((e) => e.label)).toEqual(['Reconnect Google Calendar', 'Primary calendar', 'Holidays']);
  await page.getByRole('button', { name: /^Previous (day|week|month)$/ }).click();
  // The consent given while another page is open connects the calendar all the same.
  await page.evaluate(() => { window.holdConsent = true; });
  await press('account-1', 'connect');
  await page.waitForFunction(() => !!window.allowConsent);
  await revisit();
  await page.evaluate(() => { window.holdConsent = window.needsConsent = window.permissionExpired = false; window.allowConsent(); });
  await expect.poll(accountActions).toHaveLength(2);
  await expect.poll(connectionNotices).toBe(3);
  console.log('PASS a permission lost while the calendar is open, and one given from another page, reach the account row');

  // Without a connection the last sync is shown, and said to be old; the minute's read brings the changes back.
  await page.evaluate(() => { window.offline = true; });
  await page.getByRole('button', { name: 'Sync visible calendars' }).click();
  const old = page.getByText('Google Calendar isn’t answering');
  await expect(old).toBeVisible();
  await expect(block('Weekly review')).toHaveCount(1);
  await page.evaluate(() => { window.offline = false; window.fakeEvents[0].summary = 'Moved from the phone'; window.liveRead(); });
  await expect(block('Moved from the phone')).toHaveCount(3);
  await expect(old).toHaveCount(0);
  await page.evaluate(() => { window.fakeEvents[0].summary = 'Standup'; window.liveRead(); });
  await expect(block('Moved from the phone')).toHaveCount(0);
  console.log('PASS the calendar shows the last sync without a connection, and refreshes by itself with one');

  // An invitation of somebody else can be answered and deleted, not changed. Half an hour long, it still says the answer.
  await page.evaluate(() => {
    const day = new Date().toISOString().slice(0, 10);
    window.fakeEvents.push({
      id: 'invited', summary: 'Budget call', revision: 'i1', description: 'Agenda:<br><b>Budget</b>', organizer: { email: 'lin@example.invalid', displayName: 'Lin' },
      attendees: [{ email: 'lin@example.invalid', responseStatus: 'accepted' }, { email: 'ada@example.com', self: true, responseStatus: 'needsAction' }],
      meeting_link: 'https://video.example.invalid/1',
      start: { dateTime: `${day}T17:00:00+01:00` }, end: { dateTime: `${day}T17:30:00+01:00` },
    });
    window.liveRead();
  });
  await expect(block('Budget call')).toContainText('Not answered');
  await block('Budget call').getByRole('button').click();
  const invited = page.getByRole('dialog', { name: 'Edit event' });
  await expect(invited).toContainText('Organised by Lin');
  await expect(invited.getByLabel('Title')).toBeDisabled();
  await expect(invited.getByLabel('Notes', { exact: true })).toHaveValue('Agenda:\nBudget');
  await expect(invited.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
  await expect(invited.getByRole('button', { name: 'Delete', exact: true })).toBeEnabled();
  await expect(invited.getByRole('button', { name: 'Join', exact: true })).toBeEnabled();
  await invited.getByRole('button', { name: 'Maybe', exact: true }).click();
  await expect(invited.getByRole('button', { name: 'Maybe', exact: true })).toHaveAttribute('aria-pressed', 'true');
  assert.deepEqual(await page.evaluate(() => window.calendarCalls.find((c) => c.action === 'respond_to_event').args), {
    calendar_id: 'ada@example.com', account_id: '1', id: 'invited', expected_revision: 'i1', rsvp: 'tentative', scope: 'instance',
  });
  await page.keyboard.press('Escape');
  await expect(block('Budget call')).toContainText('Maybe');
  await page.evaluate(() => { window.fakeEvents.splice(window.fakeEvents.findIndex((event) => event.id === 'invited'), 1); window.liveRead(); });
  await expect(block('Budget call')).toHaveCount(0);
  console.log('PASS an invitation shows its organiser and its answer, and only the answer can change');

  // Hold both reads from a previous visit. Only the current visit may publish rows or remove a calendar.
  await page.evaluate(() => { window.holdPreviousVisit = true; });
  await revisit();
  await page.waitForFunction(() => !!window.releaseAccounts && !!window.releaseCalendars);
  await page.evaluate(() => { window.holdPreviousVisit = false; window.needsConsent = true; });
  await revisit();
  await expect.poll(accountActions).toEqual(['connect']);
  await page.evaluate(async () => {
    window.releaseAccounts();
    window.releaseCalendars();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  assert.equal((await section('account-1')).label, 'ada@example.com');
  assert.deepEqual(await accountActions(), ['connect']);
  await page.evaluate(() => { window.needsConsent = false; });
  await revisit();
  await expect.poll(accountActions).toHaveLength(2);
  console.log('PASS late account and calendar snapshots from an older visit do not overwrite the current sidebar');

  await page.evaluate(() => {
    window.failedCalendar = 'holidays';
    window.fakeEvents[0].summary = 'Updated standup';
  });
  await page.getByRole('button', { name: 'Sync visible calendars' }).click();
  await expect.poll(() => page.evaluate(() => window.notices.some((n) => n.error && n.message.includes('Holidays') && n.message.includes('Calendar offline')))).toBe(true);
  await expect(block('Updated standup').first()).toBeVisible();
  await page.evaluate(() => { window.failedCalendar = null; window.fakeEvents[0].summary = 'Standup'; });
  await page.getByRole('button', { name: 'Sync visible calendars' }).click();
  await expect(block('Updated standup')).toHaveCount(0);

  // The all-day band opens an event that lasts all day.
  await page.locator('[data-slot="schedule-all-day"]').getByRole('button', { name: /^Add event/ }).first().click();
  await expect(page.getByRole('dialog', { name: 'New event' }).getByRole('switch', { name: 'All day' })).toBeChecked();
  await page.getByRole('dialog', { name: 'New event' }).getByRole('button', { name: 'Cancel', exact: true }).click();

  // An empty hour opens the editor on that hour.
  const column = page.locator('[data-slot="schedule-day-column"]').nth(1);
  await column.locator('[data-slot="schedule-hour-slot"]').nth(14).getByRole('button').click();
  const sheet = page.getByRole('dialog', { name: 'New event' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByLabel('Start time')).toHaveValue('14:00');
  await expect(sheet.getByLabel('End time')).toHaveValue('15:00');
  await expect(sheet).toContainText('1 h');
  await expect(sheet.getByLabel('Title')).toBeFocused();
  await sheet.getByLabel('Title').fill('Design review');
  // The new event stands in the grid while it is written, under its title.
  await expect(column.locator('[data-slot="schedule-time-block"]', { hasText: 'Design review' })).toBeVisible();
  await shot('2-draft-sheet');
  console.log('PASS an empty hour opens the editor on that hour, and the draft shows in the grid');

  // Moving the start keeps the duration; an end before the start blocks saving.
  await sheet.getByLabel('Start time').fill('16:00');
  await expect(sheet.getByLabel('End time')).toHaveValue('17:00');
  await sheet.getByLabel('End time').fill('15:00');
  await expect(sheet.getByRole('alert')).toContainText('End must be after start');
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled();
  await sheet.getByLabel('End time').fill('17:00');
  console.log('PASS changing the start keeps the duration and invalid ranges are named');

  // All-day shows inclusive dates and stores the exclusive end the providers expect.
  // The switch is Ark's: its track covers the input, so the row's name (its label) takes the click.
  await sheet.getByText('All day', { exact: true }).click();
  await expect(sheet.getByRole('switch', { name: 'All day' })).toBeChecked();
  const startDate = await dateText(sheet.getByLabel('Start date'));
  await expect(sheet.getByLabel('End date')).toHaveText(startDate);
  await expect(sheet).toContainText('1 day');
  await sheet.getByText('All day', { exact: true }).click();
  await expect(sheet.getByRole('switch', { name: 'All day' })).not.toBeChecked();
  await expect(sheet.getByLabel('Start time')).toHaveValue('16:00');
  await expect(sheet.getByLabel('End time')).toHaveValue('17:00');
  // With Google connected, new events go to the account's own calendar; the editor offers the others.
  const calendarSelect = sheet.getByRole('combobox', { name: 'Calendar', exact: true });
  await expect(calendarSelect).toContainText('ada@example.com');
  await calendarSelect.click();
  await page.getByRole('option', { name: /ada@example.com/ }).click();
  await sheet.getByRole('combobox', { name: 'Repeat' }).click();
  await page.getByRole('option', { name: 'Every week', exact: true }).click();
  await sheet.getByLabel('Guests').fill('lin@example.invalid; mo@example.invalid');
  await expect(sheet.getByRole('combobox', { name: 'Notify' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Save' }).click();
  // The calendar has not answered yet, and the event is already in the grid.
  await expect(sheet).toBeHidden();
  await expect(block('Design review')).toHaveCount(1);
  await page.evaluate(() => window.finishEventSave());
  const created = await page.evaluate(() => window.calendarCalls.find((c) => c.action === 'create_event').args);
  assert.equal(created.title, 'Design review');
  assert.equal(created.calendar_id, 'ada@example.com');
  assert.equal(created.account_id, '1');
  assert.equal(created.send_updates, 'all');
  assert.deepEqual(created.recurrence, ['RRULE:FREQ=WEEKLY']);
  assert.deepEqual(created.attendees, ['lin@example.invalid', 'mo@example.invalid']);
  assert.equal(created.all_day, false);
  assert.equal(new Date(created.end) - new Date(created.start), 3600_000);
  console.log('PASS saving sends the chosen calendar, recurrence and guests');

  // The fake calendar returns the saved invitation on the next read. No invitation or recording leaves the fixture.
  await column.locator('[data-slot="schedule-hour-slot"]').nth(14).getByRole('button').click();
  await sheet.getByLabel('Title').fill('Invitation QA');
  await calendarSelect.click();
  await page.getByRole('option', { name: /ada@example.com/ }).click();
  await sheet.getByLabel('Guests').fill('li@example.test, bob@external.test');
  await sheet.getByText('Add Google Meet video call', { exact: true }).click();
  const saveInvitation = sheet.getByRole('button', { name: 'Save', exact: true });
  const savedNotices = () => page.evaluate(() => window.notices.filter(n => n.message === 'Event saved').length);
  const beforeInvitation = await savedNotices();
  await saveInvitation.dblclick();
  await expect(sheet).toBeHidden();
  assert.equal(await page.evaluate(() => window.calendarCalls.filter(c => c.args.title === 'Invitation QA').length), 1);
  await page.evaluate(() => window.dropInvitationReply());
  await expect(sheet.getByRole('alert')).toContainText('Invitation reply lost');
  assert.equal(await savedNotices(), beforeInvitation);
  await expect(saveInvitation).toBeEnabled();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Resume event draft', exact: true }).click();
  await expect(sheet.getByLabel('Title')).toHaveValue('Invitation QA');
  await expect(sheet.getByLabel('Guests')).toHaveValue('li@example.test, bob@external.test');
  await expect(sheet.getByRole('checkbox', { name: 'Add Google Meet video call' })).toBeChecked();
  await expect(calendarSelect).toContainText('ada@example.com');
  await sheet.getByLabel('Guests').fill('new@example.test');
  await saveInvitation.click();
  await expect(sheet.getByRole('alert')).toContainText('Different invitation content');
  await expect(sheet.getByLabel('Guests')).toHaveValue('new@example.test');
  assert.equal(await savedNotices(), beforeInvitation);
  await sheet.getByLabel('Guests').fill('li@example.test, bob@external.test');
  await saveInvitation.click();
  await expect(sheet).toBeHidden();
  await expect(block('Invitation QA')).toHaveCount(1);
  await expect.poll(savedNotices).toBe(beforeInvitation + 1);
  assert.deepEqual(await page.evaluate(() => window.invitationRecipients), ['li@example.test', 'bob@external.test']);
  console.log('PASS double click, lost reply and conflicting retry preserve the invitation with one simulated delivery per guest');
  const invitation = page.getByRole('dialog', { name: 'Edit event' });
  await block('Invitation QA').getByRole('button').click();
  await expect(invitation.getByLabel('Guests')).toHaveValue('li@example.test, bob@external.test');
  await invitation.getByRole('button', { name: 'Join and record' }).click();
  await expect.poll(() => page.evaluate(() => window.recordRequest)).toMatchObject({
    url: 'https://meet.example.test/qa', title: 'Invitation QA', eventId: null, accountId: 1, googleEventId: 'invitation',
  });
  await invitation.getByLabel('Title').fill('Updated invitation');
  const updates = invitation.getByRole('combobox', { name: 'Notify' });
  await updates.click();
  await page.getByRole('option', { name: 'External guests only' }).click();
  await invitation.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(invitation.getByRole('alert')).toContainText('Update temporarily unavailable');
  await expect(invitation.getByLabel('Title')).toHaveValue('Updated invitation');
  await expect(updates).toContainText('External guests only');
  assert.equal(await page.evaluate(() => window.invitation.summary), 'Invitation QA');
  await invitation.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(invitation).toBeHidden();
  await block('Updated invitation').getByRole('button').click();
  await expect(invitation.getByLabel('Guests')).toHaveValue('li@example.test, bob@external.test');
  await updates.click();
  await page.getByRole('option', { name: 'Nobody' }).click();
  await invitation.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog', { name: /^Delete “Updated invitation”/ }).getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await page.evaluate(() => window.calendarCalls.some(c => c.action === 'delete_event' && c.args.id === 'invitation')), false);
  await expect(updates).toContainText('Nobody');
  await invitation.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog', { name: /^Delete “Updated invitation”/ }).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(invitation).toBeHidden();
  await expect(block('Updated invitation')).toHaveCount(0);
  const writes = await page.evaluate(() => window.calendarCalls.filter(c => c.args.title === 'Invitation QA' || c.args.id === 'invitation'));
  assert.deepEqual(writes.map(c => [c.action, c.args.send_updates, c.args.expected_revision ?? null]), [
    ['create_event', 'all', null], ['create_event', 'all', null], ['create_event', 'all', null],
    ['update_event', 'externalOnly', 'v1'], ['update_event', 'externalOnly', 'v1'], ['delete_event', 'none', 'v2'],
  ]);
  assert.ok(writes[0].args.idempotency_key);
  assert.notEqual(writes[0].args.idempotency_key, created.idempotency_key, 'new draft gets a new key');
  assert.equal(writes[1].args.idempotency_key, writes[0].args.idempotency_key);
  assert.deepEqual(writes[2].args, writes[0].args);
  assert.deepEqual(writes[4].args, writes[3].args);
  assert.equal(writes[4].args.attendees, undefined, 'a title edit must not reset guest responses');
  console.log('PASS simulated invitation, join and record, edit, notification choices and cancellation by revision');

  // A new invitation cannot silently turn into a local-only event if the account disappears.
  await column.locator('[data-slot="schedule-hour-slot"]').nth(14).getByRole('button').click();
  await sheet.getByLabel('Title').fill('Lost destination');
  await calendarSelect.click();
  await page.getByRole('option', { name: /ada@example.com/ }).click();
  await sheet.getByLabel('Guests').fill('test@example.test');
  await sheet.getByText('Add Google Meet video call', { exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await page.evaluate(() => { window.needsConsent = true; });
  await revisit();
  await expect.poll(accountActions).toEqual(['connect']);
  await block('Lost destination').getByRole('button').click();
  await expect(sheet.getByLabel('Title')).toBeFocused();
  await expect(sheet.getByLabel('Guests')).toHaveValue('test@example.test');
  await expect(sheet.getByRole('alert')).toContainText('Choose another calendar');
  await expect(saveInvitation).toBeDisabled();
  await sheet.getByLabel('Title').press('Enter');
  assert.equal(await page.evaluate(() => window.calendarCalls.some(c => c.args.title === 'Lost destination')), false);
  await calendarSelect.click();
  await page.getByRole('option', { name: /this computer/ }).click();
  await expect(sheet.getByRole('alert')).toHaveCount(0);
  await expect(sheet.getByText('Add Google Meet video call')).toHaveCount(0);
  await expect(sheet).toContainText('Nobody will get an invitation');
  await saveInvitation.click();
  await expect(sheet).toBeHidden();
  const localWrites = await page.evaluate(() => window.calendarCalls.filter(c => c.args.title === 'Lost destination'));
  assert.equal(localWrites.length, 1);
  assert.equal(localWrites[0].args.calendar_id, 'local');
  assert.equal(localWrites[0].args.online, undefined);
  assert.equal(localWrites[0].args.account_id, undefined);
  await page.evaluate(() => { window.needsConsent = false; });
  await revisit();
  await expect.poll(accountActions).toHaveLength(2);
  console.log('PASS resume from placeholder, explicit replacement of an unavailable calendar and no local Meet request');

  // A failed save keeps the editor open and names the problem next to it.
  await page.getByRole('button', { name: 'New event', exact: true }).click();
  const retry = page.getByRole('dialog', { name: 'New event' });
  await retry.getByLabel('Title').fill('Fail');
  await retry.getByRole('button', { name: 'Save' }).click();
  await expect(retry.getByRole('alert')).toContainText('Calendar quota exceeded');
  await expect(retry).toBeVisible();
  await retry.getByRole('button', { name: 'Discard changes' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Calendar');
  console.log('PASS save errors stay in the editor; page heading order starts at h1');

  // The night summer time begins has no 02:30: Save says so, and saves once the hour exists.
  await page.getByRole('button', { name: 'New event', exact: true }).click();
  const skipped = page.getByRole('dialog', { name: 'New event' });
  await skipped.getByLabel('Title').fill('Skipped hour');
  await pickDate(page, skipped.getByLabel('Start date'), '2027-03-28');
  await skipped.getByLabel('Start time').fill('02:30');
  await skipped.getByLabel('End time').fill('04:30');
  const sent = () => page.evaluate(() => window.calendarCalls.filter((c) => c.args.title === 'Skipped hour').length);
  await skipped.getByRole('button', { name: 'Save' }).click();
  await expect(skipped.getByRole('alert')).toContainText('This time does not exist in the selected time zone');
  assert.equal(await sent(), 0);
  await skipped.getByLabel('Start time').fill('03:30');
  await skipped.getByRole('button', { name: 'Save' }).click();
  await expect(skipped).toBeHidden();
  assert.equal(await sent(), 1);
  console.log('PASS an hour that does not exist is said in the editor');

  // All-day events live in their own row, so the day's time slots stay clickable.
  await expect(page.locator('[data-slot="schedule-all-day"]')).toContainText('Offsite');
  await page.getByRole('button', { name: 'New event', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'New event' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'New event' })).toBeHidden();
  console.log('PASS all-day row and keyboard close');

  // The focus goes back where it was. An event reached with Tab and opened with Enter has it again after
  // Esc; a new event saved from the editor hands it back to the button that opened it.
  const newEventButton = page.getByRole('button', { name: 'New event', exact: true });
  await newEventButton.focus();
  let reached = false;
  for (let i = 0; i < 400 && !reached; i++) {
    await page.keyboard.press('Tab');
    reached = await page.evaluate(
      (events) => Boolean(document.activeElement?.closest(events)),
      '[data-slot="schedule-time-block"], [data-slot="schedule-span-bar"]',
    );
  }
  assert.ok(reached, 'Tab reaches an event');
  await page.evaluate(() => (window.openedEvent = document.activeElement));
  await page.keyboard.press('Enter');
  const edit = page.getByRole('dialog', { name: 'Edit event' });
  await expect(edit).toBeVisible();
  await expect(edit.getByLabel('Title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(edit).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.activeElement === window.openedEvent)).toBe(true);
  console.log('PASS Esc on an event opened with the keyboard puts the focus back on that event');
  await newEventButton.click();
  const focusSheet = page.getByRole('dialog', { name: 'New event' });
  await focusSheet.getByLabel('Title').fill('Focus check');
  await focusSheet.getByRole('button', { name: 'Save' }).click();
  await expect(focusSheet).toBeHidden();
  await expect(newEventButton).toBeFocused();
  // The calendar answers again as soon as the sheet closes, while Google is still being read.
  await page.evaluate(() => { window.heldReads = new Promise((resolve) => (window.releaseReads = resolve)); });
  await newEventButton.click();
  await focusSheet.getByLabel('Title').fill('Second in a row');
  await focusSheet.getByRole('button', { name: 'Save' }).click();
  await expect(focusSheet).toBeHidden();
  await newEventButton.click();
  await expect(focusSheet).toBeVisible();
  await focusSheet.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.evaluate(() => { window.heldReads = null; window.releaseReads(); });
  await newEventButton.focus();
  console.log('PASS saving a new event puts the focus back on the button that opened it');
  // Deleting the event the sheet came from leaves nothing to go back to: the focus goes to New event.
  await page.evaluate(() => {
    const day = new Date().toISOString().slice(0, 10);
    window.fakeEvents.push({ id: 'disposable', summary: 'Disposable', revision: '1', start: { dateTime: `${day}T11:00:00+01:00` }, end: { dateTime: `${day}T11:30:00+01:00` } });
  });
  const disposable = block('Disposable').first().getByRole('button');
  // A second event opened with the keyboard while the sheet shows the first is a new opening: Esc goes
  // back to the second event, not to the one that opened the sheet.
  const doomed = page.getByRole('dialog', { name: 'Edit event' });
  // The calendar reads again by itself every 2 seconds, but not while a sheet is open.
  await expect(disposable).toBeVisible();
  await block('Standup').first().getByRole('button').focus();
  await page.keyboard.press('Enter');
  await expect(doomed.getByLabel('Title')).toHaveValue('Standup');
  await disposable.focus();
  await page.keyboard.press('Enter');
  await expect(doomed.getByLabel('Title')).toHaveValue('Disposable');
  await doomed.getByLabel('Title').focus();
  await page.keyboard.press('Escape');
  await expect(doomed).toBeHidden();
  await expect(disposable).toBeFocused();
  console.log('PASS Esc after opening a second event with the sheet open puts the focus on the second event');
  await page.keyboard.press('Enter');
  await expect(doomed.getByLabel('Title')).toHaveValue('Disposable');
  await doomed.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog', { name: 'Delete “Disposable”?' }).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(doomed).toBeHidden();
  await expect(block('Disposable')).toHaveCount(0);
  await expect(newEventButton).toBeFocused();
  console.log('PASS deleting the event puts the focus on New event, not on <body>');

  await block('Weekly review').first().getByRole('button').click();
  const scope = edit.getByRole('combobox', { name: 'Apply to' });
  await scope.click();
  await page.getByRole('option', { name: 'This and following', exact: true }).click();
  await edit.getByRole('button', { name: 'Delete', exact: true }).click();
  const following = page.getByRole('dialog', { name: 'Delete this and following occurrences of “Weekly review”?' });
  await expect(following).toHaveAccessibleDescription(/This occurrence and all later ones/);
  await following.getByRole('button', { name: 'Cancel' }).click();
  await scope.click();
  await page.getByRole('option', { name: 'All events in the series', exact: true }).click();
  await expect(edit.getByText('Series · Weekly review')).toBeVisible();
  await expect(edit.getByRole('combobox', { name: 'Repeat' })).toContainText('Every week');
  await edit.getByLabel('Title').fill('Local title');
  await page.evaluate(() => {
    window.fakeSeries.revision = 'series-v2';
    window.fakeSeries.summary = 'Updated weekly review';
  });
  await edit.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(edit.getByRole('alert')).toContainText('changed elsewhere');
  await expect(edit.getByLabel('Title')).toHaveValue('Local title');
  assert.equal(await page.evaluate(() => window.fakeSeries.summary), 'Updated weekly review');
  // The refusal read the series again; it changes once more before the deletion.
  await expect(edit.getByText('Series · Updated weekly review')).toBeVisible();
  await page.evaluate(() => { window.fakeSeries.revision = 'series-v3'; });
  await edit.getByRole('button', { name: 'Delete', exact: true }).click();
  const series = page.getByRole('dialog', { name: 'Delete the entire series “Updated weekly review”?' });
  await expect(series).toHaveAccessibleDescription(/Every occurrence in the series/);
  await series.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(series).toBeHidden();
  await expect(edit.getByRole('alert')).toContainText('changed elsewhere');
  await expect(edit.getByLabel('Title')).toHaveValue('Local title');
  await expect(block('Weekly review').first()).toBeVisible();
  const seriesCalls = () => page.evaluate(() => window.calendarCalls
    .filter(({ args }) => args.id === 'weekly-master')
    .map(({ action, args }) => [action, args.scope ?? null, args.expected_revision ?? null]));
  assert.deepEqual(await seriesCalls(), [
    ['read_event', null, null],
    ['update_event', 'series', 'series-v1'],
    ['read_event', null, null],
    ['delete_event', 'series', 'series-v2'],
    ['read_event', null, null],
  ]);
  await edit.getByRole('button', { name: 'Delete', exact: true }).click();
  const updated = page.getByRole('dialog', { name: 'Delete the entire series “Updated weekly review”?' });
  await updated.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(edit).toBeHidden();
  await expect(block('Weekly review')).toHaveCount(0);
  assert.deepEqual((await seriesCalls()).slice(5), [['delete_event', 'series', 'series-v3']]);
  console.log('PASS stale series edits and deletions keep the draft, and the next attempt uses the fresh series');

  // A line marks the current time in today's column.
  await expect(page.locator('[data-slot="schedule-day-column"][data-today] [data-slot="schedule-now-line"]')).toHaveCount(1);
  console.log('PASS the current time line is in today\'s column');

  // Day, week and month views; the choice survives a reload.
  // The three views are in sight, as a group of switches.
  const views = page.getByRole('group', { name: 'Calendar view' }).or(page.getByRole('radiogroup', { name: 'Calendar view' }));
  const chooseView = async (name) => {
    await views.getByText(name, { exact: true }).click();
  };
  const columns = page.locator('[data-slot="schedule-day-column"]');
  await chooseView('Day');
  await expect(columns).toHaveCount(1);
  await expect(page.locator('[data-slot="schedule-now-line"]')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Next day', exact: true })).toBeVisible();
  await chooseView('Month');
  await expect(page.locator('[data-slot="schedule-month"]')).toBeVisible();
  // The weeks that hold the month's days: five or six, by where the month starts.
  const weeks = await page.locator('[data-slot="schedule-month-week"]').count();
  assert.ok(weeks === 5 || weeks === 6, `${weeks} weeks in the month`);
  // Three calendars each return Standup and Offsite; the day shows what fits and counts the rest.
  await expect(page.locator('[data-slot="schedule-month"]')).toContainText('Offsite');
  await expect(page.locator('[data-slot="schedule-more-trigger"]').first()).toHaveText(/\+\d+ more/);
  // Today's number opens that day.
  await page.locator('[data-slot="schedule-month"] button[aria-current="date"]').click();
  await expect(columns).toHaveCount(1);
  await expect(block('Standup').first()).toBeVisible();
  await chooseView('Week');
  await expect(columns).toHaveCount(7);
  await chooseView('Month');
  await page.reload();
  await expect(page.locator('[data-slot="schedule-month"]')).toBeVisible();
  await chooseView('Week');
  await expect(columns).toHaveCount(7);
  console.log('PASS day, week and month views switch and are remembered');

  // Calendars can be hidden one by one or all at once, from their rows in the sidebar.
  const events = page.locator(EVENTS);
  await expect(events.first()).toBeVisible();
  await press('all', 'all');
  await expect(events).toHaveCount(0);
  assert.equal((await section('all')).entries[0].pressed, false);
  await press('all', 'all');
  await expect(events.first()).toBeVisible();
  await press('local', (await section('local')).entries[0].id);
  assert.equal((await section('local')).entries[0].pressed, false);
  await expect.poll(async () => (await section('all')).entries[0].pressed).toBe(false);
  await press('local', (await section('local')).entries[0].id);
  console.log('PASS calendars can be hidden one by one and all together');

  if (shots) {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.evaluate(() => document.documentElement.setAttribute('data-scheme', 'dark'));
    await page.locator(EVENTS).first().click();
    await page.waitForTimeout(400);
    await shot('3-edit-dark');
  }
  const preview = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 840 } });
  await preview.goto(base);
  const navigate = (name) => preview.locator('[data-slot="toolbar-tabs"]').getByRole('button', { name, exact: true }).click();
  await navigate('Calendar');
  await preview.getByRole('button', { name: 'New event', exact: true }).click();
  const newPreviewEvent = preview.getByRole('dialog', { name: 'New event' });
  await newPreviewEvent.getByLabel('Title').fill('Preview notes fixture');
  await newPreviewEvent.getByLabel('Notes', { exact: true }).fill('First note');
  await newPreviewEvent.getByRole('button', { name: 'Save', exact: true }).click();
  const previewRow = preview.locator(EVENTS).filter({ hasText: 'Preview notes fixture' }).first();
  const saved = preview.getByText('Event saved', { exact: true });
  await expect(saved).toBeVisible();
  await previewRow.click();
  const existingPreviewEvent = preview.getByRole('dialog', { name: 'Edit event' });
  // A ten-second success notice used to intercept every action in the sheet footer.
  await expect(saved).toBeHidden({ timeout: 2000 });
  await existingPreviewEvent.getByRole('button', { name: 'Cancel', exact: true }).click({ timeout: 2000 });
  await expect(existingPreviewEvent).toBeHidden();
  await previewRow.click();
  await expect(existingPreviewEvent.getByLabel('Notes', { exact: true })).toHaveValue('First note');
  await existingPreviewEvent.getByLabel('Notes', { exact: true }).fill('Revised note');
  await preview.keyboard.press('Escape');
  await expect(existingPreviewEvent).toBeHidden();
  await navigate('Mail');
  await navigate('Calendar');
  await preview.getByRole('button', { name: 'Resume event draft', exact: true }).click();
  await expect(existingPreviewEvent.getByLabel('Notes', { exact: true })).toHaveValue('Revised note');
  await existingPreviewEvent.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(saved).toBeVisible();
  await previewRow.click();
  await expect(saved).toBeHidden({ timeout: 2000 });
  await expect(existingPreviewEvent.getByLabel('Notes', { exact: true })).toHaveValue('Revised note');
  await existingPreviewEvent.getByRole('button', { name: 'Delete', exact: true }).click({ timeout: 2000 });
  await preview.getByRole('dialog', { name: /^Delete/ }).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(previewRow).toHaveCount(0);
  await expect(preview.getByText('Event deleted', { exact: true })).toBeVisible();
  await preview.getByRole('button', { name: 'New event', exact: true }).click();
  await expect(preview.getByText('Event deleted', { exact: true })).toBeHidden({ timeout: 2000 });
  await newPreviewEvent.getByRole('button', { name: 'Cancel', exact: true }).click({ timeout: 2000 });
  await preview.close();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
