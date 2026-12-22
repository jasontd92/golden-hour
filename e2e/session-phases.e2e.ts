import type { Page } from '@playwright/test';
import { expect, openDisclosure, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { servedSession } from './served-plan.ts';
import { pastTheTimers, stepTitle, timedSteps, toTimer } from './session-mode.ts';
import { weekdayShort } from '../src/lib/domain/calendar.ts';
import { ago } from '../src/lib/domain/last-score.ts';

// why: real served sessions (week 2 Fran, its 5 x 800 m, its rated press day, a day with no timed work), found in the served plan so a coach rewrite re-points or fails loudly
const fran = servedSession('Fran with a 10 min cap and a planned rpe', (s) => s.tests?.length === 1 && s.tests[0] === 'fran' && s.rpe !== undefined && s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'forTime' && p.timeCapMinutes === 10)));
const repeats = servedSession('open run intervals with no score', (s) => s.rpe !== undefined && s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'intervals' && p.rounds === 5 && p.movements.every((m) => !('seconds' in m)))));
const rated = servedSession('a press day whose first sets are rated', (s) => s.date === '2026-12-10' && s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'percentSets' && p.rateEffort === true)));
// why: was the Dec 12 long run; its steady minutes now have a timer of their own, so the day without one is the first with no timed work at all
const untimed = servedSession('a day with no timed work, with a planned rpe', (s) => s.rpe !== undefined && timedSteps(s.date).length === 0);
const franLast = `Last 6:34 · ${ago('2025-08', fran.date)}`;

const kicker = (page: Page) => page.locator('header .kicker');
const here = (session: { date: string; title: string }) => `${weekdayShort(session.date)} · ${session.title}`;
const muted = 'rgb(147, 163, 161)';
// why: DESIGN.md §1.6, at most one accent-filled control on screen; counts every visible button or link whose fill is --accent
const accentFilled = (page: Page) =>
	page.evaluate(() => {
		const probe = document.createElement('span');
		probe.style.color = 'var(--accent)';
		document.body.append(probe);
		const accent = getComputedStyle(probe).color;
		probe.remove();
		return [...document.querySelectorAll('a, button')].filter((el) => (el as HTMLElement).offsetParent !== null && getComputedStyle(el).backgroundColor === accent).map((el) => el.textContent?.trim());
	});
const timerBox = (page: Page) => page.getByRole('region', { name: 'Timer' });
const shown = (page: Page) => timerBox(page).getByRole('timer');
const wholeDay = (page: Page) => page.getByRole('group', { name: 'Whole-day RPE' });
const setRpe = (page: Page) => page.getByRole('group', { name: 'Set RPE' });
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });
const timeBox = (page: Page) => page.getByRole('textbox', { name: 'Time' });
const repsBox = (page: Page) => page.getByRole('textbox', { name: 'Reps at the cap' });
const anyScore = (page: Page) => page.getByRole('textbox', { name: /^(Time|Reps at the cap|Rounds \+ reps)$/ });
const seconds = (n: number) => n * 1000;
const tick = (page: Page) => page.clock.runFor(500);

type SessionRecord = { kind?: string; deletedAt?: string; rpe?: number; score?: { type: string; value: number } };

async function sessionRecords(page: Page): Promise<SessionRecord[]> {
	return page.evaluate(
		() =>
			new Promise<SessionRecord[]>((resolve, reject) => {
				const open = indexedDB.open('golden-hour-log');
				open.onerror = () => reject(open.error);
				open.onsuccess = () => {
					const req = open.result.transaction('records').objectStore('records').getAll();
					req.onerror = () => reject(req.error);
					req.onsuccess = () => {
						open.result.close();
						resolve((req.result as { record: SessionRecord }[]).map((r) => r.record).filter((r) => r.kind === 'session' && !r.deletedAt));
					};
				};
			})
	);
}

