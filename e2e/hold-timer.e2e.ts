import type { Page } from '@playwright/test';
import { logSteps } from '../src/lib/features/log/steps.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { seedLog } from './seed-log.ts';
import { servedSession } from './served-plan.ts';
import { serverRows } from './server-db.ts';
import { e2eSyncToken } from './sync-env.ts';
import { expect, openDisclosure, test } from './test.ts';

// why: the day the athlete met "1 rep": 2026-12-24, L-sit 4 x 15 s; the frozen week 2 adds a range on dip bars and a plank rated by effort
const single = servedSession('L-sit 4 x 15 s', (s) => s.date === '2026-12-24' && s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'holdSets' && p.seconds === 15 && p.secondsTo === undefined)));
const range = servedSession('L-sit 4 x 15-20 s', (s) => s.date === '2026-12-10' && s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'holdSets' && p.secondsTo === 20)));
const rated = servedSession('a plank rated by effort', (s) => s.date === '2026-12-08' && s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'holdSets' && p.rateEffort === true)));

const lead = 10;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const footer = (page: Page) => page.locator('footer');
const primary = (page: Page) => footer(page).locator('button.primary');
const hero = (page: Page) => page.locator('main .stepper .count');
const clock = (page: Page) => page.getByRole('timer');
const title = (page: Page) => page.locator('header .title');
const target = (page: Page) => page.locator('main .target');

type Session = typeof single;
interface StoredSet {
	id: string;
	pending: 0 | 1;
	record: { blockIndex: number; setIndex: number; movement: string; reps: number; seconds?: number; rpe?: number; deletedAt?: string };
}

async function holdsOf(page: Page): Promise<StoredSet[]> {
	const all = await page.evaluate(
		() =>
			new Promise<StoredSet[]>((resolve, reject) => {
				const open = indexedDB.open('golden-hour-log');
				open.onerror = () => reject(open.error);
				open.onsuccess = () => {
					const rows = open.result.transaction('records').objectStore('records').getAll();
					rows.onerror = () => reject(rows.error);
					rows.onsuccess = () => {
						open.result.close();
						resolve(rows.result as StoredSet[]);
					};
				};
			})
	);
	return all.filter((r) => ['l_sit', 'plank'].includes(r.record.movement) && !r.record.deletedAt).toSorted((a, b) => a.record.setIndex - b.record.setIndex);
}
const saved = async (page: Page) => (await holdsOf(page)).map((r) => [r.record.reps, r.record.seconds]);

const setRecord = (session: Session, at: { blockIndex: number; prescriptionIndex: number; setIndex: number; movement: string; reps?: number }) => ({
	id: crypto.randomUUID().replace(/^(.{14})./, '$17'),
	sessionId: session.id,
	sessionDate: session.date,
	blockIndex: at.blockIndex,
	prescriptionIndex: at.prescriptionIndex,
	setIndex: at.setIndex,
	movement: at.movement,
	reps: at.reps ?? 1,
	loggedAt: `${session.date}T08:00:00.000-07:00`,
	deviceId: 'e2e'
});

// why: every set before the first hold is already logged, so the log opens on the hold
function setsBefore(session: Session) {
	const steps = logSteps(session);
	return steps.slice(0, steps.findIndex((step) => step.hold)).map((step) => setRecord(session, step));
}

// why: the clock is paused, so every wait is a runFor and each second on screen is exact
async function openHold(page: Page, session: Session, today = session.date): Promise<void> {
	await page.clock.install({ time: new Date(`${today}T09:00:00`) });
	await page.goto('/');
	await seedLog(page, setsBefore(session));
	await page.goto(`/log/${session.date}`);
	await expect(primary(page)).toBeVisible();
	await page.clock.pauseAt(new Date(`${today}T09:30:00`));
}

const run = (page: Page, seconds: number) => page.clock.runFor(seconds * 1000);
// why: Next and Done wait a second after a hold ends, so a late tap on Stop cannot skip the rest (DESIGN-SYSTEM.md, Hold timer)
const settled = (page: Page) => run(page, 1.1);

