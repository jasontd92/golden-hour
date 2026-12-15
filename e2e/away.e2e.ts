import type { Page } from '@playwright/test';
import { createClient } from '@libsql/client';
import { expect, openDisclosure, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { seedLog } from './seed-log.ts';
import { servedPlan, servedSession } from './served-plan.ts';
import { e2eDbUrl, e2eSyncToken } from './sync-env.ts';
import { equipment } from '../src/lib/domain/locations.ts';

// why: the five places the coach plans for, as the coach's equipment list names and describes them
const places = [equipment.home, equipment.rec, equipment.globo, equipment.hotel, equipment.outdoor];

const where = (page: Page) => page.getByRole('button', { name: 'Where', exact: true });
const sheet = (page: Page) => page.getByRole('dialog');
const place = (page: Page, name: string) => sheet(page).getByRole('button', { name: new RegExp(`^${name}`) });
const weekRow = (page: Page, day: string) => page.locator('main .row').filter({ hasText: new RegExp(`^${day}`) });
// why: the stay line is the place, then its span; the claim fixes what it names, not the spacing around the separator
const stayLine = (name: string, span = '.+') => new RegExp(`^${name}\\s*·\\s*${span}$`);
const change = (page: Page) => page.getByRole('button', { name: 'Change', exact: true });
const awayMark = (scope: Page | ReturnType<Page['locator']>) => scope.locator('[data-mark="away"]');

// why: a strip day is named "<Ddd> <Mon D>", as the Where sheet's second step names it
const dayName = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '');
const strip = (page: Page) => sheet(page).getByRole('group', { name: 'Last day there', exact: true });
const stripDay = (page: Page, date: string) => strip(page).getByRole('button', { name: dayName(date), exact: true });
const laterField = (page: Page) => sheet(page).locator('input[type="date"]');

// why: a day with no stay offers Where; a day the coach already planned away offers Change instead (amended claim A). The last day is tapped on the strip (claim: days are picked on a calendar, not typed)
async function setStay(page: Page, name: string, lastDay?: string, opener: (page: Page) => ReturnType<Page['locator']> = where): Promise<void> {
	await opener(page).click();
	await place(page, name).click();
	if (lastDay) {
		await stripDay(page, lastDay).click();
		await expect(stripDay(page, lastDay)).toHaveAttribute('aria-pressed', 'true');
	}
	await sheet(page).getByRole('button', { name: 'Done', exact: true }).click();
	await expect(sheet(page)).toHaveCount(0);
}

// why: a coach session planned away from home (head-coach week 2 has Dec 8-10 at the running paths and the globo gym)
const plannedAway = servedSession('a session planned away from home', (s) => s.location !== 'home');
const plannedHome = servedSession('a home session in the same week as the away one', (s) => s.location === 'home' && s.date > plannedAway.date && s.date.slice(0, 8) === plannedAway.date.slice(0, 8));
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short' });

