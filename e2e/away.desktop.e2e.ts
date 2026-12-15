import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { servedPlan, servedSession } from './served-plan.ts';
import { seedLog } from './seed-log.ts';
import { equipment } from '../src/lib/domain/locations.ts';

const pane = (page: Page) => page.getByRole('complementary', { name: 'Selected' });
const grid = (page: Page) => page.getByRole('grid', { name: 'Weeks and days' });
const cell = (page: Page, name: RegExp) => grid(page).getByRole('button', { name });
const sheet = (page: Page) => page.getByRole('dialog');
const where = (page: Page) => pane(page).getByRole('button', { name: 'Where', exact: true });
const keyWords = (page: Page) => page.locator('.key > span');

// why: head-coach week 2 plans Dec 8-10 away from home
const plannedAway = servedSession('a session planned away from home', (s) => s.location !== 'home');
const cellDate = (date: string) =>
	new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '');

test('claim 1 on desktop: the plan pane offers Where for today and a future day, not a past one, and its sheet asks the day’s question (rules out Where on the phone only)', async ({ page }) => {
	await openOn(page, '2026-12-14');
	await expect(where(page)).toBeVisible();
	await cell(page, /^Tue Dec 8, /).click();
	await expect(pane(page).getByRole('button', { name: 'Time off', exact: true })).toBeVisible();
	await expect(where(page)).toHaveCount(0);
	await cell(page, /^Wed Dec 16, /).click();
	await where(page).click();
	await expect(sheet(page).getByRole('heading', { level: 2 })).toHaveText('Where will you be, Wed Dec 16?');
	for (const p of Object.values(equipment)) await expect(sheet(page).getByRole('button', { name: new RegExp(`^${p.name}`) })).toContainText(p.summary);
});

test('claim 2 on desktop: a hotel stay over Dec 16-18 draws the away mark, named for the hotel, in each of those grid cells and not the next; the key lists Away (rules out the grid ignoring stays)', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-14');
	await cell(page, /^Wed Dec 16, /).click();
	await where(page).click();
	await sheet(page).getByRole('button', { name: /^Hotel gym/ }).click();
	// why: updated (oracle): the last day is tapped on the strip, not typed behind Until
	await sheet(page).getByRole('group', { name: 'Last day there', exact: true }).getByRole('button', { name: 'Fri Dec 18', exact: true }).click();
	await sheet(page).getByRole('button', { name: 'Done', exact: true }).click();
	await expect(sheet(page)).toHaveCount(0);
	await expect(pane(page).getByText(/^Hotel gym\s*·\s*Dec 16 – 18$/)).toBeVisible();
	for (const day of ['Wed Dec 16', 'Thu Dec 17', 'Fri Dec 18']) {
		const mark = cell(page, new RegExp(`^${day}, `)).locator('[data-mark="away"]');
		await expect(mark, day).toHaveCount(1);
		await expect(mark, day).toHaveAccessibleName(/Hotel gym/);
	}
	await expect(cell(page, /^Sat Dec 19, /).locator('[data-mark="away"]')).toHaveCount(0);
	await expect(keyWords(page).filter({ hasText: /^Away$/ })).toHaveCount(1);
	await captureEvidence(page, testInfo, 'plan-away');
});

// why: amended claim 2 (desktop grid only): a dense cell holds two marks beside its label, so a day with a state mark (done, in progress, not logged, off) draws that state and not away; its name still says where
const cellOf = (page: Page, day: string) => cell(page, new RegExp(`^${day}, `));
const markIn = (page: Page, day: string, kind: string) => cellOf(page, day).locator(`[data-mark="${kind}"]`);
const shiftDays = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const lastPlannedAway = servedPlan.filter((s) => s.location !== 'home').map((s) => s.date).toSorted().at(-1)!;
const awayKey = (page: Page) => keyWords(page).filter({ hasText: /^Away$/ });

test('claim 2 on desktop (amended): a day the coach planned away, still to come, draws the away mark naming its place, and the key lists Away (rules out hiding away on every coach-planned day)', async ({ page }) => {
	await openOn(page, shiftDays(plannedAway.date, -1));
	const mark = markIn(page, cellDate(plannedAway.date), 'away');
	await expect(mark).toHaveCount(1);
	await expect(mark).toHaveAccessibleName(new RegExp(equipment[plannedAway.location].name));
	await expect(awayKey(page)).toHaveCount(1);
});