test.describe('claim 4: a hold is logged in seconds, by its own clock', () => {
	test('the step reads 15 s, never a rep, with Start as the one primary and Done and Add a note quiet under it (rules out the "1 rep" the athlete met on Dec 24, or Done competing with Start)', async ({ page }, testInfo) => {
		await openHold(page, single);
		await expect(title(page)).toHaveText('L-sit · 1 of 4');
		await expect(hero(page)).toHaveText(/^\s*15\s*s\s*$/);
		await expect(page.locator('main')).not.toContainText(/\breps?\b/i);
		await expect(primary(page)).toHaveText('Start');
		for (const name of ['Done', 'Add a note']) await expect(button(page, name)).toHaveClass(/quiet/);
		await captureEvidence(page, testInfo, 'hold-ready');
	});

	test('Start counts 10 s down with Stop in its place, disabled; then counts up, and at 15 s the set saves itself and the rest starts, with Undo, the next hold in seconds, and Next held back for a second (rules out a hold with no get-ready, a countdown, a set waiting for a tap, or a late Stop that skips the rest)', async ({ page }, testInfo) => {
		await openHold(page, single);
		const startBox = await primary(page).boundingBox();
		await button(page, 'Start').click();
		await expect(clock(page)).toHaveText('10');
		await expect(page.locator('main')).toContainText('Get ready');
		await expect(primary(page)).toHaveText('Stop');
		await expect(primary(page)).toBeDisabled();
		const stopBox = await primary(page).boundingBox();
		expect([stopBox?.y, stopBox?.height]).toEqual([startBox?.y, startBox?.height]);
		await expect(button(page, 'Start')).toHaveCount(0);

		await run(page, 9);
		await expect(clock(page)).toHaveText('1');
		await expect(primary(page)).toBeDisabled();
		await run(page, 1.2);
		await expect(clock(page)).toHaveText('0');
		await expect(primary(page)).toBeEnabled();
		await run(page, 7);
		await expect(clock(page)).toHaveText('7');
		await expect(page.locator('main')).toContainText(/of 15 s/);
		await captureEvidence(page, testInfo, 'hold-running');
		expect(await saved(page)).toEqual([]);

		await run(page, 8);
		await expect(button(page, 'Undo')).toBeVisible();
		await expect(target(page)).toContainText(/15\s*s/);
		await expect(page.locator('main')).not.toContainText(/\breps?\b/i);
		await expect(clock(page)).toHaveText(/^(1:00|0:59)$/);
		await expect(page.locator('#next-up .num')).toHaveText('15 s');
		await expect(primary(page)).toHaveText('Next');
		await expect(primary(page)).toBeDisabled();
		await settled(page);
		await expect(primary(page)).toBeEnabled();
		expect(await saved(page)).toEqual([[1, 15]]);
		await captureEvidence(page, testInfo, 'hold-saved');
	});

	test('Stop at 12 s saves 12; Undo puts 12 in the stepper with Done as the primary, and 11 is what is kept (rules out saving the target, or Undo going back to 15 and Start)', async ({ page }, testInfo) => {
		await openHold(page, single);
		await button(page, 'Start').click();
		await run(page, lead + 12.2);
		await button(page, 'Stop').click();
		await expect(target(page)).toContainText(/12\s*s/);
		expect(await saved(page)).toEqual([[1, 12]]);

		await settled(page);
		await button(page, 'Undo').click();
		await expect(hero(page)).toHaveText(/^\s*12\s*s\s*$/);
		await expect(primary(page)).toHaveText('Done');
		await expect(button(page, 'Start again')).toHaveClass(/quiet/);
		await captureEvidence(page, testInfo, 'hold-undone');
		await button(page, 'One second less').click();
		await primary(page).click();
		await expect(button(page, 'Undo')).toBeVisible();
		expect(await saved(page)).toEqual([[1, 11]]);
	});

	test('Undo after a reload still offers the measured 12 s with Done as the primary (rules out a measured hold that can only be timed again once the phone has reloaded the page)', async ({ page }) => {
		await openHold(page, single);
		await button(page, 'Start').click();
		await run(page, lead + 12.2);
		await button(page, 'Stop').click();
		await expect(button(page, 'Undo')).toBeVisible();
		await page.reload();
		await button(page, 'Undo').click();
		await expect(hero(page)).toHaveText(/^\s*12\s*s\s*$/);
		await expect(primary(page)).toHaveText('Done');
	});

	test('Reset mid-hold brings back 15 s and Start, and saves nothing even once the target time has passed (rules out Reset saving, or an abandoned clock that still ends)', async ({ page }) => {
		await openHold(page, single);
		await button(page, 'Start').click();
		await run(page, lead + 5);
		await button(page, 'Reset').click();
		await expect(hero(page)).toHaveText(/^\s*15\s*s\s*$/);
		await expect(primary(page)).toHaveText('Start');
		await run(page, 30);
		await expect(primary(page)).toHaveText('Start');
		expect(await saved(page)).toEqual([]);
	});

	test('a Stop in the first second is a slip: nothing is saved and Start is back; Finish waits while the clock runs (rules out a 0 s hold logged, or the clock abandoned by a stray tap)', async ({ page }) => {
		await openHold(page, single);
		await expect(button(page, 'Finish')).toBeEnabled();
		await button(page, 'Start').click();
		await expect(button(page, 'Finish')).toBeDisabled();
		await run(page, lead + 0.4);
		await button(page, 'Stop').click();
		await expect(primary(page)).toHaveText('Start');
		await expect(button(page, 'Finish')).toBeEnabled();
		expect(await saved(page)).toEqual([]);
	});

	test('a hold timed elsewhere is logged with the quiet Done, no clock run (rules out a clock that has to be used)', async ({ page }) => {
		await openHold(page, single);
		await button(page, 'One second more').click();
		await button(page, 'Done').click();
		await expect(button(page, 'Undo')).toBeVisible();
		expect(await saved(page)).toEqual([[1, 16]]);
	});

	test('15-20 s on dip bars shows its target and setup, runs past 15 and saves 20 (rules out stopping a range at its low end)', async ({ page }, testInfo) => {
		await openHold(page, range);
		await expect(target(page)).toHaveText(/Target\s*15-20 s\s*·\s*dip bars/);
		await expect(hero(page)).toHaveText(/^\s*15\s*s\s*$/);
		await captureEvidence(page, testInfo, 'hold-range');
		await button(page, 'Start').click();
		await run(page, lead + 17.2);
		await expect(clock(page)).toHaveText('17');
		expect(await saved(page)).toEqual([]);
		await run(page, 3);
		await expect(button(page, 'Undo')).toBeVisible();
		expect(await saved(page)).toEqual([[1, 20]]);
	});

	test('a plank rated by effort is not saved by its clock: it waits with 60 s, the effort scale and Done (rules out a rated hold saved with no effort)', async ({ page }, testInfo) => {
		await openHold(page, rated);
		await expect(title(page)).toHaveText(/^Plank/);
		await button(page, 'Start').click();
		await run(page, lead + 60.4);
		await expect(primary(page)).toHaveText('Done');
		await expect(hero(page)).toHaveText(/^\s*60\s*s\s*$/);
		expect(await saved(page)).toEqual([]);
		await page.getByRole('group', { name: 'Set RPE' }).getByRole('button', { name: '8', exact: true }).click();
		await settled(page);
		await captureEvidence(page, testInfo, 'hold-rated');
		await primary(page).click();
		await expect(button(page, 'Undo')).toBeVisible();
		expect((await holdsOf(page)).map((r) => [r.record.seconds, r.record.rpe])).toEqual([[60, 8]]);
	});

	test('a past day has no Start; Done is the primary and logs the seconds (rules out timing a day that is over)', async ({ page }) => {
		await openHold(page, single, '2026-12-26');
		await expect(hero(page)).toHaveText(/^\s*15\s*s\s*$/);
		await expect(button(page, 'Start')).toHaveCount(0);
		await expect(primary(page)).toHaveText('Done');
		await primary(page).click();
		await expect(button(page, 'Undo')).toBeVisible();
		expect(await saved(page)).toEqual([[1, 15]]);
	});
});

