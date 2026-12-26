import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { captureEvidence } from './evidence.ts';
import { logSetsUntil, stepTitle, toTimer } from './session-mode.ts';

// why: the frozen days with timed work before more work: the couplet the athlete reported, a mile before an easy run, a 400 before Grace, an easy run before trunk sets, and an EMOM before three rounds
const coupletDay = '2026-12-25';
const mileDay = '2026-12-23';
const twoScoreDay = '2027-02-27';
const runDay = '2026-12-08';
const emomDay = '2027-01-04';
const couplet = 'Bike and burpees';

const seconds = (n: number) => n * 1000;
const lead = 10;

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const box = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const timerBox = (page: Page) => page.getByRole('region', { name: 'Timer' });
const clock = (page: Page) => page.getByRole('timer');
const wholeDay = (page: Page) => page.getByRole('group', { name: 'Whole-day RPE' });
const why = (page: Page) => page.locator('#save-why');

interface StoredSession {
	kind?: string;
	deletedAt?: string;
	score?: { type: string; value: number; blockIndex: number };
	otherScores?: { type: string; value: number }[];
	run?: { distanceMi?: number; seconds?: number };
	splits?: (number | null)[];
	roundTimes?: { seconds: number[] };
}

const savedSessions = (page: Page) =>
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
						resolve((all.result as { record: StoredSession }[]).map((r) => r.record).filter((r) => r.kind === 'session' && !r.deletedAt));
					};
				};
			})
	);

async function openLog(page: Page, date: string): Promise<void> {
	await page.clock.install({ time: new Date(`${date}T09:00:00`) });
	await page.goto(`/log/${date}`);
	await expect(page.locator('footer button').first()).toBeVisible();
	await page.clock.pauseAt(new Date(`${date}T09:30:00`));
}

async function atTheCouplet(page: Page): Promise<void> {
	await openLog(page, coupletDay);
	await logSetsUntil(page, couplet);
}

async function tap(page: Page, name: string): Promise<void> {
	await timerBox(page).getByRole('button', { name, exact: true }).click();
	await page.clock.runFor(500);
}

// why: a tap is followed by half a second, so this leaves the clock at exactly n s after the get-ready
async function runClock(page: Page, n: number): Promise<void> {
	await tap(page, 'Start timer');
	await page.clock.runFor(seconds(lead + n) - 500);
}

async function coupletIn720(page: Page): Promise<void> {
	await runClock(page, 110);
	for (const name of ['Round done', 'Round done', 'Round done', 'Stop']) {
		await tap(page, name);
		if (name !== 'Stop') await page.clock.runFor(seconds(110) - 500);
	}
}

async function save(page: Page): Promise<void> {
	await wholeDay(page).getByRole('button', { name: /^7(, planned)?$/ }).click();
	await button(page, 'Save').click();
	await expect(page.getByTestId('saved')).toContainText('Session saved');
}

const accentFilled = (page: Page) =>
	page.evaluate(() => {
		const probe = document.createElement('span');
		probe.style.color = 'var(--accent)';
		document.body.append(probe);
		const accent = getComputedStyle(probe).color;
		probe.remove();
		return [...document.querySelectorAll('a, button')].filter((el) => (el as HTMLElement).offsetParent !== null && getComputedStyle(el).backgroundColor === accent).map((el) => el.textContent?.trim());
	});

