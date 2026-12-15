import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { captureEvidence } from './evidence.ts';
import { servedSession } from './served-plan.ts';

// why: the metcon timer redesign (whiteboard above the clock, rounds counted as you go). Each date is found in the served plan, so a head-coach rewrite re-points the spec instead of silently testing another workout
const amrap20 = servedSession('an AMRAP 20 of bike, power cleans and pull-ups', (s) =>
	s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'amrap' && p.minutes === 20 && p.movements.length === 3 && p.movements[1]?.movement === 'power_clean'))
).date;
const threeRounds = servedSession('3 rounds for time with no cap of run, 6 pull-ups, 10 push press', (s) =>
	s.blocks.some((b) =>
		b.prescriptions.some(
			(p) =>
				p.kind === 'forTime' &&
				p.rounds === 3 &&
				p.timeCapMinutes === undefined &&
				p.movements[0]?.movement === 'run' &&
				p.movements.some((m) => m.movement === 'push_press' && 'reps' in m && m.reps === 10)
		)
	)
).date;
const emom8 = servedSession('an EMOM 8 as the only timed work', (s) =>
	s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'emom' && p.minutes === 8)) &&
	!s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'forTime' || p.kind === 'amrap' || p.kind === 'intervals'))
).date;
const fightGoneBad = servedSession('Fight Gone Bad', (s) => s.tests?.includes('fight-gone-bad') === true).date;
const fran = servedSession('Fran with a 10 min cap', (s) =>
	s.tests?.length === 1 && s.tests[0] === 'fran' && s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'forTime' && p.timeCapMinutes === 10))
).date;

const stepTitle = (page: Page) => page.locator('header .title');
const timerBox = (page: Page) => page.getByRole('region', { name: 'Timer' });
const board = (page: Page) => page.getByRole('region', { name: 'Whiteboard' });
const shown = (page: Page) => timerBox(page).getByRole('timer');
const roundDone = (page: Page) => timerBox(page).getByRole('button', { name: 'Round done', exact: true });
const stop = (page: Page) => timerBox(page).getByRole('button', { name: 'Stop', exact: true });
const undoRound = (page: Page) => timerBox(page).getByRole('button', { name: 'Undo round', exact: true });
const dots = (page: Page) => timerBox(page).getByRole('img', { name: /rounds done$/ });
const roundsScore = (page: Page) => page.getByRole('textbox', { name: 'Rounds + reps' });
const timeScore = (page: Page) => page.getByRole('textbox', { name: 'Time' });
const seconds = (n: number) => n * 1000;
const lead = 10;

// why: as in session-timer.e2e.ts, pausing the clock makes Start timer begin at an exact time, so each runFor lands on a known second
async function sessionStep(page: Page, date: string): Promise<void> {
	await page.clock.install({ time: new Date(`${date}T09:00:00`) });
	await page.goto(`/log/${date}`);
	await expect(page.locator('footer button').first()).toBeVisible();
	if ((await stepTitle(page).textContent()) !== 'Session') await page.getByRole('button', { name: 'Finish', exact: true }).click();
	await expect(stepTitle(page)).toHaveText('Session');
	await page.clock.pauseAt(new Date(`${date}T09:30:00`));
}

// why: Finish early is not saved, so only a day whose sets are all logged reopens on the Session step after a reload
async function sessionStepAfterSets(page: Page, date: string): Promise<void> {
	await page.clock.install({ time: new Date(`${date}T09:00:00`) });
	await page.goto(`/log/${date}`);
	const next = page.getByRole('button', { name: 'Next', exact: true });
	await expect(page.getByRole('button', { name: 'Done', exact: true }).or(next)).toBeVisible();
	for (let set = 0; set < 60 && (await stepTitle(page).textContent()) !== 'Session'; set++) {
		if (!(await next.isVisible())) await page.getByRole('button', { name: 'Done', exact: true }).click();
		await next.click();
	}
	await expect(stepTitle(page)).toHaveText('Session');
	await page.clock.pauseAt(new Date(`${date}T09:30:00`));
}

// why: Start timer is clicked at T and the nudge leaves the clock at T + 0.5 s, so afterStart(n) lands exactly n s after the get-ready ends
async function startTimer(page: Page): Promise<void> {
	await timerBox(page).getByRole('button', { name: 'Start timer' }).click();
	await page.clock.runFor(500);
}
const afterStart = (n: number) => seconds(lead + n) - 500;