test.describe('claims 3 and 5: the day and the server show the seconds', () => {
	const blockIndex = single.blocks.findIndex((b) => b.prescriptions.some((p) => p.kind === 'holdSets'));
	const held = (setIndex: number, seconds?: number) => ({
		...setRecord(single, { blockIndex, prescriptionIndex: 0, setIndex, movement: 'l_sit' }),
		...(seconds === undefined ? {} : { seconds })
	});

	test('the block reads "L-sit 4 × 15 s" and "✓ 15/12 s" (rules out "4 × 1" or "✓ 1/1")', async ({ page }, testInfo) => {
		await openOn(page, single.date);
		await seedLog(page, [held(0, 15), held(1, 12)]);
		await page.reload();
		const block = (await openDisclosure(page, /^L-sit holds/)).locator('xpath=..');
		await expect(block).toContainText('L-sit 4 × 15 s');
		await expect(block).toContainText('✓ 15/12 s');
		await captureEvidence(page, testInfo, 'hold-today');
	});

	test('holds logged as 1 rep before the change show only ✓ (rules out "✓ 1/1" or "✓ 1/1 s")', async ({ page }) => {
		await openOn(page, single.date);
		await seedLog(page, [held(0), held(1)]);
		await page.reload();
		const block = (await openDisclosure(page, /^L-sit holds/)).locator('xpath=..');
		await expect(block.getByText(/^\s*✓/)).toHaveText(/^\s*✓\s*$/);
	});

	test('a hold reaches the server database with its seconds (rules out seconds kept only on the phone)', async ({ page }) => {
		await openOn(page, single.date, '/sync');
		await page.getByRole('textbox', { name: 'Sync token' }).fill(e2eSyncToken);
		await page.getByRole('button', { name: 'Save' }).click();
		await expect(page.getByPlaceholder('Token saved on this device')).toBeVisible();
		await seedLog(page, setsBefore(single));
		await page.goto(`/log/${single.date}`);
		await button(page, 'One second less').click();
		await button(page, 'Done').click();
		await expect.poll(async () => (await holdsOf(page)).map((r) => r.pending)).toEqual([0]);
		const [stored] = await holdsOf(page);
		const [row] = await serverRows('log_entries', [stored!.id]);
		expect(row).toMatchObject({ movement: 'l_sit', reps: 1, seconds: 14 });
	});
});
