import type { Locator, Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';

// why: a build of its own over e2e/fixtures/coach-outline (e2e/frozen-plan.ts). The coach has written weeks 2, 5 and 6. Three outlines: 12-21 (week 8 off; row to week 9, 400 dropped), since replaced; 12-22 (week 11 away; Fran to week 12), ended on 12-23; 01-03 (week 7 away, week 10 off; intents for 6, 7, 8 and 10; the week 10 test to week 11), which stands. A rewrite of week 5 failed on 12-30, and week 6 was written on 01-01 with no day for Diane or for two tests both called Grace
const today = '2027-01-05';
const standing = '/coach/2027-01-03-w07-outline';
const replaced = '/coach/2026-12-21-w08-outline';
const phone = { width: 390, height: 844 };
const tablet = { width: 1024, height: 768 };
const desk = { width: 1440, height: 900 };

const outlineOf = (page: Page, week: number) => page.getByRole('region', { name: new RegExp(`outline, week ${week}$`) }).filter({ visible: true });
const anyOutline = (page: Page) => page.getByText("Coach's outline", { exact: true }).filter({ visible: true });
const pane = (page: Page) => page.getByRole('complementary', { name: 'Selected' });
const selectWeek = async (page: Page, week: number) => {
	await page.getByRole('grid', { name: 'Weeks and days' }).getByRole('button', { name: new RegExp(`^(Week )?${week}\\b`) }).first().click();
	await expect(pane(page).getByRole('heading', { name: new RegExp(`^Week ${week} `) })).toBeVisible();
};

const expectFits = (page: Page, where: string) =>
	expect.poll(() => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth), `${where}: pixels wider than the screen`).toBeLessThanOrEqual(0);

async function expectTargets(links: Locator): Promise<void> {
	expect(await links.count()).toBeGreaterThan(0);
	for (const link of await links.all()) {
		const box = (await link.boundingBox())!;
		expect(Math.min(box.width, box.height), await link.innerText()).toBeGreaterThanOrEqual(44);
	}
}

// why: the same week without its outline is the same page with the section taken out of the layout; anything above it that moves was pushed by it
async function expectNothingAboveMoves(outline: Locator, above: Locator): Promise<void> {
	const tops = () => above.evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().y)));
	const withOutline = await tops();
	expect(withOutline.length).toBeGreaterThan(2);
	const last = (await above.last().boundingBox())!;
	expect((await outline.boundingBox())!.y, 'below what is always there').toBeGreaterThanOrEqual(last.y + last.height - 1);
	const section = (await outline.elementHandle())!;
	await section.evaluate((el) => ((el as HTMLElement).style.display = 'none'));
	expect(await tops()).toEqual(withOutline);
	await section.evaluate((el) => ((el as HTMLElement).style.display = ''));
}