// why: re-prescribed for the plan-order guide: a timed step is titled with its block's name, and each timer still ahead is a step of its own (session-mode.ts)
// why: Finish early is a header button on a set step, so the timer is one tap from the first set; a day with no timed work goes to the Session step
async function timerStep(page: Page, date: string): Promise<void> {
	await page.clock.install({ time: new Date(`${date}T09:00:00`) });
	await page.goto(`/log/${date}`);
	await toTimer(page, date);
	await page.clock.pauseAt(new Date(`${date}T09:30:00`));
}

async function startTimer(page: Page): Promise<void> {
	await timerBox(page).getByRole('button', { name: 'Start timer' }).click();
	await tick(page);
}

test.describe(`a timed session opens on the timer alone (Fran, ${fran.date})`, () => {
	test('only Start timer and a secondary "Enter score": no score field, no RPE, no Save, no Done (rules out every field on one screen)', async ({ page }, testInfo) => {
		await timerStep(page, fran.date);
		await expect(timerBox(page).getByRole('button', { name: 'Start timer' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Enter score', exact: true })).toBeVisible();
		await expect(anyScore(page)).toHaveCount(0);
		await expect(wholeDay(page)).toHaveCount(0);
		await expect(save(page)).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Done', exact: true })).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Timer', exact: true })).toHaveCount(0);
		await captureEvidence(page, testInfo, 'phases-timer-first');
	});

	test('the running for-time clock\'s button reads Stop, not Done or Next (rules out two Done-like buttons on one screen)', async ({ page }) => {
		await timerStep(page, fran.date);
		await startTimer(page);
		await page.clock.runFor(seconds(10 + 30));
		await expect(timerBox(page).getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
		await expect(timerBox(page).getByRole('button', { name: /^(Done|Next)$/ })).toHaveCount(0);
	});

	test(`Stop at 4:43: the timer folds to a "Timer" button, Time reads 4:43 with "${franLast}" beside it, and Whole day shows 1-10 with ${fran.rpe} marked planned and none chosen; Save waits for an RPE (rules out no fill, the timer left open, a preselected planned RPE, or Save before an RPE)`, async ({ page }, testInfo) => {
		await timerStep(page, fran.date);
		await startTimer(page);
		await page.clock.runFor(seconds(10 + 4 * 60 + 43) - 500);
		await expect(shown(page)).toHaveText('4:43');
		await timerBox(page).getByRole('button', { name: 'Stop', exact: true }).click();
		await tick(page);
		await expect(timerBox(page)).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Timer', exact: true })).toBeVisible();
		await expect(timeBox(page)).toHaveValue('4:43');
		await expect(page.getByText(franLast, { exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Enter score', exact: true })).toHaveCount(0);

		const buttons = wholeDay(page).getByRole('button');
		await expect(buttons).toHaveCount(10);
		await expect(buttons).toHaveText(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
		const planned = wholeDay(page).getByRole('button', { name: `${fran.rpe}, planned`, exact: true });
		await expect(planned).toHaveText(String(fran.rpe));
		await expect(planned).toHaveClass(/\bplanned\b/);
		await expect(wholeDay(page).locator('button.planned')).toHaveCount(1);
		await expect(wholeDay(page).getByRole('button', { pressed: true })).toHaveCount(0);
		await expect(page.getByText('Whole day', { exact: true })).toBeVisible();
		await expect(save(page)).toBeDisabled();
		await captureEvidence(page, testInfo, 'phases-score-rpe');

		await wholeDay(page).getByRole('button', { name: '8', exact: true }).click();
		await expect(save(page)).toBeEnabled();
		await save(page).click();
		await expect(page.getByTestId('saved')).toContainText('Session saved');
		await expect(page.getByTestId('saved')).toContainText('RPE 8');
		await expect(page.getByTestId('saved')).toContainText('4:43');
		await expect(page.getByRole('link', { name: 'Finish', exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Add a note', exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
		await expect(save(page)).toHaveCount(0);
		expect(await sessionRecords(page)).toMatchObject([{ rpe: 8, score: { type: 'time', value: 283 } }]);
	});

	test('the Timer button reopens the stopped timer, still at 4:43 (rules out a summary that loses the run)', async ({ page }) => {
		await timerStep(page, fran.date);
		await startTimer(page);
		await page.clock.runFor(seconds(10 + 4 * 60 + 43) - 500);
		await timerBox(page).getByRole('button', { name: 'Stop', exact: true }).click();
		await tick(page);
		await page.getByRole('button', { name: 'Timer', exact: true }).click();
		await expect(shown(page)).toHaveText('4:43');
		await expect(timeBox(page)).toHaveValue('4:43');
	});

	test('the clock reaching the 10:00 cap switches the score to "Reps at the cap", empty, with "Finished" to switch back and no Last line; 92 reps saves as score type reps (rules out a capped run filled as a 10:00 finish, or reps saved as a time)', async ({ page }, testInfo) => {
		await timerStep(page, fran.date);
		await startTimer(page);
		await page.clock.runFor(seconds(10 + 10 * 60 + 5));
		await expect(timerBox(page)).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Timer', exact: true })).toBeVisible();
		await expect(repsBox(page)).toHaveValue('');
		await expect(repsBox(page)).toHaveAttribute('inputmode', 'numeric');
		await expect(timeBox(page)).toHaveCount(0);
		const toggle = page.getByRole('button', { name: 'Finished', exact: true });
		await expect(toggle).toHaveAttribute('aria-pressed', 'true');
		await expect(page.getByText(/^Last /)).toHaveCount(0);
		await expect(wholeDay(page)).toBeVisible();
		await captureEvidence(page, testInfo, 'phases-capped');

		await repsBox(page).fill('92.5');
		await expect(repsBox(page)).toHaveAttribute('aria-invalid', 'true');
		await expect(page.getByText('Use whole reps', { exact: true })).toBeVisible();
		await expect(wholeDay(page)).toHaveCount(0);
		await repsBox(page).fill('92');
		await wholeDay(page).getByRole('button', { name: `${fran.rpe}, planned`, exact: true }).click();
		await save(page).click();
		await expect(page.getByTestId('saved')).toContainText('Session saved');
		expect(await sessionRecords(page)).toMatchObject([{ rpe: fran.rpe, score: { type: 'reps', value: 92 } }]);
	});

	test('"Hit the cap" and "Finished" switch the score by hand between Time and reps, clearing it each way (rules out a one-way switch, or a time left in the reps field)', async ({ page }) => {
		await timerStep(page, fran.date);
		await page.getByRole('button', { name: 'Enter score', exact: true }).click();
		await timeBox(page).fill('943');
		await expect(timeBox(page)).toHaveValue('9:43');
		const hit = page.getByRole('button', { name: 'Hit the cap', exact: true });
		await expect(hit).toHaveAttribute('aria-pressed', 'false');
		await hit.click();
		await expect(repsBox(page)).toHaveValue('');
		await expect(page.getByText(franLast, { exact: true })).toHaveCount(0);
		await page.getByRole('button', { name: 'Finished', exact: true }).click();
		await expect(timeBox(page)).toHaveValue('');
		await expect(page.getByText(franLast, { exact: true })).toBeVisible();
	});

	test('"Enter score" skips the timer: an empty Time field, the Timer button and Whole day show; a score that does not parse hides Whole day until fixed (rules out RPE asked beside an invalid score)', async ({ page }) => {
		await timerStep(page, fran.date);
		await page.getByRole('button', { name: 'Enter score', exact: true }).click();
		await expect(timerBox(page)).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Timer', exact: true })).toBeVisible();
		await expect(timeBox(page)).toHaveValue('');
		await expect(wholeDay(page)).toBeVisible();
		await timeBox(page).fill('475');
		await expect(timeBox(page)).toHaveAttribute('aria-invalid', 'true');
		await expect(wholeDay(page)).toHaveCount(0);
		await expect(save(page)).toBeDisabled();
		await timeBox(page).fill('455');
		await expect(timeBox(page)).toHaveValue('4:55');
		await expect(wholeDay(page)).toBeVisible();
	});
});

test.describe(`a timed session with no score (5 x 800 m, ${repeats.date})`, () => {
	test('the footer offers "Skip timer", which shows Whole day and Save with no score field (rules out "Enter score" with nothing to enter)', async ({ page }) => {
		await timerStep(page, repeats.date);
		await expect(page.getByRole('button', { name: 'Enter score', exact: true })).toHaveCount(0);
		await page.getByRole('button', { name: 'Skip timer', exact: true }).click();
		await expect(timerBox(page)).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Timer', exact: true })).toBeVisible();
		await expect(anyScore(page)).toHaveCount(0);
		await expect(wholeDay(page).getByRole('button', { name: `${repeats.rpe}, planned`, exact: true })).toBeVisible();
		await expect(save(page)).toBeDisabled();
	});

	test('each open 800 reads "Next" while a rest follows, and the fifth reads "Stop"; once stopped the Timer button and Whole day show (rules out "Done" on the timer, or "Next" on the last phase)', async ({ page }) => {
		await timerStep(page, repeats.date);
		await startTimer(page);
		await page.clock.runFor(seconds(10));
		for (let round = 1; round <= 4; round++) {
			await expect(timerBox(page)).toContainText(`${round}/5`);
			await expect(timerBox(page).getByRole('button', { name: /^(Done|Stop)$/ })).toHaveCount(0);
			await timerBox(page).getByRole('button', { name: 'Next', exact: true }).click();
			await page.clock.runFor(seconds(150) + 500);
		}
		await expect(timerBox(page)).toContainText('5/5');
		await expect(timerBox(page).getByRole('button', { name: 'Next', exact: true })).toHaveCount(0);
		await timerBox(page).getByRole('button', { name: 'Stop', exact: true }).click();
		await tick(page);
		await expect(page.getByRole('button', { name: 'Timer', exact: true })).toBeVisible();
		await expect(wholeDay(page)).toBeVisible();
	});
});

test(`a session without timed work goes from its sets straight to Whole day and Save (${untimed.date}) (rules out a timer phase, or an Enter score/Skip timer button, where there is no timed work)`, async ({ page }, testInfo) => {
	await openOn(page, untimed.date, `/log/${untimed.date}`);
	await toTimer(page, untimed.date);
	await expect(stepTitle(page)).toHaveText('Session');
	await expect(wholeDay(page).getByRole('button', { name: `${untimed.rpe}, planned`, exact: true })).toBeVisible();
	await expect(save(page)).toBeDisabled();
	// why: DESIGN.md §7, a disabled primary is a glass fill with muted text, never a dimmed accent
	await expect(save(page)).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.05)');
	await expect(save(page)).toHaveCSS('color', 'rgb(147, 163, 161)');
	await expect(save(page)).toHaveCSS('opacity', '1');
	await expect(timerBox(page)).toHaveCount(0);
	await expect(page.getByRole('button', { name: /^(Timer|Enter score|Skip timer)$/ })).toHaveCount(0);
	await captureEvidence(page, testInfo, 'phases-no-timer');
});

test.describe(`per-set effort only where the plan asks for it (${rated.date})`, () => {
	test('a rated press set shows an "Effort" row of 1-10 (Set RPE); 8 is saved as that set\'s rpe (rules out the effort kept only on screen)', async ({ page }, testInfo) => {
		await openOn(page, rated.date, `/log/${rated.date}`);
		await expect(stepTitle(page)).toHaveText('Shoulder press · 1 of 3');
		await expect(setRpe(page).getByRole('button')).toHaveText(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
		const boxes = await Promise.all((await setRpe(page).getByRole('button').all()).map(async (button) => (await button.boundingBox())!));
		for (const box of boxes) expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
		expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(2);
		expect(boxes.slice(0, 5).every((box) => Math.round(box.y) === Math.round(boxes[0]!.y))).toBe(true);
		await expect(page.getByText('Effort', { exact: true })).toBeVisible();
		await expect(setRpe(page).getByRole('button', { pressed: true })).toHaveCount(0);
		await captureEvidence(page, testInfo, 'phases-set-effort');
		await setRpe(page).getByRole('button', { name: '8', exact: true }).click();
		await page.getByRole('button', { name: 'Done', exact: true }).click();
		await expect(page.getByTestId('saved')).toBeVisible();
		const rpes = await page.evaluate(
			() =>
				new Promise<(number | undefined)[]>((resolve) => {
					const open = indexedDB.open('golden-hour-log');
					open.onsuccess = () => {
						const req = open.result.transaction('records').objectStore('records').getAll();
						req.onsuccess = () => resolve((req.result as { record: { kind?: string; rpe?: number } }[]).filter((r) => r.record.kind !== 'session').map((r) => r.record.rpe));
					};
				})
		);
		expect(rpes).toEqual([8]);
	});

	test('an unrated set (the first FSL press set) shows no Effort row, and the note panel has no RPE select (rules out RPE on every set, or left in the note panel)', async ({ page }) => {
		await openOn(page, rated.date, `/log/${rated.date}`);
		for (let set = 0; set < 3; set++) {
			await page.getByRole('button', { name: 'Done', exact: true }).click();
			await page.getByRole('button', { name: 'Next', exact: true }).click();
		}
		await expect(stepTitle(page)).toHaveText('Shoulder press · 1 of 5');
		await expect(setRpe(page)).toHaveCount(0);
		await page.getByRole('button', { name: 'Add a note', exact: true }).click();
		await expect(page.getByRole('textbox', { name: 'Note' })).toBeVisible();
		await expect(page.getByRole('combobox')).toHaveCount(0);
		await expect(page.getByRole('group', { name: /RPE/ })).toHaveCount(0);
	});
});

test('Today, Jan 12 Easy run: the pain contingency is not on the open block\'s face, and shows once its More opens (rules out the line dropped, or kept on the face)', async ({ page }, testInfo) => {
	const pain = 'Pain or calf tightness: stop, walk home, log it.';
	await openOn(page, '2027-01-12');
	const run = (await openDisclosure(page, /^Easy run/)).locator('xpath=..');
	await expect(run.getByText('1.5 mi easy, no faster than 10:04/mi, after press and skill.', { exact: true })).toBeVisible();
	await expect(run.getByText(pain, { exact: true })).toBeHidden();
	await openDisclosure(run, /^More$/);
	await expect(run.locator('details.more').getByText(pain, { exact: true })).toBeVisible();
	await captureEvidence(page, testInfo, 'phases-contingency-more');
});

// why: DESIGN.md §3, Finish holds the top right of the session mode from the first set to the saved screen; before Save it ends the sets early, after Save it returns to Today
test.describe('Finish stays top right through the session', () => {
	const finishButton = (page: Page) => page.locator('header').getByRole('button', { name: 'Finish', exact: true });
	const finishLink = (page: Page) => page.locator('header').getByRole('link', { name: 'Finish', exact: true });
	const spot = async (page: Page) => {
		const box = (await page.locator('header .end').boundingBox())!;
		return [Math.round(box.x + box.width), Math.round(box.y)];
	};

	test(`set step, saved set with rest, session step and saved session (${fran.date}) keep Finish in one place; on a set it goes to Fran's timer, there it can still end the work, on the session step it waits, after Save it returns to Today (rules out Finish vanishing between steps, a timer step that cannot be ended, or a Finish that saves nothing)`, async ({ page }, testInfo) => {
		await openOn(page, fran.date, `/log/${fran.date}`);
		await expect(stepTitle(page)).toHaveText('Back squat · 1 of 3');
		await expect(kicker(page)).toHaveText(here(fran));
		await expect(finishButton(page)).toBeEnabled();
		await expect(finishButton(page)).toHaveCSS('color', muted);
		const first = await spot(page);
		await captureEvidence(page, testInfo, 'finish-set');

		await page.getByRole('button', { name: 'Done', exact: true }).click();
		await expect(page.getByRole('timer')).toBeVisible();
		await expect(finishButton(page)).toBeEnabled();
		await expect(kicker(page)).toHaveText(here(fran));
		expect(await spot(page)).toEqual(first);
		await captureEvidence(page, testInfo, 'finish-rest');

		await finishButton(page).click();
		await expect(stepTitle(page)).toHaveText('Fran');
		await expect(kicker(page)).toHaveText(here(fran));
		await expect(finishButton(page)).toBeEnabled();
		expect(await spot(page)).toEqual(first);
		await captureEvidence(page, testInfo, 'finish-session-timer');

		await page.getByRole('button', { name: 'Enter score', exact: true }).click();
		await expect(stepTitle(page)).toHaveText('Session');
		await timeBox(page).fill('5:10');
		await expect(finishButton(page)).toBeDisabled();
		expect(await spot(page)).toEqual(first);
		await captureEvidence(page, testInfo, 'finish-session-score');

		await wholeDay(page).getByRole('button', { name: '8', exact: true }).click();
		await save(page).click();
		await expect(page.getByTestId('saved')).toContainText('Session saved');
		await expect(finishButton(page)).toHaveCount(0);
		await expect(finishLink(page)).toBeVisible();
		await expect(finishLink(page)).toHaveCSS('color', muted);
		await expect(kicker(page)).toHaveText(here(fran));
		await expect(page.locator('footer').getByRole('link', { name: 'Finish' })).toHaveCount(0);
		expect(await spot(page)).toEqual(first);
		await captureEvidence(page, testInfo, 'finish-saved');

		await finishLink(page).click();
		await expect(page).toHaveURL(/\/$/);
	});

	// why: DESIGN.md §1.3, every Session-mode step names its day and session in a kicker above the step title
	test(`the session step's header reads "${here(fran)}" over "Session", and the body does not repeat the session title (${fran.date}) (rules out a screen that cannot say which day it logs, or the title shown twice)`, async ({ page }) => {
		await timerStep(page, fran.date);
		await pastTheTimers(page);
		await expect(kicker(page)).toHaveText(here(fran));
		await expect(stepTitle(page)).toHaveText('Session');
		const [k, t] = [(await kicker(page).boundingBox())!, (await stepTitle(page).boundingBox())!];
		expect(k.y + k.height).toBeLessThanOrEqual(t.y + 1);
		await expect(page.locator('main').getByText(fran.title, { exact: true })).toHaveCount(0);
	});

	test(`the session step's kicker names the day and session where nothing is timed too (${untimed.date}) (rules out a kicker only beside a timer)`, async ({ page }, testInfo) => {
		await timerStep(page, untimed.date);
		await expect(kicker(page)).toHaveText(here(untimed));
		await captureEvidence(page, testInfo, 'kicker-run-rpe');
	});

	// why: DESIGN.md §8 Reach and §1.6, the saved session's one primary is a bottom "Done" back to Today; Finish stays top right but quiet
	test(`the saved session has one accent-filled control, a bottom "Done" that returns to Today, with Add a note and Undo quiet beside it (${untimed.date}) (rules out the only way on being the small top-right link, or two accent buttons)`, async ({ page }, testInfo) => {
		await timerStep(page, untimed.date);
		await wholeDay(page).getByRole('button', { name: '6', exact: true }).click();
		await save(page).click();
		await expect(page.getByTestId('saved')).toContainText('Session saved');
		await expect(kicker(page)).toHaveText(here(untimed));
		const done = page.locator('footer').getByRole('link', { name: 'Done', exact: true });
		await expect(done).toBeVisible();
		expect(await accentFilled(page)).toEqual(['Done']);
		const box = (await done.boundingBox())!;
		const height = page.viewportSize()!.height;
		expect(box.y).toBeGreaterThan((height * 2) / 3);
		for (const quiet of ['Add a note', 'Undo']) await expect(page.locator('footer').getByRole('button', { name: quiet, exact: true })).toHaveCSS('color', muted);
		await captureEvidence(page, testInfo, 'saved-session-done');
		await expect(done).toHaveAttribute('href', '/');
		// why: sessionStep pauses the clock, and the client-side navigation waits on timers
		await page.clock.resume();
		await done.click();
		await expect(page).toHaveURL(/\/$/);
	});

	// why: DESIGN.md §4 Sync, pending or offline is one muted glyph in the header linking to Sync, never a word
	test('offline, the header shows the sync glyph (no word) linking to Sync, beside a working Finish (rules out "Offline" text, or the sync state hiding Finish)', async ({ page, context }, testInfo) => {
		await openOn(page, fran.date, `/log/${fran.date}`);
		await expect(stepTitle(page)).toHaveText('Back squat · 1 of 3');
		await context.setOffline(true);
		const glyph = page.locator('header').getByRole('link', { name: 'Offline' });
		await expect(glyph).toBeVisible();
		await expect(glyph).toHaveAttribute('href', '/sync');
		await expect(glyph).toHaveText('');
		await expect(glyph.locator('[data-mark="sync"]')).toHaveCSS('color', 'rgb(147, 163, 161)');
		await expect(page.locator('header').getByText('Offline')).toHaveCount(0);
		await expect(stepTitle(page)).toHaveText('Back squat · 1 of 3');
		await captureEvidence(page, testInfo, 'sync-offline');
		await finishButton(page).click();
		await expect(stepTitle(page)).toHaveText('Fran');
		await expect(glyph).toBeVisible();
		await context.setOffline(false);
		await expect(glyph).toHaveCount(0);
	});

	test('with a set waiting and no token, the glyph turns --attention and opens Sync (rules out a failed sync drawn like a pending one)', async ({ page }, testInfo) => {
		await openOn(page, fran.date, `/log/${fran.date}`);
		await page.getByRole('button', { name: 'Done', exact: true }).click();
		const glyph = page.locator('header').getByRole('link', { name: 'Not synced' });
		await expect(glyph).toBeVisible();
		await expect(glyph.locator('[data-mark="sync"]')).toHaveCSS('color', 'rgb(242, 119, 122)');
		await expect(finishButton(page)).toBeEnabled();
		await captureEvidence(page, testInfo, 'sync-failed');
		await glyph.click();
		await expect(page).toHaveURL(/\/sync$/);
	});
});

test(`a saved set shows the rest counting down with a progress bar and the next set's load under it (${fran.date}) (rules out a bare number, or the next load only in the button)`, async ({ page }) => {
	await openOn(page, fran.date, `/log/${fran.date}`);
	await page.getByRole('button', { name: 'Done', exact: true }).click();
	const bar = page.getByRole('progressbar', { name: 'Rest' });
	await expect(bar).toBeVisible();
	await expect(bar).toHaveAttribute('aria-valuenow', '100');
	await expect(page.locator('#next-up')).toBeVisible();
	await expect(page.locator('#next-up .num')).toHaveText(/^\d+ lb × \d+\+?$/);
	await expect(page.getByRole('button', { name: 'Next', exact: true })).toHaveAttribute('aria-describedby', 'next-up');
});

test(`a disabled Save says why: "Pick an RPE" until an effort is chosen (${untimed.date}) (rules out a disabled button with no reason)`, async ({ page }) => {
	await timerStep(page, untimed.date);
	const why = page.locator('#save-why');
	await expect(save(page)).toBeDisabled();
	await expect(why).toHaveText('Pick an RPE');
	await expect(save(page)).toHaveAttribute('aria-describedby', 'save-why');
	await wholeDay(page).getByRole('button', { name: '6', exact: true }).click();
	await expect(save(page)).toBeEnabled();
	await expect(why).toHaveText('');
});
