import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { servedPlan, servedSession } from './served-plan.ts';
import { ago } from '../src/lib/domain/last-score.ts';
import { e2eSyncToken } from './sync-env.ts';


const stepTitle = (page: Page) => page.locator('header .title');
// why: the session header (where the last score sits) is outside <main> on /day and Today
const main = (page: Page) => page.locator('body');

// why: these used week 2 (Fran Dec 7, ring dips + L-sit Dec 10) from plan/; the head coach replaces weeks, so each is found in the served plan
const plan = servedPlan;
const franHistory = { score: '6:34', date: '2025-08' };
const fran = servedSession('Fran as its only test', (s) => s.tests?.length === 1 && s.tests[0] === 'fran').date;
const franLast = (seenOn: string) => `Last ${franHistory.score} · ${ago(franHistory.date, seenOn)}`;
const dipsAndLSit = servedSession('ring dips and L-sit as tests', (s) => ['max-ring-dips', 'max-l-sit'].every((id) => s.tests?.includes(id))).date;
const [repeatFirst, repeatLater] = (() => {
	const single = plan.filter((s) => s.tests?.length === 1);
	for (const first of single) {
		const later = single.find((s) => s.date > first.date && s.tests?.[0] === first.tests?.[0]);
		if (later) return [first.date, later.date] as const;
	}
	throw new Error('no single test is served twice; re-point this spec');
})();
const results = readFileSync(new URL('../data/normalized/results.jsonl', import.meta.url), 'utf8')
	.split('\n')
	.filter(Boolean)
	.map((line) => JSON.parse(line) as { workout: string; date?: string; value?: number; conflict?: string });
const hasHistory = (id: string) => results.some((r) => r.workout === id && r.date !== undefined && r.value !== undefined && r.conflict === undefined);

// why: re-prescribed for session phases: Finish early is in the header, and a timed session opens on its timer, so "Enter score" shows the score field and its Last line
async function finishEarly(page: Page): Promise<void> {
	await expect(page.locator('footer button').first()).toBeVisible();
	// why: a test-only day (the mile) opens on the Session step, with nothing to finish early
	if ((await stepTitle(page).textContent()) !== 'Session') await page.getByRole('button', { name: 'Finish early' }).click();
	await expect(stepTitle(page)).toHaveText('Session');
	const enterScore = page.getByRole('button', { name: 'Enter score', exact: true });
	if ((await enterScore.count()) > 0) await enterScore.click();
}

test.describe('a session with one test shows "Last <score> · <age>"', () => {
	test(`Today on Fran day (${fran}) reads '${franLast(fran)}', linked to Fran's benchmark page (rules out best-ever 4:43, a raw date, or no link)`, async ({ page }, testInfo) => {
		await openOn(page, fran);
		const last = main(page).getByText(franLast(fran), { exact: true });
		await expect(last).toBeVisible();
		await expect(main(page).getByRole('link', { name: franLast(fran) })).toHaveAttribute('href', '/progress/benchmarks/fran');
		await captureEvidence(page, testInfo, 'today-last-score');
	});

	test(`/day/${fran} seen on Dec 1 reads 'Last 6:34 · 1 year ago' (rules out Today-only)`, async ({ page }) => {
		await openOn(page, '2026-12-01', `/day/${fran}`);
		await expect(main(page).getByText('Last 6:34 · 1 year ago', { exact: true })).toBeVisible();
	});

	test(`the log Session step for Fran shows '${franLast(fran)}' by the Time field (rules out a plan-pages-only line)`, async ({ page }, testInfo) => {
		await openOn(page, fran, `/log/${fran}`);
		await finishEarly(page);
		await expect(page.getByRole('textbox', { name: 'Time' })).toBeVisible();
		await expect(page.getByText(franLast(fran), { exact: true })).toBeVisible();
		await captureEvidence(page, testInfo, 'log-last-score');
	});
});

