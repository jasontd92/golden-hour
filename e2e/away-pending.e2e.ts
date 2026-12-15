import type { Locator, Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { seedLog } from './seed-log.ts';
import { servedPlan, servedSession } from './served-plan.ts';
import { equipment } from '../src/lib/domain/locations.ts';

// why: "away, not yet planned" (DESIGN-SYSTEM.md §2): a stay set in the app whose place differs from the plan's session draws the away pin broken; a stay that matches, or a coach-planned away day, draws it whole

const shiftDays = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short' });
const weekRow = (page: Page, date: string) => page.locator('main .row').filter({ hasText: new RegExp(`^${weekday(date)}`) });
const awayMark = (scope: Page | Locator) => scope.locator('[data-mark="away"]');
// why: the broken outline is a dashed stroke on the pin's path; "none" is a solid stroke
const pinDash = (mark: Locator) => mark.locator('svg path').first().evaluate((el) => getComputedStyle(el).strokeDasharray);

async function expectBrokenPin(mark: Locator, what: string): Promise<void> {
	await expect(mark, what).toHaveCount(1);
	await expect(mark, what).toHaveAttribute('data-pending', /.*/);
	await expect.poll(() => pinDash(mark), what).not.toBe('none');
}

async function expectPending(mark: Locator, what: string): Promise<void> {
	await expectBrokenPin(mark, what);
	await expect(mark, what).toHaveAccessibleName(/plan not yet updated/);
}

async function expectPlain(mark: Locator, what: string): Promise<void> {
	await expect(mark, what).toHaveCount(1);
	await expect(mark, what).not.toHaveAttribute('data-pending');
	await expect.poll(() => pinDash(mark), what).toBe('none');
	await expect(mark, what).not.toHaveAccessibleName(/not yet/);
}

// why: the first week the coach plans away from home (head-coach week 2: Dec 8-9 running paths, Dec 10 Globo gym, Dec 11 home)
const firstAway = servedSession('a session planned away from home', (s) => s.location !== 'home');
const sameWeek = servedPlan.filter((s) => s.date > firstAway.date && s.date <= shiftDays(firstAway.date, 6));
const secondAway = sameWeek.find((s) => s.location !== 'home');
const laterHome = sameWeek.find((s) => s.location === 'home');
const today = shiftDays(firstAway.date, -1);

// why: a stay at the place the coach planned (matches), and a hotel stay on a home session (differs, so pending); the second away day has no stay
const stays = [
	{ id: '01938a5e-0000-7000-8000-000000000901', kind: 'away', from: firstAway.date, to: firstAway.date, place: firstAway.location, loggedAt: `${today}T08:00:00.000-07:00`, deviceId: 'e2e' },
	{ id: '01938a5e-0000-7000-8000-000000000902', kind: 'away', from: laterHome?.date, to: laterHome?.date, place: 'hotel', loggedAt: `${today}T08:00:00.000-07:00`, deviceId: 'e2e' }
];

async function openWeekWithStays(page: Page, path = '/week'): Promise<void> {
	test.skip(!secondAway || !laterHome, 'the first away week no longer has a second away day and a later home day; re-point this spec');
	await openOn(page, today, path);
	await seedLog(page, stays);
	await openOn(page, today, path);
}

test.describe('claim 1: a stay that differs from the plan draws the pending away mark', () => {
	test('claim 1 on the phone week: the row of a hotel stay on a home session draws the away mark with data-pending, a dashed pin and the name "… plan not yet updated" (rules out the plain pin on a pending day, or a pending word in the name with a solid pin)', async ({ page }) => {
		await openWeekWithStays(page);
		await expectPending(awayMark(weekRow(page, laterHome!.date)), 'pending row');
		await expect(awayMark(weekRow(page, laterHome!.date))).toHaveAccessibleName(new RegExp(equipment.hotel.name));
	});

	test('claim 1 on the Day screen: the place line of a hotel stay on a home session draws the away mark with data-pending, a dashed pin and the name "plan not yet updated" (rules out the broken pin on the week only, or a Day mark named just "Away")', async ({ page }) => {
		await openWeekWithStays(page, `/day/${laterHome?.date}`);
		await expect(page.getByText(/still planned for .+ until the coach rewrites it/i)).toBeVisible();
		await expectPending(awayMark(page), 'Day place line');
	});
});

test.describe('claim 2: a stay that matches the plan, or a coach-planned away day, draws the plain away mark', () => {
	test('claim 2 on the phone week: a stay at the coach’s planned place and a coach-planned away day with no stay draw the plain pin (no data-pending, solid), beside a pending day that draws the broken one (rules out pending on every stay set in the app, or on every away day)', async ({ page }) => {
		await openWeekWithStays(page);
		await expectPlain(awayMark(weekRow(page, firstAway.date)), 'stay matching the plan');
		await expectPlain(awayMark(weekRow(page, secondAway!.date)), 'coach-planned, no stay');
		await expectPending(awayMark(weekRow(page, laterHome!.date)), 'pending row in the same week');
	});

	test('claim 2 on the Day screen: a stay matching the plan and a coach-planned away day draw the plain pin on the place line, while a pending day draws the broken one (rules out the Day screen drawing every stay pending)', async ({ page }) => {
		await openWeekWithStays(page, `/day/${firstAway.date}`);
		await expectPlain(awayMark(page), 'stay matching the plan');
		await openOn(page, today, `/day/${secondAway!.date}`);
		await expectPlain(awayMark(page), 'coach-planned, no stay');
		await openOn(page, today, `/day/${laterHome!.date}`);
		// why: the pending day's name is claim 1's; here it only marks the contrast
		await expectBrokenPin(awayMark(page), 'pending day');
	});
});

test('evidence: a phone week at 390 x 844 with a pending and a plain away day', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await openWeekWithStays(page);
	await expect(awayMark(weekRow(page, laterHome!.date))).toHaveAttribute('data-pending', /.*/);
	await expect(awayMark(weekRow(page, firstAway.date))).not.toHaveAttribute('data-pending');
	await captureEvidence(page, testInfo, 'week-away-pending-and-plain-390x844');
});
