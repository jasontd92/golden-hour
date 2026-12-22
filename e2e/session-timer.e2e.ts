import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { captureEvidence } from './evidence.ts';
import { servedSession } from './served-plan.ts';
import { logSetsUntil, pastTheTimers, stepTitle, timedSteps, toTimer } from './session-mode.ts';

// why: these used week 2 (Fran Dec 7, AMRAP 10 Dec 11); the head coach replaces weeks, so each finds its session in the served plan
const timed = new Set(['amrap', 'forTime', 'emom', 'intervals']);
const amrapOnly = servedSession('an AMRAP over 5 min as its only timed work', (s) => {
	const work = s.blocks.flatMap((b) => b.prescriptions).filter((p) => timed.has(p.kind));
	return work.length === 1 && work[0]?.kind === 'amrap' && work[0].minutes > 5;
});
const amrapMinutes = amrapOnly.blocks.flatMap((b) => b.prescriptions).find((p) => p.kind === 'amrap')?.minutes ?? 0;
const fran = servedSession('Fran with a 10 min cap', (s) =>
	s.tests?.length === 1 && s.tests[0] === 'fran' && s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'forTime' && p.timeCapMinutes === 10))
).date;

const timerBox = (page: Page) => page.getByRole('region', { name: 'Timer' });
const shown = (page: Page) => timerBox(page).getByRole('timer');
const scoreBox = (page: Page) => page.getByRole('textbox', { name: 'Time' });
const seconds = (n: number) => n * 1000;

function noPageErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	return errors;
}

// why: re-prescribed for the plan-order guide: a timed step is titled with its block's name, and each timer still ahead is a step of its own (session-mode.ts)
// why: pausing the clock makes Start timer begin at an exact time, so each runFor lands on a known phase
async function timerStep(page: Page, date: string): Promise<void> {
	await page.clock.install({ time: new Date(`${date}T09:00:00`) });
	await page.goto(`/log/${date}`);
	await toTimer(page, date);
	await page.clock.pauseAt(new Date(`${date}T09:30:00`));
}

// why: with every set logged the timer step is reached in the plan's order, not by Finish
async function timerStepAfterSets(page: Page, date: string): Promise<void> {
	await page.clock.install({ time: new Date(`${date}T09:00:00`) });
	await page.goto(`/log/${date}`);
	await logSetsUntil(page, timedSteps(date)[0]!);
	await page.clock.pauseAt(new Date(`${date}T09:30:00`));
}

// why: the display and the Done fill follow a ticker of a few hundred ms; a paused clock never ticks without a nudge
const tick = (page: Page) => page.clock.runFor(500);

async function startTimer(page: Page): Promise<void> {
	await timerBox(page).getByRole('button', { name: 'Start timer' }).click();
	await tick(page);
}

// why: re-prescribed for session phases: the for-time clock's open-phase button reads Stop (Next when another phase follows), never Done
async function tapStop(page: Page): Promise<void> {
	await timerBox(page).getByRole('button', { name: 'Stop', exact: true }).click();
	await tick(page);
}

// why: re-prescribed for session phases: a finished or stopped timer folds to a "Timer" button; reopening it shows the stopped run
async function reopenTimer(page: Page): Promise<void> {
	await expect(timerBox(page)).toHaveCount(0);
	await page.getByRole('button', { name: 'Timer', exact: true }).click();
	await expect(timerBox(page)).toBeVisible();
}

async function finishedAndReopened(page: Page): Promise<void> {
	await reopenTimer(page);
	await expect(timerBox(page).getByRole('button', { name: 'Reset' })).toBeVisible();
}

