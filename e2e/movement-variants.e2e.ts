import type { Page } from '@playwright/test';
import { expect, openDisclosure, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';

// why: the athlete's report: Week 3 Monday (Mon Dec 14) read "6 power cleans" under a note saying "Hang power cleans"; Week 3 Tuesday (Dec 15) has the strict pull-up sets
const hangDay = '2026-12-14';
const pullUpDay = '2026-12-15';

const stepTitle = (page: Page) => page.locator('header .title');
const done = (page: Page) => page.getByRole('button', { name: 'Done', exact: true });
const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true });
// why: "power clean" not preceded by "hang", and "pull-up" not preceded by "strict", ignoring case; a lookbehind keeps the coach's own "Hang power cleans" note from counting
const barePowerClean = /(?<!hang )power clean/i;
const loosePullUp = /(?<!strict )pull-up/i;

// why: what the flow says at each step (header title and main), from the first set to the Session step
async function walkTheLog(page: Page, date: string): Promise<{ titles: string[]; screens: string[] }> {
	await page.clock.install({ time: new Date(`${date}T09:00:00`) });
	await page.goto(`/log/${date}`);
	await expect(done(page).or(next(page))).toBeVisible();
	const titles: string[] = [];
	const screens: string[] = [];
	const look = async () => {
		titles.push((await stepTitle(page).textContent()) ?? '');
		screens.push(`${titles.at(-1)} | ${await page.locator('main').innerText()}`);
	};
	// why: re-prescribed for the plan-order guide: the metcon is a step with its whiteboard, so its wording is walked too
	const leaveTimer = page.getByRole('button', { name: /^(Enter score|Skip timer)$/ });
	for (let set = 0; set < 60 && (await stepTitle(page).textContent()) !== 'Session'; set++) {
		await look();
		if (await leaveTimer.isVisible()) {
			await leaveTimer.click();
			continue;
		}
		if (!(await next(page).isVisible())) await done(page).click();
		await expect(next(page)).toBeVisible();
		await look();
		await next(page).click();
	}
	await expect(stepTitle(page)).toHaveText('Session');
	await look();
	return { titles, screens };
}

test.describe('claim 1: a hang power clean is named so on the block line; the log flow never shows it as a bare power clean', () => {
	test('Today on Mon Dec 14 shows "6 hang power cleans" and "3 strict pull-ups" in the Long metcon, and no bare "6 power cleans" (rules out the line ignoring the hang field the athlete saw)', async ({ page }, testInfo) => {
		await openOn(page, hangDay);
		await openDisclosure(page, /^Long metcon/);
		await expect(page.getByText('6 hang power cleans', { exact: true })).toBeVisible();
		await expect(page.getByText('3 strict pull-ups', { exact: true })).toBeVisible();
		await expect(page.getByText('6 power cleans', { exact: true })).toHaveCount(0);
		await captureEvidence(page, testInfo, 'hang-power-cleans-today');
	});

	test('logging Mon Dec 14 from the first squat set to the Session step never names a power clean without "hang" (rules out the log flow naming the movement from its own label)', async ({ page }, testInfo) => {
		const { titles, screens } = await walkTheLog(page, hangDay);
		// why: a positive control, so an empty walk cannot pass
		expect(titles.some((t) => /^Back squat/.test(t))).toBe(true);
		expect(screens.filter((s) => barePowerClean.test(s))).toEqual([]);
		await captureEvidence(page, testInfo, 'hang-power-cleans-session');
	});
});

test.describe('claim 2: pull-ups are named "strict" in the log flow', () => {
	test('Today on Tue Dec 15 reads "Strict pull-ups 5 × 6" (rules out the block line keeping "Pull-ups 5 × 6")', async ({ page }) => {
		await openOn(page, pullUpDay);
		await openDisclosure(page, /^Pull-ups/);
		await expect(page.getByText('Strict pull-ups 5 × 6', { exact: true })).toBeVisible();
	});

	test('logging Tue Dec 15: the next label reads "Strict pull-ups 5 × 6", the step titles "Strict pull-up · 1 of 5" to "5 of 5", and no screen names a pull-up without "strict" (rules out the log flow keeping its own "Pull-up" label)', async ({ page }, testInfo) => {
		const { titles, screens } = await walkTheLog(page, pullUpDay);
		expect(titles.filter((t) => /pull-up/i.test(t)).filter((t, i, all) => all.indexOf(t) === i)).toEqual([1, 2, 3, 4, 5].map((n) => `Strict pull-up · ${n} of 5`));
		expect(screens.some((s) => s.includes('Strict pull-ups 5 × 6'))).toBe(true);
		expect(screens.filter((s) => loosePullUp.test(s))).toEqual([]);
		await captureEvidence(page, testInfo, 'strict-pull-ups-session');
	});
});
