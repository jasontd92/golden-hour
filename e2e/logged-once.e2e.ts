import type { Page } from '@playwright/test';
import { logSteps, stepTitle as titleOf } from '../src/lib/features/log/steps.ts';
import { cuesSince, heardSince, recordCues, wordsLoaded } from './cue-recorder.ts';
import { seedLog } from './seed-log.ts';
import { servedSession } from './served-plan.ts';
import { logSetsUntil, stepTitle } from './session-mode.ts';
import { expect, openDisclosure, test } from './test.ts';

// why: the served day with four set blocks and nothing between them: cleans, push-ups with rows, pull-ups, an L-sit 4 x 15 s
const session = servedSession('cleans, push-ups with rows, pull-ups and an L-sit', (s) => s.date === '2026-12-24' && s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'holdSets')));
const steps = logSteps(session);
const blocks = [...new Set(steps.map((s) => s.blockIndex))];
const [cleans, rows, pullUps, lSit] = blocks as [number, number, number, number];
const lastClean = steps.findLast((s) => s.blockIndex === cleans)!;

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const timer = (page: Page) => page.getByRole('timer');
const nextUp = (page: Page) => page.locator('#next-up .num');
const run = (page: Page, seconds: number) => page.clock.runFor(seconds * 1000);
const leftOf = async (page: Page) => {
	const [seconds = 0, minutes = 0] = (await timer(page).innerText()).trim().split(':').map(Number).reverse();
	return minutes * 60 + seconds;
};

async function setsOnRecord(page: Page): Promise<string[]> {
	const records = await page.evaluate(
		() =>
			new Promise<{ record: { kind?: string; blockIndex: number; prescriptionIndex: number; setIndex: number; deletedAt?: string } }[]>((resolve, reject) => {
				const open = indexedDB.open('golden-hour-log');
				open.onerror = () => reject(open.error);
				open.onsuccess = () => {
					const all = open.result.transaction('records').objectStore('records').getAll();
					all.onerror = () => reject(all.error);
					all.onsuccess = () => {
						open.result.close();
						resolve(all.result);
					};
				};
			})
	);
	return records.filter(({ record }) => record.kind === undefined && !record.deletedAt).map(({ record: r }) => `${r.blockIndex}.${r.prescriptionIndex}.${r.setIndex}`).toSorted();
}
const everySet = steps.map((s) => `${s.blockIndex}.${s.prescriptionIndex}.${s.setIndex}`).toSorted();

async function openWithMarked(page: Page, marked: number[]): Promise<void> {
	await recordCues(page);
	await page.clock.install({ time: new Date(`${session.date}T09:00:00`) });
	await page.goto('/');
	for (const index of marked) {
		const name = session.blocks[index]!.name;
		const block = (await openDisclosure(page, new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))).locator('xpath=../..');
		await block.getByRole('button', { name: 'Mark done', exact: true }).click();
		await expect(block.getByRole('img', { name: 'Done' })).toBeVisible();
	}
	await page.getByRole('link', { name: /^(Start|Continue)$/ }).click();
	await expect(stepTitle(page)).toHaveText(titleOf(steps[0]!));
	await page.clock.pauseAt(new Date(`${session.date}T09:30:00`));
}

async function toLastClean(page: Page): Promise<void> {
	for (const clean of steps.filter((s) => s.blockIndex === cleans)) {
		await expect(stepTitle(page)).toHaveText(titleOf(clean));
		await button(page, 'Done').click();
		await expect(button(page, 'Undo')).toBeVisible();
		// why: the clock is paused, and two sounds at one instant are one to the recorder
		await wordsLoaded(page);
		await run(page, 1);
		if (clean !== lastClean) await button(page, 'Next').click();
	}
	await cuesSince(page);
}

test('rows and L-sit marked done on Today, then the rest of the log worked through: after the cleans come the pull-ups, announced by name and with "Work", then Session, and every set has one record (rules out the reported stop on the marked block and its second record)', async ({ page }) => {
	await openWithMarked(page, [rows, lSit]);
	await toLastClean(page);
	await expect(nextUp(page)).toHaveText('Strict pull-ups 4 × 6');
	await run(page, (await leftOf(page)) + 0.5);
	expect(await cuesSince(page)).toEqual(['work']);
	await button(page, 'Next').click();
	await expect(stepTitle(page)).toHaveText('Strict pull-up · 1 of 4');
	await logSetsUntil(page, 'Session');
	expect(await setsOnRecord(page)).toEqual(everySet);
});

