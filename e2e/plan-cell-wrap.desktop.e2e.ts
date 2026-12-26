import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';

interface CellLayout {
	name: string;
	text: string;
	lines: number;
	split: string[];
	whole: string[];
	brokenWords: string[];
	marks: number;
	strandedMarks: number;
	spills: boolean;
}

// why: measures the rendered text with one Range per character, so it judges where the browser actually broke the lines, not the markup
function measureCells(): CellLayout[] {
	const grid = document.querySelector('[role="grid"][aria-label="Weeks and days"]');
	if (!grid) throw new Error('no Weeks and days grid');
	const number = String.raw`\d+(?:\.\d+)?`;
	const unit = String.raw`(?:m|mi|km|min|s|lb|cal|reps?)\b`;
	// why: the pieces that never split are "N x" and a number with its unit; "5 x" may end one line and "800 m" start the next
	const together = [new RegExp(String.raw`${number}\s*[x×]`, 'g'), new RegExp(String.raw`${number}\s+${unit}`, 'g')];
	const fullCount = new RegExp(String.raw`${number}\s*[x×]\s*${number}(?:\s+${unit})?`, 'g');
	return [...grid.querySelectorAll('[role="gridcell"] button')].map((button) => {
		const chars: { ch: string; top: number; bottom: number }[] = [];
		const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			const value = node.nodeValue ?? '';
			for (let i = 0; i < value.length; i++) {
				// why: a soft hyphen is a break opportunity, not a letter; the label reads "Descending" with or without it
				if (value[i] === '­') continue;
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
		const broken = (match: RegExpMatchArray) => {
			const visible = chars.slice(match.index, match.index! + match[0].length).filter((c) => c.ch.trim() && !Number.isNaN(c.top));
			return visible.some((c) => Math.abs(c.top - visible[0]!.top) > 2);
		};
		const split = together.flatMap((pattern) => [...text.matchAll(pattern)].filter(broken).map((m) => m[0]));
		const whole = [...text.matchAll(fullCount)].filter((m) => !broken(m)).map((m) => m[0]);
		const brokenWords = [...text.matchAll(/\S+/g)].filter(broken).map((m) => m[0]);
		const first = chars.find((c) => c.ch.trim() && !Number.isNaN(c.top));
		let strandedMarks = 0;
		for (const mark of button.querySelectorAll('[data-mark]')) {
			const box = mark.getBoundingClientRect();
			const middle = box.top + box.height / 2;
			if (!first || middle < first.top || middle > first.bottom) strandedMarks++;
		}
		const box = button.getBoundingClientRect();
		const spills =
			button.scrollWidth > button.clientWidth ||
			button.scrollHeight > button.clientHeight ||
			[...button.querySelectorAll('.label, [data-mark]')].some((el) => el.getBoundingClientRect().right > box.right + 0.5);
		return { name: button.getAttribute('aria-label') ?? '', text: text.trim(), lines, split, whole, brokenWords, marks: button.querySelectorAll('[data-mark]').length, strandedMarks, spills };
	});
}

const named = ['5 x 800 m', '2 mi tempo', '2.5 mi tempo', '4 x 4 min'];
const counts = ['5 x 800 m', '4 x 4 min'];

async function seedLog(page: Page, records: ({ id: string } & Record<string, unknown>)[]): Promise<void> {
	await page.evaluate(
		(seeded) =>
			new Promise<void>((done, fail) => {
				const open = indexedDB.open('golden-hour-log', 1);
				open.onupgradeneeded = () => {
					open.result.createObjectStore('records', { keyPath: 'id' }).createIndex('pending', 'pending');
				};
				open.onerror = () => fail(open.error);
				open.onsuccess = () => {
					const tx = open.result.transaction('records', 'readwrite');
					for (const record of seeded) tx.objectStore('records').put({ id: record.id, pending: 1, record: { ...record, revision: 1 } });
					tx.oncomplete = () => {
						open.result.close();
						done();
					};
				};
			}),
		records
	);
}

async function cellsAt(page: Page, width: number, height: number, today: string, paneOpen = true): Promise<CellLayout[]> {
	await page.setViewportSize({ width, height });
	await openOn(page, today);
	if (today === '2026-12-10') {
		// why: Wed Dec 9 (5 x 800 m, hard) saved gives a cell two marks, the densest cell the grid draws, the one that overflowed
		await seedLog(page, [{ id: '01938a5e-0000-7000-8000-000000000799', kind: 'session', sessionDate: '2026-12-09', rpe: 8, loggedAt: '2026-12-09T17:00:00.000-07:00', deviceId: 'e2e' }]);
		await page.reload();
		// why: the grid is drawn before the log is read; measured then, the two-mark cell has one mark and an overflow would go unseen
		await expect(page.getByRole('button', { name: /^Wed Dec 9, .*, done$/ })).toBeVisible();
	}
	await expect(page.getByRole('grid', { name: 'Weeks and days' })).toBeVisible();
	if (!paneOpen) await page.keyboard.press('Escape');
	await expect(page.getByRole('complementary', { name: 'Selected' })).toHaveCount(paneOpen ? 1 : 0);
	await page.evaluate(() => document.fonts.ready);
	return page.evaluate(measureCells);
}

// why: DESIGN.md §6, a number reads with its unit; at 1024 with the pane open the 13-week grid's cells wrap to two lines
for (const today of ['2026-12-04', '2026-12-10']) {
	test(`at 1024 × 768 with the pane open (today ${today}) no cell splits "N x" or a number from its unit, none overflows, and every mark sits on the first word's line (rules out "5 / x 800 m", "2 / mi tempo", "4 x 4 / min", an unbreakable "5 x 800 m" spilling out of a two-mark cell, or a hard dot stranded alone)`, async ({ page }) => {
		const cells = await cellsAt(page, 1024, 768, today);

		for (const label of named) expect(cells.some((c) => c.text.includes(label)), `a cell reads "${label}"`).toBe(true);
		// why: the check is only worth something if the grid really wraps at this width
		expect(cells.some((c) => c.lines > 1 && named.some((label) => c.text.includes(label))), 'a named label wraps').toBe(true);
		expect(cells.some((c) => c.lines > 1 && c.strandedMarks === 0 && c.text && c.name.includes('hard')), 'a wrapped hard cell').toBe(true);
		if (today === '2026-12-10') expect(cells.find((c) => c.name.startsWith('Wed Dec 9, '))?.name, 'the two-mark cell').toMatch(/5 x 800 m.*hard.*done/);

		expect(cells.filter((c) => c.split.length).map((c) => `${c.name}: ${c.split.join(', ')}`)).toEqual([]);
		expect(cells.filter((c) => c.strandedMarks > 0).map((c) => `${c.name}: "${c.text}"`)).toEqual([]);
		expect(cells.filter((c) => c.spills).map((c) => c.name)).toEqual([]);
	});
}

// why: the break between "5 x" and "800 m" is only the narrow-cell fallback; where the cell has room the count reads on one line
for (const [width, height, paneOpen] of [[1024, 768, false], [1440, 900, true], [1440, 900, false]] as const) {
	test(`at ${width} × ${height} with the pane ${paneOpen ? 'open' : 'closed'} "5 x 800 m" and "4 x 4 min" each read on one line (rules out always breaking after "N x")`, async ({ page }) => {
		const cells = await cellsAt(page, width, height, '2026-12-10', paneOpen);
		for (const label of counts) {
			const holding = cells.filter((c) => c.text.includes(label));
			expect(holding.length, `cells reading "${label}"`).toBeGreaterThan(0);
			expect(holding.filter((c) => !c.whole.includes(label)).map((c) => c.name), label).toEqual([]);
		}
		expect(cells.filter((c) => c.split.length).map((c) => `${c.name}: ${c.split.join(', ')}`)).toEqual([]);
		expect(cells.filter((c) => c.strandedMarks > 0).map((c) => c.name)).toEqual([]);
	});
}

// why: Wed Jan 6 (Descending ladder, hard) once past and not logged carries two marks; "Descending" beside them ran 14 px into the next column
const ladder = (cells: CellLayout[]) => cells.find((c) => c.name.startsWith('Wed Jan 6, '));
const ladderDay = '2027-01-07';

test(`at 1024 × 768 with the pane open (today ${ladderDay}) the two-mark "Descending ladder" cell, and every other cell, stays inside its box with its marks on the first line (rules out an unbreakable long first word spilling into the next column)`, async ({ page }) => {
	const cells = await cellsAt(page, 1024, 768, ladderDay);
	const cell = ladder(cells);
	expect(cell?.text, 'the Jan 6 cell').toContain('Descending ladder');
	expect(cell?.name, 'the Jan 6 cell').toMatch(/Descending ladder.*hard/);
	expect(cell?.marks, 'the Jan 6 cell, hard and not logged').toBe(2);
	expect(cell?.spills, 'the Jan 6 cell').toBe(false);
	expect(cell?.strandedMarks, 'the Jan 6 cell').toBe(0);

	expect(cells.filter((c) => c.spills).map((c) => c.name)).toEqual([]);
	expect(cells.filter((c) => c.strandedMarks > 0).map((c) => `${c.name}: "${c.text}"`)).toEqual([]);
	expect(cells.filter((c) => c.split.length).map((c) => `${c.name}: ${c.split.join(', ')}`)).toEqual([]);
});

// why: the soft hyphen shows only when the word cannot fit; where the cell has room "Descending" reads whole
for (const [width, height, paneOpen] of [[1024, 768, false], [1440, 900, true], [1440, 900, false]] as const) {
	test(`at ${width} × ${height} with the pane ${paneOpen ? 'open' : 'closed'} (today ${ladderDay}) "Descending" in the two-mark Jan 6 cell reads unbroken (rules out always hyphenating a long first word)`, async ({ page }) => {
		const cells = await cellsAt(page, width, height, ladderDay, paneOpen);
		const cell = ladder(cells);
		expect(cell?.marks, 'the Jan 6 cell').toBe(2);
		expect(cell?.brokenWords, 'the Jan 6 cell').not.toContain('Descending');
		expect(cells.filter((c) => c.spills).map((c) => c.name)).toEqual([]);
	});
}
