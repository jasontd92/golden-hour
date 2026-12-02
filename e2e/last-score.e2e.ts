import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';


const stepTitle = (page: Page) => page.locator('header .title');
// why: the session header (where the last score sits) is outside <main> on /day and Today
const main = (page: Page) => page.locator('body');

interface PlanSession {
	date: string;
	tests?: string[];
}
const plan: PlanSession[] = Array.from({ length: 13 }, (_, i) =>
	JSON.parse(readFileSync(new URL(`../plan/week-${String(i + 1).padStart(2, '0')}.json`, import.meta.url), 'utf8')) as PlanSession[]
).flat();
const results = readFileSync(new URL('../data/normalized/results.jsonl', import.meta.url), 'utf8')
	.split('\n')
	.filter(Boolean)
	.map((line) => JSON.parse(line) as { workout: string; date?: string; value?: number; conflict?: string });
const hasHistory = (id: string) => results.some((r) => r.workout === id && r.date !== undefined && r.value !== undefined && r.conflict === undefined);

async function finishEarly(page: Page): Promise<void> {
	const next = page.getByRole('button', { name: /^Next: / });
	await expect(page.getByRole('button', { name: 'Done', exact: true }).or(next)).toBeVisible();
	if (await next.isVisible()) await next.click();
	await page.getByRole('button', { name: 'Add a note' }).click();
	await page.getByRole('button', { name: 'Finish early' }).click();
	await expect(stepTitle(page)).toHaveText('Session');
}

test.describe('a session with one test shows "Last <score> · <age>"', () => {
	test("Today on Fran day (Dec 7) reads 'Last 6:34 · 1 year ago', linked to Fran's benchmark page (rules out best-ever 4:43, a raw date, or no link)", async ({ page }, testInfo) => {
		await openOn(page, '2026-12-07');
		const last = main(page).getByText('Last 6:34 · 1 year ago', { exact: true });
		await expect(last).toBeVisible();
		await expect(main(page).getByRole('link', { name: 'Last 6:34 · 1 year ago' })).toHaveAttribute('href', '/progress/benchmarks/fran');
		await captureEvidence(page, testInfo, 'today-last-score');
	});

	test("/day/2026-12-07 seen on Dec 1 reads 'Last 6:34 · 1 year ago' (rules out Today-only)", async ({ page }) => {
		await openOn(page, '2026-12-01', '/day/2026-12-07');
		await expect(main(page).getByText('Last 6:34 · 1 year ago', { exact: true })).toBeVisible();
	});

	test("the log Session step for Fran shows 'Last 6:34 · 1 year ago' by the Time field (rules out a plan-pages-only line)", async ({ page }, testInfo) => {
		await openOn(page, '2026-12-07', '/log/2026-12-07');
		await finishEarly(page);
		await expect(page.getByRole('textbox', { name: 'Time' })).toBeVisible();
		await expect(page.getByText('Last 6:34 · 1 year ago', { exact: true })).toBeVisible();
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

	test("/day/2026-12-10 (ring dips + L-sit, only the L-sit has history) names the L-sit: 'Max L-sit hold 25 · 1 year ago' (rules out an unnamed 'Last 25' that could be either test)", async ({ page }) => {
		await openOn(page, '2026-12-01', '/day/2026-12-10');
		await expect(main(page).getByText('Max L-sit hold 25 · 1 year ago', { exact: true })).toBeVisible();
		await expect(main(page).getByText(/^Last 25/).filter({ visible: true })).toHaveCount(0);
	});
});

test('a Fran time logged on Dec 7 becomes the last score for the Feb 12 Fran, on Today, /day and the log step (rules out history always winning)', async ({ page }, testInfo) => {
	await openOn(page, '2027-02-12', '/log/2026-12-07');
	await finishEarly(page);
	await page.getByRole('textbox', { name: 'Time' }).fill('5:10');
	await page.getByRole('group', { name: 'RPE' }).getByRole('button', { name: '8', exact: true }).click();
	await page.getByRole('button', { name: 'Done', exact: true }).click();
	await expect(page.getByTestId('saved')).toContainText('Session saved');

	const line = 'Last 5:10 · 2 months ago';
	await page.goto('/');
	await expect(main(page).getByText(line, { exact: true })).toBeVisible();
	await expect(main(page).getByText(/6:34 ·/).filter({ visible: true })).toHaveCount(0);
	await captureEvidence(page, testInfo, 'today-last-logged');
	await page.goto('/day/2027-02-12');
	await expect(main(page).getByText(line, { exact: true })).toBeVisible();
	await page.goto('/log/2027-02-12');
	await finishEarly(page);
	await expect(page.getByText(line, { exact: true })).toBeVisible();

	await page.goto('/day/2026-12-07');
	await expect(main(page).getByText('Last 6:34 · 1 year ago', { exact: true })).toBeVisible();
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
