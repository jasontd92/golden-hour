import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';

declare global {
	interface Window {
		paintedHeadings?: string[];
	}
}

// why: records the visible h1 text once per animation frame, from before the prerendered HTML is parsed until the test reads it, so a heading that is painted for even one frame is caught
function sampleHeadings(): void {
	window.paintedHeadings = [];
	const sample = () => {
		for (const h1 of document.querySelectorAll('h1')) {
			const box = h1.getBoundingClientRect();
			const style = getComputedStyle(h1);
			if (box.width === 0 || box.height === 0 || style.visibility === 'hidden' || style.opacity === '0') continue;
			const text = h1.textContent?.trim() ?? '';
			if (window.paintedHeadings!.at(-1) !== text) window.paintedHeadings!.push(text);
		}
		requestAnimationFrame(sample);
	};
	requestAnimationFrame(sample);
}

async function headingsPainted(page: Page, date: string, path: string, final: string): Promise<string[]> {
	await openOn(page, date, path);
	await expect(page.getByRole('heading', { level: 1, name: final })).toBeVisible();
	// why: a few more frames, so a late switch after hydration is also sampled
	await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
	return page.evaluate(() => window.paintedHeadings ?? []);
}

// why: the flash is timing-dependent (40-200 ms), so each case loads several times; one load can miss it
const loads = 6;

for (const [what, date, path, final] of [
	['/week?w=5 opened on a date in week 1', '2026-12-04', '/week?w=5', 'Week 5 of 13'],
	['/week opened on a date in week 8, not the build date', '2027-01-20', '/week', 'Week 8 of 13'],
	['/week?w=13 opened on a date in week 8', '2027-01-20', '/week?w=13', 'Week 13 of 13']
] as const) {
	test(`${what} paints only "${final}" as its heading, in every frame (rules out the prerendered build-date week showing first, then switching)`, async ({ page }) => {
		await page.addInitScript(sampleHeadings);
		for (let i = 0; i < loads; i++) {
			const painted = await headingsPainted(page, date, path, final);
			expect(painted, `load ${i + 1}: every heading painted`).toEqual([final]);
		}
	});
}