test.describe('claim 1: a quiet Where on days from today on opens the place sheet', () => {
	test('a future Day screen offers a quiet Where whose sheet asks "Where will you be, Wed Dec 16?" and lists the five places with what each has (rules out a form, free text, or a place list missing one)', async ({ page }, testInfo) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await expect(where(page)).toBeVisible();
		await expect(where(page)).not.toHaveClass(/primary/);
		await where(page).click();
		await expect(sheet(page).getByRole('heading', { level: 2 })).toHaveText('Where will you be, Wed Dec 16?');
		for (const p of places) {
			await expect(place(page, p.name), p.name).toBeVisible();
			await expect(place(page, p.name), p.name).toContainText(p.summary);
		}
		await expect(sheet(page).getByRole('textbox')).toHaveCount(0);
		await captureEvidence(page, testInfo, 'where-sheet');
	});

	test('Today offers Where too (rules out Where on the Day screen only)', async ({ page }) => {
		await openOn(page, '2026-12-14');
		await expect(where(page)).toBeVisible();
	});

	test('picking a place saves a one-day stay at once (its first day pressed on the strip), then offers Undo and Done; the saved stay shows on the day (rules out a save that waits for a confirm)', async ({ page }, testInfo) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await where(page).click();
		await place(page, 'Hotel gym').click();
		// why: updated (oracle) for the strip: One day / Until are gone; the one-day stay now shows as its first day pressed
		await expect(stripDay(page, '2026-12-16')).toHaveAttribute('aria-pressed', 'true');
		await expect(sheet(page).getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
		await expect(sheet(page).getByRole('button', { name: 'Done', exact: true })).toBeVisible();
		await captureEvidence(page, testInfo, 'where-length');
		await page.reload();
		await expect(page.getByText(stayLine('Hotel gym', 'Wed Dec 16'))).toBeVisible();
		await expect(page.getByRole('button', { name: 'Change', exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: /^Remove/ })).toBeVisible();
	});

	test('Undo in the sheet removes the stay it just saved, and Where is offered again (rules out Undo only closing the sheet)', async ({ page }) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await where(page).click();
		await place(page, 'Hotel gym').click();
		await sheet(page).getByRole('button', { name: 'Undo', exact: true }).click();
		await expect(sheet(page)).toHaveCount(0);
		await expect(page.getByText(/^Hotel gym/)).toHaveCount(0);
		await expect(where(page)).toBeVisible();
		await page.reload();
		await expect(page.getByText(/^Hotel gym/)).toHaveCount(0);
	});

	test('the last day can be set no more than 92 days on (rules out an open-ended or year-long stay)', async ({ page }) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await where(page).click();
		await place(page, 'Hotel gym').click();
		// why: updated (oracle): the date field now sits under "Later than <last strip day>", not behind Until
		await openDisclosure(sheet(page), 'Later than Dec 29');
		await expect(laterField(page)).toHaveAccessibleName('Last day there');
		await expect(laterField(page)).toHaveAttribute('min', '2026-12-16');
		await expect(laterField(page)).toHaveAttribute('max', '2027-03-17');
	});

	test('a past day, a day with time off and a day with a saved session do not offer Where (rules out Where on every day)', async ({ page }) => {
		await openOn(page, '2026-12-14', '/day/2026-12-08');
		await expect(page.getByRole('button', { name: 'Time off', exact: true })).toBeVisible();
		await expect(where(page)).toHaveCount(0);

		await seedLog(page, [
			{ id: '01938a5e-0000-7000-8000-000000000871', kind: 'timeOff', from: '2026-12-16', to: '2026-12-16', reason: 'sick', loggedAt: '2026-12-14T08:00:00.000-07:00', deviceId: 'e2e' },
			{ id: '01938a5e-0000-7000-8000-000000000872', kind: 'session', sessionDate: '2026-12-14', rpe: 7, loggedAt: '2026-12-14T08:00:00.000-07:00', deviceId: 'e2e' }
		]);
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await expect(page.locator('header').first().getByText(/Sick$/)).toBeVisible();
		await expect(where(page)).toHaveCount(0);

		await openOn(page, '2026-12-14');
		await expect(page.getByRole('link', { name: 'Review', exact: true })).toBeVisible();
		await expect(where(page)).toHaveCount(0);
	});
});

const fill = (scope: ReturnType<Page['locator']>) => scope.evaluate((el) => getComputedStyle(el).backgroundColor);
const datesFrom = (first: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${first}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));