test.describe('a session with several tests names each: "<name> <score> · <age>"', () => {
	test("/day/2027-02-27 (400 test + Grace) seen on Dec 1 reads '400m run 1:05.42 · 2 years ago' and 'Grace 2:25 · 2 years ago' (rules out an unnamed 'Last' line per test)", async ({ page }) => {
		await openOn(page, '2026-12-01', '/day/2027-02-27');
		await expect(main(page).getByText('400m run 1:05.42 · 2 years ago', { exact: true })).toBeVisible();
		await expect(main(page).getByText('Grace 2:25 · 2 years ago', { exact: true })).toBeVisible();
		await expect(main(page).getByText(/^Last /).filter({ visible: true })).toHaveCount(0);
	});

	test(`/day/${dipsAndLSit} (ring dips + L-sit, only the L-sit has history) names the L-sit: 'Max L-sit hold 25 · 1 year ago' (rules out an unnamed 'Last 25' that could be either test)`, async ({ page }) => {
		await openOn(page, '2026-12-01', `/day/${dipsAndLSit}`);
		await expect(main(page).getByText('Max L-sit hold 25 · 1 year ago', { exact: true })).toBeVisible();
		await expect(main(page).getByText(/^Last 25/).filter({ visible: true })).toHaveCount(0);
	});
});

// why: was Fran Dec 7 then Feb 12; with week 2 replaced, the served plan's first single test served twice (a timed one, logged in Time) is used
test(`a time logged on ${repeatFirst} becomes the last score for the same single test on ${repeatLater}, on Today, /day and the log step (rules out history always winning)`, async ({ page }, testInfo) => {
	// why: re-prescribed for session phases: Finish early hides while the header says Not synced, so the saved first session is synced before the second day's log
	await openOn(page, repeatLater, '/sync');
	await page.getByRole('textbox', { name: 'Sync token' }).fill(e2eSyncToken);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByPlaceholder('Token saved on this device')).toBeVisible();
	await page.goto(`/log/${repeatFirst}`);
	await finishEarly(page);
	await page.getByRole('textbox', { name: 'Time' }).fill('5:10');
	await page.getByRole('group', { name: 'Whole-day RPE' }).getByRole('button', { name: /^8(, planned)?$/ }).click();
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByTestId('saved')).toContainText('Session saved');

	const line = `Last 5:10 · ${ago(repeatFirst, repeatLater)}`;
	await page.goto('/');
	await expect(main(page).getByText(line, { exact: true })).toBeVisible();
	await expect(main(page).getByText(/^Last /).filter({ visible: true })).toHaveCount(1);
	await captureEvidence(page, testInfo, 'today-last-logged');
	await page.goto(`/day/${repeatLater}`);
	await expect(main(page).getByText(line, { exact: true })).toBeVisible();
	await page.goto(`/log/${repeatLater}`);
	await finishEarly(page);
	await expect(page.getByText(line, { exact: true })).toBeVisible();

	await page.goto(`/day/${repeatFirst}`);
	await expect(main(page).getByText(/5:10 ·/).filter({ visible: true })).toHaveCount(0);
});

test('every plan test links to /progress/benchmarks/<id> exactly when that page exists and there is a last score (rules out links to pages that 404, or missing links)', async ({ page }) => {
	await openOn(page, '2026-12-01', '/');
	for (const session of plan.filter((s) => s.tests?.length)) {
		await page.goto(`/day/${session.date}`);
		await expect(page.locator('h1').filter({ visible: true })).toBeVisible();
		for (const id of session.tests ?? []) {
			const status = (await page.request.get(`/progress/benchmarks/${id}`)).status();
			const link = page.locator(`a[href="/progress/benchmarks/${id}"]`).filter({ hasText: ' · ', visible: true });
			await expect(link, `${session.date} ${id} (page ${status}, history ${hasHistory(id)})`).toHaveCount(status === 200 && hasHistory(id) ? 1 : 0);
		}
	}
});