test('claim 2 on desktop (amended): a not-logged, done, in-progress or off away day draws its state mark (and hard) but no away mark, and its name still says "away at <place>"; the stay’s planned days still draw away (rules out three marks in the 5 x 800 m cell, and hiding away on planned days too)', async ({ page }) => {
	const coachAway = (date: string) => servedPlan.find((s) => s.date === date)?.location;
	test.skip(coachAway('2026-12-08') !== 'outdoor' || coachAway('2026-12-09') !== 'outdoor' || coachAway('2026-12-10') !== 'globo', 'Dec 8-10 are no longer planned away as before; re-point this spec');
	await openOn(page, '2026-12-14');
	await seedLog(page, [
		// why: Wed Dec 9 (5 x 800 m, hard, Running paths) saved is the cell whose label broke at 1440 with three marks
		{ id: '01938a5e-0000-7000-8000-000000000881', kind: 'session', sessionDate: '2026-12-09', rpe: 8, loggedAt: '2026-12-09T17:00:00.000-07:00', deviceId: 'e2e' },
		// why: one press set on Thu Dec 10 (Globo gym) and no save leaves the day in progress
		{ id: '01938a5e-0000-7000-8000-000000000882', sessionId: 'evo5-w02-thu', sessionDate: '2026-12-10', blockIndex: 1, prescriptionIndex: 0, setIndex: 0, movement: 'shoulder_press', load: 90, reps: 5, loggedAt: '2026-12-10T17:00:00.000-07:00', deviceId: 'e2e' },
		{ id: '01938a5e-0000-7000-8000-000000000883', kind: 'away', from: '2026-12-16', to: '2026-12-18', place: 'hotel', loggedAt: '2026-12-14T08:00:00.000-07:00', deviceId: 'e2e' },
		{ id: '01938a5e-0000-7000-8000-000000000884', kind: 'timeOff', from: '2026-12-17', to: '2026-12-17', reason: 'sick', loggedAt: '2026-12-14T08:05:00.000-07:00', deviceId: 'e2e' }
	]);
	await openOn(page, '2026-12-14');

	const covered: [day: string, state: string, place: string][] = [
		['Tue Dec 8', 'open', equipment.outdoor.name],
		['Wed Dec 9', 'done', equipment.outdoor.name],
		['Thu Dec 10', 'partial', equipment.globo.name],
		['Thu Dec 17', 'off', equipment.hotel.name]
	];
	for (const [day, state, place] of covered) {
		await expect(markIn(page, day, state), day).toHaveCount(1);
		await expect(markIn(page, day, 'away'), day).toHaveCount(0);
		await expect(cellOf(page, day), day).toHaveAccessibleName(new RegExp(`away at ${place}`));
	}
	await expect(markIn(page, 'Wed Dec 9', 'hard')).toHaveCount(1);
	await expect(cellOf(page, 'Wed Dec 9').locator('[data-mark]')).toHaveCount(2);

	for (const day of ['Wed Dec 16', 'Fri Dec 18']) {
		await expect(markIn(page, day, 'away'), day).toHaveCount(1);
		await expect(markIn(page, day, 'away'), day).toHaveAccessibleName(/Hotel gym/);
	}
	await expect(awayKey(page)).toHaveCount(1);
});

test('claim 2 on desktop (amended): once every away day carries a state mark the grid draws no away mark and the key drops Away (rules out the key listing Away for a mark it no longer draws)', async ({ page }) => {
	// why: the day after the last coach-planned away day, every one of them is past and not logged
	await openOn(page, shiftDays(lastPlannedAway, 1));
	await expect(cellOf(page, cellDate(lastPlannedAway))).toHaveAccessibleName(/away at /);
	await expect(grid(page).locator('[data-mark="away"]')).toHaveCount(0);
	await expect(awayKey(page)).toHaveCount(0);
	await expect(keyWords(page).filter({ hasText: /^Hard$/ })).toHaveCount(1);
});

test('amended claim A on desktop: a day the coach planned away, with no stay, names its place in the pane with the away mark and a quiet Change that opens the Where sheet, and offers no Where (rules out the old pane that showed nothing and offered Where)', async ({ page }, testInfo) => {
	const name = equipment[plannedAway.location].name;
	await openOn(page, plannedAway.date);
	await cellOf(page, cellDate(plannedAway.date)).click();
	await expect(pane(page).locator('[data-mark="away"]').first()).toBeVisible();
	await expect(pane(page).getByText(new RegExp(`^${name}$`)).first()).toBeVisible();
	await expect(where(page)).toHaveCount(0);
	const change = pane(page).getByRole('button', { name: 'Change', exact: true });
	await expect(change).toBeVisible();
	await captureEvidence(page, testInfo, 'pane-planned-away');
	await change.click();
	await expect(sheet(page).getByRole('heading', { level: 2 })).toHaveText(/^Where will you be, /);
});

test('amended claim D on desktop: a hotel stay on a home session names its cell "away at Hotel gym, plan not yet updated"; a planned-away day’s cell is not pending (rules out the old "not yet planned for" wording, or the pending words on every away cell)', async ({ page }) => {
	test.skip(servedPlan.find((s) => s.date === '2026-12-16')?.location !== 'home', 'Dec 16 is no longer a home session; re-point this spec');
	await openOn(page, '2026-12-14');
	await seedLog(page, [
		{ id: '01938a5e-0000-7000-8000-000000000885', kind: 'away', from: '2026-12-16', to: '2026-12-16', place: 'hotel', loggedAt: '2026-12-14T08:00:00.000-07:00', deviceId: 'e2e' }
	]);
	await openOn(page, '2026-12-14');
	await expect(cellOf(page, 'Wed Dec 16')).toHaveAccessibleName(/away at Hotel gym, plan not yet updated/);
	await expect(cellOf(page, 'Wed Dec 16')).not.toHaveAccessibleName(/not yet planned for/);

	await openOn(page, plannedAway.date);
	await expect(cellOf(page, cellDate(plannedAway.date))).toHaveAccessibleName(new RegExp(`away at ${equipment[plannedAway.location].name}`));
	await expect(cellOf(page, cellDate(plannedAway.date))).not.toHaveAccessibleName(/not yet/);
});
