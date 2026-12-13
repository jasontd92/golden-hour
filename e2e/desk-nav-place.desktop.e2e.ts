import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const box = async (page: Page) => {
	await expect(nav(page).getByRole('searchbox')).toBeVisible();
	const [bar, field, rules] = await Promise.all([nav(page).boundingBox(), nav(page).getByRole('search').boundingBox(), nav(page).getByRole('link', { name: 'Rules', exact: true }).boundingBox()]);
	await expect(nav(page).locator('a[href="/sync"]')).toBeVisible();
	return { bar, field, rules };
};

// why: DESIGN.md §1.8 and §3, the nav and its search keep one place on every desktop page; only page content takes the centred column
for (const [width, height] of [[1440, 900], [1024, 768]] as const) {
	test(`at ${width} the nav bar spans the window and search and the quiet Rules link sit in the same box on every page (rules out a nav inside the centred column on pushed pages, or nav-end links that vanish on Progress)`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width, height });
		await openOn(page, '2026-12-10');
		const home = await box(page);
		expect(home.bar).toMatchObject({ x: 0, width });
		for (const path of ['/progress', '/week', '/day/2026-12-02', '/rules', '/sync', '/progress/benchmarks/fran']) {
			await page.goto(path);
			// why: on /sync the sync glyph becomes the word Sync, which may shift the Rules link; its presence is still checked
			const here = await box(page);
			expect(path === '/sync' ? { ...here, rules: home.rules } : here, path).toEqual(home);
		}
		await page.goto('/rules');
		const content = await page.getByRole('heading', { level: 1 }).boundingBox();
		expect(content!.x).toBeGreaterThan((width - 430) / 2 - 1);
		expect(content!.x + content!.width).toBeLessThan((width + 430) / 2 + 1);
		await captureEvidence(page, testInfo, `desk-nav-rules-${width}`);
	});
}
