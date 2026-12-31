import type { Page } from '@playwright/test';
import { logSteps } from '../src/lib/features/log/steps.ts';
import { openOn } from './clock.ts';
import { cuesSince, heardSince, recordCues, wordsLoaded } from './cue-recorder.ts';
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
const hero = (page: Page) => page.locator('main .count.hero');
const clock = (page: Page) => page.getByRole('timer');
const title = (page: Page) => page.locator('header .title');
const target = (page: Page) => page.locator('main .target');
const heldFor = (page: Page) => target(page).locator('.load.num');
const setRpe = (page: Page) => page.getByRole('group', { name: 'Set RPE' });
const asksForNumber = (page: Page) => page.locator('main').locator('input, .stepper, [role="group"], button[aria-label*="second" i]');

type Session = typeof single;
interface StoredSet {
	id: string;
	pending: 0 | 1;
	record: { blockIndex: number; setIndex: number; movement: string; reps: number; seconds?: number; rpe?: number; loggedAt: string; deletedAt?: string };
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

const firstHold = (session: Session) => logSteps(session).findIndex((step) => step.hold);
const setsBefore = (session: Session, index = firstHold(session)) => logSteps(session).slice(0, index).map((step) => setRecord(session, step));

// why: the clock is paused, so every wait is a runFor and each second on screen is exact
async function openLog(page: Page, session: Session, { today = session.date, logged = setsBefore(session) } = {}): Promise<void> {
	await recordCues(page);
	await page.clock.install({ time: new Date(`${today}T09:00:00`) });
	await page.goto('/');
	await seedLog(page, logged);
	await page.goto(`/log/${session.date}`);
	await expect(footer(page).locator('button').first()).toBeVisible();
	await page.clock.pauseAt(new Date(`${today}T09:30:00`));
}

const run = (page: Page, seconds: number) => page.clock.runFor(seconds * 1000);
// why: the primary waits a second after a hold ends, so a late tap on Stop cannot skip the rest (DESIGN-SYSTEM.md, Hold timer)
const settled = (page: Page) => run(page, 1.1);

async function shown(page: Page): Promise<number> {
	const [seconds = 0, minutes = 0] = (await clock(page).innerText()).trim().split(':').map(Number).reverse();
	return minutes * 60 + seconds;
}
async function restTo(page: Page, left: number): Promise<void> {
	await run(page, (await shown(page)) - left);
	await expect.poll(() => shown(page)).toBeGreaterThanOrEqual(left);
}

async function start(page: Page): Promise<void> {
	await button(page, 'Start').click();
	await wordsLoaded(page);
}

async function holdFor(page: Page, seconds: number): Promise<void> {
	await start(page);
	await run(page, lead + seconds + 0.2);
	await button(page, 'Stop').click();
	await expect(button(page, 'Undo')).toBeVisible();
}

async function saveToken(page: Page): Promise<void> {
	await page.goto('/sync');
	await page.getByRole('textbox', { name: 'Sync token' }).fill(e2eSyncToken);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByPlaceholder('Token saved on this device')).toBeVisible();
}

