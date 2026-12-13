import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';

const effort = 'rgb(245, 181, 74)';

// why: re-pointed from week 2 to week 1 when the head coach replaced week 2; week 1 is behind the athlete, so no coach rewrites it
test('Week lists seven days with today highlighted and Sunday as rest', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-02', '/week');
	await expect(page.getByRole('heading', { level: 1, name: 'Week 1 of 13' })).toBeVisible();
	await expect(page.getByText('Nov 30 – Dec 6 · Leader')).toBeVisible();
	const rows = page.locator('main .row');
	await expect(rows).toHaveCount(7);
	await expect(rows.last()).toHaveText(/Sun\s*Rest/);
	const today = page.locator('[aria-current="date"]');
	await expect(today).toHaveText(/Wed\s*4 x 4 min/);
	await expect(today.getByText('Wed')).toHaveCSS('color', 'rgb(47, 216, 198)');
	await expect(today.getByText('Wed')).toHaveCSS('box-shadow', /rgb\(47, 216, 198\)/);
	const hard = page.getByRole('img', { name: 'Hard effort' });
	await expect(hard).toHaveCount(2);
	for (const dot of await hard.all()) await expect(dot).toHaveCSS('background-color', effort);
	await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Plan' })).toHaveAttribute('aria-current', 'page');
	await captureEvidence(page, testInfo, 'week');
});

test('week 1 starts on the dropped Monday, shown as rest', async ({ page }) => {
	await openOn(page, '2026-12-01', '/week');
	await expect(page.getByRole('heading', { level: 1, name: 'Week 1 of 13' })).toBeVisible();
	const rows = page.locator('main .row');
	await expect(rows).toHaveCount(7);
	await expect(rows.first()).toHaveText(/Mon\s*Rest/);
	await expect(rows.nth(1)).toHaveText(/Tue\s*Press \+ Pull-ups/);
});

// why: re-pointed from week 2 to week 1 when the head coach replaced week 2; week 1 is behind the athlete, so no coach rewrites it
test("tapping a day opens that day's session, and today's row opens Today", async ({ page }) => {
	await openOn(page, '2026-12-02', '/week');
	await page.getByRole('link', { name: /Deadlift \+ Metcon/ }).click();
	await expect(page).toHaveURL(/\/day\/2026-12-04$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Deadlift + Metcon' })).toBeVisible();
	await expect(page.getByText('Friday, Dec 4')).toBeVisible();

	await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Plan' }).click();
	await page.getByRole('link', { name: /4 x 4 min/ }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByRole('heading', { level: 1, name: '4 x 4 min' })).toBeVisible();
});

const stamp = { loggedAt: '2026-12-04T08:00:00.000-07:00', deviceId: 'e2e' };

async function seed(page: Page, records: Record<string, unknown>[]): Promise<void> {
	await page.evaluate(
		(seeded) =>
			new Promise<void>((done, fail) => {
				const open = indexedDB.open('golden-hour-log', 1);
				open.onupgradeneeded = () => {
					open.result.createObjectStore('records', { keyPath: 'id' }).createIndex('pending', 'pending');
				};
				open.onerror = () => fail(open.error);
				open.onsuccess = () => {
					const tx = open.result.transaction('records', 'readwrite');
					for (const record of seeded) tx.objectStore('records').put({ id: record['id'], pending: 1, record: { ...record, revision: 1 } });
					tx.oncomplete = () => {
						open.result.close();
						done();
					};
				};
			}),
		records
	);
}

const row = (page: Page, day: string) => page.locator('main .row').filter({ hasText: new RegExp(`^${day}`) });

// why: DESIGN.md §4 Day; one week holding done (saved), in progress (a set, no save), not logged, off (sick) and planned
test('Week draws each day state as a mark, with no status words (rules out "Done", "Partly done" or "Not logged" text in the rows)', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-04', '/week');
	await seed(page, [
		{ id: '01938a5e-0000-7000-8000-000000000601', kind: 'session', sessionDate: '2026-12-01', rpe: 7, ...stamp },
		{ id: '01938a5e-0000-7000-8000-000000000602', sessionDate: '2026-12-02', blockIndex: 0, prescriptionIndex: 0, setIndex: 0, movement: 'back_squat', reps: 5, ...stamp },
		{ id: '01938a5e-0000-7000-8000-000000000603', kind: 'timeOff', from: '2026-12-04', to: '2026-12-04', reason: 'sick', ...stamp }
	]);
	await page.reload();
	await expect(row(page, 'Tue').locator('[data-mark="done"]')).toHaveCount(1);
	await expect(row(page, 'Wed').locator('[data-mark="partial"]')).toHaveCount(1);
	await expect(row(page, 'Thu').locator('[data-mark="open"]')).toHaveCount(1);
	await expect(row(page, 'Fri').locator('[data-mark="off"]')).toHaveCount(1);
	await expect(row(page, 'Fri').getByRole('img', { name: 'Sick' })).toBeVisible();
	await expect(row(page, 'Sat').locator('[data-mark]:not([data-mark="hard"])')).toHaveCount(0);
	await expect(page.locator('main')).not.toContainText(/Done|In progress|Partly|Not logged|Sick/);
	await expect(row(page, 'Fri').getByText('Fri')).toHaveCSS('box-shadow', /rgb\(47, 216, 198\)/);
	await expect(row(page, 'Thu').getByText('Thu')).toHaveCSS('box-shadow', 'none');
	await captureEvidence(page, testInfo, 'week-states');
});

