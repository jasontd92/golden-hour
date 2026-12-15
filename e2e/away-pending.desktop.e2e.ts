import type { Locator, Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { seedLog } from './seed-log.ts';
import { servedPlan, servedSession } from './served-plan.ts';
import { equipment } from '../src/lib/domain/locations.ts';

// why: "away, not yet planned" (DESIGN-SYSTEM.md §2) on the desktop grid and its key

const grid = (page: Page) => page.getByRole('grid', { name: 'Weeks and days' });
const shiftDays = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const cellDate = (date: string) =>
	new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '');
const cell = (page: Page, date: string) => grid(page).getByRole('button', { name: new RegExp(`^${cellDate(date)}, `) });
const awayIn = (page: Page, date: string) => cell(page, date).locator('[data-mark="away"]');
const keyEntry = (page: Page, word: string) => page.locator('.key > span').filter({ hasText: new RegExp(`^${word}$`) });
// why: the broken outline is a dashed stroke on the pin's path; "none" is a solid stroke
const pinDash = (mark: Locator) => mark.locator('svg path').first().evaluate((el) => getComputedStyle(el).strokeDasharray);

async function expectPending(mark: Locator, what: string): Promise<void> {
	await expect(mark, what).toHaveCount(1);
	await expect(mark, what).toHaveAttribute('data-pending', /.*/);
	await expect.poll(() => pinDash(mark), what).not.toBe('none');
}

async function expectPlain(mark: Locator, what: string): Promise<void> {
	await expect(mark, what).toHaveCount(1);
	await expect(mark, what).not.toHaveAttribute('data-pending');
	await expect.poll(() => pinDash(mark), what).toBe('none');
}

// why: head-coach week 2 plans Dec 8-10 away (running paths, Globo gym) and Dec 11 at home
const firstAway = servedSession('a session planned away from home', (s) => s.location !== 'home');
const sameWeek = servedPlan.filter((s) => s.date > firstAway.date && s.date <= shiftDays(firstAway.date, 6));
const secondAway = sameWeek.find((s) => s.location !== 'home');
const laterHome = sameWeek.find((s) => s.location === 'home');
const lastPlannedAway = servedPlan.filter((s) => s.location !== 'home').map((s) => s.date).toSorted().at(-1)!;
const futureHome = servedSession('a home session after the last coach-planned away day', (s) => s.location === 'home' && s.date > shiftDays(lastPlannedAway, 1));
const before = shiftDays(firstAway.date, -1);
const away = (n: number, date: string | undefined, place: string, today: string) => ({
	id: `01938a5e-0000-7000-8000-00000000091${n}`,
	kind: 'away',
	from: date,
	to: date,
	place,
	loggedAt: `${today}T08:00:00.000-07:00`,
	deviceId: 'e2e'
});

async function seeded(page: Page, today: string, stays: Record<string, unknown>[]): Promise<void> {
	await openOn(page, today);
	await seedLog(page, stays);
	await openOn(page, today);
	await expect(grid(page)).toBeVisible();
}

const needWeek = () => test.skip(!secondAway || !laterHome, 'the first away week no longer has a second away day and a later home day; re-point this spec');

test('claim 1 on the desktop grid: a future hotel stay on a home session draws the away mark with data-pending and a dashed pin, named "… plan not yet updated"; once the day is past and not logged the cell draws the not-logged mark and no away mark (rules out the grid drawing every away day whole, or the pending pin crowding a cell that has another state mark)', async ({ page }) => {
	needWeek();
	await seeded(page, before, [away(1, laterHome?.date, 'hotel', before)]);
	await expectPending(awayIn(page, laterHome!.date), 'pending cell');
	await expect(awayIn(page, laterHome!.date)).toHaveAccessibleName(new RegExp(`${equipment.hotel.name}.*plan not yet updated`));

	await openOn(page, shiftDays(laterHome!.date, 1));
	await expect(cell(page, laterHome!.date).locator('[data-mark="open"]')).toHaveCount(1);
	await expect(awayIn(page, laterHome!.date)).toHaveCount(0);
});

