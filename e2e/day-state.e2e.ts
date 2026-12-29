import type { Page } from '@playwright/test';
import { expect, openDisclosure, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';

const primaries = (page: Page) => page.locator('.button.primary').filter({ visible: true });
const strip = (page: Page) => page.getByRole('list', { name: 'Last 7 days' });
const timeOff = (page: Page) => page.getByRole('button', { name: 'Time off', exact: true });

async function takeOff(page: Page, reason: string): Promise<void> {
	await timeOff(page).click();
	await page.getByRole('dialog').getByRole('button', { name: reason, exact: true }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Not sure yet' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click();
	await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('Today with six sessions unlogged in the last week shows seven days under the header, six of them open rings, and no sentence of weekdays (rules out the old "… not logged" line)', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-12');
	const days = strip(page).getByRole('listitem');
	await expect(days).toHaveCount(7);
	await expect(strip(page).getByRole('link')).toHaveCount(6);
	await expect(strip(page).locator('[data-mark="open"]')).toHaveCount(6);
	await expect(page.getByText(/not logged$/)).toHaveCount(0);
	const header = (await page.locator('header').first().boundingBox())!;
	expect((await strip(page).boundingBox())!.y).toBeGreaterThan(header.y + header.height - 1);
	await captureEvidence(page, testInfo, 'today-open-days');

	await strip(page).getByRole('link', { name: /^Tue Dec 8, / }).click();
	await expect(page).toHaveURL('/day/2026-12-08');
	await expect(page.getByRole('link', { name: 'Log it', exact: true })).toBeInViewport();
});

test('the strip is hidden when nothing in the last week is open (rules out an always-on strip)', async ({ page }) => {
	await openOn(page, '2026-12-01');
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await expect(timeOff(page)).toBeVisible();
	await expect(strip(page)).toHaveCount(0);
});

test('Today\'s kicker names the weekday, the week of the plan and its phase (rules out a bare weekday)', async ({ page }) => {
	await openOn(page, '2026-12-12');
	await expect(page.locator('header .kicker').first()).toHaveText('Saturday · Week 2 · Leader');
	await openOn(page, '2026-12-13');
	await expect(page.getByRole('heading', { level: 1, name: 'Rest' })).toBeVisible();
	await expect(page.locator('header .kicker').first()).toHaveText('Sunday · Week 2 · Leader');
});

for (const [when, today, path, title] of [
	['a past day', '2026-12-12', '/day/2026-12-08', 'Why no session, Tue Dec 8?'],
	['today', '2026-12-12', '/', 'Taking Sat Dec 12 off?'],
	['a future day', '2026-12-12', '/day/2026-12-16', 'Taking Wed Dec 16 off?']
] as const) {
	test(`on ${when} the entry reads "Time off" and the sheet's title asks a question naming the day (rules out Missed or Skip)`, async ({ page }, testInfo) => {
		await openOn(page, today, path);
		await expect(page.getByRole('button', { name: /^(Missed|Skip|Did it)$/ })).toHaveCount(0);
		await timeOff(page).click();
		await expect(page.getByRole('dialog').getByRole('heading', { level: 2 })).toHaveText(title);
		await page.getByRole('dialog').getByRole('button', { name: 'Sick', exact: true }).click();
		await expect(page.getByRole('dialog').getByRole('heading', { level: 2 })).toHaveText('Sick, for how long?');
		await captureEvidence(page, testInfo, `time-off-sheet-${path === '/' ? 'today' : path.slice(5)}`);
	});
}

test('a past day not logged shows its state in the header and Log it without scrolling at 390 × 844 (rules out the state below empty space)', async ({ page }, testInfo) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await openOn(page, '2026-12-12', '/day/2026-12-08');
	const header = page.locator('header').first();
	await expect(header.getByText(/min · Planned RPE 3 · Not logged$/)).toBeVisible();
	await expect(header.locator('[data-mark="open"]')).toHaveCount(1);
	const logIt = page.getByRole('link', { name: 'Log it', exact: true });
	await expect(logIt).toBeInViewport();
	await expect(logIt).toHaveAttribute('href', '/log/2026-12-08');
	await expect(primaries(page)).toHaveCount(1);
	await captureEvidence(page, testInfo, 'day-not-logged');
});

test('each day state shows exactly one primary, the one DESIGN.md §4 gives it (rules out a second accent button, or the wrong verb)', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-12', '/day/2026-12-16');
	await expect(timeOff(page)).toBeVisible();
	await expect(primaries(page)).toHaveCount(0);

	await openOn(page, '2026-12-12');
	await expect(primaries(page)).toHaveText(['Start']);

	await openOn(page, '2026-12-12', '/day/2026-12-08');
	await expect(primaries(page)).toHaveText(['Log it']);

	await openOn(page, '2026-12-13');
	await expect(page.getByRole('heading', { level: 1, name: 'Rest' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Add activity', exact: true })).toBeVisible();
	await expect(primaries(page)).toHaveCount(0);

	await openOn(page, '2026-12-01');
	const { block } = { block: (await openDisclosure(page, /^Pull-ups/)).locator('xpath=../..') };
	await block.getByRole('button', { name: 'Mark done', exact: true }).click();
	await expect(page.locator('header').first().getByText('In progress')).toBeVisible();
	await expect(page.locator('header').first().locator('[data-mark="partial"]')).toHaveCount(1);
	await expect(primaries(page)).toHaveText(['Continue']);
	await expect(timeOff(page)).toHaveCount(0);
	await captureEvidence(page, testInfo, 'today-in-progress');

	await openOn(page, '2026-12-12');
	await takeOff(page, 'Sick');
	await expect(page.locator('header').first().getByText(/min · Sick$/)).toBeVisible();
	await expect(primaries(page)).toHaveText(['I’m back']);
	await expect(page.getByRole('button', { name: 'Change', exact: true })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Rules', exact: true })).toBeVisible();
	await primaries(page).click();
	await expect(primaries(page)).toHaveText(['Start']);
});

test('a hard session on Today carries a one-line key for the hard mark (rules out an unexplained amber dot)', async ({ page }) => {
	await openOn(page, '2026-12-02');
	await expect(page.locator('main .key')).toHaveText('Hard effort');
	await openOn(page, '2026-12-12');
	await expect(page.getByRole('heading', { level: 1, name: 'Long run' })).toBeVisible();
	await expect(page.locator('main .key')).toHaveCount(0);
});
