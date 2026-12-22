import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { captureEvidence } from './evidence.ts';
import { servedSession } from './served-plan.ts';
import { logSetsUntil, pastTheTimers, stepTitle, toTimer } from './session-mode.ts';

// why: the coach's week 4 as the athlete had it on 2026-12-21, frozen in e2e/fixtures/coach. That day the guide went from the last pull-up to "Session" and the bike's whiteboard and timer never showed
const bikeDay = '2026-12-21';
const mileDay = '2026-12-23';
const coupletDay = '2026-12-25';
const amrap = servedSession('an AMRAP 20 as its only timed work', (s) => s.blocks.flatMap((b) => b.prescriptions).some((p) => p.kind === 'amrap' && p.minutes === 20) && s.date === '2026-12-11');
const fran = servedSession('Fran with a 10 min cap', (s) => s.tests?.length === 1 && s.tests[0] === 'fran' && s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'forTime' && p.timeCapMinutes === 10)));

const seconds = (n: number) => n * 1000;
const minutes = (n: number) => n * 60_000;
const lead = 10;

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const box = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const timerBox = (page: Page) => page.getByRole('region', { name: 'Timer' });
const board = (page: Page) => page.getByRole('region', { name: 'Whiteboard' });
const clock = (page: Page) => page.getByRole('timer');
const nextUp = (page: Page) => page.locator('#next-up .num');
const distance = (page: Page) => box(page, 'Distance in miles');
const duration = (page: Page) => box(page, 'Duration');
const effort = (page: Page, value: number) => page.getByRole('group', { name: 'Whole-day RPE' }).getByRole('button', { name: new RegExp(`^${value}(, planned)?$`) });

interface StoredSession {
	kind?: string;
	score?: { type: string; value: number; blockIndex: number };
	run?: { distanceMi?: number; seconds?: number };
	roundTimes?: { blockIndex: number; prescriptionIndex: number; seconds: number[] };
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
						resolve((all.result as { record: StoredSession }[]).map((r) => r.record).filter((r) => r.kind === 'session'));
					};
				};
			})
	);

// why: the clock is paused, so every wait is a runFor and each time on screen is exact
async function openLog(page: Page, date: string, today = date): Promise<void> {
	await page.clock.install({ time: new Date(`${today}T09:00:00`) });
	await page.goto(`/log/${date}`);
	await expect(page.locator('footer button').first()).toBeVisible();
	await page.clock.pauseAt(new Date(`${today}T09:30:00`));
}

async function start(page: Page): Promise<void> {
	await button(page, 'Start timer').click();
	await page.clock.runFor(500);
}
// why: start() leaves the clock half a second in, so this lands exactly n s after the get-ready
const afterStart = (n: number) => seconds(lead + n) - 500;

async function tap(page: Page, name: string): Promise<void> {
	await timerBox(page).getByRole('button', { name, exact: true }).click();
	await page.clock.runFor(500);
}