test.describe('claim 1: timed work with more work after it takes its own result before that work opens', () => {
	test('Dec 25: when the couplet stops, 7:20 stays up with Time under it already 7:20, before any row, with no RPE or Save (rules out the reported flow, which asked only after the rows and sit-ups, and a field that hides the clock)', async ({ page }, testInfo) => {
		await atTheCouplet(page);
		await expect(box(page, 'Time')).toHaveCount(0);
		await coupletIn720(page);
		await expect(stepTitle(page)).toHaveText(couplet);
		await expect(clock(page)).toHaveText('7:20');
		await expect(box(page, 'Time')).toHaveValue('7:20');
		expect((await box(page, 'Time').boundingBox())!.y).toBeGreaterThan((await clock(page).boundingBox())!.y);
		await expect(button(page, 'Hit the cap')).toBeVisible();
		await expect(page.locator('#next-up')).toContainText(/Ring rows 3 × 10/);
		await expect(wholeDay(page)).toHaveCount(0);
		await expect(button(page, 'Save')).toHaveCount(0);
		expect(await accentFilled(page)).toEqual(['Next']);
		await captureEvidence(page, testInfo, 'result-couplet-stopped');
		await button(page, 'Next').click();
		await expect(stepTitle(page)).toHaveText('Ring row · 1 of 3');
	});

	test('Dec 25 without the clock: Enter score opens an empty Time on the same step, Timer goes back to Start timer, and Enter score shows what was typed (rules out Enter score skipping to the rows, a one-way switch, or a value lost by looking at the timer)', async ({ page }, testInfo) => {
		await atTheCouplet(page);
		await button(page, 'Enter score').click();
		await expect(stepTitle(page)).toHaveText(couplet);
		await expect(box(page, 'Time')).toHaveValue('');
		await expect(timerBox(page)).toHaveCount(0);
		await captureEvidence(page, testInfo, 'result-couplet-enter-score');
		await box(page, 'Time').fill('715');
		await button(page, 'Timer').click();
		await expect(button(page, 'Start timer')).toBeVisible();
		await expect(box(page, 'Time')).toHaveCount(0);
		await button(page, 'Enter score').click();
		await expect(box(page, 'Time')).toHaveValue('7:15');
	});

	test('Dec 25: 7:75 holds Next with "Fix the score"; blank lets it go, and the session step and the saved session have no score (rules out a bad value carried past its step, a Next held without a reason, or a required score)', async ({ page }, testInfo) => {
		await atTheCouplet(page);
		await button(page, 'Enter score').click();
		await expect(button(page, 'Next')).toBeEnabled();
		await box(page, 'Time').fill('775');
		await expect(box(page, 'Time')).toHaveAttribute('aria-invalid', 'true');
		await expect(button(page, 'Next')).toBeDisabled();
		await expect(why(page)).toHaveText('Fix the score');
		await expect(button(page, 'Next')).toHaveAttribute('aria-describedby', 'save-why');
		await captureEvidence(page, testInfo, 'result-couplet-invalid');
		await box(page, 'Time').fill('');
		await expect(why(page)).toHaveText('');
		await button(page, 'Next').click();
		await expect(stepTitle(page)).toHaveText('Ring row · 1 of 3');
		await logSetsUntil(page, 'Session');
		await expect(box(page, 'Time')).toHaveValue('');
		await save(page);
		const [stored] = await savedSessions(page);
		expect(stored).not.toHaveProperty('score');
	});

	test('Dec 25: the clock at the 10:00 cap asks for Reps at the cap on the step; 92 is still reps after the rows and a reload, and saves as reps (rules out a cap toggle left on the session step, a capped run filled as 10:00, or a cap lost on reload)', async ({ page }) => {
		await atTheCouplet(page);
		await runClock(page, 10 * 60 + 1);
		await expect(clock(page)).toHaveText('10:00');
		await expect(box(page, 'Reps at the cap')).toHaveValue('');
		await expect(button(page, 'Finished')).toHaveAttribute('aria-pressed', 'true');
		await box(page, 'Reps at the cap').fill('92');
		await button(page, 'Next').click();
		await page.reload();
		await expect(stepTitle(page)).toHaveText('Ring row · 1 of 3');
		await logSetsUntil(page, 'Session');
		await expect(box(page, 'Reps at the cap')).toHaveValue('92');
		await save(page);
		expect(await savedSessions(page)).toMatchObject([{ score: { type: 'reps', value: 92 } }]);
	});

	test('Dec 25: a clock left running behind Enter score turns the open field to Reps at the cap when it gets there (rules out a hidden finish that goes unnoticed on the step)', async ({ page }) => {
		await atTheCouplet(page);
		await runClock(page, 60);
		await button(page, 'Enter score').click();
		await expect(box(page, 'Time')).toHaveValue('');
		await page.clock.runFor(seconds(9 * 60 + 1));
		await expect(box(page, 'Reps at the cap')).toHaveValue('');
		await expect(stepTitle(page)).toHaveText(couplet);
	});

	test('Dec 23: the mile takes its time and lap splits, not the easy run\'s distance; 8:75 for a lap holds Next with "Fix the splits"; both are on the session step after the run and save (rules out splits asked only at the end, or every field of the day on one step)', async ({ page }, testInfo) => {
		await openLog(page, mileDay);
		await toTimer(page, mileDay);
		await expect(stepTitle(page)).toHaveText('One-mile time trial');
		await runClock(page, 425);
		await tap(page, 'Stop');
		await expect(box(page, 'One-mile time trial · Time')).toHaveValue('7:05');
		await expect(page.getByTestId('run-fields')).toHaveCount(0);
		await box(page, 'Lap 1').fill('145');
		await box(page, 'Lap 2').fill('875');
		await expect(button(page, 'Next')).toBeDisabled();
		await expect(why(page)).toHaveText('Fix the splits');
		await box(page, 'Lap 2').fill('147');
		await captureEvidence(page, testInfo, 'result-mile-splits');
		await button(page, 'Next').click();
		await expect(stepTitle(page)).toHaveText('Easy running');
		await button(page, 'Skip timer').click();
		await expect(stepTitle(page)).toHaveText('Session');
		await expect(box(page, 'One-mile time trial · Time')).toHaveValue('7:05');
		await expect(box(page, 'Lap 1')).toHaveValue('1:45');
		await expect(box(page, 'Lap 2')).toHaveValue('1:47');
		await save(page);
		expect(await savedSessions(page)).toMatchObject([{ score: { type: 'time', value: 425 }, splits: [105, 107, null, null] }]);
	});

	test('Feb 27: the 400 asks for its own time and First 200 only; Grace, the last, is asked for on the session step beside the 400 already filled (rules out both scores on the first step, or Grace asked twice)', async ({ page }) => {
		await openLog(page, twoScoreDay);
		await toTimer(page, twoScoreDay);
		await button(page, 'Enter score').click();
		await expect(box(page, 'First 200')).toBeVisible();
		await expect(box(page, 'Grace · Time')).toHaveCount(0);
		await box(page, '400 test · Time').fill('112');
		await box(page, 'First 200').fill('35');
		await button(page, 'Next').click();
		await expect(stepTitle(page)).toHaveText('Grace');
		await button(page, 'Enter score').click();
		await expect(stepTitle(page)).toHaveText('Session');
		await expect(box(page, '400 test · Time')).toHaveValue('1:12');
		await expect(box(page, 'First 200')).toHaveValue('0:35');
		await box(page, 'Grace · Time').fill('305');
		await save(page);
		expect(await savedSessions(page)).toMatchObject([{ score: { value: 72 }, otherScores: [{ value: 185 }], splits: [35] }]);
	});

	test('Dec 8: an easy run stopped at 20:00 before the trunk sets fills Duration on its own step and takes the distance there; a bad distance holds Next; both are kept through a reload and the sets, and save (rules out scores in order but runs still at the end)', async ({ page }, testInfo) => {
		await openLog(page, runDay);
		await toTimer(page, runDay);
		await runClock(page, 20 * 60);
		await tap(page, 'Stop');
		await expect(stepTitle(page)).toHaveText('Easy run');
		await expect(clock(page)).toHaveText('20:00');
		await expect(box(page, 'Duration')).toHaveValue('20:00');
		await box(page, 'Distance in miles').fill('two');
		await expect(button(page, 'Next')).toBeDisabled();
		await expect(why(page)).toHaveText('Fix the distance');
		await box(page, 'Distance in miles').fill('2.1');
		await captureEvidence(page, testInfo, 'result-run');
		await button(page, 'Next').click();
		await expect(button(page, 'Done')).toBeVisible();
		await page.reload();
		await expect(button(page, 'Done')).toBeVisible();
		await logSetsUntil(page, 'Session');
		await expect(box(page, 'Distance in miles')).toHaveValue('2.1');
		await expect(box(page, 'Duration')).toHaveValue('20:00');
		await save(page);
		expect(await savedSessions(page)).toMatchObject([{ run: { distanceMi: 2.1, seconds: 1200 } }]);
	});
});

