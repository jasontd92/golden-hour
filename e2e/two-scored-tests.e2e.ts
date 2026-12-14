import type { Page } from '@playwright/test';
import { disclosure, expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { servedSession } from './served-plan.ts';
import { serverRows } from './server-db.ts';
import { e2eSyncToken } from './sync-env.ts';

// why: real served sessions; week 13 Saturday is the 400 then Grace, and the other timed tests are found by their test ids
const graceDay = servedSession('the 400 test and Grace on one day', (s) => s.tests?.includes('run-400m') === true && s.tests.includes('grace')).date;
const fran = servedSession('Fran as its only test', (s) => s.tests?.length === 1 && s.tests[0] === 'fran').date;
const mile = servedSession('the Mile test', (s) => s.tests?.includes('mile-time-trial') === true).date;
const tenK = servedSession('the 10k test', (s) => s.tests?.includes('run-10k') === true).date;
const fourHundred = servedSession('the 400 test alone', (s) => s.tests?.length === 1 && s.tests[0] === 'run-400m').date;

interface StoredSession {
	id: string;
	pending: 0 | 1;
	record: { kind?: string; rpe?: number; score?: { blockIndex: number; prescriptionIndex: number; type: string; value: number }; otherScores?: { blockIndex: number; prescriptionIndex: number; type: string; value: number }[] };
}

const sessionRecords = (page: Page) =>
	page.evaluate(
		() =>
			new Promise<StoredSession[]>((resolve, reject) => {
				const open = indexedDB.open('golden-hour-log');
				open.onerror = () => reject(open.error);
				open.onsuccess = () => {
					const all = open.result.transaction('records').objectStore('records').getAll();
					all.onerror = () => reject(all.error);
					all.onsuccess = () => {
						open.result.close();
						resolve((all.result as StoredSession[]).filter((r) => r.record.kind === 'session'));
					};
				};
			})
	);

const box = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const hitTheCap = (page: Page) => page.getByRole('button', { name: 'Hit the cap', exact: true });
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });
const effort = (page: Page, value: number) => page.getByRole('group', { name: 'Whole-day RPE' }).getByRole('button', { name: new RegExp(`^${value}(, planned)?$`) });

// why: a timed test opens on its timer; "Enter score" goes to the fields; a day with sets before it needs Finish first
async function sessionFields(page: Page, date: string, path = `/log/${date}`): Promise<void> {
	await openOn(page, date, path);
	await expect(page.locator('footer button').first()).toBeVisible();
	if ((await page.locator('header .title').textContent()) !== 'Session') await page.getByRole('button', { name: 'Finish', exact: true }).click();
	await expect(page.locator('header .title')).toHaveText('Session');
	const enterScore = page.getByRole('button', { name: 'Enter score', exact: true });
	if ((await enterScore.count()) > 0) await enterScore.click();
}

// why: the block's disclosure holds its lines; it may open by default on Today, so it is opened only if closed
async function blockText(page: Page, name: string): Promise<string> {
	const summary = disclosure(page.locator('main'), new RegExp(`^${name}`)).filter({ visible: true }).first();
	const details = summary.locator('xpath=..');
	if (!(await details.evaluate((el) => (el as HTMLDetailsElement).open))) await summary.click();
	return (await details.textContent()) ?? '';
}