async function save(page: Page, rpe: number): Promise<void> {
	await effort(page, rpe).click();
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

test.describe('Dec 21, "Squat deload + easy bike", the day the athlete reported', () => {
	test('after the last pull-up comes the Transition, then the bike with its whiteboard and its 18 min timer, and only then the session step, with Duration 18:00 (rules out the reported jump to Session, a bike step without its timer, or a clock that does not end by itself)', async ({ page }, testInfo) => {
		await openLog(page, bikeDay);
		await logSetsUntil(page, 'Strict pull-up · 4 of 4');
		await button(page, 'Done').click();
		await expect(nextUp(page)).toHaveText('Transition · 5 min');
		await button(page, 'Next').click();

		await expect(stepTitle(page)).toHaveText('Transition');
		await expect(page.locator('main')).toContainText('Put away the bar and set up the assault bike.');
		await expect(clock(page)).toHaveText('5:00');
		await expect(nextUp(page)).toHaveText('Easy assault bike · 18 min');
		expect(await accentFilled(page)).toEqual(['Next']);
		expect((await button(page, 'Next').boundingBox())!.y).toBeGreaterThan((page.viewportSize()!.height * 2) / 3);
		await captureEvidence(page, testInfo, 'guide-setup');
		await page.clock.runFor(minutes(2));
		await expect(clock(page)).toHaveText('3:00');
		await page.clock.runFor(minutes(3) + seconds(5));
		await expect(clock(page)).toHaveText('+0:05');
		await expect(stepTitle(page)).toHaveText('Transition');
		await button(page, 'Next').click();

		await expect(stepTitle(page)).toHaveText('Easy assault bike');
		await expect(board(page).getByRole('listitem')).toHaveText(['18 min bike']);
		await expect(board(page)).toContainText('Conversational throughout; record distance.');
		await expect(distance(page)).toHaveCount(0);
		await captureEvidence(page, testInfo, 'guide-steady');
		await start(page);
		await expect(clock(page)).toHaveText('10');
		await page.clock.runFor(afterStart(0));
		await expect(clock(page)).toHaveText('18:00');
		await page.clock.runFor(minutes(6));
		await expect(clock(page)).toHaveText('12:00');
		await expect(board(page)).toContainText('18 min bike');
		await captureEvidence(page, testInfo, 'guide-steady-running');
		await page.clock.runFor(minutes(12) - seconds(1));
		await expect(clock(page)).toHaveText('0:01');
		await page.clock.runFor(seconds(2));

		await expect(stepTitle(page)).toHaveText('Session');
		await expect(duration(page)).toHaveValue('18:00');
		await distance(page).fill('5.4');
		await captureEvidence(page, testInfo, 'guide-steady-session');
		await save(page, 4);
		await expect(page.getByTestId('run-summary')).toContainText('5.4 mi · 18:00');
		expect(await savedSessions(page)).toMatchObject([{ run: { distanceMi: 5.4, seconds: 1080 } }]);
	});

	test('a reload 2 min into the Transition still shows 3:00, and one 6 min into the bike still shows 12:00; Stop then ends it early at 7:30 (rules out a countdown or a place kept only in memory, or a Stop that fills the planned time)', async ({ page }) => {
		await openLog(page, bikeDay);
		await logSetsUntil(page, 'Transition');
		await page.clock.runFor(minutes(2));
		await page.reload();
		await expect(stepTitle(page)).toHaveText('Transition');
		await expect(clock(page)).toHaveText('3:00');
		await button(page, 'Next').click();
		await start(page);
		await page.clock.runFor(afterStart(360));
		await page.reload();
		await expect(stepTitle(page)).toHaveText('Easy assault bike');
		await expect(clock(page)).toHaveText('12:00');
		await page.clock.runFor(seconds(90));
		await tap(page, 'Stop');
		await expect(stepTitle(page)).toHaveText('Session');
		await expect(duration(page)).toHaveValue('7:30');
		await page.reload();
		await expect(stepTitle(page)).toHaveText('Session');
		await expect(duration(page)).toHaveValue('7:30');
	});

	test('Finish on the first squat goes to the bike, and Finish while it runs goes to the session step with the time done (rules out Finish skipping the cardio, or losing the minutes ridden)', async ({ page }) => {
		await openLog(page, bikeDay);
		await expect(stepTitle(page)).toHaveText('Back squat · 1 of 3');
		await button(page, 'Finish').click();
		await expect(stepTitle(page)).toHaveText('Easy assault bike');
		await start(page);
		await page.clock.runFor(afterStart(300));
		await button(page, 'Finish').click();
		await expect(stepTitle(page)).toHaveText('Session');
		await expect(duration(page)).toHaveValue('5:00');
		await page.clock.runFor(minutes(5));
		await expect(duration(page)).toHaveValue('5:00');
	});

	test('Finish with squats still open, then the bike: a reload stays on the running clock, and after it ends on the session step with 18:00; Reset there, and a reload opens the open squat (rules out a finished ride that sends the athlete back to the lifts, or a Finish that sticks with nothing timed)', async ({ page }) => {
		await openLog(page, bikeDay);
		await logSetsUntil(page, 'Back squat · 2 of 3');
		await button(page, 'Finish').click();
		await expect(stepTitle(page)).toHaveText('Easy assault bike');
		await start(page);
		await page.clock.runFor(afterStart(360));
		await page.reload();
		await expect(stepTitle(page)).toHaveText('Easy assault bike');
		await expect(clock(page)).toHaveText('12:00');
		await page.clock.runFor(minutes(12) + seconds(1));
		await expect(stepTitle(page)).toHaveText('Session');
		await expect(duration(page)).toHaveValue('18:00');

		await page.reload();
		await expect(stepTitle(page)).toHaveText('Session');
		await expect(duration(page)).toHaveValue('18:00');

		await button(page, 'Timer').click();
		await tap(page, 'Reset');
		await expect(duration(page)).toHaveValue('');
		await page.reload();
		await expect(stepTitle(page)).toHaveText('Back squat · 2 of 3');
	});

	test('logged the next day, the last pull-up says "Session" and leads there, with no Transition or bike timer (rules out a past day asked to ride again)', async ({ page }) => {
		await openLog(page, bikeDay, '2026-12-22');
		await logSetsUntil(page, 'Strict pull-up · 4 of 4');
		await button(page, 'Done').click();
		await expect(nextUp(page)).toHaveText('Session');
		await button(page, 'Next').click();
		await expect(stepTitle(page)).toHaveText('Session');
		await expect(duration(page)).toHaveValue('');
		await expect(timerBox(page)).toHaveCount(0);
	});

	test('a skipped bike timer started again from the session step, then folded with Hide timer, still fills Duration when it ends (rules out a run that counts only while it is on screen)', async ({ page }) => {
		await openLog(page, bikeDay);
		await toTimer(page, bikeDay);
		await pastTheTimers(page);
		await expect(duration(page)).toHaveValue('');
		await button(page, 'Timer').click();
		await start(page);
		await button(page, 'Hide timer').click();
		await expect(timerBox(page)).toHaveCount(0);
		await expect(button(page, 'Timer')).toHaveAttribute('aria-expanded', 'false');
		await page.clock.runFor(afterStart(18 * 60) + seconds(1));
		await expect(duration(page)).toHaveValue('18:00');
	});
});

test('Dec 23 (setup, mile, easy run): the setup that opens the day shows 5 min and no clock; the stopped mile keeps 7:05 up until Next; the easy run then has its own timer; the session step has the score above the easy run\'s own fields, and both save after a reload (rules out a setup counting from page load, a step that jumps on when the mile ends, one timer overwriting the other, or run fields without their block\'s name)', async ({ page }, testInfo) => {
	await openLog(page, mileDay);
	await expect(stepTitle(page)).toHaveText('Test setup');
	await expect(page.getByTestId('piece')).toContainText('5 min');
	await expect(clock(page)).toHaveCount(0);
	await expect(nextUp(page)).toHaveText(/^One-mile time trial/);
	await page.clock.runFor(minutes(1));
	await expect(clock(page)).toHaveCount(0);
	await captureEvidence(page, testInfo, 'guide-setup-opens');
	await button(page, 'Next').click();

	await expect(stepTitle(page)).toHaveText('One-mile time trial');
	await start(page);
	await page.clock.runFor(afterStart(425));
	await tap(page, 'Stop');
	await page.clock.runFor(minutes(1));
	await expect(stepTitle(page)).toHaveText('One-mile time trial');
	await expect(clock(page)).toHaveText('7:05');
	await expect(nextUp(page)).toHaveText('Easy running · 15 min');
	expect(await accentFilled(page)).toEqual(['Next']);
	await captureEvidence(page, testInfo, 'guide-mile-done');
	await button(page, 'Next').click();

	await expect(stepTitle(page)).toHaveText('Easy running');
	await expect(board(page).getByRole('listitem')).toHaveText(['15 min run']);
	await start(page);
	await page.clock.runFor(afterStart(15 * 60) + seconds(1));
	await expect(stepTitle(page)).toHaveText('Session');
	await page.reload();
	await expect(stepTitle(page)).toHaveText('Session');

	const score = box(page, 'One-mile time trial · Time');
	const easy = page.getByRole('group', { name: 'Easy running', exact: true });
	await expect(score).toHaveValue('7:05');
	await expect(easy.getByRole('textbox', { name: 'Duration' })).toHaveValue('15:00');
	expect((await easy.boundingBox())!.y).toBeGreaterThan((await score.boundingBox())!.y);
	await easy.getByRole('textbox', { name: 'Distance' }).fill('1.6');
	await captureEvidence(page, testInfo, 'guide-score-and-run');
	await save(page, 9);
	expect(await savedSessions(page)).toMatchObject([{ score: { blockIndex: 2, type: 'time', value: 425 }, run: { distanceMi: 1.6, seconds: 900 } }]);
});

test('Dec 25: the couplet comes before the rows; its four rounds and 7:20 stay up until Next, and still save after the rows and a reload, with no run fields on that day (rules out rows first, a score or round times lost once the timer is behind, or Distance on every conditioning day)', async ({ page }) => {
	await openLog(page, coupletDay);
	await logSetsUntil(page, 'Transition');
	await button(page, 'Next').click();
	await expect(stepTitle(page)).toHaveText('Bike and burpees');
	await start(page);
	await page.clock.runFor(afterStart(110));
	for (const name of ['Round done', 'Round done', 'Round done', 'Stop']) {
		await tap(page, name);
		if (name !== 'Stop') await page.clock.runFor(seconds(110) - 500);
	}
	await expect(stepTitle(page)).toHaveText('Bike and burpees');
	await expect(clock(page)).toHaveText('7:20');
	await expect(nextUp(page)).toHaveText(/^Ring rows 3 × 10/);
	await button(page, 'Next').click();
	await expect(stepTitle(page)).toHaveText('Ring row · 1 of 3');
	await logSetsUntil(page, 'Session');
	await page.reload();
	await expect(box(page, 'Time')).toHaveValue('7:20');
	await expect(page.getByTestId('run-fields')).toHaveCount(0);
	await save(page, 7);
	await expect(page.getByTestId('round-times-summary')).toHaveText('Rounds 1:50 · 1:50 · 1:50 · 1:50');
	expect(await savedSessions(page)).toMatchObject([{ score: { type: 'time', value: 440 }, roundTimes: { blockIndex: 3, prescriptionIndex: 0, seconds: [110, 110, 110, 110] } }]);
});

test.describe(`Timer again on the session step (Fran, ${fran.date})`, () => {
	const franDone = async (page: Page) => {
		await openLog(page, fran.date);
		await toTimer(page, fran.date);
		await start(page);
		await page.clock.runFor(afterStart(283));
		await tap(page, 'Stop');
		await expect(stepTitle(page)).toHaveText('Session');
		await expect(box(page, 'Time')).toHaveValue('4:43');
	};

	test('a finished timer opened again stays open to be read, and Hide timer folds it (rules out it closing itself on the next tick)', async ({ page }) => {
		await franDone(page);
		await expect(timerBox(page)).toHaveCount(0);
		await button(page, 'Timer').click();
		await page.clock.runFor(minutes(1));
		await expect(clock(page)).toHaveText('4:43');
		await button(page, 'Hide timer').click();
		await expect(timerBox(page)).toHaveCount(0);
		await expect(box(page, 'Time')).toHaveValue('4:43');
	});

	test('Reset empties the 4:43 it filled, and a fresh run fills 4:20; after a typed 4:15, neither Reset nor another run changes it (rules out a stale score, or a clock that overwrites the athlete)', async ({ page }) => {
		await franDone(page);
		await button(page, 'Timer').click();
		await tap(page, 'Reset');
		await expect(box(page, 'Time')).toHaveValue('');
		await start(page);
		await page.clock.runFor(afterStart(260));
		await tap(page, 'Stop');
		await expect(box(page, 'Time')).toHaveValue('4:20');

		await box(page, 'Time').fill('415');
		await button(page, 'Timer').click();
		await tap(page, 'Reset');
		await expect(box(page, 'Time')).toHaveValue('4:15');
		await start(page);
		await page.clock.runFor(afterStart(200));
		await tap(page, 'Stop');
		await expect(box(page, 'Time')).toHaveValue('4:15');
	});

	test('a run that reaches the cap while hidden turns the score to "Reps at the cap" (rules out a hidden finish that goes unnoticed)', async ({ page }) => {
		await openLog(page, fran.date);
		await toTimer(page, fran.date);
		await pastTheTimers(page);
		await button(page, 'Timer').click();
		await start(page);
		await button(page, 'Hide timer').click();
		await page.clock.runFor(afterStart(10 * 60) + seconds(1));
		await expect(box(page, 'Reps at the cap')).toHaveValue('');
	});

	test('a run an older build stored as one object goes on after the update (rules out an athlete losing a running clock to a new storage shape)', async ({ page }) => {
		await openLog(page, fran.date);
		await logSetsUntil(page, 'Fran');
		const blockIndex = fran.blocks.findIndex((b) => b.name === 'Fran');
		await page.evaluate(([key, startedAt]) => localStorage.setItem('golden-hour.timer', JSON.stringify({ key, startedAt, marks: [] })), [`${fran.date}:${blockIndex}:0`, new Date(`${fran.date}T09:28:50`).getTime()] as const);
		await page.reload();
		await expect(stepTitle(page)).toHaveText('Fran');
		await expect(clock(page)).toHaveText('1:00');
		await page.clock.runFor(seconds(30));
		await tap(page, 'Stop');
		await expect(box(page, 'Time')).toHaveValue('1:30');
	});
});

for (const typed of [undefined, '2+15'] as const) {
	test(`AMRAP 20 (${amrap.date}) saved while its clock still runs, one round after the score was last read: ${typed ? `the typed ${typed} is kept` : 'the score equals the number of round times'} (rules out a score and round times that disagree, or a typed score replaced)`, async ({ page }) => {
		await openLog(page, amrap.date);
		await toTimer(page, amrap.date);
		await start(page);
		await page.clock.runFor(afterStart(120));
		await tap(page, 'Round done');
		await page.clock.runFor(minutes(2));
		await tap(page, 'Round done');
		await button(page, 'Enter score').click();
		await expect(box(page, 'Rounds + reps')).toHaveValue('2');
		if (typed) await box(page, 'Rounds + reps').fill(typed);
		await effort(page, 8).click();
		await button(page, 'Timer').click();
		await page.clock.runFor(minutes(2));
		// why: no clock tick between the round and Save, so only Save itself can read the third round
		await timerBox(page).getByRole('button', { name: 'Round done', exact: true }).click();
		await button(page, 'Save').click();
		await expect(page.getByTestId('saved')).toContainText('Session saved');
		const [saved] = await savedSessions(page);
		expect(saved?.roundTimes?.seconds).toHaveLength(3);
		expect(saved?.score?.value).toBe(typed ? 2.015 : 3);
	});
}