test.describe('the Session step timer runs the timed block hands-free', () => {
	test('Fight Gone Bad: 10 s get-ready, then thruster 1/3 1:00, SDHP after a minute, rest after five, round 2, and no rest after round 3, with no taps (rules out a tap to advance, no lead, or a rest after the last round)', async ({ page }, testInfo) => {
		const errors = noPageErrors(page);
		await timerStep(page, '2027-02-08');
		await expect(timerBox(page).getByRole('button', { name: 'Start timer' })).toBeVisible();
		await startTimer(page);
		await expect(shown(page)).toHaveText('10');
		await expect(timerBox(page)).toContainText(/get ready/i);
		await page.clock.runFor(seconds(9));
		await expect(shown(page)).toHaveText('1');

		await page.clock.runFor(seconds(1));
		await expect(shown(page)).toHaveText('1:00');
		await expect(timerBox(page)).toContainText(/thruster/i);
		await expect(timerBox(page)).toContainText('1/3');
		await captureEvidence(page, testInfo, 'timer-fgb-thruster');

		await page.clock.runFor(seconds(60));
		await expect(timerBox(page)).toContainText(/SDHP/);
		await expect(timerBox(page)).not.toContainText(/thruster/i);
		await expect(shown(page)).toHaveText('1:00');

		await page.clock.runFor(seconds(4 * 60));
		await expect(timerBox(page)).toContainText(/rest/i);
		await expect(shown(page)).toHaveText('1:00');
		await page.clock.runFor(seconds(60));
		await expect(timerBox(page)).toContainText(/thruster/i);
		await expect(timerBox(page)).toContainText('2/3');

		const roundTwoRestAndRoundThreeButOneSecond = seconds(5 * 60 + 60 + 5 * 60 - 1);
		await page.clock.runFor(roundTwoRestAndRoundThreeButOneSecond);
		await expect(timerBox(page)).toContainText(/burpee/i);
		await expect(timerBox(page)).toContainText('3/3');
		await expect(shown(page)).toHaveText('0:01');
		await page.clock.runFor(seconds(2));
		await finishedAndReopened(page);
		await expect(timerBox(page)).not.toContainText(/rest|burpee/i);
		expect(errors).toEqual([]);
	});

	test('Start timer reads 10 at once after the step has been open half an hour, with no stale count first (rules out a display computed from when the page opened until the first tick)', async ({ page }) => {
		await timerStep(page, '2027-02-08');
		await timerBox(page).getByRole('button', { name: 'Start timer' }).click();
		await expect(shown(page)).toHaveText('10');
	});

	test('EMOM 8 (Jan 18): eight one-minute phases numbered 1/8 … 8/8, then done (rules out one 8-minute countdown)', async ({ page }) => {
		await timerStep(page, '2027-01-18');
		await startTimer(page);
		await page.clock.runFor(seconds(10));
		await expect(shown(page)).toHaveText('1:00');
		await expect(timerBox(page)).toContainText('1/8');
		await page.clock.runFor(seconds(60));
		await expect(shown(page)).toHaveText('1:00');
		await expect(timerBox(page)).toContainText('2/8');
		await page.clock.runFor(seconds(6 * 60 + 30));
		await expect(timerBox(page)).toContainText('8/8');
		await expect(shown(page)).toHaveText('0:30');
		await page.clock.runFor(seconds(31));
		await finishedAndReopened(page);
		await expect(timerBox(page)).not.toContainText('8/8');
	});

	// why: renamed for the metcon timer: an AMRAP now counts the athlete's rounds (metcon-timer.e2e.ts); what this rules out is a k/N phase counter
	test(`AMRAP ${amrapMinutes} (${amrapOnly.date}): one ${amrapMinutes}:00 countdown with no k/N phase counter (rules out per-minute phases)`, async ({ page }) => {
		await timerStep(page, amrapOnly.date);
		await startTimer(page);
		await page.clock.runFor(seconds(10));
		await expect(shown(page)).toHaveText(`${amrapMinutes}:00`);
		await page.clock.runFor(seconds(5 * 60));
		await expect(shown(page)).toHaveText(`${amrapMinutes - 5}:00`);
		await expect(timerBox(page)).not.toContainText(/\d+\/\d+/);
		await page.clock.runFor(seconds((amrapMinutes - 5) * 60 - 1));
		await expect(shown(page)).toHaveText('0:01');
		await page.clock.runFor(seconds(2));
		await finishedAndReopened(page);
	});

	// why: re-prescribed for the plan-order guide: both timers of the block are steps, the EMOM first; Timer on the Session step is still the scored one
	test('Jan 4 (EMOM 8, then 3 rounds for time): the EMOM comes first, then the for-time block, and Timer on the Session step opens the for-time block (rules out only one timer per day, or always the first timed prescription)', async ({ page }) => {
		await timerStep(page, '2027-01-04');
		await expect(page.getByRole('region', { name: 'Whiteboard' })).toContainText('EMOM 8');
		await expect(page.locator('#next-up')).toHaveCount(0);
		await page.getByRole('button', { name: 'Skip timer', exact: true }).click();
		await startTimer(page);
		await page.clock.runFor(seconds(10 + 30));
		await expect(shown(page)).toHaveText('0:30');
		await expect(timerBox(page)).not.toContainText(/\/8/);
		await expect(timerBox(page).getByRole('button', { name: 'Round done', exact: true })).toBeVisible();
		await expect(timerBox(page).getByRole('img', { name: '0 of 3 rounds done' })).toBeVisible();
		const board = page.getByRole('region', { name: 'Whiteboard' });
		await expect(board).toContainText('3 rounds for time');
		await expect(board).not.toContainText('EMOM');
		await pastTheTimers(page);
		await page.getByRole('button', { name: 'Timer', exact: true }).click();
		await expect(board).toContainText('3 rounds for time');
		await expect(board).not.toContainText('EMOM');
	});
});

