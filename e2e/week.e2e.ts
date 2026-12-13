import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';

const effort = 'rgb(245, 181, 74)';

// why: re-pointed from week 2 to week 1 when the head coach replaced week 2; week 1 is behind the athlete, so no coach rewrites it
test('Week lists seven days with today highlighted and Sunday as rest', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-02', '/week');
	await expect(page.getByRole('heading', { level: 1, name: 'Week 1 of 13' })).toBeVisible();
	await expect(page.getByText('Nov 30 – Dec 6')).toBeVisible();
	const rows = page.locator('main .row');
	await expect(rows).toHaveCount(7);
	await expect(rows.last()).toHaveText(/Sun\s*Rest/);
	const today = page.locator('[aria-current="date"]');
	await expect(today).toHaveText(/Wed\s*4 x 4 min/);
	await expect(today.getByText('Wed')).toHaveCSS('color', 'rgb(47, 216, 198)');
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