test.describe('claim 2: a result entered on its step is kept until it is saved with the session', () => {
	test('Dec 25: 7:15 typed over the clock\'s 7:20 survives a reload before Next, one between rows and one on the session step, where it can still be changed; the save has the last value and the four rounds (rules out a value kept only in memory, or the clock refilling its own time on reload)', async ({ page }) => {
		await atTheCouplet(page);
		await coupletIn720(page);
		await box(page, 'Time').fill('715');
		await page.reload();
		await expect(clock(page)).toHaveText('7:20');
		// why: the paused clock needs a tick before the reopened timer sees that it has finished
		await page.clock.runFor(500);
		await expect(box(page, 'Time')).toHaveValue('7:15');
		await button(page, 'Next').click();
		await logSetsUntil(page, 'Ring row · 3 of 3');
		await page.reload();
		await expect(stepTitle(page)).toHaveText('Ring row · 3 of 3');
		await logSetsUntil(page, 'Session');
		await expect(box(page, 'Time')).toHaveValue('7:15');
		await page.reload();
		await expect(box(page, 'Time')).toHaveValue('7:15');
		await box(page, 'Time').fill('712');
		await page.reload();
		await expect(box(page, 'Time')).toHaveValue('7:12');
		await save(page);
		expect(await savedSessions(page)).toMatchObject([{ score: { type: 'time', value: 432 }, roundTimes: { seconds: [110, 110, 110, 110] } }]);
	});

	test('Dec 25: typed without the clock and reloaded before Next, the step comes back on the field with the value (rules out a reload that hides it behind Start timer)', async ({ page }) => {
		await atTheCouplet(page);
		await button(page, 'Enter score').click();
		await box(page, 'Time').fill('715');
		await page.reload();
		await expect(stepTitle(page)).toHaveText(couplet);
		await expect(box(page, 'Time')).toHaveValue('7:15');
		await expect(button(page, 'Next')).toBeEnabled();
	});

	for (const from of ['the couplet', 'the first row'] as const) {
		test(`Dec 25: Finish from ${from} goes to the session step with the typed 7:15, which saves (rules out Finish dropping what was entered)`, async ({ page }) => {
			await atTheCouplet(page);
			await button(page, 'Enter score').click();
			await box(page, 'Time').fill('715');
			if (from === 'the first row') {
				await button(page, 'Next').click();
				await expect(stepTitle(page)).toHaveText('Ring row · 1 of 3');
			}
			await button(page, 'Finish').click();
			await expect(stepTitle(page)).toHaveText('Session');
			await expect(box(page, 'Time')).toHaveValue('7:15');
			await save(page);
			expect(await savedSessions(page)).toMatchObject([{ score: { type: 'time', value: 435 } }]);
		});
	}

	test('Dec 25: saved, undone and corrected to 7:05, a reload before saving again keeps 7:05 (rules out the undone record coming back over the correction)', async ({ page }) => {
		await atTheCouplet(page);
		await button(page, 'Enter score').click();
		await box(page, 'Time').fill('715');
		await button(page, 'Next').click();
		await logSetsUntil(page, 'Session');
		await save(page);
		await button(page, 'Undo').click();
		await expect(box(page, 'Time')).toHaveValue('7:15');
		await box(page, 'Time').fill('705');
		await page.reload();
		await expect(stepTitle(page)).toHaveText('Session');
		await expect(box(page, 'Time')).toHaveValue('7:05');
	});
});