async function tap(page: Page, button: ReturnType<typeof roundDone>): Promise<void> {
	await button.click();
	await page.clock.runFor(500);
}

async function reopenTimer(page: Page): Promise<void> {
	await expect(timerBox(page)).toHaveCount(0);
	await page.getByRole('button', { name: 'Timer', exact: true }).click();
	await expect(timerBox(page)).toBeVisible();
}

test.describe('claim 1: a Whiteboard region shows the timed workout as written, before, during and after the clock', () => {
	test(`AMRAP 20 (${amrap20}): the Whiteboard reads "AMRAP 20", one item per movement written exactly as Today writes it ("6 hang power cleans", "3 strict pull-ups"), and the block notes, before Start, in the get-ready, while running and reopened after the finish (rules out a board shown only before Start, a board inside the clock region, one line for the whole workout, a board that drops the coach's variant, or dropped notes)`, async ({ page }, testInfo) => {
		await sessionStep(page, amrap20);
		const items = board(page).getByRole('listitem');
		const asWritten = async () => {
			await expect(board(page)).toBeVisible();
			await expect(board(page)).toContainText('AMRAP 20');
			// why: each line exactly as Today writes it, the coach's variant included (movement-variants.e2e.ts claim 1), so a board that drops "hang" or "strict" fails
			await expect(items).toHaveText(['0.3 mi bike', '6 hang power cleans', '3 strict pull-ups']);
			await expect(board(page)).toContainText('Hang power cleans · strict pull-ups');
			await expect(timerBox(page).getByRole('region', { name: 'Whiteboard' })).toHaveCount(0);
		};
		await expect(timerBox(page).getByRole('button', { name: 'Start timer' })).toBeVisible();
		await asWritten();

		await startTimer(page);
		await expect(shown(page)).toHaveText('10');
		await asWritten();

		await page.clock.runFor(afterStart(60));
		await expect(shown(page)).toHaveText('19:00');
		await asWritten();
		await captureEvidence(page, testInfo, 'metcon-whiteboard-amrap-running');

		await page.clock.runFor(seconds(19 * 60 + 1));
		await reopenTimer(page);
		await asWritten();
	});

	test(`3 rounds for time (${threeRounds}): the scheme line reads "3 rounds for time" and the push press item carries its 35 lb load (rules out a scheme line that drops the round count, or movements without loads)`, async ({ page }) => {
		await sessionStep(page, threeRounds);
		await expect(board(page)).toContainText('3 rounds for time');
		await expect(board(page).getByRole('listitem')).toHaveCount(3);
		await expect(board(page).getByRole('listitem').filter({ hasText: /push press/i })).toContainText(/10 push press.*35 lb/i);
	});

	test(`Fight Gone Bad (${fightGoneBad}): only the movement being worked is aria-current="step", moving thruster → SDHP with the phase, none during rest, thruster again in round 2 (rules out a highlight stuck on the first movement, more than one current item, or a highlight left on during rest)`, async ({ page }, testInfo) => {
		await sessionStep(page, fightGoneBad);
		const items = board(page).getByRole('listitem');
		const current = board(page).locator('li[aria-current="step"]');
		await expect(items).toHaveCount(5);
		await expect(current).toHaveCount(0);

		await startTimer(page);
		await expect(shown(page)).toHaveText('10');
		await expect(current).toHaveCount(0);

		await page.clock.runFor(afterStart(1));
		await expect(current).toHaveCount(1);
		await expect(items.nth(0)).toHaveAttribute('aria-current', 'step');
		await expect(current).toContainText(/thruster/i);
		await captureEvidence(page, testInfo, 'metcon-whiteboard-fgb-thruster');

		await page.clock.runFor(seconds(60));
		await expect(current).toHaveCount(1);
		await expect(items.nth(1)).toHaveAttribute('aria-current', 'step');
		await expect(items.nth(0)).not.toHaveAttribute('aria-current', 'step');
		await expect(current).toContainText(/SDHP/);

		await page.clock.runFor(seconds(4 * 60));
		await expect(timerBox(page)).toContainText(/rest/i);
		await expect(current).toHaveCount(0);

		await page.clock.runFor(seconds(60));
		await expect(timerBox(page)).toContainText('2/3');
		await expect(current).toHaveCount(1);
		await expect(items.nth(0)).toHaveAttribute('aria-current', 'step');
	});
});