test.describe('on the phone', () => {
	test.use({ viewport: phone, hasTouch: true });

	test('Today has one coach row, "Coach outlined weeks 6, 7, 8 and 10", with the marks of the trip and the days off; it opens the update and is then gone (rules out an outline left off Today, or a failure or the ended line in its place)', async ({ page }) => {
		await openOn(page, today);
		const row = page.getByRole('link', { name: /^Coach / }).filter({ visible: true });
		await expect(row).toHaveCount(1);
		await expect(row).toContainText('Coach outlined weeks 6, 7, 8 and 10');
		for (const kind of ['away', 'off']) await expect(row.locator(`[data-mark="${kind}"]`)).toHaveCount(1);
		await row.click();
		await expect(page).toHaveURL(new RegExp(`${standing}$`));
		await expect(page.getByRole('heading', { level: 1, name: 'Outlined weeks 6, 7, 8 and 10' })).toBeVisible();
		await page.goto('/');
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(row).toHaveCount(0);
	});

	test('the feed tells each outline by its state, newest first, with no row for the ended line, and the write of week 6 says three tests were left out (rules out three outlines that all look current)', async ({ page }, testInfo) => {
		await openOn(page, today, '/coach');
		const rows = page.getByRole('region', { name: /^Week \d+$/ }).getByRole('link');
		await expect(rows).toHaveText([
			/Outlined weeks 6, 7, 8 and 10.*Most Improved WOD #3 to week 11/s,
			/Wrote week 6.*3 tests left out/s,
			/Wrote week 5/,
			/Outlined weeks 11–12.*Ended Wed Dec 23/s,
			/Outlined weeks 8–9.*Replaced/s
		]);
		await expectFits(page, 'feed');
		await expectTargets(rows);
		await captureEvidence(page, testInfo, 'feed-390');
	});

	test('the failed rewrite of week 5, with week 6 written after it, is in the feed to Sunday and gone on Monday (rules out judging it by the build date, or hiding it once a later week is written)', async ({ page }) => {
		const failed = page.getByRole('link', { name: /Couldn't rewrite Thu–Sat/ });
		await openOn(page, '2027-01-03', '/coach');
		await expect(failed).toHaveCount(1);
		await openOn(page, '2027-01-04', '/coach');
		await expect(page.getByRole('link', { name: /Wrote week 6/ })).toBeVisible();
		await expect(failed).toHaveCount(0);
	});

	test('the page of an outline: each cause with its week, each intent opening its own week on Plan, the moved test with both weeks, and no Open week button (rules out a page that only repeats the row)', async ({ page }, testInfo) => {
		await openOn(page, today, standing);
		const record = page.getByRole('region', { name: 'From your record' });
		await expect(record).toContainText(/Mon, Tue, Wed, Thu\s*Away · Week 7/);
		await expect(record).toContainText(/Couldn’t make it · Week 10/);
		await expect(page.getByRole('region', { name: 'Tests', exact: true })).toContainText(/Most Improved WOD #3\s*Week 10 → 11/);
		await expect(page.getByRole('link', { name: /Open week/ })).toHaveCount(0);
		const weeks = page.getByRole('region', { name: 'Weeks ahead' }).getByRole('link');
		await expect(weeks).toHaveText([/Week 6/, /Week 7/, /Week 8/, /Week 10/]);
		await expectTargets(weeks);
		await expectFits(page, 'update');
		await captureEvidence(page, testInfo, 'update-390');
		await weeks.nth(3).click();
		await expect(page).toHaveURL(/\/week\?w=10$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Week 10 of 13' })).toBeVisible();
	});

	test('the page of a week that left out Diane and two tests both called Grace names all three, opened from the feed and by its address (rules out rows keyed by test id, which the server renders and the browser throws on)', async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		const leftOut = page.getByRole('region', { name: 'Tests left out' });
		await openOn(page, today, '/coach');
		await page.getByRole('link', { name: /Wrote week 6/ }).click();
		await expect(leftOut).toHaveText(/^\s*Tests left out\s*Diane\s*Grace\s*Grace\s*$/);
		await page.reload();
		await expect(leftOut).toHaveText(/^\s*Tests left out\s*Diane\s*Grace\s*Grace\s*$/);
		expect(errors).toEqual([]);
	});

	test('week 8 on Plan shows, below its days, the standing intent, then the row and the 400 that an older outline moved; nothing above it moves (rules out the replaced intent, a forgotten move, or an outline that pushes the days down)', async ({ page }, testInfo) => {
		await openOn(page, today, '/week?w=8');
		const outline = outlineOf(page, 8);
		await expect(outline).toHaveText(/Coach's outline\s*Start the anchor using.*5k row\s*To week 9\s*400 m run\s*Dropped\s*$/s);
		await expectNothingAboveMoves(outline, page.locator('h1, main .days > *').filter({ visible: true }));
		await expectFits(page, 'week 8');
		await expectTargets(outline.getByRole('link'));
		await captureEvidence(page, testInfo, 'week-390');
		await outline.getByRole('link', { name: /Start the anchor/ }).click();
		await expect(page).toHaveURL(new RegExp(`${standing}$`));
	});

	test('week 9 has only the arriving row, which opens the outline that sent it; week 11 only the test of week 10 (rules out a replaced intent, Fran sent off by a cancelled trip, or a dead row)', async ({ page }) => {
		await openOn(page, today, '/week?w=11');
		await expect(outlineOf(page, 11)).toHaveText(/^\s*Coach's outline\s*Most Improved WOD #3\s*From week 10\s*$/);
		await openOn(page, today, '/week?w=9');
		await expect(outlineOf(page, 9)).toHaveText(/^\s*Coach's outline\s*5k row\s*From week 8\s*$/);
		await outlineOf(page, 9).getByRole('link').click();
		await expect(page).toHaveURL(new RegExp(`${replaced}$`));
	});

	test('a written week (6) the standing outline has an intent for, a week only a cancelled trip spoke of (12) and one nothing spoke of (13) show no outline (rules out an outline on every week ahead)', async ({ page }) => {
		for (const week of [6, 12, 13]) {
			await openOn(page, today, `/week?w=${week}`);
			await expect(page.getByRole('heading', { level: 1, name: `Week ${week} of 13` })).toBeVisible();
			await expect(anyOutline(page), `week ${week}`).toHaveCount(0);
		}
	});
});

for (const size of [tablet, desk]) {
	test(`at ${size.width} the pane of week 8 shows the outline below the week's numbers, its link keeps a chevron, is 44 px tall and opens the update, and nothing above it moves; a written week shows none (rules out a link that looks like a pane selection, or an outline above the numbers)`, async ({ page }, testInfo) => {
		await page.setViewportSize(size);
		await openOn(page, today);
		await selectWeek(page, 6);
		await expect(anyOutline(page)).toHaveCount(0);
		await selectWeek(page, 8);
		const outline = pane(page).getByRole('region', { name: /outline, week 8$/ });
		await expect(outline).toHaveText(/Start the anchor using.*To week 9.*Dropped\s*$/s);
		await expectNothingAboveMoves(outline, pane(page).locator('h2, dl > div'));
		const link = outline.getByRole('link');
		await expect(link).toHaveCount(1);
		await expect(link.locator('svg')).toBeVisible();
		await expectTargets(link);
		await expectFits(page, 'pane');
		await captureEvidence(page, testInfo, `pane-${size.width}`);
		await link.click();
		await expect(page).toHaveURL(new RegExp(`${standing}$`));
		await expectFits(page, 'update');
		await captureEvidence(page, testInfo, `update-${size.width}`);
		await page.goto('/coach');
		await expect(page.getByRole('link', { name: /Outlined weeks 6, 7, 8 and 10/ })).toBeVisible();
		await expectFits(page, 'feed');
		await captureEvidence(page, testInfo, `feed-${size.width}`);
	});
}
