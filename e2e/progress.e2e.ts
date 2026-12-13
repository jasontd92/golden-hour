import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { captureEvidence } from './evidence.ts';
import { testBattery } from '../src/lib/domain/battery.ts';

const tab = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Progress' });

test('progress shows the favorites, the battery and the main lifts, then All', async ({ page }, testInfo) => {
	await page.goto('/progress');
	await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible();
	const benchmarks = page.getByRole('region', { name: 'Benchmarks' }).getByRole('link');
	const lifts = page.getByRole('region', { name: 'Lifts · 1 rep max' }).getByRole('link');
	await expect(benchmarks).toHaveCount(testBattery.length + 3);
	await expect(benchmarks.first()).toHaveText(/^Turkey Trot Triple\s*46:18\smin\s*\d+ years ago$/);
	await expect(benchmarks.filter({ hasText: /^Fran\s*4:43\smin\s*\d+ years ago$/ })).toBeVisible();
	const total = benchmarks.filter({ hasText: /^CrossFit Total\s*845\slb\s*\d+ years ago$/ });
	await expect(total).toBeVisible();
	await expect(total.getByRole('img', { name: 'Sources disagree' })).toHaveCount(1);
	await expect(benchmarks.filter({ hasText: 'King Kong' })).toHaveCount(0);
	await expect(benchmarks.last()).toHaveText(/^All benchmarks\s*23$/);
	await expect(lifts).toHaveCount(5);
	await expect(lifts.first()).toHaveText(/^Deadlift\s*365\slb\s*Undated$/);
	await expect(lifts.filter({ hasText: /^Back squat\s*295\slb\s*Undated$/ })).toBeVisible();
	await expect(lifts.last()).toHaveText(/^All lifts\s*11$/);
	await expect(tab(page)).toHaveAttribute('aria-current', 'page');
	await captureEvidence(page, testInfo, 'progress');
});

test('each row draws its trend so up is better, worse for a slower Fran and better for a faster Grace', async ({ page }, testInfo) => {
	await page.goto('/progress');
	const benchmarks = page.getByRole('region', { name: 'Benchmarks' });
	const fran = benchmarks.getByRole('link', { name: /^Fran/ });
	await expect(fran.getByRole('img', { name: 'Trending worse over the last 2 results' })).toBeVisible();
	const points = await fran.locator('svg.trend polyline').getAttribute('points');
	const [first, last] = [points?.split(' ').at(0), points?.split(' ').at(-1)].map((p) => Number(p?.split(',')[1]));
	expect(last).toBeGreaterThan(first ?? 0);
	await expect(benchmarks.getByRole('link', { name: /^Grace/ }).getByRole('img', { name: /^Trending better over the last \d+ results$/ })).toBeVisible();
	await expect(page.getByRole('region', { name: 'Lifts · 1 rep max' }).locator('svg.trend')).toHaveCount(0);
	await captureEvidence(page, testInfo, 'progress-trends');
});

test('the All rows read as navigation: label, count and a chevron', async ({ page }) => {
	await page.goto('/progress');
	for (const name of ['All benchmarks', 'All lifts']) {
		const row = page.getByRole('link', { name: new RegExp(`^${name}`) });
		await expect(row).toBeVisible();
		await expect(row.locator('svg.chevron')).toBeVisible();
		await expect(row).not.toHaveClass(/muted/);
	}
});