test.describe('claim 1: the whole walk, from the set before the holds to the step after them', () => {
	/* why: the walk these judge, on both real blocks:
	   the set before    Done; hears Rest, and at its end the long tone, since the L-sit is still to be set up; Next
	   hold 1            Start, the block's only one; 10 s to get ready; hears Work as the clock starts
	   holds 1 to 4      a range hears the long tone at its low end; at the target the set saves itself; hears Rest
	   rests 1 to 3      no tap; at 10 s left the long tone and "Get ready", three beeps, then Work with the next clock already running
	   rest 4            hears the long tone at its end, since no set follows; Next */
	for (const { name, session, to, inHold } of [
		{ name: '4 x 15 s', session: single, to: 15, inHold: [] },
		{ name: '4 x 15-20 s', session: range, to: 20, inHold: ['long'] }
	]) {
		test(`L-sit ${name} (${session.date}): four taps in all, every hold saved at ${to} s, each next one starting as its rest ends, and every sound true when heard (rules out a second Start, a second get-ready, a question between holds, Work before the clock, or a chain that stops after set 2)`, async ({ page }, testInfo) => {
			const first = firstHold(session);
			const { restSeconds, setCount } = logSteps(session)[first]!;
			expect([restSeconds, setCount]).toEqual([60, 4]);
			await openLog(page, session, { logged: setsBefore(session, first - 1) });
			const taps: string[] = [];
			const tap = async (label: string) => {
				taps.push(label);
				await button(page, label).click();
			};

			if (logSteps(session)[first - 1]!.enterLoad) await page.getByRole('spinbutton', { name: 'Weight' }).fill('60');
			await tap('Done');
			await expect(button(page, 'Undo')).toBeVisible();
			await wordsLoaded(page);
			await run(page, 1);
			expect(await cuesSince(page), 'the set before is done').toEqual(['rest']);
			await run(page, (await shown(page)) + 0.5);
			expect(await cuesSince(page), 'its rest is over, the hold still to set up').toEqual(['long']);
			await run(page, 30);
			await expect(title(page)).not.toHaveText(/L-sit/);
			await tap('Next');
			await expect(title(page)).toHaveText('L-sit · 1 of 4');
			await run(page, 30);
			await expect(primary(page)).toHaveText('Start');
			await expect(asksForNumber(page)).toHaveCount(0);
			expect(await heardSince(page), 'nothing until Start').toEqual([]);

			await tap('Start');
			await run(page, 9.5);
			expect(await heardSince(page), 'getting ready').toEqual(['beep', 'beep', 'beep']);
			await run(page, 0.8);
			for (let set = 1; set <= setCount; set++) {
				expect(await cuesSince(page), `hold ${set} starts`).toEqual(['work']);
				await expect(title(page)).toHaveText(`L-sit · ${set} of 4`);
				await expect(clock(page)).toHaveText(/^[01]$/);
				await expect(page.locator('main')).not.toContainText('Get ready');
				await run(page, to - 3 - (await shown(page)));
				expect(await saved(page)).toHaveLength(set - 1);
				await run(page, 3.3);
				await expect(button(page, 'Undo')).toBeVisible();
				await run(page, 0.5);
				expect(await cuesSince(page), `hold ${set}, then its rest`).toEqual([...inHold, 'rest']);
				expect(await saved(page)).toEqual(Array(set).fill([1, to]));
				if (set === setCount) break;

				await restTo(page, 12);
				expect(await heardSince(page), `rest ${set}`).toEqual([]);
				await expect(page.locator('main')).not.toContainText('Get ready');
				await run(page, 2.5);
				expect(await heardSince(page), `10 s before hold ${set + 1}`).toEqual(['long']);
				await expect(page.locator('main')).toContainText('Get ready');
				if (set === 1) await captureEvidence(page, testInfo, `hold-get-ready-${to}`);
				await run(page, 7);
				expect(await heardSince(page)).not.toContain('work');
				await run(page, 3);
			}
			await run(page, (await shown(page)) + 0.5);
			expect(await cuesSince(page), 'the last rest is over').toEqual(['long']);
			await run(page, 40);
			expect(await saved(page)).toEqual(Array(setCount).fill([1, to]));
			await tap('Next');
			await expect(title(page)).not.toHaveText(/L-sit/);
			expect(taps).toEqual(['Done', 'Next', 'Start', 'Next']);

			const ends = (await holdsOf(page)).map((r) => Date.parse(r.record.loggedAt) / 1000);
			for (const [i, end] of ends.slice(1).entries()) expect(end - ends[i]!, `hold ${i + 1} to ${i + 2}`).toBeCloseTo(restSeconds! + to, 0);
		});
	}
});

