import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { servedSession } from './served-plan.ts';
import { crossfitTotalDay, franSession, seedLog } from './seed-log.ts';

const benchmarks = (page: Page) => page.getByRole('region', { name: 'Benchmarks' });
const results = (page: Page, name: string) => page.getByRole('list', { name: `${name} results` }).getByRole('listitem');

// why: the seeded records name served block and prescription indexes; if the head coach rewrites these days, this fails first and says so
test('the seeded records match the served Fran and CrossFit Total days (guards the fixtures, not the feature)', () => {
	const fran = servedSession('Fran on Feb 12', (s) => s.date === '2027-02-12');
	expect(fran.tests).toEqual(['fran']);
	expect(fran.blocks[2]?.prescriptions[0]?.kind).toBe('forTime');
	const total = servedSession('CrossFit Total on Feb 15', (s) => s.date === '2027-02-15');
	for (const set of crossfitTotalDay()) {
		const p = total.blocks[set.blockIndex]?.prescriptions[set.prescriptionIndex];
		expect(p && 'movement' in p ? p.movement : undefined, `${set.movement} at ${set.blockIndex}/${set.prescriptionIndex}`).toBe(set.movement);
	}
});

// why: the clock is frozen the day after, so the logged result is the newest; seeding needs the origin loaded, then a reload reads the log
async function progressWith(page: Page, records: Record<string, unknown>[], path = '/progress', today = '2027-02-16'): Promise<void> {
	await openOn(page, today, path);
	await seedLog(page, records);
	await page.reload();
}

test('with no logs, Progress shows exactly the prerendered rows after hydration (rules out the merge rewriting rows for an athlete who logged nothing)', async ({ page, browser }) => {
	// why: the prerender dates ages from build time and the hydrated page from the frozen clock, so the age is dropped; name, score, unit and order must match
	const rowsOf = async (p: Page) =>
		(await p.getByRole('region', { name: /^(Benchmarks|Lifts · 1 rep max)$/ }).getByRole('link').allTextContents()).map((row) => row.replace(/\s*(\d+ \w+ ago|today|yesterday)$/i, '').trim());
	const prerendered = await browser.newContext({ javaScriptEnabled: false });
	const raw = await prerendered.newPage();
	await raw.goto('/progress');
	const expected = await rowsOf(raw);
	await prerendered.close();
	expect(expected.length).toBeGreaterThan(5);

	await openOn(page, '2027-02-16', '/progress');
	await expect(benchmarks(page).getByRole('link', { name: /^Fran/ })).toHaveText(/^Fran\s*4:43\smin/);
	expect(await rowsOf(page)).toEqual(expected);
});

test('Fran 4:30 logged on Feb 12 is Fran\'s best on Progress and leads its history as "Golden Hour · Best" (rules out Progress built from imported history only)', async ({ page }, testInfo) => {
	await progressWith(page, [franSession({ type: 'time', value: 270 })]);
	const fran = benchmarks(page).getByRole('link', { name: /^Fran/ });
	await expect(fran).toHaveText(/^Fran\s*4:30\smin/);
	await expect(fran).not.toContainText('4:43');
	await captureEvidence(page, testInfo, 'progress-logged-fran-best');

	await fran.tap();
	await expect(page).toHaveURL(/\/progress\/benchmarks\/fran$/);
	const rows = results(page, 'Fran');
	await expect(rows).toHaveCount(3);
	await expect(rows.nth(0)).toHaveText(/^Feb 12, 2027\s*4:30\smin\s*Golden Hour\s·\sBest\s*$/);
	await expect(rows.filter({ hasText: '4:43' })).not.toContainText('Best');
	await expect(page.locator('header dl')).toContainText(/Best\s*4:30\smin/);
	await captureEvidence(page, testInfo, 'progress-logged-fran-history');
});

