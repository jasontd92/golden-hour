import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { seedLog } from './seed-log.ts';
import { servedSession } from './served-plan.ts';
import { setsAsPlanned, storedSets } from './stored-sets.ts';
import { expect, openDisclosure, test } from './test.ts';

const upper = servedSession('pull-ups on record', (s) => s.date === '2026-12-24');

test('the desk pane puts a past set right too, from the keyboard (rules out a correction only the phone can make)', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-28');
	await seedLog(page, setsAsPlanned(upper));
	await page.reload();
	await page.getByRole('grid', { name: 'Weeks and days' }).getByRole('button', { name: /^Thu Dec 24, / }).click();
	const pane = page.getByRole('complementary', { name: 'Selected' });
	const block = (await openDisclosure(pane, /^Strict pull-ups/)).locator('xpath=../..');
	await block.getByRole('button', { name: 'Correct sets', exact: true }).press('Enter');
	const less = block.getByRole('group', { name: 'Strict pull-up · 4 of 4', exact: true }).getByRole('button', { name: 'Less', exact: true });
	await less.press('Enter');
	await less.press('Enter');
	await expect(block).toContainText('✓ 6/6/6/4');
	expect((await storedSets(page, upper)).filter((r) => r.record.blockIndex === 3).map((r) => r.record.reps)).toEqual([6, 6, 6, 4]);
	await captureEvidence(page, testInfo, 'desktop-correct-sets');
});