test.describe('claim 3: no seconds before a hold, and the saved ones corrected after it', () => {
	test('the step shows its target, never a rep and no number to set, with Start as the one primary and Done and Add a note quiet under it (rules out the stepper the athlete met, "1 rep", or Done competing with Start)', async ({ page }, testInfo) => {
		await openLog(page, single);
		await expect(title(page)).toHaveText('L-sit · 1 of 4');
		await expect(hero(page)).toHaveText(/^\s*15\s*s\s*$/);
		await expect(asksForNumber(page)).toHaveCount(0);
		await expect(page.locator('main')).not.toContainText(/\breps?\b/i);
		await expect(primary(page)).toHaveText('Start');
		for (const name of ['Done', 'Add a note']) await expect(button(page, name)).toHaveClass(/quiet/);
		await captureEvidence(page, testInfo, 'hold-ready');
	});

	test('15-20 s on dip bars shows both ends and the setup (rules out a range cut to its low end)', async ({ page }, testInfo) => {
		await openLog(page, range);
		await expect(hero(page)).toHaveText(/^\s*15-20\s*s\s*$/);
		await expect(target(page)).toContainText('dip bars');
		await expect(asksForNumber(page)).toHaveCount(0);
		await captureEvidence(page, testInfo, 'hold-range');
	});

	test('Start counts 10 s down with Stop in its place, disabled; the hold saves itself, and the rest shows it with Undo, the next hold in seconds, and a primary held back for a second (rules out Stop live before the hold, or a late Stop that skips the rest)', async ({ page }, testInfo) => {
		await openLog(page, single);
		const startBox = await primary(page).boundingBox();
		await button(page, 'Start').click();
		await expect(clock(page)).toHaveText('10');
		await expect(page.locator('main')).toContainText('Get ready');
		await expect(primary(page)).toHaveText('Stop');
		await expect(primary(page)).toBeDisabled();
		const stopBox = await primary(page).boundingBox();
		expect([stopBox?.y, stopBox?.height]).toEqual([startBox?.y, startBox?.height]);
		await run(page, 9);
		await expect(clock(page)).toHaveText('1');
		await run(page, 8.2);
		await expect(primary(page)).toBeEnabled();
		await expect(clock(page)).toHaveText('7');
		await expect(page.locator('main')).toContainText(/of 15 s/);
		await captureEvidence(page, testInfo, 'hold-running');
		await run(page, 8);
		await expect(button(page, 'Undo')).toBeVisible();
		await expect(heldFor(page)).toHaveText('15');
		await expect(page.locator('main')).not.toContainText(/\breps?\b/i);
		await expect(clock(page)).toHaveText(/^(1:00|0:59)$/);
		await expect(page.locator('#next-up .num')).toHaveText('15 s');
		await expect(primary(page)).toBeDisabled();
		await settled(page);
		await expect(primary(page)).toBeEnabled();
		await expect(primary(page)).toHaveText('Skip rest');
		await captureEvidence(page, testInfo, 'hold-saved');
	});

	test('Stop at 12 s saves 12; − and + in the rest make it 11, then 14, which stays through a reload and reaches the server, and the next hold still starts (rules out saving the target, a correction kept only on screen, one lost to the first sync, or one that stops the chain)', async ({ page }) => {
		await saveToken(page);
		await openLog(page, single);
		await holdFor(page, 12);
		expect(await saved(page)).toEqual([[1, 12]]);
		const [first] = await holdsOf(page);
		const onServer = async () => {
			await run(page, 0.5);
			return (await serverRows('log_entries', [first!.id])).map((row) => row['seconds']);
		};
		await expect.poll(onServer).toEqual([12]);
		const less = button(page, 'Held one second less');
		const more = button(page, 'Held one second more');
		for (const control of [less, more]) {
			const box = (await control.boundingBox())!;
			expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
		}
		await less.click();
		await expect(heldFor(page)).toHaveText('11');
		await expect.poll(() => saved(page)).toEqual([[1, 11]]);
		for (let i = 0; i < 3; i++) await more.click();
		await expect.poll(() => saved(page)).toEqual([[1, 14]]);
		await page.reload();
		await expect(heldFor(page)).toHaveText('14');
		await expect(button(page, 'Undo')).toBeVisible();
		await expect.poll(onServer).toEqual([14]);
		await run(page, (await shown(page)) + 2);
		await expect(title(page)).toHaveText('L-sit · 2 of 4');
		await expect(primary(page)).toHaveText('Stop');
		expect(await saved(page)).toEqual([[1, 14]]);
	});

	test('a hold timed elsewhere is logged with the quiet Done and corrected the same way (rules out a clock that has to be used)', async ({ page }) => {
		await openLog(page, single);
		await button(page, 'Done').click();
		await expect(button(page, 'Undo')).toBeVisible();
		await button(page, 'Held one second more').click();
		await expect.poll(() => saved(page)).toEqual([[1, 16]]);
	});

	test('a rated pair: the v-up asks for its effort, the plank waits for its own Start, saves itself at 60 s, and takes 8 in the rest, through a reload and to the server; the v-up after it does not start (rules out a hold held back for its effort, an effort asked before the work, or one that never leaves the phone)', async ({ page }, testInfo) => {
		await saveToken(page);
		await openLog(page, rated, { logged: [] });
		await button(page, 'Skip timer').click();
		await button(page, 'Next').click();
		await expect(title(page)).toHaveText(/^V-up/);
		await expect(setRpe(page)).toBeVisible();
		await setRpe(page).getByRole('button', { name: '7', exact: true }).click();
		await button(page, 'Done').click();
		await button(page, 'Next').click();
		await expect(title(page)).toHaveText(/^Plank/);
		await run(page, 60);
		await expect(primary(page)).toHaveText('Start');
		await expect(asksForNumber(page)).toHaveCount(0);
		await start(page);
		await run(page, lead + 60.4);
		await expect(button(page, 'Undo')).toBeVisible();
		expect(await saved(page)).toEqual([[1, 60]]);
		await settled(page);
		await setRpe(page).getByRole('button', { name: '8', exact: true }).click();
		await expect(setRpe(page).getByRole('button', { pressed: true })).toHaveText('8');
		await captureEvidence(page, testInfo, 'hold-rated');
		await expect.poll(async () => (await holdsOf(page)).map((r) => r.record.rpe)).toEqual([8]);
		await page.reload();
		await expect(setRpe(page).getByRole('button', { pressed: true })).toHaveText('8');
		const [plank] = await holdsOf(page);
		await expect
			.poll(async () => {
				await run(page, 0.5);
				return (await serverRows('log_entries', [plank!.id])).map((row) => [row['seconds'], row['rpe']]);
			})
			.toEqual([[60, 8]]);
		await run(page, 60);
		await expect(title(page)).toHaveText(/^Plank/);
		await expect(primary(page)).toHaveText('Next');
	});
});

