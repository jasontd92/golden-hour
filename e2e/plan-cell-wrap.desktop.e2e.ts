import { expect, test } from './test.ts';
import { openOn } from './clock.ts';

interface CellLayout {
	name: string;
	text: string;
	lines: number;
	split: string[];
	strandedMarks: number;
}

// why: measures the rendered text with one Range per character, so it judges where the browser actually broke the lines, not the markup
function measureCells(): CellLayout[] {
	const grid = document.querySelector('[role="grid"][aria-label="Weeks and days"]');
	if (!grid) throw new Error('no Weeks and days grid');
	const together = [/\d+(?:\.\d+)?\s*[x×]\s*\d+(?:\.\d+)?/g, /\d+(?:\.\d+)?\s+(?:m|mi|km|min|s|lb|cal|reps?)\b/g];
	return [...grid.querySelectorAll('[role="gridcell"] button')].map((button) => {
		const chars: { ch: string; top: number; bottom: number } [] = [];
		const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			const value = node.nodeValue ?? '';
			for (let i = 0; i < value.length; i++) {
				const range = document.createRange();
				range.setStart(node, i);
				range.setEnd(node, i + 1);
				const rect = [...range.getClientRects()].find((r) => r.width > 0);
				chars.push({ ch: value[i]!, top: rect ? rect.top : NaN, bottom: rect ? rect.bottom : NaN });
			}
		}
		const text = chars.map((c) => (c.ch === ' ' ? ' ' : c.ch)).join('');
		const tops = chars.filter((c) => c.ch.trim() && !Number.isNaN(c.top)).map((c) => c.top);
		const lines = new Set(tops.map((t) => Math.round(t / 4))).size;
		const split: string[] = [];
		for (const pattern of together) {
			for (const match of text.matchAll(pattern)) {
				const visible = chars.slice(match.index, match.index + match[0].length).filter((c) => c.ch.trim() && !Number.isNaN(c.top));
				if (visible.some((c) => Math.abs(c.top - visible[0]!.top) > 2)) split.push(match[0]);
			}
		}
		const first = chars.find((c) => c.ch.trim() && !Number.isNaN(c.top));
		let strandedMarks = 0;
		for (const mark of button.querySelectorAll('[data-mark]')) {
			const box = mark.getBoundingClientRect();
			const middle = box.top + box.height / 2;
			if (!first || middle < first.top || middle > first.bottom) strandedMarks++;
		}
		return { name: button.getAttribute('aria-label') ?? '', text: text.trim(), lines, split, strandedMarks };
	});
}

const named = ['5 x 800 m', '2 mi tempo', '2.5 mi tempo', '4 x 4 min'];

// why: DESIGN.md §6, a number reads with its unit; at 1024 the 13-week grid's cells wrap to two lines
test('at 1024 × 768 no grid cell breaks a number from its unit or its "x", and every mark sits on the line of the label\'s first word (rules out "5 x / 800 m", "2 / mi tempo", or a hard dot alone on the first line)', async ({ page }) => {
	await page.setViewportSize({ width: 1024, height: 768 });
	await openOn(page, '2026-12-04');
	await expect(page.getByRole('grid', { name: 'Weeks and days' })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	const cells = await page.evaluate(measureCells);

	for (const label of named) expect(cells.some((c) => c.text.includes(label)), `a cell reads "${label}"`).toBe(true);
	// why: the check is only worth something if the grid really wraps at this width
	expect(cells.some((c) => c.lines > 1 && named.some((label) => c.text.includes(label))), 'a named label wraps').toBe(true);
	expect(cells.some((c) => c.lines > 1 && c.strandedMarks === 0 && c.text && c.name.includes('hard')), 'a wrapped hard cell').toBe(true);

	expect(cells.filter((c) => c.split.length).map((c) => `${c.name}: ${c.split.join(', ')}`)).toEqual([]);
	expect(cells.filter((c) => c.strandedMarks > 0).map((c) => `${c.name}: "${c.text}"`)).toEqual([]);
});
