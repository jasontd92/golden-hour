import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { servedSession } from './served-plan.ts';

// why: shared by the phone spec and the desktop spec, so each project runs the same claims; not itself a spec file
const graceDay = servedSession('the 400 test and Grace on one day', (s) => s.tests?.includes('run-400m') === true && s.tests.includes('grace'));
const fran = servedSession('Fran as its only test', (s) => s.tests?.length === 1 && s.tests[0] === 'fran');
const mile = servedSession('the Mile test', (s) => s.tests?.includes('mile-time-trial') === true);
const blockOf = (session: typeof fran, test: string, name: RegExp) => {
	const block = session.blocks.find((b) => name.test(b.name));
	if (!block) throw new Error(`no block for ${test} on ${session.date}; re-point this spec`);
	return block.name;
};
const fourHundredBlock = blockOf(graceDay, 'the 400', /400/);
const graceBlock = blockOf(graceDay, 'Grace', /Grace/);
const franBlock = blockOf(fran, 'Fran', /Fran/);
const mileBlock = blockOf(mile, 'the Mile', /Mile/);

const box = (scope: Page | ReturnType<Page['getByRole']>, name: string) => scope.getByRole('textbox', { name, exact: true });
const hitTheCap = (scope: Page | ReturnType<Page['getByRole']>) => scope.getByRole('button', { name: 'Hit the cap', exact: true });
const group = (page: Page, name: string) => page.getByRole('group', { name, exact: true });

// why: a timed test opens on its timer; "Enter score" goes to the fields; a day with sets before it needs Finish first
async function sessionFields(page: Page, date: string): Promise<void> {
	await openOn(page, date, `/log/${date}`);
	await expect(page.locator('footer button').first()).toBeVisible();
	if ((await page.locator('header .title').textContent()) !== 'Session') await page.getByRole('button', { name: 'Finish', exact: true }).click();
	await expect(page.locator('header .title')).toHaveText('Session');
	const enterScore = page.getByRole('button', { name: 'Enter score', exact: true });
	if ((await enterScore.count()) > 0) await enterScore.click();
}

const top = async (page: Page, name: string) => {
	const rect = await box(page, name).boundingBox();
	if (!rect) throw new Error(`${name} has no box on screen`);
	return rect.y;
};

// why: an input inside any role=group or fieldset other than the splits is "grouped"; a single score must sit loose as before
const scoreGroupAround = (page: Page, name: string) =>
	box(page, name).evaluate((el) => {
		const g = el.closest('[role="group"], fieldset');
		return g ? (g.getAttribute('aria-label') ?? g.querySelector('legend')?.textContent ?? g.tagName) : null;
	});

export function twoScoreGroupingSpecs(where: string): void {
	test(`${where}: ${graceDay.date} has a group named "${fourHundredBlock}" holding the 400's time and its First 200 split, and no "Hit the cap" (rules out the split outside the 400's group, or Grace's cap inside it)`, async ({ page }, testInfo) => {
		await sessionFields(page, graceDay.date);
		const g = group(page, fourHundredBlock);
		await expect(g).toHaveCount(1);
		await expect(box(g, `${fourHundredBlock} · Time`)).toBeVisible();
		await expect(box(g, 'First 200')).toBeVisible();
		await expect(hitTheCap(g)).toHaveCount(0);
		await captureEvidence(page, testInfo, `two-score-groups-${where}`);
	});

	test(`${where}: ${graceDay.date} has a group named "${graceBlock}" holding Grace's time and its own "Hit the cap", and no split (rules out an unnamed cap, or the 400's splits listed under Grace)`, async ({ page }) => {
		await sessionFields(page, graceDay.date);
		const g = group(page, graceBlock);
		await expect(g).toHaveCount(1);
		await expect(box(g, `${graceBlock} · Time`)).toBeVisible();
		await expect(hitTheCap(g)).toHaveCount(1);
		await expect(box(g, 'First 200')).toHaveCount(0);
		await expect(g.getByRole('group', { name: 'Splits' })).toHaveCount(0);
		// why: the page-wide selector other specs use must still find exactly the one cap
		await expect(hitTheCap(page)).toHaveCount(1);
	});

	test(`${where}: on screen, ${graceDay.date}'s First 200 split sits below the 400's time and above Grace's time (rules out the splits rendered after Grace's field and cap, where they read as Grace's)`, async ({ page }) => {
		await sessionFields(page, graceDay.date);
		const fourHundred = await top(page, `${fourHundredBlock} · Time`);
		const split = await top(page, 'First 200');
		const grace = await top(page, `${graceBlock} · Time`);
		expect(split, 'First 200 below the 400 time').toBeGreaterThan(fourHundred);
		expect(split, 'First 200 above Grace time').toBeLessThan(grace);
	});

	test(`${where}: single-score days keep no named group around the score: Fran (${fran.date}) and the Mile (${mile.date}), and the Mile still asks for Lap 1-4 (rules out wrapping every score in a block group, or the Mile's splits lost by the move)`, async ({ page }) => {
		await sessionFields(page, fran.date);
		await expect(box(page, 'Time')).toBeVisible();
		await expect(group(page, franBlock)).toHaveCount(0);
		expect(await scoreGroupAround(page, 'Time'), 'Fran Time field is inside a group').toBeNull();

		await sessionFields(page, mile.date);
		await expect(box(page, 'Time')).toBeVisible();
		await expect(group(page, mileBlock)).toHaveCount(0);
		expect(await scoreGroupAround(page, 'Time'), 'Mile Time field is inside a group').toBeNull();
		const laps = page.getByRole('group', { name: 'Splits' }).getByRole('textbox');
		await expect(laps).toHaveCount(4);
		for (const [i, name] of ['Lap 1', 'Lap 2', 'Lap 3', 'Lap 4'].entries()) await expect(laps.nth(i)).toHaveAccessibleName(name);
	});
}