test.describe('claim 4: what stops the chain, and what it never does', () => {
	test('Skip rest with 40 s left leaves 10 to get ready, then the hold runs and saves itself (rules out a skip straight into the hold, or into another Start)', async ({ page }) => {
		await openLog(page, single);
		await holdFor(page, 12);
		await restTo(page, 40);
		await cuesSince(page);
		await button(page, 'Skip rest').click();
		await expect(title(page)).toHaveText('L-sit · 2 of 4');
		await expect(clock(page)).toHaveText('10');
		await expect(page.locator('main')).toContainText('Get ready');
		await run(page, 9.5);
		expect(await cuesSince(page)).toEqual([]);
		await run(page, 0.8);
		expect(await cuesSince(page)).toEqual(['work']);
		await run(page, 15);
		await expect(button(page, 'Undo')).toBeVisible();
		expect(await saved(page)).toEqual([[1, 12], [1, 15]]);
	});

	test('Skip rest with 6 s left leaves those 6 (rules out a skip that makes the wait longer)', async ({ page }) => {
		await openLog(page, single);
		await holdFor(page, 12);
		await restTo(page, 6);
		await cuesSince(page);
		const left = await shown(page);
		await button(page, 'Skip rest').click();
		expect(await shown(page)).toBeLessThanOrEqual(left);
		await run(page, 6.4);
		expect(await cuesSince(page)).toEqual(['work']);
		await expect(clock(page)).toHaveText(/^[01]$/);
	});

	const setHidden = (page: Page, hidden: boolean) =>
		page.evaluate((value) => {
			Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (value ? 'hidden' : 'visible') });
			Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
			document.dispatchEvent(new Event('visibilitychange'));
		}, hidden);

	for (const { how, pass } of [
		{ how: 'with its clock stopped, as a phone does', pass: (page: Page) => page.clock.fastForward(180_000) },
		{ how: 'with its clock still ticking, as a browser may for the first minutes', pass: (page: Page) => run(page, 180) }
	]) {
		test(`a rest that ran out while the page was hidden, ${how}, starts and logs nothing and says no Work; its Start gives the full 10 s (rules out holds logged to a phone in a pocket)`, async ({ page }) => {
			await openLog(page, single);
			await holdFor(page, 12);
			await run(page, 5);
			await cuesSince(page);
			await setHidden(page, true);
			await pass(page);
			await setHidden(page, false);
			await run(page, 1);
			expect(await saved(page)).toEqual([[1, 12]]);
			expect(await cuesSince(page)).not.toContain('work');
			await expect(primary(page)).toHaveText('Start');
			await run(page, 30);
			expect(await saved(page)).toEqual([[1, 12]]);
			await button(page, 'Start').click();
			await expect(title(page)).toHaveText('L-sit · 2 of 4');
			await expect(clock(page)).toHaveText('10');
		});
	}

	for (const { when, left } of [
		{ when: 'early in the rest', left: 50 },
		{ when: 'while getting ready', left: 5 }
	]) {
		test(`Undo ${when} reopens set 1 with Start, and nothing starts or is logged after it (rules out a chain that runs on behind an undone set)`, async ({ page }) => {
			await openLog(page, single);
			await holdFor(page, 12);
			await restTo(page, left);
			await cuesSince(page);
			await button(page, 'Undo').click();
			await expect(primary(page)).toHaveText('Start');
			await run(page, 120);
			await expect(title(page)).toHaveText('L-sit · 1 of 4');
			await expect(primary(page)).toHaveText('Start');
			expect(await saved(page)).toEqual([]);
			expect(await heardSince(page)).toEqual([]);
		});
	}

	test('after Undo, Done logs the seconds the screen shows (rules out a set reopened at its 15 s target that quietly saves the 12 s undone)', async ({ page }, testInfo) => {
		await openLog(page, single);
		await holdFor(page, 12);
		await settled(page);
		await button(page, 'Undo').click();
		await expect(button(page, 'Undo')).toHaveCount(0);
		await captureEvidence(page, testInfo, 'hold-undone');
		const onScreen = parseInt((await hero(page).locator('.num').innerText()).trim(), 10);
		await button(page, 'Done').click();
		await expect(button(page, 'Undo')).toBeVisible();
		expect(await saved(page)).toEqual([[1, onScreen]]);
	});

	test('Reset on the second hold, which started by itself, stops there: set 1 is kept, Start is back, and nothing runs until it is tapped (rules out Reset saving, or a chain that starts again)', async ({ page }) => {
		await openLog(page, single);
		await holdFor(page, 12);
		await run(page, (await shown(page)) + 5);
		await expect(title(page)).toHaveText('L-sit · 2 of 4');
		await cuesSince(page);
		await button(page, 'Reset').click();
		await run(page, 120);
		await expect(title(page)).toHaveText('L-sit · 2 of 4');
		await expect(primary(page)).toHaveText('Start');
		await expect(asksForNumber(page)).toHaveCount(0);
		expect(await saved(page)).toEqual([[1, 12]]);
		expect(await heardSince(page)).toEqual([]);
		await button(page, 'Start').click();
		await expect(clock(page)).toHaveText('10');
	});

	test('a Stop in the first second is a slip: nothing is saved and Start is back; Finish waits while the clock runs (rules out a 0 s hold logged, or the clock abandoned by a stray tap)', async ({ page }) => {
		await openLog(page, single);
		await expect(button(page, 'Finish')).toBeEnabled();
		await button(page, 'Start').click();
		await expect(button(page, 'Finish')).toBeDisabled();
		await run(page, lead + 0.4);
		await button(page, 'Stop').click();
		await expect(primary(page)).toHaveText('Start');
		await expect(button(page, 'Finish')).toBeEnabled();
		expect(await saved(page)).toEqual([]);
	});

	test('a past day has a stepper and Done, no Start, and its next hold has the same after the rest (rules out timing a day that is over, or the chain running on it)', async ({ page }) => {
		await openLog(page, single, { today: '2026-12-26' });
		for (const set of [1, 2]) {
			await expect(title(page)).toHaveText(`L-sit · ${set} of 4`);
			await expect(hero(page)).toHaveText(/^\s*15\s*s\s*$/);
			await expect(button(page, 'Start')).toHaveCount(0);
			await expect(clock(page)).toHaveCount(0);
			await expect(primary(page)).toHaveText('Done');
			await button(page, 'One second less').click();
			await primary(page).click();
			await expect(button(page, 'Undo')).toBeVisible();
			await run(page, 120);
			expect(await saved(page)).toEqual(Array(set).fill([1, 14]));
			await button(page, 'Next').click();
		}
	});
});

