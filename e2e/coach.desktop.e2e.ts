import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';

// why: the frozen coach history of e2e/fixtures/coach, as in e2e/coach.e2e.ts
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const rulesBox = async (page: Page) => {
	const rules = nav(page).getByRole('link', { name: 'Rules', exact: true });
	await expect(rules).toBeVisible();
	return rules.boundingBox();
};

test('at 1440 the nav has a Coach link beside Rules that opens Coach with the Plan tab highlighted, and Rules keeps its exact box on /week, /coach and an update (DESIGN.md §1.11 and §1.8; rules out a destination the desktop cannot reach, or a nav that shifts on the new screens)', async ({ page }) => {
	await openOn(page, '2026-12-10', '/week');
	const home = await rulesBox(page);
	const coach = nav(page).getByRole('link', { name: 'Coach', exact: true });
	await expect(coach).toBeVisible();
	await coach.click();
	await expect(page).toHaveURL(/\/coach$/);
	await expect(nav(page).getByRole('link', { name: 'Plan', exact: true })).toHaveAttribute('aria-current', 'page');
	expect(await rulesBox(page), '/coach').toEqual(home);

	await page.getByRole('main').getByRole('link', { name: /Rewrote Tue–Sat/ }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Rewrote Tue–Sat' })).toBeVisible();
	expect(await rulesBox(page), 'the update').toEqual(home);
});

test('desktop shows no coach row on its default screen: the row is the phone\'s Today (DESIGN-SYSTEM §1; rules out the row leaking into the plan pane)', async ({ page }) => {
	await openOn(page, '2026-12-10', '/');
	await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
	await expect(page.getByRole('link', { name: /^Coach rewrote/ }).filter({ visible: true })).toHaveCount(0);
});
