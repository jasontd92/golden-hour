import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { servedSession } from './served-plan.ts';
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
	await sheet(page).getByRole('button', { name: 'Until', exact: true }).click();
	await sheet(page).getByLabel(/last day/i).fill('2026-12-18');
	await sheet(page).getByLabel(/last day/i).blur();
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

test('claim 2 on desktop: a session the coach planned away draws the away mark naming its place, and the key lists Away exactly when the grid draws one (rules out a key entry for a mark not drawn)', async ({ page }) => {
	await openOn(page, '2026-12-14');
	const mark = cell(page, new RegExp(`^${cellDate(plannedAway.date)}, `)).locator('[data-mark="away"]');
	await expect(mark).toHaveCount(1);
	await expect(mark).toHaveAccessibleName(new RegExp(equipment[plannedAway.location].name));
	const drawn = await grid(page).locator('[data-mark="away"]').count();
	await expect(keyWords(page).filter({ hasText: /^Away$/ })).toHaveCount(drawn > 0 ? 1 : 0);
});