test('Next and previous step through weeks with the URL, week 1 has no previous, and This week comes back (rules out stepping below week 1, or no way home)', async ({ page }) => {
	await openOn(page, '2026-12-04', '/week');
	const steps = page.getByRole('navigation', { name: 'Weeks' });
	await expect(steps.getByRole('link', { name: /Previous week/ })).toHaveCount(0);
	await expect(steps.getByRole('link', { name: 'This week' })).toHaveCount(0);
	const next = steps.getByRole('link', { name: 'Next week, week 2' });
	const nextBox = (await next.boundingBox())!;
	await next.click();
	await expect(page).toHaveURL('/week?w=2');
	await expect(page.getByRole('heading', { level: 1, name: 'Week 2 of 13' })).toBeVisible();
	await expect(page.getByText('Dec 7 – 13 · Leader')).toBeVisible();
	await expect(page.locator('[aria-current="date"]')).toHaveCount(0);
	const after = (await steps.getByRole('link', { name: 'Next week, week 3' }).boundingBox())!;
	expect(Math.abs(after.x + after.width - (nextBox.x + nextBox.width))).toBeLessThan(1);
	await steps.getByRole('link', { name: 'Previous week, week 1' }).click();
	await expect(page).toHaveURL('/week?w=1');
	await expect(page.getByRole('heading', { level: 1, name: 'Week 1 of 13' })).toBeVisible();
	await page.goBack();
	await expect(page.getByRole('heading', { level: 1, name: 'Week 2 of 13' })).toBeVisible();
	await steps.getByRole('link', { name: 'This week' }).click();
	await expect(page).toHaveURL('/week');
	await expect(page.getByRole('heading', { level: 1, name: 'Week 1 of 13' })).toBeVisible();
	await expect(page.locator('[aria-current="date"]')).toHaveText(/Fri/);
});

test('/week?w=5 opens week 5 directly, and a week past the plan clamps to 13 with no next (rules out ignoring the query, or an empty week)', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-04', '/week?w=5');
	await expect(page.getByRole('heading', { level: 1, name: 'Week 5 of 13' })).toBeVisible();
	await expect(page.getByText('Dec 28 – Jan 3 · Leader')).toBeVisible();
	await expect(page.locator('main .row')).toHaveCount(7);
	await expect(page.getByRole('navigation', { name: 'Weeks' }).getByRole('link', { name: 'This week' })).toBeVisible();
	await captureEvidence(page, testInfo, 'week-5');

	await openOn(page, '2026-12-04', '/week?w=99');
	await expect(page.getByRole('heading', { level: 1, name: 'Week 13 of 13' })).toBeVisible();
	await expect(page.getByText(/· Retest$/)).toBeVisible();
	await expect(page.getByRole('navigation', { name: 'Weeks' }).getByRole('link', { name: /Next week/ })).toHaveCount(0);
});
