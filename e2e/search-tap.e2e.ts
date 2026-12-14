import { expect, test } from './test.ts';
import { openOn } from './clock.ts';

// why: iPhone WebKit does not focus a tapped link, so a list that closes on the field's blur is gone before the click lands; only a real tap from a focused field reproduces that

for (const [path, scope] of [
	['/', 'Today'],
	['/week', 'Plan']
] as const) {
	test(`on ${scope}, tapping an evolution search result opens its day (rules out the list closing on the field's blur before the tap's click lands)`, async ({ page }) => {
		await openOn(page, '2026-12-07', path);
		const field = page.getByRole('searchbox', { name: 'Search this evolution' });
		await field.tap();
		await field.fill('Deadlift + Fran');
		const result = page.getByRole('list', { name: 'Search results' }).getByRole('link').first();
		await expect(result).toContainText('Deadlift + Fran');
		await expect(field).toBeFocused();
		await result.tap();
		await expect(page).toHaveURL(/\/day\/2027-02-12$/);
		await expect(page.getByRole('heading', { level: 1, name: /Fran/ })).toBeVisible();
		await expect(page.getByRole('link', { name: `Back to ${scope === 'Plan' ? 'Plan' : 'Today'}` })).toBeVisible();
	});
}

test("on Progress, tapping a history search result opens it (rules out the list closing on the field's blur before the tap's click lands)", async ({ page }) => {
	await openOn(page, '2026-12-07', '/progress');
	const field = page.getByRole('searchbox', { name: 'Search your history' });
	await field.tap();
	await field.fill('Fran');
	const result = page.getByRole('list', { name: 'Search results' }).getByRole('link').first();
	await expect(result).toContainText('Fran');
	await expect(field).toBeFocused();
	await result.tap();
	await expect(page).toHaveURL(/\/progress#/);
	await expect(page.getByRole('heading', { level: 1, name: /Fran/ })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Back to Progress' })).toBeVisible();
});