test.describe('claim 2: AMRAP and multi-round for time count rounds with Round done', () => {
	test(`AMRAP 20 (${amrap20}): Round done is shown but disabled in the get-ready, then each tap counts a round with "Last round" timed from the end of the get-ready or the previous tap, and Undo round removes only the last tap (rules out a split timed from Start, a cumulative time, an Undo that clears all, or a button hidden during the get-ready)`, async ({ page }, testInfo) => {
		await sessionStep(page, amrap20);
		await startTimer(page);
		await expect(shown(page)).toHaveText('10');
		await expect(roundDone(page)).toBeVisible();
		await expect(roundDone(page)).toBeDisabled();

		await page.clock.runFor(afterStart(1));
		await expect(roundDone(page)).toBeEnabled();
		await expect(undoRound(page)).toHaveCount(0);
		const box = await roundDone(page).boundingBox();
		const height = page.viewportSize()?.height ?? 0;
		expect(box && box.y >= (height * 2) / 3, 'Round done sits in the bottom third').toBe(true);

		await page.clock.runFor(seconds(3 * 60 + 4));
		await tap(page, roundDone(page));
		await expect(timerBox(page)).toContainText('1 round');
		await expect(timerBox(page)).toContainText('Last round 3:05');

		await page.clock.runFor(seconds(2 * 60 + 50) - 500);
		await tap(page, roundDone(page));
		await expect(timerBox(page)).toContainText('2 rounds');
		await expect(timerBox(page)).toContainText('Last round 2:50');
		await expect(roundDone(page)).toBeVisible();
		await captureEvidence(page, testInfo, 'metcon-amrap-two-rounds');

		await undoRound(page).click();
		await expect(timerBox(page)).toContainText('1 round');
		await expect(timerBox(page)).not.toContainText('2 rounds');
		await expect(timerBox(page)).toContainText('Last round 3:05');
		await expect(undoRound(page)).toBeVisible();
	});

	test(`3 rounds for time (${threeRounds}): dots read "n of 3 rounds done", the third round's button reads Stop and stops the clock, Time fills with the total, and the finished timer lists all three round times (rules out Stop on the first round, a clock that keeps running after the last round, a total that includes the get-ready, or a finish showing only the last round)`, async ({ page }, testInfo) => {
		await sessionStep(page, threeRounds);
		await startTimer(page);
		await expect(roundDone(page)).toBeDisabled();
		await expect(stop(page)).toHaveCount(0);

		await page.clock.runFor(afterStart(150));
		await expect(dots(page)).toHaveAccessibleName('0 of 3 rounds done');
		await tap(page, roundDone(page));
		await expect(dots(page)).toHaveAccessibleName('1 of 3 rounds done');
		await expect(timerBox(page)).toContainText('Last round 2:30');
		await expect(stop(page)).toHaveCount(0);

		await page.clock.runFor(seconds(160) - 500);
		await tap(page, roundDone(page));
		await expect(dots(page)).toHaveAccessibleName('2 of 3 rounds done');
		await expect(timerBox(page)).toContainText('Last round 2:40');
		await expect(roundDone(page)).toHaveCount(0);
		await expect(stop(page)).toBeVisible();
		await captureEvidence(page, testInfo, 'metcon-for-time-last-round');

		await page.clock.runFor(seconds(140) - 500);
		await tap(page, stop(page));
		await expect(timeScore(page)).toHaveValue('7:30');
		await page.clock.runFor(seconds(30));
		await reopenTimer(page);
		await expect(shown(page)).toHaveText('7:30');
		await expect(timerBox(page)).toContainText('2:30');
		await expect(timerBox(page)).toContainText('2:40');
		await expect(timerBox(page)).toContainText('2:20');
		await expect(dots(page)).toHaveAccessibleName('3 of 3 rounds done');
		await expect(roundDone(page)).toHaveCount(0);
		await expect(stop(page)).toHaveCount(0);
	});

	test(`3 rounds for time (${threeRounds}): Undo round after the second tap turns Stop back into Round done (rules out an Undo that leaves the last-round Stop armed, so the next tap would stop the clock a round early)`, async ({ page }) => {
		await sessionStep(page, threeRounds);
		await startTimer(page);
		await page.clock.runFor(afterStart(100));
		await tap(page, roundDone(page));
		await page.clock.runFor(seconds(100) - 500);
		await tap(page, roundDone(page));
		await expect(stop(page)).toBeVisible();
		await undoRound(page).click();
		await expect(dots(page)).toHaveAccessibleName('1 of 3 rounds done');
		await expect(stop(page)).toHaveCount(0);
		await expect(roundDone(page)).toBeEnabled();
		await tap(page, roundDone(page));
		await expect(dots(page)).toHaveAccessibleName('2 of 3 rounds done');
		await page.clock.runFor(seconds(5));
		await expect(shown(page)).toHaveText(/^3:2[5-7]$/);
	});
});