test('a slower Fran (7:00) logged on Feb 12 shows in history but 4:43 stays best (rules out the newest result always becoming best)', async ({ page }) => {
	await progressWith(page, [franSession({ type: 'time', value: 420 })]);
	await expect(benchmarks(page).getByRole('link', { name: /^Fran/ })).toHaveText(/^Fran\s*4:43\smin/);
	await page.goto('/progress/benchmarks/fran');
	const rows = results(page, 'Fran');
	await expect(rows).toHaveCount(3);
	await expect(rows.nth(0)).toHaveText(/^Feb 12, 2027\s*7:00\smin\s*Golden Hour\s*$/);
	await expect(rows.filter({ hasText: '4:43' })).toContainText('Best');
	await expect(page.locator('header dl')).toContainText(/Best\s*4:43\smin/);
	await expect(page.locator('header dl')).toContainText(/Latest\s*7:00\smin/);
});

test('Fran stopped at the cap (30 reps) is in Fran\'s history but never its best (rules out a rep count ranked as a 0:30 time)', async ({ page }) => {
	await progressWith(page, [franSession({ type: 'reps', value: 30 })]);
	await expect(benchmarks(page).getByRole('link', { name: /^Fran/ })).toHaveText(/^Fran\s*4:43\smin/);
	await page.goto('/progress/benchmarks/fran');
	const rows = results(page, 'Fran');
	await expect(rows).toHaveCount(3);
	await expect(rows.nth(0)).toHaveText(/^Feb 12, 2027\s*30\sreps at the cap\s*Golden Hour\s*$/);
	await expect(rows.filter({ hasText: '4:43' })).toContainText('Best');
});

test('the capped row sets "30" as its number and "reps at the cap" in the muted unit slot (rules out the words styled as part of the number)', async ({ page }, testInfo) => {
	await progressWith(page, [franSession({ type: 'reps', value: 30 })], '/progress/benchmarks/fran');
	const first = results(page, 'Fran').nth(0);
	const unit = first.locator('.score .unit');
	await expect(unit).toHaveText(/^\s*reps at the cap$/);
	const unitColour = await unit.evaluate((el) => getComputedStyle(el).color);
	const numberColour = await first.locator('.score').evaluate((el) => getComputedStyle(el).color);
	expect(unitColour).not.toBe(numberColour);
	await captureEvidence(page, testInfo, 'progress-logged-capped-row');
});

test('Fran\'s Latest shows the capped attempt: "30 reps at the cap", dated Feb 12, 2027, while Best stays 4:43 (rules out Latest from ranked results only)', async ({ page }, testInfo) => {
	await progressWith(page, [franSession({ type: 'reps', value: 30 })], '/progress/benchmarks/fran');
	const latest = page.locator('header dl > div').filter({ has: page.getByText('Latest', { exact: true }) });
	await expect(latest.locator('dd')).toContainText(/^30\sreps at the cap/);
	await expect(latest.getByTitle('Feb 12, 2027')).toBeVisible();
	await expect(page.locator('header dl')).toContainText(/Best\s*4:43\smin/);
	await captureEvidence(page, testInfo, 'progress-logged-capped-latest');
});

test('CrossFit Total day logs 765 lb as a total, one 260 lb single as back-squat evidence, and 21 pull-ups (rules out warm-up singles as evidence, or no total)', async ({ page }, testInfo) => {
	await progressWith(page, crossfitTotalDay(), '/progress/benchmarks/crossfit-total');
	const total = results(page, 'CrossFit Total');
	await expect(total.nth(0)).toHaveText(/^Feb 15, 2027\s*765\slb\s*Golden Hour/);
	await captureEvidence(page, testInfo, 'progress-logged-total');

	await page.goto('/progress/lifts/back-squat');
	const squat = results(page, 'Back squat');
	await expect(squat.filter({ hasText: 'Feb 15, 2027' })).toHaveCount(1);
	await expect(squat.nth(0)).toHaveText(/^Feb 15, 2027\s*260\slb\s×\s1\s*Golden Hour/);
	await captureEvidence(page, testInfo, 'progress-logged-back-squat');

	await page.goto('/progress/benchmarks/strict-pullups-max');
	await expect(page.getByRole('list', { name: /results$/ }).getByRole('listitem').nth(0)).toHaveText(/^Feb 15, 2027\s*21\sreps\s*Golden Hour\s·\sBest\s*$/);
});