test('All opens the full benchmark list', async ({ page }, testInfo) => {
	await page.goto('/progress');
	await page.getByRole('link', { name: /^All benchmarks/ }).tap();
	await expect(page).toHaveURL(/\/progress\/benchmarks$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Benchmarks' })).toBeVisible();
	const rows = page.getByRole('list', { name: 'Benchmarks' }).getByRole('link');
	await expect(rows).toHaveCount(23);
	await expect(rows.filter({ hasText: /^King Kong \(women's Rx\)/ })).toBeVisible();
	await expect(rows.filter({ hasText: /^Cindy/ })).toHaveText(/22\+16\srounds\s*\d+ years ago$/);
	await expect(tab(page)).toHaveAttribute('aria-current', 'page');
	await captureEvidence(page, testInfo, 'all-benchmarks');
});

test('All opens the full lift list', async ({ page }, testInfo) => {
	await page.goto('/progress');
	await page.getByRole('link', { name: /^All lifts/ }).tap();
	await expect(page).toHaveURL(/\/progress\/lifts$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Lifts · 1 rep max' })).toBeVisible();
	const rows = page.getByRole('list', { name: 'Lifts · 1 rep max' }).getByRole('link');
	await expect(rows).toHaveCount(11);
	await rows.filter({ hasText: /^Thruster\s*195\slb/ }).tap();
	await expect(page).toHaveURL(/\/progress\/lifts\/thruster$/);
	await captureEvidence(page, testInfo, 'all-lifts-thruster');
});

test('tapping Fran shows its result history', async ({ page }, testInfo) => {
	await page.goto('/');
	await tab(page).tap();
	await page.getByRole('link', { name: /^Fran/ }).tap();
	await expect(page).toHaveURL(/\/progress\/benchmarks\/fran$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Fran' })).toBeVisible();
	await expect(tab(page)).toHaveAttribute('aria-current', 'page');
	const rows = page.getByRole('list', { name: 'Fran results' }).getByRole('listitem');
	await expect(rows).toHaveCount(2);
	await expect(rows.nth(0)).toContainText('Aug 2025');
	await expect(rows.nth(0)).toContainText('6:34 min');
	await expect(rows.nth(0)).toContainText('Google Sheet');
	await expect(rows.nth(1)).toContainText('May 11, 2023');
	await expect(rows.nth(1)).toContainText('4:43 min');
	await expect(rows.nth(1)).toContainText('SugarWOD · Best');
	await expect(page.locator('header dl')).toHaveText(/^Best\s*4:43\smin\s*\d+ years ago\s*Latest\s*6:34\smin\s*\d+ years? ago$/);
	await captureEvidence(page, testInfo, 'fran-history');
});

test('Fran opens on its Evolution chart, and the date ranges still switch the chart', async ({ page }, testInfo) => {
	await page.goto('/progress/benchmarks/fran');
	const ranges = page.getByRole('group', { name: 'Chart range' });
	await expect(ranges.getByRole('button')).toHaveText(['Evolution', '30 days', '90 days', '1 year', 'All']);
	await expect(ranges.getByRole('button', { name: 'Evolution' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('figure', { name: /^Fran over Evolution 5: start 6:34/ })).toBeVisible();
	await captureEvidence(page, testInfo, 'fran-evolution');
	await ranges.getByRole('button', { name: 'All' }).tap();
	await expect(ranges.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('figure', { name: 'Fran, All: 2 results' })).toBeVisible();
	await ranges.getByRole('button', { name: 'Evolution' }).tap();
	await expect(page.getByRole('figure', { name: /^Fran over Evolution 5/ })).toBeVisible();
});

test('back squat opens on Evolution with its training max line', async ({ page }) => {
	await page.goto('/progress/lifts/back-squat');
	await expect(page.getByRole('group', { name: 'Chart range' }).getByRole('button', { name: 'Evolution' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.locator('figure path.plan')).toHaveCount(1);
	await expect(page.locator('figure figcaption')).toContainText('Training max');
});

test('a benchmark the plan never tests offers only date ranges, starting on All', async ({ page }) => {
	await page.goto('/progress/benchmarks/turkey-trot-triple');
	const ranges = page.getByRole('group', { name: 'Chart range' });
	await expect(ranges.getByRole('button')).toHaveText(['30 days', '90 days', '1 year', 'All']);
	await expect(ranges.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
});

test('a result with no score says so, and names the disagreement beside the mark', async ({ page }, testInfo) => {
	await page.goto('/progress/benchmarks/turkey-trot-triple');
	const row = page.getByRole('list', { name: 'Turkey Trot Triple results' }).getByRole('listitem').filter({ hasText: 'Nov 28, 2019' });
	await expect(row).toHaveText(/^Nov 28, 2019\s*Apple Notes\s*No score · run split 18:58 vs 18:56$/);
	await expect(row.getByRole('img', { name: 'Sources disagree' })).toHaveCount(1);
	await captureEvidence(page, testInfo, 'turkey-trot-history');
});

test('back squat history starts with the 2026-11-16 CrossFit Total', async ({ page }, testInfo) => {
	await page.goto('/progress');
	await page.getByRole('link', { name: /^Back squat/ }).tap();
	await expect(page).toHaveURL(/\/progress\/lifts\/back-squat$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Back squat' })).toBeVisible();
	const rows = page.getByRole('list', { name: 'Back squat results' }).getByRole('listitem');
	await expect(rows).toHaveCount(12);
	await expect(rows.nth(0)).toContainText('Nov 16, 2026');
	await expect(rows.nth(0)).toContainText('255 lb × 1');
	await expect(rows.nth(0)).toContainText('Google Sheet');
	await captureEvidence(page, testInfo, 'back-squat-history');
	await page.locator('header').getByRole('link', { name: 'Progress' }).tap();
	await expect(page).toHaveURL(/\/progress$/);
});

test('a conflicted result explains the marker on its history', async ({ page }, testInfo) => {
	await page.goto('/progress/benchmarks/crossfit-total');
	const rows = page.getByRole('list', { name: 'CrossFit Total results' }).getByRole('listitem');
	await expect(rows.filter({ has: page.getByRole('img', { name: 'Sources disagree' }) })).toHaveCount(1);
	await captureEvidence(page, testInfo, 'crossfit-total-history');
});
