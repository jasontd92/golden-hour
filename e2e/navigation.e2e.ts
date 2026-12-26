import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const tab = (page: Page, name: string) => nav(page).getByRole('link', { name, exact: true });

const parents: [string, string][] = [
	['/', 'Today'],
	['/week', 'Plan'],
	['/day/2026-12-08', 'Plan'],
	['/rules', 'Plan'],
	['/progress', 'Progress'],
	['/progress/benchmarks/fran', 'Progress'],
	['/progress/lifts', 'Progress'],
	['/sync', 'Today']
];

for (const [path, parent] of parents) {
	test(`${path} shows Today, Plan and Progress with icons, and marks ${parent} by its filled icon`, async ({ page }) => {
		await openOn(page, '2026-12-07', path);
		await expect(nav(page).getByRole('link')).toHaveText(['Today', 'Plan', 'Progress']);
		await expect(nav(page).locator('svg')).toHaveCount(3);
		await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(1);
		await expect(tab(page, parent)).toHaveAttribute('aria-current', 'page');
		await expect(tab(page, parent).locator('svg.filled')).toHaveCount(1);
		await expect(nav(page).locator('svg.filled')).toHaveCount(1);
	});
}

test('a pushed screen has a back control at its top left, and tab screens do not', async ({ page }) => {
	for (const path of ['/day/2026-12-08', '/rules', '/sync', '/progress/lifts/back-squat']) {
		await openOn(page, '2026-12-07', path);
		const back = page.getByRole('link', { name: /^Back to / });
		await expect(back).toBeVisible();
		const box = (await back.boundingBox())!;
		const title = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
		expect(box.x).toBeLessThan(40);
		expect(box.y + box.height).toBeLessThanOrEqual(title.y);
	}
	for (const path of ['/', '/week', '/progress']) {
		await openOn(page, '2026-12-07', path);
		await expect(page.getByRole('link', { name: /^Back to / })).toHaveCount(0);
	}
});

test('a day opened from Plan goes back to Plan, and one opened from search goes back to Today', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-07', '/week');
	await page.getByRole('link', { name: /Press \+ Upper volume/ }).click();
	await expect(page).toHaveURL(/\/day\/2026-12-10$/);
	await expect(tab(page, 'Plan')).toHaveAttribute('aria-current', 'page');
	await captureEvidence(page, testInfo, 'day-from-plan');
	await page.getByRole('link', { name: 'Back to Plan' }).click();
	await expect(page).toHaveURL(/\/week$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Week 2 of 13' })).toBeVisible();

	await tab(page, 'Today').click();
	await expect(page).toHaveURL(/\/$/);
	await expect(tab(page, 'Today')).toHaveAttribute('aria-current', 'page');
	await page.getByRole('searchbox', { name: 'Search this evolution' }).fill('Deadlift + Fran');
	await expect(page.getByRole('list', { name: 'Search results' }).getByRole('link').first()).toContainText('Deadlift + Fran');
	await page.getByRole('searchbox', { name: 'Search this evolution' }).press('Enter');
	await expect(page).toHaveURL(/\/day\/2027-02-12$/);
	await page.getByRole('link', { name: 'Back to Today' }).click();
	await expect(page).toHaveURL(/\/$/);
});

test('a day opened by its address goes back to Plan', async ({ page }) => {
	await openOn(page, '2026-12-07', '/day/2026-12-08');
	await page.getByRole('link', { name: 'Back to Plan' }).click();
	await expect(page).toHaveURL(/\/week$/);
});

for (const [path, label] of [
	['/', 'Search this evolution'],
	['/week', 'Search this evolution'],
	['/progress', 'Search your history']
] as const) {
	test(`${path} searches from a field with a magnifier in the header, and Enter opens the first result`, async ({ page }, testInfo) => {
		await openOn(page, '2026-12-07', path);
		const field = page.getByRole('searchbox', { name: label });
		await expect(page.getByRole('search').locator('svg')).toBeVisible();
		await field.fill('Fran');
		const results = page.getByRole('list', { name: 'Search results' }).getByRole('link');
		await expect(results.first()).toContainText('Fran');
		await captureEvidence(page, testInfo, `search-${path === '/' ? 'today' : path.slice(1)}`);
		await field.press('Enter');
		await expect(page.getByRole('heading', { level: 1, name: /Fran/ })).toBeVisible();
		await expect(page.getByRole('link', { name: /^Back to / })).toBeVisible();
	});
}