test('rows and pull-ups marked: the rest before the L-sit ends on one long tone and nothing starts (rules out "Work" for a marked set, or for a hold that waits for Start)', async ({ page }) => {
	await openWithMarked(page, [rows, pullUps]);
	await toLastClean(page);
	await expect(nextUp(page)).toHaveText('L-sit 4 × 15 s');
	await run(page, (await leftOf(page)) + 0.5);
	expect(await cuesSince(page)).toEqual(['long']);
	await button(page, 'Next').click();
	await expect(stepTitle(page)).toHaveText('L-sit · 1 of 4');
	await run(page, 60);
	expect(await heardSince(page)).toEqual([]);
	await expect(button(page, 'Start')).toBeVisible();
});

test('everything after the cleans marked: Next says Session, the rest ends on the long tone, and Next goes there (rules out offering a marked set, or "Work" with no work left)', async ({ page }) => {
	await openWithMarked(page, [rows, pullUps, lSit]);
	await toLastClean(page);
	await expect(nextUp(page)).toHaveText('Session');
	await run(page, (await leftOf(page)) + 0.5);
	expect(await cuesSince(page)).toEqual(['long']);
	await button(page, 'Next').click();
	await expect(stepTitle(page)).toHaveText('Session');
	expect(await setsOnRecord(page)).toEqual(everySet);
});

test('rows marked, the page reloaded in the rest after the last clean: the clean, its running rest and Undo are still there (rules out a reload that drops the rest and moves on)', async ({ page }) => {
	await openWithMarked(page, [rows]);
	await toLastClean(page);
	await run(page, 10);
	const left = await leftOf(page);
	await page.reload();
	await expect(stepTitle(page)).toHaveText(titleOf(lastClean));
	await expect(button(page, 'Undo')).toBeVisible();
	expect(Math.abs((await leftOf(page)) - left)).toBeLessThanOrEqual(2);
});

test('the last two holds on record: hold 1 runs into hold 2, and hold 2 into no other: its rest ends on the long tone, no clock starts, and each hold has one record (rules out a chain that times and saves a hold again)', async ({ page }) => {
	await recordCues(page);
	await page.clock.install({ time: new Date(`${session.date}T09:00:00`) });
	await page.goto('/');
	const recorded = steps.filter((s) => !s.hold || s.setIndex >= 2);
	await seedLog(
		page,
		recorded.map((s, i) => ({
			id: `01938a5e-0000-7000-8000-${String(900 + i).padStart(12, '0')}`,
			sessionId: session.id,
			sessionDate: session.date,
			blockIndex: s.blockIndex,
			prescriptionIndex: s.prescriptionIndex,
			setIndex: s.setIndex,
			movement: s.movement,
			reps: s.reps ?? 1,
			...(s.hold ? { seconds: s.hold.seconds } : {}),
			loggedAt: `${session.date}T08:00:00.000-07:00`,
			deviceId: 'e2e'
		}))
	);
	await page.goto(`/log/${session.date}`);
	await expect(stepTitle(page)).toHaveText('L-sit · 1 of 4');
	await page.clock.pauseAt(new Date(`${session.date}T09:30:00`));
	await button(page, 'Start').click();
	await wordsLoaded(page);
	await run(page, 25.5);
	await expect(button(page, 'Undo')).toBeVisible();
	await run(page, (await leftOf(page)) + 1);
	await expect(stepTitle(page)).toHaveText('L-sit · 2 of 4');
	await expect(button(page, 'Stop')).toBeVisible();
	await run(page, 15);
	await expect(button(page, 'Undo')).toBeVisible();
	await run(page, 0.5);
	await cuesSince(page);
	await expect(nextUp(page)).toHaveText('Session');
	await run(page, (await leftOf(page)) + 40);
	expect(await cuesSince(page)).toEqual(['long']);
	await expect(stepTitle(page)).toHaveText('L-sit · 2 of 4');
	await button(page, 'Next').click();
	await expect(stepTitle(page)).toHaveText('Session');
	expect(await setsOnRecord(page)).toEqual(everySet);
});