// why: re-prescribed for session phases: the button is Stop, the score field appears only once the timer stops, and the stopped timer folds to a Timer button
test.describe('for time: Stop stops the clock and fills the empty time', () => {
	test('Fran: counts up, Stop at 4:43 stops it and fills Time with 4:43 (rules out a countdown from the cap, a clock that keeps running, or no fill)', async ({ page }, testInfo) => {
		await timerStep(page, fran);
		await expect(scoreBox(page)).toHaveCount(0);
		await startTimer(page);
		await page.clock.runFor(seconds(10 + 30) - 500);
		await expect(shown(page)).toHaveText('0:30');
		await page.clock.runFor(seconds(4 * 60 + 13));
		await expect(shown(page)).toHaveText('4:43');
		await tapStop(page);
		await expect(scoreBox(page)).toHaveValue('4:43');
		await page.clock.runFor(seconds(20));
		await reopenTimer(page);
		await expect(shown(page)).toHaveText('4:43');
		await captureEvidence(page, testInfo, 'timer-fran-done');
	});

	test('Fran: Stop while the clock reads 4:43 (half a second in) stops it at 4:43 and fills 4:43 (rules out rounding the stop up past what was on screen)', async ({ page }) => {
		await timerStep(page, fran);
		await startTimer(page);
		await page.clock.runFor(seconds(10 + 4 * 60 + 43));
		await expect(shown(page)).toHaveText('4:43');
		await tapStop(page);
		await expect(scoreBox(page)).toHaveValue('4:43');
		await reopenTimer(page);
		await expect(shown(page)).toHaveText('4:43');
	});

	test("Fran: a time already typed (Enter score) is kept when the reopened timer is stopped (rules out overwriting the athlete's own time)", async ({ page }) => {
		await timerStep(page, fran);
		await page.getByRole('button', { name: 'Enter score', exact: true }).click();
		await scoreBox(page).fill('450');
		await expect(scoreBox(page)).toHaveValue('4:50');
		await reopenTimer(page);
		await startTimer(page);
		await page.clock.runFor(seconds(10 + 4 * 60 + 43) - 500);
		await tapStop(page);
		await expect(timerBox(page).getByRole('button', { name: 'Stop', exact: true })).toHaveCount(0);
		await expect(scoreBox(page)).toHaveValue('4:50');
	});

	test('Fran: the clock stops at the 10:00 cap by itself, fills no time and asks for reps at the cap (rules out filling a capped time as a finish)', async ({ page }) => {
		await timerStep(page, fran);
		await startTimer(page);
		await page.clock.runFor(seconds(10 + 9 * 60 + 59));
		await expect(shown(page)).toHaveText('9:59');
		await page.clock.runFor(seconds(30));
		await reopenTimer(page);
		await expect(shown(page)).toHaveText('10:00');
		await expect(timerBox(page).getByRole('button', { name: 'Stop', exact: true })).toHaveCount(0);
		await expect(scoreBox(page)).toHaveCount(0);
		await expect(page.getByRole('textbox', { name: 'Reps at the cap' })).toHaveValue('');
	});

	test('the mile (Dec 23, no cap): Stop at 7:05 fills 7:05 (rules out a fill only when a cap exists)', async ({ page }) => {
		await timerStep(page, '2026-12-23');
		await startTimer(page);
		await page.clock.runFor(seconds(10 + 7 * 60 + 5) - 500);
		await tapStop(page);
		// why: re-prescribed for the plan-order guide: the coach's week 4 puts an easy run after the mile, so the Session step comes after that timer
		await page.getByRole('button', { name: 'Next', exact: true }).click();
		await pastTheTimers(page);
		await expect(scoreBox(page)).toHaveValue('7:05');
	});
});