test.describe('Where days, claim 1: the last day of a stay is tapped on a strip of 14 days', () => {
	test('after a place, the sheet asks "Hotel gym, until when?" over a "Last day there" strip of the 14 days Wed Dec 16 – Tue Dec 29, each at least 44 x 44, with no One day / Until choice and no date field showing (rules out a form, a strip from today rather than the first day, a short strip, or targets under 44)', async ({ page }, testInfo) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await where(page).click();
		await place(page, 'Hotel gym').click();
		await expect(sheet(page).getByRole('heading', { level: 2 })).toHaveText('Hotel gym, until when?');
		const days = strip(page).getByRole('button');
		await expect(days).toHaveCount(14);
		const expected = datesFrom('2026-12-16', 14).map(dayName);
		expect(expected[0]).toBe('Wed Dec 16');
		expect(expected[13]).toBe('Tue Dec 29');
		for (const [i, name] of expected.entries()) {
			await expect(days.nth(i), name).toHaveAccessibleName(name);
			const box = await days.nth(i).boundingBox();
			expect(box?.width, name).toBeGreaterThanOrEqual(44);
			expect(box?.height, name).toBeGreaterThanOrEqual(44);
		}
		await expect(strip(page).locator('[aria-pressed="true"]')).toHaveCount(1);
		await expect(stripDay(page, '2026-12-16')).toHaveAttribute('aria-pressed', 'true');
		await expect(sheet(page).getByRole('button', { name: 'One day', exact: true })).toHaveCount(0);
		await expect(sheet(page).getByRole('button', { name: 'Until', exact: true })).toHaveCount(0);
		await expect(laterField(page)).toBeHidden();
		await captureEvidence(page, testInfo, 'where-strip');
	});

	test('tapping Fri Dec 18 presses Fri only and shows Thu within the range (Sat stays outside); tapping Wed Dec 16 makes it one day again, so Thu leaves the range (rules out marking only the ends, a press that sticks on the old day, or the first day not shortening the stay)', async ({ page }) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await where(page).click();
		await place(page, 'Hotel gym').click();
		const outside = await fill(stripDay(page, '2026-12-19'));
		expect(await fill(stripDay(page, '2026-12-17'))).toBe(outside);

		await stripDay(page, '2026-12-18').click();
		await expect(stripDay(page, '2026-12-18')).toHaveAttribute('aria-pressed', 'true');
		await expect(strip(page).locator('[aria-pressed="true"]')).toHaveCount(1);
		await expect.poll(() => fill(stripDay(page, '2026-12-17'))).not.toBe(outside);
		expect(await fill(stripDay(page, '2026-12-19'))).toBe(outside);

		await stripDay(page, '2026-12-16').click();
		await expect(stripDay(page, '2026-12-16')).toHaveAttribute('aria-pressed', 'true');
		await expect(stripDay(page, '2026-12-18')).toHaveAttribute('aria-pressed', 'false');
		await expect.poll(() => fill(stripDay(page, '2026-12-17'))).toBe(outside);
		await sheet(page).getByRole('button', { name: 'Done', exact: true }).click();
		await page.reload();
		await expect(page.getByText(stayLine('Hotel gym', 'Wed Dec 16'))).toBeVisible();
		await openOn(page, '2026-12-14', '/day/2026-12-17');
		await expect(page.getByText(stayLine('Hotel gym'))).toHaveCount(0);
	});

	test('tapping the last strip day, Tue Dec 29, saves a stay through Dec 29: that Day screen shows it and Wed Dec 30 does not, and the week of Dec 28 marks Mon and Tue only (rules out an off-by-one strip, or a tap that never reaches the saved stay)', async ({ page }) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await setStay(page, 'Hotel gym', '2026-12-29');
		await expect(page.getByText(stayLine('Hotel gym', 'Dec 16 – 29'))).toBeVisible();
		await openOn(page, '2026-12-14', '/day/2026-12-29');
		await expect(page.getByText(stayLine('Hotel gym', 'Dec 16 – 29'))).toBeVisible();
		await openOn(page, '2026-12-14', '/day/2026-12-30');
		await expect(page.getByText(stayLine('Hotel gym'))).toHaveCount(0);
		// why: week 5 of the block (from Mon Nov 30) is Mon Dec 28 – Sat Jan 2, opened by its address with today still Dec 14
		await openOn(page, '2026-12-14', '/week?w=5');
		for (const day of ['Mon', 'Tue']) await expect(awayMark(weekRow(page, day)), day).toHaveAccessibleName(/Hotel gym/);
		await expect(awayMark(weekRow(page, 'Wed'))).toHaveCount(0);
	});

	test('Change on Thu of a Dec 16-18 stay, Whole stay, same place: the strip still starts at the stay’s first day, Wed Dec 16, with Fri Dec 18 pressed (rules out a strip that starts at the day the sheet was opened from)', async ({ page }) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await setStay(page, 'Hotel gym', '2026-12-18');
		await openOn(page, '2026-12-14', '/day/2026-12-17');
		await change(page).click();
		await place(page, 'Hotel gym').click();
		await expect(strip(page).getByRole('button').first()).toHaveAccessibleName('Wed Dec 16');
		await expect(stripDay(page, '2026-12-18')).toHaveAttribute('aria-pressed', 'true');
	});
});

test.describe('Where days, claim 2: a last day beyond the strip is set under "Later than"', () => {
	test('"Later than Dec 29" opens a "Last day there" date field; Fri Jan 8 saves a stay that covers Jan 8 and not Sat Jan 9, and a date past 92 days (Mar 18) leaves the stay as it was (rules out a field the strip hides for good, or one that saves any date)', async ({ page }) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await where(page).click();
		await place(page, 'Hotel gym').click();
		await openDisclosure(sheet(page), 'Later than Dec 29');
		await expect(laterField(page)).toHaveAccessibleName('Last day there');
		await laterField(page).fill('2027-03-18');
		await laterField(page).blur();
		await expect(stripDay(page, '2026-12-16')).toHaveAttribute('aria-pressed', 'true');
		// why: the plan has no Sunday days, so the stay ends on a Friday and is checked against the Saturday after
		await laterField(page).fill('2027-01-08');
		await laterField(page).blur();
		await expect(strip(page).locator('[aria-pressed="true"]')).toHaveCount(0);
		await sheet(page).getByRole('button', { name: 'Done', exact: true }).click();
		await expect(sheet(page)).toHaveCount(0);
		await openOn(page, '2026-12-14', '/day/2027-01-08');
		await expect(page.getByText(stayLine('Hotel gym'))).toBeVisible();
		await openOn(page, '2026-12-14', '/day/2027-01-09');
		await expect(page.getByText(stayLine('Hotel gym'))).toHaveCount(0);
	});
});