test.describe('claim 3: an AMRAP\'s counted rounds fill an empty Rounds + reps score, never a typed one', () => {
	test(`AMRAP 20 (${amrap20}): two rounds counted and the clock runs out: Rounds + reps reads 2, and the reopened timer lists both round times (rules out no fill, a fill with the split time, or a finished timer that drops the rounds)`, async ({ page }) => {
		await sessionStep(page, amrap20);
		await startTimer(page);
		await page.clock.runFor(afterStart(4 * 60 + 10));
		await tap(page, roundDone(page));
		await page.clock.runFor(seconds(4 * 60 + 20) - 500);
		await tap(page, roundDone(page));
		await page.clock.runFor(seconds(20 * 60));
		await expect(roundsScore(page)).toHaveValue('2');
		await reopenTimer(page);
		await expect(shown(page)).toHaveText('20:00');
		await expect(timerBox(page)).toContainText('4:10');
		await expect(timerBox(page)).toContainText('4:20');
		await expect(roundDone(page)).toHaveCount(0);
	});

	test(`AMRAP 20 (${amrap20}): Enter score mid-timer with three rounds counted fills Rounds + reps with 3 (rules out a fill only when the clock runs out)`, async ({ page }) => {
		await sessionStep(page, amrap20);
		await startTimer(page);
		await page.clock.runFor(afterStart(60));
		for (let round = 0; round < 3; round++) {
			await tap(page, roundDone(page));
			await page.clock.runFor(seconds(60) - 500);
		}
		await expect(timerBox(page)).toContainText('3 rounds');
		await page.getByRole('button', { name: 'Enter score', exact: true }).click();
		await expect(roundsScore(page)).toHaveValue('3');
	});

	test(`AMRAP 20 (${amrap20}): a typed 5+12 is kept when the reopened timer counts two rounds and runs out (rules out overwriting the athlete's own score)`, async ({ page }) => {
		await sessionStep(page, amrap20);
		await page.getByRole('button', { name: 'Enter score', exact: true }).click();
		await roundsScore(page).fill('5+12');
		await expect(roundsScore(page)).toHaveValue('5+12');
		await reopenTimer(page);
		await startTimer(page);
		await page.clock.runFor(afterStart(60));
		await tap(page, roundDone(page));
		await page.clock.runFor(seconds(60) - 500);
		await tap(page, roundDone(page));
		await page.clock.runFor(seconds(20 * 60));
		await expect(roundsScore(page)).toHaveValue('5+12');
	});

	test(`AMRAP 20 (${amrap20}): no rounds counted and the clock runs out leaves Rounds + reps empty (rules out filling 0)`, async ({ page }) => {
		await sessionStep(page, amrap20);
		await startTimer(page);
		await page.clock.runFor(afterStart(20 * 60 + 1));
		await expect(roundsScore(page)).toHaveValue('');
	});
});