test(`${graceDay} (400 test + Grace) asks for "400 test · Time" and "Grace · Time", saves both, reads "RPE 9 · 400 test 1:12 · Grace 5:12", and keeps both through reload and sync (rules out one Time field that saves only the 400)`, async ({ page }, testInfo) => {
	await openOn(page, graceDay, '/sync');
	await page.getByRole('textbox', { name: 'Sync token' }).fill(e2eSyncToken);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByPlaceholder('Token saved on this device')).toBeVisible();

	await sessionFields(page, graceDay, `/log/${graceDay}`);
	await expect(box(page, '400 test · Time')).toBeVisible();
	await expect(box(page, 'Grace · Time')).toBeVisible();
	await expect(box(page, 'Time')).toHaveCount(0);
	await captureEvidence(page, testInfo, 'two-scores-empty');

	await box(page, '400 test · Time').pressSequentially('112');
	await box(page, 'Grace · Time').pressSequentially('512');
	await expect(box(page, '400 test · Time')).toHaveValue('1:12');
	await expect(box(page, 'Grace · Time')).toHaveValue('5:12');
	await effort(page, 9).click();
	await captureEvidence(page, testInfo, 'two-scores-typed');
	await save(page).click();

	const saved = page.getByTestId('saved');
	await expect(saved).toContainText('Session saved');
	await expect(saved).toContainText('RPE 9 · 400 test 1:12 · Grace 5:12');
	await captureEvidence(page, testInfo, 'two-scores-saved');

	const [stored, ...others] = await sessionRecords(page);
	expect(others).toEqual([]);
	expect(stored?.record).toMatchObject({ rpe: 9, score: { blockIndex: 0, type: 'time', value: 72 }, otherScores: [{ blockIndex: 1, prescriptionIndex: 0, type: 'time', value: 312 }] });

	await page.reload();
	await expect(page.getByTestId('saved')).toContainText('RPE 9 · 400 test 1:12 · Grace 5:12');

	await expect.poll(async () => (await sessionRecords(page)).map((r) => r.pending)).toEqual([0]);
	const [row] = await serverRows('session_logs', [stored!.id]);
	expect(row).toMatchObject({ id: stored!.id, rpe: 9, score_type: 'time', score_value: 72 });
	expect(JSON.parse(String(row!.other_scores))).toEqual([{ blockIndex: 1, prescriptionIndex: 0, type: 'time', value: 312 }]);

	for (const path of ['/', `/day/${graceDay}`]) {
		await page.goto(path);
		const fourHundredBlock = await blockText(page, '400 test');
		const graceBlock = await blockText(page, 'Grace');
		expect(fourHundredBlock, `${path} 400 test block`).toContain('✓ 1:12');
		expect(fourHundredBlock, `${path} 400 test block`).not.toContain('✓ 5:12');
		expect(graceBlock, `${path} Grace block`).toContain('✓ 5:12');
		expect(graceBlock, `${path} Grace block`).not.toContain('✓ 1:12');
		await captureEvidence(page, testInfo, `two-scores-lines-${path === '/' ? 'today' : 'day'}`);
	}
});

test(`${graceDay}: only Grace offers "Hit the cap", which turns Grace's field to "Grace · Reps at the cap" and leaves the 400's time alone; 87 reps save as Grace reps (rules out a cap on the 400, or the cap switching the wrong field)`, async ({ page }) => {
	await sessionFields(page, graceDay);
	await expect(hitTheCap(page)).toHaveCount(1);
	await box(page, '400 test · Time').pressSequentially('110');
	await hitTheCap(page).click();
	await expect(box(page, 'Grace · Reps at the cap')).toHaveValue('');
	await expect(box(page, 'Grace · Time')).toHaveCount(0);
	await expect(box(page, '400 test · Time')).toHaveValue('1:10');
	await box(page, 'Grace · Reps at the cap').fill('87');
	await effort(page, 9).click();
	await save(page).click();
	await expect(page.getByTestId('saved')).toContainText('Session saved');
	const [stored] = await sessionRecords(page);
	expect(stored?.record).toMatchObject({ score: { blockIndex: 0, type: 'time', value: 70 }, otherScores: [{ blockIndex: 1, type: 'reps', value: 87 }] });
});

for (const [what, date] of [['the Mile', mile], ['the 10k', tenK], ['the 400', fourHundred]] as const) {
	test(`${what} (${date}) has no time cap and shows no "Hit the cap" (rules out the cap offered on every for-time score)`, async ({ page }) => {
		await sessionFields(page, date);
		await expect(page.getByRole('group', { name: 'Whole-day RPE' })).toBeVisible();
		await expect(hitTheCap(page)).toHaveCount(0);
	});
}

test(`Fran (${fran}), one scored test with a 10 min cap, keeps the unprefixed "Time" field and its "Hit the cap", and saves no otherScores (rules out a block prefix or a second-score key on every scored day)`, async ({ page }) => {
	await sessionFields(page, fran);
	await expect(box(page, 'Time')).toBeVisible();
	await expect(page.getByRole('textbox', { name: / · / })).toHaveCount(0);
	await expect(hitTheCap(page)).toHaveCount(1);
	await box(page, 'Time').fill('5:10');
	await effort(page, 8).click();
	await save(page).click();
	await expect(page.getByTestId('saved')).toContainText('RPE 8 · 5:10');
	const [stored] = await sessionRecords(page);
	expect(stored?.record.score).toMatchObject({ type: 'time', value: 310 });
	expect(stored?.record).not.toHaveProperty('otherScores');
});