test.describe('Where days, claim 3: Change on a day of a longer stay can change the whole stay or just that day', () => {
	const choice = (page: Page) => sheet(page).getByRole('group', { name: 'What to change' });
	// why: the later stay wins on its date by when it was logged; openOn freezes the clock, so the one-day change is made an hour after the stay, as it would be in use, not in a tie
	const anHourLater = async (page: Page, path: string) => {
		await page.clock.setFixedTime(new Date('2026-12-14T10:00:00'));
		await page.goto(path);
	};

	test('from Thu of a Dec 16-18 hotel stay, the sheet offers "Whole stay" (pressed) and "Just Thu"; Rec center under Whole stay moves every day of the stay, and the week marks Wed-Fri as Rec center (rules out the choice missing, Just as the default, or Whole stay changing only the day it was opened from)', async ({ page }, testInfo) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await setStay(page, 'Hotel gym', '2026-12-18');
		await openOn(page, '2026-12-14', '/day/2026-12-17');
		await change(page).click();
		await expect(choice(page).getByRole('button', { name: 'Whole stay', exact: true })).toHaveAttribute('aria-pressed', 'true');
		await expect(choice(page).getByRole('button', { name: 'Just Thu', exact: true })).toHaveAttribute('aria-pressed', 'false');
		await captureEvidence(page, testInfo, 'where-scope');
		await place(page, 'Rec center').click();
		await sheet(page).getByRole('button', { name: 'Done', exact: true }).click();
		for (const date of ['2026-12-16', '2026-12-17', '2026-12-18']) {
			await openOn(page, '2026-12-14', `/day/${date}`);
			await expect(page.getByText(stayLine('Rec center', 'Dec 16 – 18')), date).toBeVisible();
			await expect(page.getByText(/^Hotel gym/), date).toHaveCount(0);
		}
		await openOn(page, '2026-12-14', '/week');
		for (const day of ['Wed', 'Thu', 'Fri']) await expect(awayMark(weekRow(page, day)), day).toHaveAccessibleName(/Rec center/);
	});

	test('Just Thu then Rec center makes Thu a one-day Rec center stay while Wed and Fri keep the hotel stay, on their Day screens and the week marks (rules out Just changing the whole stay, or cutting the stay short)', async ({ page }) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await setStay(page, 'Hotel gym', '2026-12-18');
		await anHourLater(page, '/day/2026-12-17');
		await change(page).click();
		await choice(page).getByRole('button', { name: 'Just Thu', exact: true }).click();
		await expect(choice(page).getByRole('button', { name: 'Just Thu', exact: true })).toHaveAttribute('aria-pressed', 'true');
		await place(page, 'Rec center').click();
		await sheet(page).getByRole('button', { name: 'Done', exact: true }).click();
		await page.reload();
		await expect(page.getByText(stayLine('Rec center', 'Thu Dec 17'))).toBeVisible();
		for (const date of ['2026-12-16', '2026-12-18']) {
			await openOn(page, '2026-12-14', `/day/${date}`);
			await expect(page.getByText(stayLine('Hotel gym', 'Dec 16 – 18')), date).toBeVisible();
		}
		await openOn(page, '2026-12-14', '/week');
		await expect(awayMark(weekRow(page, 'Wed'))).toHaveAccessibleName(/Hotel gym/);
		await expect(awayMark(weekRow(page, 'Thu'))).toHaveAccessibleName(/Rec center/);
		await expect(awayMark(weekRow(page, 'Fri'))).toHaveAccessibleName(/Hotel gym/);
	});

	test('Undo after Just Thu removes only that one-day stay: Thu and its neighbours are back on the hotel stay (rules out Undo deleting the hotel stay, or Just having rewritten it)', async ({ page }) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await setStay(page, 'Hotel gym', '2026-12-18');
		await anHourLater(page, '/day/2026-12-17');
		await change(page).click();
		await choice(page).getByRole('button', { name: 'Just Thu', exact: true }).click();
		await place(page, 'Rec center').click();
		await expect(sheet(page).getByRole('heading', { level: 2 })).toHaveText('Rec center, until when?');
		await sheet(page).getByRole('button', { name: 'Undo', exact: true }).click();
		await expect(sheet(page)).toHaveCount(0);
		await page.reload();
		await expect(page.getByText(stayLine('Hotel gym', 'Dec 16 – 18'))).toBeVisible();
		await expect(page.getByText(/^Rec center/)).toHaveCount(0);
		await openOn(page, '2026-12-14', '/week');
		for (const day of ['Wed', 'Thu', 'Fri']) await expect(awayMark(weekRow(page, day)), day).toHaveAccessibleName(/Hotel gym/);
	});

	test('Change on a one-day stay offers no Whole stay / Just choice (rules out the choice on every Change)', async ({ page }) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await setStay(page, 'Hotel gym');
		await change(page).click();
		await expect(place(page, 'Rec center')).toBeVisible();
		await expect(choice(page)).toHaveCount(0);
		await expect(sheet(page).getByRole('button', { name: /^Just / })).toHaveCount(0);
	});
});

