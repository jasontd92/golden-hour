import type { Locator, Page } from '@playwright/test';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { seedLog } from './seed-log.ts';
import { servedSession } from './served-plan.ts';
import { serverRows } from './server-db.ts';
import { setsAsPlanned, storedRows, storedSets, untouched } from './stored-sets.ts';
import { e2eSyncToken } from './sync-env.ts';
import { disclosure, expect, openDisclosure, test } from './test.ts';

const upper = servedSession('cleans, a rated pair, pull-ups and L-sits', (s) => s.date === '2026-12-24');
const deadlifts = servedSession('deadlifts and an entered clean and jerk', (s) => s.date === '2026-12-04');

const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true });
const setRow = (scope: Page | Locator, name: string) => scope.getByRole('group', { name, exact: true });
const less = (row: Locator) => button(row, 'Less');
const more = (row: Locator) => button(row, 'More');

async function openBlock(page: Page, name: RegExp): Promise<{ summary: Locator; block: Locator }> {
	const summary = await openDisclosure(page, name);
	return { summary, block: summary.locator('xpath=../..') };
}

const inBlock = async (page: Page, session: typeof upper, blockIndex: number) => (await storedSets(page, session)).filter((r) => r.record.blockIndex === blockIndex);

test('pull-ups that went to plan take one tap; the last set that fell short is put right after it, on Today, as the same four records, and the server has it (rules out a form before Mark done, a second record, a correction kept only on screen, or one that never syncs)', async ({ page }, testInfo) => {
	await openOn(page, upper.date, '/sync');
	await page.getByRole('textbox', { name: 'Sync token' }).fill(e2eSyncToken);
	await button(page, 'Save').click();
	await expect(page.getByPlaceholder('Token saved on this device')).toBeVisible();
	await page.goto('/');
	const { summary, block } = await openBlock(page, /^Strict pull-ups/);
	await expect(button(block, 'Mark done')).toBeVisible();
	await expect(button(block, 'Correct sets'), 'nothing on record yet').toHaveCount(0);
	await button(block, 'Mark done').click();
	await expect(summary.getByRole('img', { name: 'Done' })).toBeVisible();
	await expect(block).toContainText('✓ 6/6/6/6');
	const marked = await inBlock(page, upper, 3);
	expect(marked.map((r) => r.record.reps)).toEqual([6, 6, 6, 6]);

	await button(block, 'Correct sets').click();
	const last = setRow(block, 'Strict pull-up · 4 of 4');
	await expect(last).toBeVisible();
	for (const control of [less(last), more(last)]) {
		const box = (await control.boundingBox())!;
		expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
	}
	await less(last).click();
	await expect(last).toContainText(/5\s*reps/);
	await less(last).click();
	await expect(last).toContainText(/4\s*reps/);
	await expect(block, 'the block shows it in place').toContainText('✓ 6/6/6/4');
	await captureEvidence(page, testInfo, 'correct-sets');

	const corrected = await inBlock(page, upper, 3);
	expect(corrected.map((r) => r.record.reps)).toEqual([6, 6, 6, 4]);
	expect(corrected.map((r) => untouched(r, 'reps'))).toEqual(marked.map((r) => untouched(r, 'reps')));
	expect(await storedRows(page)).toHaveLength(4);
	const byId = (a: unknown[], b: unknown[]) => String(a[0]).localeCompare(String(b[0]));
	await expect
		.poll(async () => (await serverRows('log_entries', marked.map((r) => r.id))).map((row) => [row['id'], row['reps'], row['logged_at'], row['deleted_at']]))
		.toEqual(corrected.map((r) => [r.id, r.record.reps, r.record.loggedAt, null]).toSorted(byId));

	await page.reload();
	await expect(disclosure(page, /^Strict pull-ups/).getByRole('img', { name: 'Done' })).toBeVisible();
	const again = await openBlock(page, /^Strict pull-ups/);
	await expect(again.block).toContainText('✓ 6/6/6/4');
	await expect(button(again.block, 'Correct sets'), 'still open to it after a reload').toBeVisible();
});

test('taps faster than the app can save them all count, on two sets at once, and stop at 0 (rules out a count worked out from a stale screen, or a set below nothing)', async ({ page }) => {
	await openOn(page, upper.date);
	await seedLog(page, setsAsPlanned(upper, 0, 17));
	await page.reload();
	const { block } = await openBlock(page, /^Strict pull-ups/);
	await button(block, 'Correct sets').click();
	const first = setRow(block, 'Strict pull-up · 1 of 4');
	const second = setRow(block, 'Strict pull-up · 2 of 4');
	await expect(second).toBeVisible();
	await block.evaluate((el) => {
		const tap = (set: string, name: string) => el.querySelector<HTMLElement>(`[role="group"][aria-label="${set}"] button[aria-label="${name}"]`)!.click();
		for (let i = 0; i < 5; i++) {
			tap('Strict pull-up · 1 of 4', 'Less');
			tap('Strict pull-up · 2 of 4', 'More');
		}
		tap('Strict pull-up · 1 of 4', 'More');
	});
	await expect(first).toContainText(/2\s*reps/);
	await expect(second).toContainText(/11\s*reps/);
	expect((await inBlock(page, upper, 3)).map((r) => r.record.reps)).toEqual([2, 11, 6, 6]);
	for (let i = 0; i < 4; i++) await less(first).click();
	await expect(first).toContainText(/0\s*reps/);
	expect((await inBlock(page, upper, 3)).map((r) => r.record.reps)).toEqual([0, 11, 6, 6]);
});