test.describe('claim 4: round taps are stored with the timer run, so a reload keeps them', () => {
	test(`AMRAP 20 (${amrap20}): two rounds, reload: still "2 rounds", "Last round 2:50", Undo round, and the next tap makes 3 (rules out a count kept only in memory, or restored for display but not counted on)`, async ({ page }) => {
		await sessionStepAfterSets(page, amrap20);
		await startTimer(page);
		await page.clock.runFor(afterStart(3 * 60 + 5));
		await tap(page, roundDone(page));
		await page.clock.runFor(seconds(2 * 60 + 50) - 500);
		await tap(page, roundDone(page));
		await expect(timerBox(page)).toContainText('2 rounds');
		await page.reload();
		await expect(stepTitle(page)).toHaveText('Session');
		await expect(timerBox(page)).toContainText('2 rounds');
		await expect(timerBox(page)).toContainText('Last round 2:50');
		await expect(undoRound(page)).toBeVisible();
		await tap(page, roundDone(page));
		await expect(timerBox(page)).toContainText('3 rounds');
	});

	test(`3 rounds for time (${threeRounds}): two rounds, reload: "2 of 3 rounds done" and the button reads Stop (rules out a reload that forgets rounds, so the clock would need three more taps)`, async ({ page }) => {
		await sessionStepAfterSets(page, threeRounds);
		await startTimer(page);
		await page.clock.runFor(afterStart(120));
		await tap(page, roundDone(page));
		await page.clock.runFor(seconds(120) - 500);
		await tap(page, roundDone(page));
		await page.reload();
		await expect(stepTitle(page)).toHaveText('Session');
		await expect(dots(page)).toHaveAccessibleName('2 of 3 rounds done');
		await expect(stop(page)).toBeVisible();
		await expect(roundDone(page)).toHaveCount(0);
	});
});

test.describe('claim 5: clock-paced timers name the minute and take no round taps; Fran keeps Stop; Reset clears the run', () => {
	test(`EMOM 8 (${emom8}): "Minute 1/8" under the clock, then "Minute 2/8", and no Round done (rules out a bare 1/8 with no word, or round counting on a clock-paced timer)`, async ({ page }) => {
		await sessionStep(page, emom8);
		await startTimer(page);
		await expect(roundDone(page)).toHaveCount(0);
		await page.clock.runFor(afterStart(1));
		await expect(timerBox(page)).toContainText('Minute 1/8');
		await page.clock.runFor(seconds(60));
		await expect(timerBox(page)).toContainText('Minute 2/8');
		await expect(roundDone(page)).toHaveCount(0);
		await expect(undoRound(page)).toHaveCount(0);
	});

	test(`Fight Gone Bad (${fightGoneBad}): intervals take no Round done (rules out round counting on every multi-round timer)`, async ({ page }) => {
		await sessionStep(page, fightGoneBad);
		await startTimer(page);
		await expect(roundDone(page)).toHaveCount(0);
		await page.clock.runFor(afterStart(30));
		await expect(roundDone(page)).toHaveCount(0);
		await expect(dots(page)).toHaveCount(0);
	});

	test(`Fran (${fran}): a single-round for time shows Stop from the start, with no Round done and no round dots (rules out counting rounds on a one-round workout)`, async ({ page }) => {
		await sessionStep(page, fran);
		await startTimer(page);
		await page.clock.runFor(afterStart(30));
		await expect(stop(page)).toBeVisible();
		await expect(roundDone(page)).toHaveCount(0);
		await expect(dots(page)).toHaveCount(0);
		await expect(undoRound(page)).toHaveCount(0);
	});

	test(`AMRAP 20 (${amrap20}): Reset after two rounds returns to Start timer, and a fresh start counts from zero, also after a reload (rules out a Reset that keeps the stored rounds)`, async ({ page }) => {
		await sessionStepAfterSets(page, amrap20);
		await startTimer(page);
		await page.clock.runFor(afterStart(60));
		await tap(page, roundDone(page));
		await page.clock.runFor(seconds(60) - 500);
		await tap(page, roundDone(page));
		await expect(timerBox(page)).toContainText('2 rounds');
		await timerBox(page).getByRole('button', { name: 'Reset' }).click();
		await expect(timerBox(page).getByRole('button', { name: 'Start timer' })).toBeVisible();
		await page.reload();
		await expect(stepTitle(page)).toHaveText('Session');
		await expect(timerBox(page).getByRole('button', { name: 'Start timer' })).toBeVisible();
		await startTimer(page);
		await page.clock.runFor(afterStart(5));
		await expect(timerBox(page)).not.toContainText(/[12] rounds?/);
		await expect(timerBox(page)).not.toContainText('Last round');
		await expect(undoRound(page)).toHaveCount(0);
	});
});