test('claim 3, Jan 4: an EMOM with work after it has no result, so its end shows Next and no field (rules out a field for every timed step)', async ({ page }) => {
	await openLog(page, emomDay);
	await toTimer(page, emomDay);
	await runClock(page, 8 * 60 + 1);
	await expect(button(page, 'Next')).toBeEnabled();
	await expect(page.locator('main').getByRole('textbox')).toHaveCount(0);
});

test.describe('claim 4: on its own step too, the clock fills only what the athlete did not type', () => {
	test('Dec 25: a typed 7:00 outlives the clock\'s 7:20 and a Reset (rules out the finish overwriting the open field, or Reset clearing it)', async ({ page }) => {
		await atTheCouplet(page);
		await button(page, 'Enter score').click();
		await box(page, 'Time').fill('700');
		await button(page, 'Timer').click();
		await coupletIn720(page);
		await expect(clock(page)).toHaveText('7:20');
		await expect(box(page, 'Time')).toHaveValue('7:00');
		await tap(page, 'Reset');
		await button(page, 'Enter score').click();
		await expect(box(page, 'Time')).toHaveValue('7:00');
	});

	test('Dec 25: Reset takes back the 7:20 it filled and returns to Start timer, and a second run fills its own time (rules out a stale score, or a step stuck on its first run)', async ({ page }) => {
		await atTheCouplet(page);
		await coupletIn720(page);
		await tap(page, 'Reset');
		await expect(button(page, 'Start timer')).toBeVisible();
		await expect(button(page, 'Next')).toHaveCount(0);
		await button(page, 'Enter score').click();
		await expect(box(page, 'Time')).toHaveValue('');
		await button(page, 'Timer').click();
		await coupletIn720(page);
		await expect(box(page, 'Time')).toHaveValue('7:20');
	});
});

test('claim 5, Dec 25: 7:15 entered, then Dec 26, Dec 23 and Dec 21 only opened: the couplet comes back with 7:15 and Next (rules out another day\'s empty fields kept over the day being trained)', async ({ page }) => {
	await atTheCouplet(page);
	await button(page, 'Enter score').click();
	await box(page, 'Time').fill('715');
	for (const other of ['2026-12-26', '2026-12-23', '2026-12-21']) {
		await page.goto(`/log/${other}`);
		await expect(page.locator('footer button').first()).toBeVisible();
		await page.clock.runFor(seconds(2));
	}
	await page.goto(`/log/${coupletDay}`);
	await expect(stepTitle(page)).toHaveText(couplet);
	await expect(box(page, 'Time')).toHaveValue('7:15');
	await expect(button(page, 'Next')).toBeEnabled();
});