test('claim 2 on the desktop grid: a stay at the coach’s planned place and a coach-planned away day with no stay draw the plain pin (no data-pending, solid), in the same grid as a pending cell (rules out pending on every stay set in the app)', async ({ page }) => {
	needWeek();
	await seeded(page, before, [away(2, firstAway.date, firstAway.location, before), away(3, laterHome?.date, 'hotel', before)]);
	await expectPlain(awayIn(page, firstAway.date), 'stay matching the plan');
	await expectPlain(awayIn(page, secondAway!.date), 'coach-planned, no stay');
	await expect(awayIn(page, firstAway.date)).not.toHaveAccessibleName(/not yet/);
	await expectPending(awayIn(page, laterHome!.date), 'pending cell in the same week');
});

test.describe('claim 3: the key lists each away form exactly when the grid draws it', () => {
	test('"Not yet planned" is listed, with the pending pin, exactly while a cell draws the pending pin: absent with only coach-planned away, present beside Away once a pending stay is drawn, absent again once that stay hides behind a not-logged mark (rules out one Away entry for both forms, a key that always lists both, or a key built from the stays rather than the marks drawn)', async ({ page }) => {
		needWeek();
		await openOn(page, before);
		await expect(grid(page).locator('[data-mark="away"]:not([data-pending])').first()).toBeVisible();
		await expect(grid(page).locator('[data-mark="away"][data-pending]')).toHaveCount(0);
		await expect(keyEntry(page, 'Away')).toHaveCount(1);
		await expect(keyEntry(page, 'Not yet planned'), 'only coach-planned away drawn').toHaveCount(0);

		await seedLog(page, [away(5, laterHome?.date, 'hotel', before)]);
		await openOn(page, before);
		await expect(keyEntry(page, 'Away')).toHaveCount(1);
		await expectPlain(keyEntry(page, 'Away').locator('[data-mark="away"]'), 'Away key');
		await expect(keyEntry(page, 'Not yet planned')).toHaveCount(1);
		await expectPending(keyEntry(page, 'Not yet planned').locator('[data-mark="away"]'), 'Not yet planned key');

		await openOn(page, shiftDays(laterHome!.date, 1));
		await expect(cell(page, laterHome!.date).locator('[data-mark="open"]')).toHaveCount(1);
		await expect(grid(page).locator('[data-mark="away"][data-pending]')).toHaveCount(0);
		await expect(keyEntry(page, 'Not yet planned'), 'pending stay hidden behind not logged').toHaveCount(0);
	});

	test('Away is listed exactly while a cell draws the plain pin: with only a pending stay drawn the key lists "Not yet planned" and not Away (rules out Away listed for any away pin, pending or not)', async ({ page }) => {
		const today = shiftDays(lastPlannedAway, 1);
		await seeded(page, today, [away(6, futureHome.date, 'hotel', today)]);
		await expectPending(awayIn(page, futureHome.date), 'pending cell');
		await expect(grid(page).locator('[data-mark="away"]')).toHaveCount(1);
		await expect(keyEntry(page, 'Not yet planned')).toHaveCount(1);
		await expect(keyEntry(page, 'Away')).toHaveCount(0);
	});
});

test('evidence: the desktop grid at 1440 x 900 with a pending and a plain away day', async ({ page }, testInfo) => {
	needWeek();
	await page.setViewportSize({ width: 1440, height: 900 });
	await seeded(page, before, [away(8, firstAway.date, firstAway.location, before), away(9, laterHome?.date, 'hotel', before)]);
	await expect(awayIn(page, laterHome!.date)).toHaveAttribute('data-pending', /.*/);
	await expect(awayIn(page, firstAway.date)).not.toHaveAttribute('data-pending');
	await captureEvidence(page, testInfo, 'plan-away-pending-and-plain-1440x900');
});