test('days later, on the day itself, a set logged in Session keeps its effort, note, weight and time when its reps are put right; a hold is put right in seconds and an entered weight in lb (rules out a correction for marked blocks only, for the same day only, or one that rewrites the rest of the set)', async ({ page }) => {
	const [row, hold] = [12, 18];
	await openOn(page, '2026-12-28', `/day/${upper.date}`);
	const seeded = setsAsPlanned(upper);
	seeded[row] = { ...seeded[row], rpe: 8, note: 'grip slipped' };
	await seedLog(page, [...seeded, { ...setsAsPlanned(deadlifts, 0, 1)[0], load: 135 }]);
	await page.reload();
	const before = await storedSets(page, upper);

	const pair = await openBlock(page, /^Push-ups and rows/);
	await button(pair.block, 'Correct sets').click();
	await less(setRow(pair.block, 'Barbell row · 4 of 4')).click();
	await expect(pair.block).toContainText('✓ 8/8/8/7');
	const holds = await openBlock(page, /^L-sit holds/);
	await button(holds.block, 'Correct sets').click();
	const second = setRow(holds.block, 'L-sit · 2 of 4');
	await expect(second).toContainText(/15\s*s/);
	for (let i = 0; i < 3; i++) await less(second).click();
	await expect(holds.block).toContainText('✓ 15/12/15/15 s');

	const after = await storedSets(page, upper);
	expect(after[row]!.record).toMatchObject({ reps: 7, load: 115, rpe: 8, note: 'grip slipped' });
	expect(after[hold]!.record).toMatchObject({ reps: 1, seconds: 12 });
	expect(after.map((r) => untouched(r, 'reps', 'seconds'))).toEqual(before.map((r) => untouched(r, 'reps', 'seconds')));
	expect(after.filter((r) => r.pending === 1).map((r) => r.id)).toEqual([after[row]!.id, after[hold]!.id]);

	await page.goto(`/day/${deadlifts.date}`);
	const single = await openBlock(page, /^Clean and jerk single/);
	await button(single.block, 'Correct sets').click();
	const lift = setRow(single.block, 'Clean and jerk · 1 of 1');
	await expect(lift).toContainText(/135\s*lb/);
	await lift.getByRole('button', { name: /^(Less|Lighter)$/ }).click();
	await expect(single.block).toContainText('✓ 130 lb');
	expect((await storedSets(page, deadlifts)).map((r) => [r.record.load, r.record.reps])).toEqual([[130, 1]]);
});

// why: Session lets a prescribed weight be changed and records it, with − and + named Lighter and Heavier; the same action keeps the same verb (DESIGN.md §6)
test('a deadlift block marked done at 240 lb whose top set was really pulled at 230 is put right in weight, its reps kept (rules out a loaded set whose weight, the number its strength is worked out from, stays wrong for good, or a block line that still reads as 240)', async ({ page }) => {
	await openOn(page, deadlifts.date);
	const { block } = await openBlock(page, /^Deadlift/);
	await button(block, 'Mark done').click();
	await button(block, 'Correct sets').click();
	const top = setRow(block, 'Deadlift · 3 of 3').first();
	await expect(top).toBeVisible();
	const before = await inBlock(page, deadlifts, 2);
	await expect(top, 'the weight on record can be seen').toContainText('240');
	await expect(block.getByText('✓ 5', { exact: true }), 'as planned, the lines name no weight').toHaveCount(3);
	for (let i = 0; i < 2; i++) await button(top, 'Lighter').click();
	await expect(top).toContainText('230');
	await expect(block.getByText('✓ 5 at 230 lb', { exact: true }), 'the line says what was lifted, at once').toBeVisible();
	await expect(block.getByText('✓ 5', { exact: true })).toHaveCount(2);
	const after = await inBlock(page, deadlifts, 2);
	expect(after.map((r) => [r.record.load, r.record.reps])).toEqual([[180, 5], [210, 5], [230, 5], [180, 5], [180, 5], [180, 5]]);
	expect(after.map((r) => untouched(r, 'load'))).toEqual(before.map((r) => untouched(r, 'load')));
});