test.describe('claim 2: a stay shows on every day it covers', () => {
	test('a hotel stay Until Fri Dec 18 shows on each Day screen with Change and Remove, and the week view draws the away mark naming the hotel on Wed, Thu and Fri only (rules out marking the first day only)', async ({ page }, testInfo) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await setStay(page, 'Hotel gym', '2026-12-18');
		for (const date of ['2026-12-16', '2026-12-17', '2026-12-18']) {
			await openOn(page, '2026-12-14', `/day/${date}`);
			await expect(page.getByText(stayLine('Hotel gym', 'Dec 16 – 18')), date).toBeVisible();
			await expect(page.getByRole('button', { name: 'Change', exact: true }), date).toBeVisible();
			await expect(page.getByRole('button', { name: /^Remove/ }), date).toBeVisible();
		}
		await openOn(page, '2026-12-14', '/day/2026-12-19');
		await expect(page.getByText(/^Hotel gym/)).toHaveCount(0);

		await openOn(page, '2026-12-14', '/week');
		for (const day of ['Wed', 'Thu', 'Fri']) {
			await expect(awayMark(weekRow(page, day)), day).toHaveCount(1);
			await expect(awayMark(weekRow(page, day)), day).toHaveAccessibleName(/Hotel gym/);
		}
		for (const day of ['Mon', 'Tue', 'Sat']) await expect(awayMark(weekRow(page, day)), day).toHaveCount(0);
		await captureEvidence(page, testInfo, 'week-away');
	});

	test('amended claim B: Remove on the middle day of a hotel stay over Dec 16-18 removes the whole stay, so no day it covered keeps the mark or the stay line (rules out removing only the day it was pressed on, or leaving the marks)', async ({ page }) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await setStay(page, 'Hotel gym', '2026-12-18');
		await openOn(page, '2026-12-14', '/day/2026-12-17');
		await page.getByRole('button', { name: /^Remove/ }).click();
		await expect(page.getByText(stayLine('Hotel gym'))).toHaveCount(0);
		for (const date of ['2026-12-16', '2026-12-17', '2026-12-18']) {
			await openOn(page, '2026-12-14', `/day/${date}`);
			await expect(page.getByText(stayLine('Hotel gym')), date).toHaveCount(0);
			await expect(where(page), date).toBeVisible();
		}
		await openOn(page, '2026-12-14', '/week');
		for (const day of ['Wed', 'Thu', 'Fri']) await expect(awayMark(weekRow(page, day)), day).toHaveCount(0);
	});

	test('amended claim B: Remove is named for the place and the span ("Remove Hotel gym, Dec 16 – 18") (rules out a bare "Remove", or one naming the place only)', async ({ page }) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await setStay(page, 'Hotel gym', '2026-12-18');
		await expect(page.getByRole('button', { name: /^Remove/ })).toHaveAccessibleName(/^Remove Hotel gym\b.*Dec 16 – 18$/);
	});

	test('amended claim B: Remove leaves "Hotel gym removed" with an Undo in place, and Undo restores the stay over the same days and place (rules out a silent remove, or an Undo that restores one day or another place)', async ({ page }, testInfo) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await setStay(page, 'Hotel gym', '2026-12-18');
		await openOn(page, '2026-12-14', '/day/2026-12-17');
		await page.getByRole('button', { name: /^Remove/ }).click();
		await expect(page.getByText(/^Hotel gym removed$/)).toBeVisible();
		const undo = page.getByRole('button', { name: 'Undo', exact: true });
		await expect(undo).toBeVisible();
		await captureEvidence(page, testInfo, 'away-removed-undo');
		await undo.click();
		await expect(page.getByText(stayLine('Hotel gym', 'Dec 16 – 18'))).toBeVisible();
		await expect(page.getByText(/^Hotel gym removed$/)).toHaveCount(0);
		for (const date of ['2026-12-16', '2026-12-17', '2026-12-18']) {
			await openOn(page, '2026-12-14', `/day/${date}`);
			await expect(page.getByText(stayLine('Hotel gym', 'Dec 16 – 18')), date).toBeVisible();
		}
		await openOn(page, '2026-12-14', '/day/2026-12-19');
		await expect(page.getByText(stayLine('Hotel gym'))).toHaveCount(0);
		await openOn(page, '2026-12-14', '/week');
		for (const day of ['Wed', 'Thu', 'Fri']) await expect(awayMark(weekRow(page, day)), day).toHaveAccessibleName(/Hotel gym/);
		for (const day of ['Tue', 'Sat']) await expect(awayMark(weekRow(page, day)), day).toHaveCount(0);
	});

	test('Change reopens the sheet and a new place replaces the old (rules out Change adding a second stay beside the first)', async ({ page }) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await setStay(page, 'Hotel gym');
		await page.getByRole('button', { name: 'Change', exact: true }).click();
		await place(page, 'Rec center').click();
		await sheet(page).getByRole('button', { name: 'Done', exact: true }).click();
		await expect(page.getByText(stayLine('Rec center', 'Wed Dec 16'))).toBeVisible();
		await expect(page.getByText(/^Hotel gym/)).toHaveCount(0);
	});

	test('a stay set to Home draws no away mark (rules out drawing the default)', async ({ page }) => {
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await setStay(page, 'Home');
		// why: fixed (oracle): the stay line sits outside <main>, so a main-scoped check passed whatever the line drew; this checks the line itself
		await expect(page.getByText(stayLine('Home', 'Wed Dec 16'))).toBeVisible();
		await expect(awayMark(page)).toHaveCount(0);
		await openOn(page, '2026-12-14', '/week');
		await expect(awayMark(weekRow(page, 'Wed'))).toHaveCount(0);
	});

	test('a session the coach already planned away from home draws the away mark naming its place, and a home session beside it draws none (rules out marking only stays set in the app)', async ({ page }) => {
		await openOn(page, plannedAway.date, '/week');
		await expect(awayMark(weekRow(page, weekday(plannedAway.date)))).toHaveCount(1);
		await expect(awayMark(weekRow(page, weekday(plannedAway.date)))).toHaveAccessibleName(new RegExp(equipment[plannedAway.location].name));
		await expect(awayMark(weekRow(page, weekday(plannedHome.date)))).toHaveCount(0);
	});
});