test('claim 7: the screen is kept awake through the hold and every second of the rest after it, asked for again when the page comes back, and let go once a rest is over with nothing following (rules out a phone that locks mid-rest and drops the next hold, or a lock never released)', async ({ page }) => {
	await page.addInitScript(() => {
		const held = new Set<object>();
		(window as unknown as { locks: Set<object> }).locks = held;
		// why: as in a real browser, hiding the page drops every lock
		document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && held.clear(), true);
		Object.defineProperty(navigator, 'wakeLock', {
			configurable: true,
			value: {
				request: async () => {
					const lock = { release: async () => void held.delete(lock) };
					held.add(lock);
					return lock;
				}
			}
		});
	});
	const awake = (page: Page) => page.evaluate(() => (window as unknown as { locks: Set<object> }).locks.size > 0);
	const setVisibility = (state: string) =>
		page.evaluate((value) => {
			Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
			document.dispatchEvent(new Event('visibilitychange'));
		}, state);
	const first = firstHold(single);
	await openLog(page, single, { logged: setsBefore(single, first + 2) });
	await expect(title(page)).toHaveText('L-sit · 3 of 4');
	expect(await awake(page)).toBe(false);
	await holdFor(page, 5);
	for (const left of [55, 30, 11, 2]) {
		await restTo(page, left);
		expect(await awake(page), `${left} s of rest left`).toBe(true);
		if (left === 30) {
			await setVisibility('hidden');
			expect(await awake(page)).toBe(false);
			await setVisibility('visible');
			await expect.poll(() => awake(page)).toBe(true);
		}
	}
	await run(page, 5);
	await expect(primary(page)).toHaveText('Stop');
	expect(await awake(page), 'hold 4').toBe(true);
	await run(page, 15);
	await expect(button(page, 'Undo')).toBeVisible();
	await restTo(page, 20);
	expect(await awake(page), 'the last rest').toBe(true);
	await run(page, 25);
	await expect.poll(() => awake(page)).toBe(false);
});

test.describe('claims 3 and 5: the day shows the seconds', () => {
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
});