test.describe('at 320 px', () => {
	test.use({ viewport: { width: 320, height: 640 } });

	for (const path of ['/', '/week', '/progress', '/day/2026-12-08', '/progress/benchmarks/fran']) {
		test(`nothing in the header overlaps the title on ${path}`, async ({ page }) => {
			await openOn(page, '2026-12-07', path);
			const search = page.getByRole('search');
			const back = page.getByRole('link', { name: /^Back to / });
			// why: the search field is a dynamic import, drawn after hydration; counted before that, it would be skipped and nothing checked
			await expect(search.or(back)).toBeVisible();
			const title = (await page.getByRole('heading', { level: 1 }).first().boundingBox())!;
			for (const control of [search, back]) {
				if ((await control.count()) === 0) continue;
				const box = (await control.boundingBox())!;
				const apart = box.y + box.height <= title.y || box.x + box.width <= title.x || title.x + title.width <= box.x;
				expect(apart).toBe(true);
				expect(box.x + box.width).toBeLessThanOrEqual(320);
			}
		});
	}
});

test('a Progress search result opened by hash goes back to Progress, and Back is labelled Progress (rules out a label naming Today while Back returns to Progress)', async ({ page }) => {
	await openOn(page, '2026-12-07', '/');
	await tab(page, 'Progress').click();
	await expect(page).toHaveURL(/\/progress$/);
	const field = page.getByRole('searchbox', { name: 'Search your history' });
	await field.fill('Fran');
	await expect(page.getByRole('list', { name: 'Search results' }).getByRole('link').first()).toContainText('Fran');
	await field.press('Enter');
	await expect(page).toHaveURL(/\/progress#/);
	const back = page.getByRole('link', { name: /^Back to / });
	await expect(back).toHaveAccessibleName('Back to Progress');
	await back.click();
	await expect(page).toHaveURL(/\/progress$/);
	await expect(page.getByRole('link', { name: /^Back to / })).toHaveCount(0);
});

test('Plan reaches Rules and Sync from quiet links at its top; Today does not show them (rules out Rules reachable only through time off, or Sync only mid-session)', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-07', '/week');
	await captureEvidence(page, testInfo, 'plan-entries');
	await page.getByRole('link', { name: 'Rules', exact: true }).click();
	await expect(page).toHaveURL(/\/rules$/);
	await page.getByRole('link', { name: 'Back to Plan' }).click();
	await page.getByRole('link', { name: 'Sync', exact: true }).click();
	await expect(page).toHaveURL(/\/sync$/);
	await openOn(page, '2026-12-07', '/');
	await expect(page.getByRole('link', { name: 'Rules', exact: true })).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Sync', exact: true })).toHaveCount(0);
});

test('a set waiting without a token puts the sync glyph in the header of Today and Plan, linking to Sync (rules out the glyph only in session mode)', async ({ page }) => {
	await openOn(page, '2026-12-07', '/log/2026-12-07');
	await page.getByRole('button', { name: 'Done' }).first().click();
	// why: "0 of 3 sets done" is on screen before the tap, so only the saved panel says the set was written; leaving sooner can lose it
	await expect(page.getByTestId('saved')).toBeVisible();
	for (const path of ['/', '/week', '/progress']) {
		await openOn(page, '2026-12-07', path);
		await expect(page.getByRole('link', { name: 'Not synced' }), path).toBeVisible();
	}
	await page.getByRole('link', { name: 'Not synced' }).click();
	await expect(page).toHaveURL(/\/sync$/);
	await expect(page.getByText('Not synced: enter your sync token.')).toBeVisible();
});