test.describe('amended claim A: a day the coach already planned away names its place, with Change', () => {
	test('with no stay set, the planned-away Day screen draws the away mark and names the place, offers a quiet Change that opens the Where sheet, and does not offer Where (rules out the old silence with Where, and Where beside the named place)', async ({ page }, testInfo) => {
		const name = equipment[plannedAway.location].name;
		await openOn(page, plannedAway.date, `/day/${plannedAway.date}`);
		// why: the day's place line sits with its actions under the header, outside <main>; the Day screen draws no other away mark
		await expect(awayMark(page)).toHaveCount(1);
		await expect(awayMark(page)).toBeVisible();
		await expect(page.getByText(new RegExp(`^${name}$`))).toBeVisible();
		await expect(where(page)).toHaveCount(0);
		await expect(change(page)).toBeVisible();
		await expect(change(page)).not.toHaveClass(/primary/);
		await captureEvidence(page, testInfo, 'planned-away-day');
		await change(page).click();
		await expect(sheet(page).getByRole('heading', { level: 2 })).toHaveText(/^Where will you be, /);
	});

	test('a home session in the same week names no place and still offers Where (rules out naming a place on every day)', async ({ page }) => {
		await openOn(page, plannedAway.date, `/day/${plannedHome.date}`);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(awayMark(page)).toHaveCount(0);
		await expect(where(page)).toBeVisible();
	});
});

// why: today (Dec 14) is a home session with a lift; one set logged and no save leaves it in progress
const todaySession = servedSession('a home session with a lift on Mon Dec 14', (s) => s.date === '2026-12-14' && s.location === 'home' && s.blocks.some((b) => b.prescriptions.some((p) => 'lift' in p)));
const liftBlock = todaySession.blocks.findIndex((b) => b.prescriptions.some((p) => 'lift' in p));
const liftPrescription = todaySession.blocks[liftBlock]!.prescriptions.findIndex((p) => 'lift' in p);
const liftName = (todaySession.blocks[liftBlock]!.prescriptions[liftPrescription] as { lift: string }).lift;
const continueAction = (page: Page) => page.getByRole('link', { name: 'Continue', exact: true }).or(page.getByRole('button', { name: 'Continue', exact: true }));