test.describe('the timer runs from the stored start, so a reload keeps it; Reset clears it', () => {
	test('Fight Gone Bad reloaded 1:15 in shows SDHP 1/3 with 0:45 left, and goes on without a tap (rules out a timer that restarts or stops on reload)', async ({ page }) => {
		await timerStepAfterSets(page, '2027-02-08');
		await startTimer(page);
		await page.clock.runFor(seconds(10 + 75));
		await expect(shown(page)).toHaveText('0:45');
		await page.reload();
		await expect(stepTitle(page)).toHaveText('Fight Gone Bad');
		await expect(timerBox(page)).toContainText(/SDHP/);
		await expect(timerBox(page)).toContainText('1/3');
		await expect(shown(page)).toHaveText('0:45');
		await page.clock.runFor(seconds(45));
		await expect(timerBox(page)).toContainText(/box jump/i);
	});

	test('Fran stopped with Stop and reloaded reads 4:43 in Time, and its reopened timer is still stopped at 4:43 (rules out losing the Stop tap on reload)', async ({ page }) => {
		await timerStepAfterSets(page, fran);
		await startTimer(page);
		await page.clock.runFor(seconds(10 + 4 * 60 + 43) - 500);
		await tapStop(page);
		await reopenTimer(page);
		await expect(shown(page)).toHaveText('4:43');
		await page.reload();
		// why: re-prescribed for the plan-order guide: a stopped timer is behind the athlete, so the reload opens the Session step with its time filled
		await expect(stepTitle(page)).toHaveText('Session');
		await expect(scoreBox(page)).toHaveValue('4:43');
		await page.clock.runFor(seconds(30));
		await reopenTimer(page);
		await expect(shown(page)).toHaveText('4:43');
	});

	test('Reset returns to Start timer and stays reset after a reload (rules out a Reset that leaves the stored run)', async ({ page }) => {
		await timerStepAfterSets(page, '2027-02-08');
		await startTimer(page);
		await page.clock.runFor(seconds(30));
		await timerBox(page).getByRole('button', { name: 'Reset' }).click();
		await expect(timerBox(page).getByRole('button', { name: 'Start timer' })).toBeVisible();
		await page.reload();
		await expect(stepTitle(page)).toHaveText('Fight Gone Bad');
		await expect(timerBox(page).getByRole('button', { name: 'Start timer' })).toBeVisible();
		await expect(shown(page)).toHaveCount(0);
	});
});

// why: re-prescribed for the typed-rest change: the Jan 25 back squat prescribes 120 s (plan/week-09.json restSeconds, Rest detail "Main sets 2 min"); the silent 90 s default is gone
test('rest after a set counts down from the plan\'s 2:00, then up past zero as +m:ss (Jan 25 back squat) (rules out a rest that stops at 0:00, or the old silent 90 s default)', async ({ page }, testInfo) => {
	const errors = noPageErrors(page);
	await page.clock.install({ time: new Date('2027-01-25T09:00:00') });
	await page.goto('/log/2027-01-25');
	await expect(stepTitle(page)).toHaveText('Back squat · 1 of 3');
	await page.clock.pauseAt(new Date('2027-01-25T09:30:00'));
	await page.getByRole('button', { name: 'Done', exact: true }).click();
	const rest = page.getByRole('timer');
	await expect(rest).toHaveText('2:00');
	await page.clock.runFor(seconds(119.5));
	await expect(rest).toHaveText('0:01');
	await page.clock.runFor(seconds(5.5));
	await expect(rest).toHaveText('+0:05');
	await page.clock.runFor(seconds(70));
	await expect(rest).toHaveText('+1:15');
	await captureEvidence(page, testInfo, 'rest-over');
	expect(errors).toEqual([]);
});

// why: re-prescribed for the typed-rest change: the Jan 12 shoulder press prescribes 120 s (plan/week-07.json restSeconds, Rest detail "Main sets 2 min"), not the removed 90 s default
test('PR #56 claim 1: on Jan 12 the shoulder press rests 2:00 but a pull-up set, "rest 75 s", rests 1:15 (rules out one fixed rest for every block, the old 90 s default, or the press rest carried into pull-ups)', async ({ page }, testInfo) => {
	const errors = noPageErrors(page);
	await page.clock.install({ time: new Date('2027-01-12T09:00:00') });
	await page.goto('/log/2027-01-12');
	await expect(stepTitle(page)).toHaveText('Shoulder press · 1 of 4');
	await page.clock.pauseAt(new Date('2027-01-12T09:30:00'));
	const done = page.getByRole('button', { name: 'Done', exact: true });
	const next = page.getByRole('button', { name: 'Next', exact: true });
	const rest = page.getByRole('timer');
	await done.click();
	await expect(rest).toHaveText('2:00');
	for (const set of [2, 3, 4]) {
		await next.click();
		await expect(stepTitle(page)).toHaveText(`Shoulder press · ${set} of 4`);
		await done.click();
		await expect(rest).toHaveText('2:00');
	}
	await next.click();
	// why: PR #97 names the movement "strict pull-up" in the log flow (movement-variants.e2e.ts claim 2)
	await expect(stepTitle(page)).toHaveText('Strict pull-up · 1 of 4');
	await done.click();
	await expect(rest).toHaveText('1:15');
	await captureEvidence(page, testInfo, 'rest-pull-ups');
	expect(errors).toEqual([]);
});