test('amended claim C: a day in progress (a set logged, no save) does not offer Where, on Today or its Day screen (rules out hiding Where only once the session is saved)', async ({ page }) => {
	await openOn(page, '2026-12-14');
	await expect(where(page)).toBeVisible();
	await seedLog(page, [
		{ id: '01938a5e-0000-7000-8000-000000000875', sessionId: todaySession.id, sessionDate: '2026-12-14', blockIndex: liftBlock, prescriptionIndex: liftPrescription, setIndex: 0, movement: liftName, load: 150, reps: 5, loggedAt: '2026-12-14T08:00:00.000-07:00', deviceId: 'e2e' }
	]);
	await openOn(page, '2026-12-14');
	await expect(continueAction(page)).toBeVisible();
	await expect(where(page)).toHaveCount(0);
	await openOn(page, '2026-12-14', '/day/2026-12-14');
	await expect(continueAction(page)).toBeVisible();
	await expect(where(page)).toHaveCount(0);
});

test.describe('amended claim D: the week’s away mark says a pending day’s plan is not yet updated', () => {
	test('a hotel stay on a home session names the mark "… plan not yet updated" (rules out the old "not yet planned for" wording, or no pending word at all)', async ({ page }) => {
		const day = servedPlan.find((s) => s.date === '2026-12-16');
		test.skip(day?.location !== 'home', 'Dec 16 is no longer a home session; re-point this spec');
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await setStay(page, 'Hotel gym');
		await openOn(page, '2026-12-14', '/week');
		await expect(awayMark(weekRow(page, 'Wed'))).toHaveAccessibleName(/Hotel gym.*plan not yet updated/);
		await expect(awayMark(weekRow(page, 'Wed'))).not.toHaveAccessibleName(/not yet planned for/);
	});

	test('a day the coach planned away, with no stay, is not pending (rules out the pending words on every away mark)', async ({ page }) => {
		await openOn(page, plannedAway.date, '/week');
		await expect(awayMark(weekRow(page, weekday(plannedAway.date)))).toHaveCount(1);
		await expect(awayMark(weekRow(page, weekday(plannedAway.date)))).not.toHaveAccessibleName(/not yet/);
	});
});

test.describe('claim 3: a stay that differs from the plan says it is still planned at the plan’s place', () => {
	test('a hotel stay on a home session says it is still planned for Home until the coach rewrites it (rules out silence while the plan is stale)', async ({ page }, testInfo) => {
		const day = servedPlan.find((s) => s.date === '2026-12-16');
		test.skip(day?.location !== 'home', 'Dec 16 is no longer a home session; re-point this spec');
		await openOn(page, '2026-12-14', '/day/2026-12-16');
		await setStay(page, 'Hotel gym');
		await expect(page.getByText(/still planned for Home until the coach rewrites it/i)).toBeVisible();
		await captureEvidence(page, testInfo, 'where-pending');
	});

	test('a stay at the place the coach already planned says nothing more (rules out always showing the pending line)', async ({ page }) => {
		const name = equipment[plannedAway.location].name;
		// why: amended claim A, a planned-away day offers Change rather than Where, so the stay is set through Change
		await openOn(page, plannedAway.date);
		await setStay(page, name, undefined, change);
		await expect(page.getByText(stayLine(name))).toBeVisible();
		await expect(page.getByText(/still planned for/i)).toHaveCount(0);
		await page.getByRole('button', { name: 'Change', exact: true }).click();
		await place(page, 'Hotel gym').click();
		await sheet(page).getByRole('button', { name: 'Done', exact: true }).click();
		await expect(page.getByText(new RegExp(`still planned for ${name} until the coach rewrites it`, 'i'))).toBeVisible();
	});
});

// why: on a day a stay covers the app offers Change, not a second Where, so the overlap arrives as two stored stays (as from another device)
test('claim 4: a one-day Home logged after a hotel run makes that day home, and the run stays on the other days (rules out the first or the longest stay winning)', async ({ page }) => {
	await openOn(page, '2026-12-14', '/week');
	await seedLog(page, [
		{ id: '01938a5e-0000-7000-8000-000000000873', kind: 'away', from: '2026-12-16', to: '2026-12-18', place: 'hotel', loggedAt: '2026-12-14T08:00:00.000-07:00', deviceId: 'e2e' },
		{ id: '01938a5e-0000-7000-8000-000000000874', kind: 'away', from: '2026-12-17', to: '2026-12-17', place: 'home', loggedAt: '2026-12-14T09:00:00.000-07:00', deviceId: 'e2e' }
	]);
	await page.reload();
	await expect(awayMark(weekRow(page, 'Wed'))).toHaveCount(1);
	await expect(awayMark(weekRow(page, 'Thu'))).toHaveCount(0);
	await expect(awayMark(weekRow(page, 'Fri'))).toHaveCount(1);
});

test('claim 6: Time off > Traveling no longer asks what you will have (rules out the gear choice left in the travel sheet)', async ({ page }) => {
	await openOn(page, '2026-12-14', '/day/2026-12-16');
	await page.getByRole('button', { name: 'Time off', exact: true }).click();
	await sheet(page).getByRole('button', { name: 'Traveling', exact: true }).click();
	await sheet(page).getByRole('button', { name: 'Not sure yet' }).click();
	await expect(sheet(page).getByRole('button', { name: 'Done', exact: true })).toBeVisible();
	await expect(sheet(page)).not.toContainText(/What you.ll have/);
	await expect(sheet(page).getByRole('group', { name: /What you.ll have/ })).toHaveCount(0);
});

// why: claim E (refactor): the local store and sync client now load on first use; this proves a stay still waiting on a device that already holds a token leaves on a plain open, with no Sync visit and no new write
test('claim E: a stay waiting to sync on a device that already holds a token reaches the server’s away table on a fresh open of Today (rules out the lazily loaded sync loop never starting at launch)', async ({ page }) => {
	const device = `e2e-open-${crypto.randomUUID()}`;
	await page.addInitScript(([token, id]) => {
		localStorage.setItem('golden-hour.sync-token', token!);
		localStorage.setItem('golden-hour.device-id', id!);
	}, [e2eSyncToken, device]);
	// why: seed from a same-origin page with no app on it (a raw page, not the fixture's, which waits for hydration), so only the next open can push the stay
	const seeder = await page.context().newPage();
	await seeder.goto('/api/sync');
	await seeder.evaluate(
		(record) =>
			new Promise<void>((done, fail) => {
				const open = indexedDB.open('golden-hour-log', 1);
				open.onupgradeneeded = () => open.result.createObjectStore('records', { keyPath: 'id' }).createIndex('pending', 'pending');
				open.onerror = () => fail(open.error);
				open.onsuccess = () => {
					const tx = open.result.transaction('records', 'readwrite');
					tx.objectStore('records').put({ id: record.id, pending: 1, record });
					tx.oncomplete = () => {
						open.result.close();
						done();
					};
					tx.onerror = () => fail(tx.error);
				};
			}),
		{ id: crypto.randomUUID().replace(/^(.{14})./, '$17'), kind: 'away', from: '2026-12-21', to: '2026-12-22', place: 'globo', loggedAt: '2026-12-14T08:00:00.000-07:00', deviceId: device, revision: 1 }
	);
	await seeder.close();
	await openOn(page, '2026-12-14');
	const client = createClient({ url: e2eDbUrl });
	try {
		await expect
			.poll(async () => (await client.execute({ sql: 'SELECT place, from_date, to_date FROM away WHERE device_id = ?', args: [device] })).rows.map((r) => ({ ...r })), { timeout: 15_000 })
			.toEqual([{ place: 'globo', from_date: '2026-12-21', to_date: '2026-12-22' }]);
	} finally {
		client.close();
	}
});

test('claim 5: a stay set on the phone with a sync token reaches the server’s away table (rules out a stay that never leaves the device)', async ({ page }) => {
	await openOn(page, '2026-12-14', '/sync');
	await page.getByRole('textbox', { name: 'Sync token' }).fill(e2eSyncToken);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByPlaceholder('Token saved on this device')).toBeVisible();
	await page.goto('/day/2026-12-16');
	await setStay(page, 'Hotel gym', '2026-12-18');
	const deviceId = await page.evaluate(() => localStorage.getItem('golden-hour.device-id'));
	expect(deviceId).toBeTruthy();
	const client = createClient({ url: e2eDbUrl });
	try {
		await expect
			.poll(async () => (await client.execute({ sql: 'SELECT place, from_date, to_date FROM away WHERE device_id = ?', args: [deviceId!] })).rows.map((r) => ({ ...r })), { timeout: 15_000 })
			.toEqual([{ place: 'hotel', from_date: '2026-12-16', to_date: '2026-12-18' }]);
	} finally {
		client.close();
	}
});
