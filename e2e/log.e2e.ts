import type { Locator, Page } from '@playwright/test';
import { expect, openDisclosure, test } from './test.ts';
import { estimatedOneRm } from '../src/lib/domain/strength.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { serverRows } from './server-db.ts';
import { pastTheTimers } from './session-mode.ts';
import { e2eSyncToken } from './sync-env.ts';

// why: offline specs need the service worker; elsewhere its precache contends with the navigation under test
test.use({ serviceWorkers: 'allow' });

interface StoredRecord {
	id: string;
	pending: 0 | 1;
	record: { kind?: 'session'; sessionId?: string; reps: number; load?: number; rpe?: number; note?: string; deletedAt?: string; setIndex: number; revision: number };
}

const logDate = '2027-01-25';

const bySet = (a: StoredRecord, b: StoredRecord) => a.record.setIndex - b.record.setIndex;

const localRecords = async (page: Page) =>
	(await page.evaluate(
		() =>
			new Promise<StoredRecord[]>((resolve, reject) => {
				const open = indexedDB.open('golden-hour-log');
				open.onerror = () => reject(open.error);
				open.onsuccess = () => {
					const db = open.result;
					const all = db.transaction('records').objectStore('records').getAll();
					all.onerror = () => reject(all.error);
					all.onsuccess = () => {
						db.close();
						resolve(all.result as StoredRecord[]);
					};
				};
			})
	)).toSorted(bySet);

async function untilServiceWorkerControls(page: Page): Promise<void> {
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
		if (navigator.serviceWorker.controller) return;
		await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
	});
}

async function saveToken(page: Page): Promise<void> {
	await page.getByRole('textbox', { name: 'Sync token' }).fill(e2eSyncToken);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByPlaceholder('Token saved on this device')).toBeVisible();
}

async function settled(swap: Locator): Promise<void> {
	await swap.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
	await expect(swap).toHaveCSS('opacity', '1');
}

const syncAccepted = (page: Page) =>
	page.waitForResponse((r) => r.url().endsWith('/api/sync') && r.request().method() === 'POST' && r.status() === 200);

test('three sets logged offline survive a reload and reach the API once online', async ({ page, context }, testInfo) => {
	await openOn(page, logDate, '/sync');
	await untilServiceWorkerControls(page);
	await saveToken(page);

	await page.goto('/');
	await page.getByRole('link', { name: 'Start' }).click();
	await expect(page).toHaveURL(`/log/${logDate}`);
	await expect(page.getByText('Back squat · 1 of 3')).toBeVisible();
	await expect(page.getByText('165', { exact: true })).toBeVisible();
	await expect(page.getByText('3', { exact: true })).toBeVisible();
	await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
	const stepper = page.getByRole('button', { name: 'One more rep' });
	await expect(stepper).toHaveCSS('transition-duration', '0s');
	await captureEvidence(page, testInfo, 'log-set');

	await context.setOffline(true);
	await expect(page.getByRole('link', { name: 'Offline' })).toBeVisible();

	await stepper.click();
	await expect(page.getByText('4', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Done' }).click();
	const saved = page.getByTestId('saved');
	const target = page.locator('main .target');
	await expect(target).toContainText('165');
	await expect(target).toContainText(/4\s*reps/);
	await expect(page.getByText(/reps saved/)).toHaveCount(0);
	await expect(page.getByText(/estimated max/i)).toHaveCount(0);
	// why: re-prescribed for the typed-rest change: week 9 Monday back squat prescribes 120 s (Rest detail "Main sets 2 min"); the 90 s default is gone
	await expect(page.getByRole('timer')).toHaveText('2:00');
	const swapMs = await saved.evaluate((el) => Math.max(...getComputedStyle(el).transitionDuration.split(',').map((d) => parseFloat(d) * 1000)));
	expect(swapMs).toBeGreaterThan(0);
	expect(swapMs).toBeLessThan(250);
	await settled(saved);
	await captureEvidence(page, testInfo, 'saved-rest');

	await expect(nextUp(page)).toHaveText('190 lb × 3');
	await page.getByRole('button', { name: 'Next', exact: true }).click();
	await expect(page.getByText('Back squat · 2 of 3')).toBeVisible();
	await page.getByRole('button', { name: 'Done' }).click();
	await expect(target).toContainText('190');
	await expect(page.getByText(/estimated max/i)).toHaveCount(0);

	await expect(nextUp(page)).toHaveText('210 lb × 3+');
	await page.getByRole('button', { name: 'Next', exact: true }).click();
	await expect(page.getByText('Back squat · 3 of 3')).toBeVisible();
	await expect(target).toContainText(/3\s*\+\s*reps/);
	// why: re-prescribed for session phases: the note panel has no RPE select, and this back squat is not rated (no rateEffort), so the set saves no rpe
	await page.getByRole('button', { name: 'Add a note' }).click();
	await expect(page.getByRole('combobox')).toHaveCount(0);
	await expect(page.getByRole('group', { name: 'Set RPE' })).toHaveCount(0);
	await page.getByRole('textbox', { name: 'Note' }).fill('Moved well');
	await settled(page.getByTestId('note'));
	await captureEvidence(page, testInfo, 'note-open');
	await page.getByRole('button', { name: 'Done' }).click();
	await expect(saved.getByText(`Estimated max ${estimatedOneRm(210, 3)} lb`)).toBeVisible();
	await expect(nextUp(page)).toHaveText('3 × 5 at 165 lb');
	await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeVisible();

	const logged = await localRecords(page);
	expect(logged.map((r) => [r.record.setIndex, r.record.reps, r.pending])).toEqual([
		[0, 4, 1],
		[1, 3, 1],
		[2, 3, 1]
	]);
	expect(logged[2]?.record).toMatchObject({ note: 'Moved well' });
	expect(logged.map((r) => r.record.rpe)).toEqual([undefined, undefined, undefined]);
	expect(logged.map((r) => r.record.sessionId)).toEqual(Array(3).fill('evo5-w09-mon'));

	await page.reload();
	await expect(page.getByText('Back squat · 3 of 3')).toBeVisible();
	await expect(target).toContainText('210');
	await expect(target).toContainText(/3\s*\+?\s*reps/);
	await expect(saved.getByText(`Estimated max ${estimatedOneRm(210, 3)} lb`)).toBeVisible();
	await expect(page.getByRole('timer')).toHaveText('2:00');
	await expect(page.getByRole('link', { name: 'Offline' })).toBeVisible();
	expect(await localRecords(page)).toEqual(logged);

	const accepted = syncAccepted(page);
	await context.setOffline(false);
	const body = (await (await accepted).json()) as { accepted: string[] };
	expect(body.accepted.toSorted()).toEqual(logged.map((r) => r.id).toSorted());
	await expect.poll(async () => (await localRecords(page)).map((r) => r.pending)).toEqual([0, 0, 0]);
	await expect(page.getByRole('link', { name: 'Offline' })).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Not synced' })).toHaveCount(0);

	const stored = await serverRows('log_entries', logged.map((r) => r.id));
	expect(stored.map((row) => row.session_id)).toEqual(Array(3).fill('evo5-w09-mon'));
	expect(stored.map((row) => [row.id, row.set_index, row.reps, row.load, row.rpe, row.note, row.revision, row.deleted_at])).toEqual(
		logged
			.map((r) => [r.id, r.record.setIndex, r.record.reps, r.record.load, r.record.rpe ?? null, r.record.note ?? null, r.record.revision, null])
			.toSorted((a, b) => String(a[0]).localeCompare(String(b[0])))
	);
});

const planWeekDays = Array.from({ length: 6 }, (_, i) => new Date(Date.parse(`${logDate}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
const stepTitle = (page: Page) => page.locator('header .title');
const nextUp = (page: Page) => page.locator('#next-up .num');
// why: re-prescribed for session phases: the session step's RPE group is "Whole-day RPE", its button is Save, and a timed session opens on the timer
const wholeDay = (page: Page) => page.getByRole('group', { name: 'Whole-day RPE' });
const efforts = (page: Page) => wholeDay(page).getByRole('button');
const effort = (page: Page, value: number) => wholeDay(page).getByRole('button', { name: new RegExp(`^${value}$`) });
const chosenEffort = (page: Page) => wholeDay(page).getByRole('button', { pressed: true });
const scoreBox = (page: Page) => page.getByRole('textbox', { name: /^(Time|Rounds \+ reps)$/ });
const saveButton = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });

async function logDays(page: Page): Promise<{ date: string; sets: boolean }[]> {
	const days = [];
	for (const date of planWeekDays) {
		const response = await page.goto(`/log/${date}`);
		if (response?.status() === 404) continue;
		await expect(page.locator('footer button').first()).toBeVisible();
		days.push({ date, sets: (await stepTitle(page).textContent()) !== 'Session' });
	}
	return days;
}

// why: re-prescribed for the plan-order guide: the timed work after the sets is a step of its own, so the sets end where Done does
async function throughTheSets(page: Page): Promise<string> {
	const next = page.getByRole('button', { name: 'Next', exact: true });
	const done = page.getByRole('button', { name: 'Done', exact: true });
	let lastNext = '';
	// why: html[data-hydrated] comes before the log has read its records, and until then no step is drawn, so "no Done button" would read as "no sets"
	await expect(page.locator('footer button').first()).toBeVisible();
	for (let set = 0; set < 60 && (await done.isVisible()); set++) {
		await done.click();
		await expect(next).toBeVisible();
		lastNext = (await nextUp(page).textContent()) ?? '';
		await next.click();
	}
	await pastTheTimers(page);
	await expect(page.locator('footer button').first()).toBeVisible();
	return lastNext;
}

async function sessionStep(page: Page): Promise<{ rpe: number }> {
	await expect(stepTitle(page)).toHaveText('Session');
	await expect(page.locator('footer button').first()).toBeVisible();
	await expect(efforts(page)).toHaveText(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
	const before = await chosenEffort(page).allTextContents();
	const rpe = before[0] === '6' ? 8 : 6;
	await effort(page, rpe).click();
	await expect(chosenEffort(page)).toHaveText([String(rpe)]);
	return { rpe };
}

for (const [kind, date] of [
	['hard', '2026-12-02'],
	['easy', '2026-12-05']
] as const) {
	test(`a ${kind} day offers ten efforts, none chosen, and Save waits for one that can change (rules out a default on ${kind} days)`, async ({ page }, testInfo) => {
		await openOn(page, date, `/log/${date}`);
		await expect(stepTitle(page)).toHaveText('Session');
		await expect(efforts(page)).toHaveText(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
		await expect(chosenEffort(page)).toHaveCount(0);
		const done = saveButton(page);
		await expect(done).toBeDisabled();
		await settled(page.locator('.session-fields'));
		await captureEvidence(page, testInfo, `session-effort-${kind}`);
		expect(await localRecords(page)).toEqual([]);

		for (const value of [1, 10, 4]) {
			await effort(page, value).click();
			await expect(chosenEffort(page)).toHaveText([String(value)]);
		}
		await expect(done).toBeEnabled();
		await done.click();
		await expect(page.getByTestId('saved')).toContainText('RPE 4');
		expect((await localRecords(page)).map((r) => r.record.rpe)).toEqual([4]);

		await page.reload();
		await expect(page.getByTestId('saved')).toContainText('RPE 4');
		await page.getByRole('button', { name: 'Undo' }).click();
		await expect(chosenEffort(page)).toHaveText(['4']);
		await expect(done).toBeEnabled();
	});
}

test('a session with no sets is started from Today, logged offline with its RPE, and reaches the server', async ({ page, context }, testInfo) => {
	await openOn(page, logDate, '/sync');
	await untilServiceWorkerControls(page);
	await saveToken(page);
	const day = (await logDays(page)).find((d) => !d.sets);
	expect(day, 'the first plan week has a session without sets').toBeDefined();
	const date = day!.date;

	await page.clock.setFixedTime(new Date(`${date}T09:00:00`));
	await page.goto('/');
	await page.getByRole('link', { name: 'Start' }).click();
	await expect(page).toHaveURL(`/log/${date}`);

	await context.setOffline(true);
	await expect(page.getByRole('link', { name: 'Offline' })).toBeVisible();
	const { rpe } = await sessionStep(page);
	// why: re-prescribed for session phases: the note comes after Save (Add a note beside Finish and Undo), so it is a second revision of the same record
	await expect(page.getByRole('button', { name: 'Add a note' })).toHaveCount(0);
	await saveButton(page).click();
	const saved = page.getByTestId('saved');
	await expect(saved.getByText('Session saved')).toBeVisible();
	await expect(saved).toContainText(`RPE ${rpe}`);
	await expect(page.getByRole('link', { name: 'Finish' })).toBeVisible();
	await page.getByRole('button', { name: 'Add a note' }).click();
	await page.getByRole('textbox', { name: 'Note' }).fill('Easy legs');
	await page.getByRole('textbox', { name: 'Note' }).blur();
	await settled(page.getByTestId('note'));
	await captureEvidence(page, testInfo, 'session-no-sets');
	await expect.poll(async () => (await localRecords(page)).map((r) => r.record.note)).toEqual(['Easy legs']);

	const [logged, ...others] = await localRecords(page);
	expect(others).toEqual([]);
	expect(logged).toMatchObject({ pending: 1, record: { kind: 'session', sessionDate: date, rpe, note: 'Easy legs', revision: 2 } });

	await page.reload();
	await expect(saved.getByText('Session saved')).toBeVisible();
	expect(await localRecords(page)).toEqual([logged]);

	const accepted = syncAccepted(page);
	await context.setOffline(false);
	expect(((await (await accepted).json()) as { accepted: string[] }).accepted).toEqual([logged!.id]);
	await expect.poll(async () => (await localRecords(page)).map((r) => r.pending)).toEqual([0]);
	const [row, ...extra] = await serverRows('session_logs', [logged!.id]);
	expect(extra).toEqual([]);
	expect(row?.session_id).toMatch(/^evo5-w09-(tue|wed|thu|fri|sat)$/);
	expect(row).toMatchObject({ id: logged!.id, session_date: date, rpe, note: 'Easy legs', revision: 2, deleted_at: null, score_type: null });
});

test('logging a session twice on a day keeps one record with the second values', async ({ page }, testInfo) => {
	await openOn(page, logDate, '/sync');
	await saveToken(page);
	const day = (await logDays(page)).find((d) => !d.sets);
	expect(day, 'the first plan week has a session without sets').toBeDefined();
	await page.goto(`/log/${day!.date}`);

	const first = await sessionStep(page);
	await saveButton(page).click();
	await expect(page.getByTestId('saved')).toContainText(`RPE ${first.rpe}`);
	const [logged] = await localRecords(page);
	await expect.poll(async () => (await localRecords(page)).map((r) => r.pending)).toEqual([0]);

	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(saveButton(page)).toBeVisible();
	await page.reload();
	await expect(stepTitle(page)).toHaveText('Session');
	await expect(chosenEffort(page)).toHaveText([String(first.rpe)]);
	await settled(page.locator('.session-fields'));
	await captureEvidence(page, testInfo, 'session-prefilled');
	const second = await sessionStep(page);
	await saveButton(page).click();
	await expect(page.getByTestId('saved')).toContainText(`RPE ${second.rpe}`);

	await expect.poll(async () => (await localRecords(page)).map((r) => [r.id, r.pending, r.record.rpe, r.record.revision, r.record.deletedAt])).toEqual([
		[logged!.id, 0, second.rpe, 3, undefined]
	]);
	await expect.poll(async () => (await serverRows('session_logs', [logged!.id])).map((row) => [row.rpe, row.revision, row.deleted_at])).toEqual([
		[second.rpe, 3, null]
	]);
});

test('a session with sets: Next on the last set names the metcon, and one Session step ends the day (rules out Next saying Session while work is left)', async ({ page }, testInfo) => {
	await openOn(page, logDate, '/');
	const day = (await logDays(page)).find((d) => d.sets);
	expect(day, 'the first plan week has a session with sets').toBeDefined();
	await page.clock.setFixedTime(new Date(`${day!.date}T09:00:00`));
	await page.goto(`/log/${day!.date}`);

	expect(await throughTheSets(page)).toMatch(/^Grace · For time/);
	await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
	// why: re-prescribed for session phases: Add a note comes after Save, not before
	await expect(page.getByRole('button', { name: 'Add a note' })).toHaveCount(0);
	const { rpe } = await sessionStep(page);
	await settled(page.locator('.session-fields'));
	await captureEvidence(page, testInfo, 'session-step');
	await saveButton(page).click();
	await expect(page.getByTestId('saved')).toContainText(`RPE ${rpe}`);
	await expect(page.getByRole('link', { name: 'Finish' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Add a note' })).toBeVisible();
	const sessions = (await localRecords(page)).filter((r) => r.record.kind === 'session');
	expect(sessions.map((r) => r.record.rpe)).toEqual([rpe]);
});

test('a scored session takes its score in the right keyboard and quietly refuses what does not parse', async ({ page }, testInfo) => {
	await openOn(page, logDate, '/sync');
	await saveToken(page);
	let scored: string | undefined;
	for (const { date } of (await logDays(page)).toSorted((a, b) => Number(a.sets) - Number(b.sets))) {
		await page.goto(`/log/${date}`);
		await expect(page.locator('footer button').first()).toBeVisible();
		await throughTheSets(page);
		if ((await scoreBox(page).count()) > 0) {
			scored = date;
			break;
		}
	}
	expect(scored, 'the plan week has a scored session').toBeDefined();

	const box = scoreBox(page);
	await expect(box).toBeVisible();
	await effort(page, 7).click();
	const time = (await page.getByRole('textbox', { name: 'Time' }).count()) > 0;
	await expect(box).toHaveAttribute('inputmode', time ? 'numeric' : 'tel');
	await expect(box).toHaveCSS('font-size', '16px');
	await box.fill(time ? '475' : '5+');
	await expect(box).toHaveAttribute('aria-invalid', 'true');
	await expect(page.getByText(time ? 'Use m:ss' : 'Use rounds+reps')).toBeVisible();
	await expect(saveButton(page)).toBeDisabled();

	await box.fill(time ? '1834' : '5+12');
	if (time) await expect(box).toHaveValue('18:34');
	await expect(box).toHaveAttribute('aria-invalid', 'false');
	await expect(page.getByText(/^Use /)).toHaveCount(0);
	await captureEvidence(page, testInfo, 'session-score');

	const accepted = syncAccepted(page);
	await saveButton(page).click();
	await expect(page.getByTestId('saved')).toContainText(time ? '18:34' : '5+12');
	await accepted;
	const logged = (await localRecords(page)).find((r) => r.record.kind === 'session');
	await expect.poll(async () => (await serverRows('session_logs', [logged!.id])).map((row) => [row.score_type, row.score_value])).toEqual([
		time ? ['time', 1114] : ['rounds_reps', 5.012]
	]);
});

test.describe('the Friday clean and jerk single', () => {
	const friday = '2026-12-04';
	const weight = (page: Page) => page.getByRole('spinbutton', { name: 'Weight' });
	const doneButton = (page: Page) => page.getByRole('button', { name: 'Done' });
	const skipButton = (page: Page) => page.getByRole('button', { name: 'Skip', exact: true });
	const openSingle = async (page: Page) => {
		await openOn(page, friday, `/log/${friday}`);
		await expect(stepTitle(page)).toHaveText('Clean and jerk · 1 of 1');
	};

	test('starts empty with Done off; the first step up is 45; zero, negative and cleared keep Done off (rules out a prefilled bar, or a check for empty only)', async ({ page }, testInfo) => {
		await openSingle(page);
		await expect(weight(page)).toHaveValue('');
		await expect(doneButton(page)).toBeDisabled();
		await captureEvidence(page, testInfo, 'single-empty');
		await page.getByRole('button', { name: 'Heavier' }).click();
		await expect(weight(page)).toHaveValue('45');
		await expect(doneButton(page)).toBeEnabled();
		for (const bad of ['0', '-45', '']) {
			await weight(page).fill(bad);
			await expect(doneButton(page), `weight "${bad}"`).toBeDisabled();
		}
		expect(await localRecords(page)).toEqual([]);
	});

	for (const typed of ['0.5', '132.5']) {
		test(`${typed} typed key by key is saved as typed, with no estimated max, and survives Undo and a reload (rules out whole plates only, or the 1RM line)`, async ({ page }, testInfo) => {
			await openSingle(page);
			await weight(page).pressSequentially(typed);
			await expect(weight(page)).toHaveValue(typed);
			await doneButton(page).click();
			const saved = page.getByTestId('saved');
			const shown = page.locator('main .target');
			await expect(shown.getByText(typed, { exact: true })).toBeVisible();
			await expect(shown).toContainText(/lb\s*·\s*1\s*rep\b/);
			await expect(page.getByText(/estimated max/i)).toHaveCount(0);
			await settled(saved);
			await captureEvidence(page, testInfo, `single-saved-${typed}`);
			expect((await localRecords(page)).map((r) => [r.record.load, r.record.reps])).toEqual([[Number(typed), 1]]);

			await page.reload();
			await expect(shown.getByText(typed, { exact: true })).toBeVisible();
			await page.getByRole('button', { name: 'Undo' }).click();
			await expect(weight(page)).toHaveValue(typed);
			await expect(doneButton(page)).toBeEnabled();
		});
	}

	test('Skip logs nothing, is only on the single, survives a reload after a deadlift set, and the day reads Skipped (rules out a Skip on every set, or a skip that reads as not reached)', async ({ page }, testInfo) => {
		await openOn(page, friday, `/day/${friday}`);
		await openDisclosure(page, /^Clean and jerk single/);
		await expect(page.getByText('Skipped', { exact: true })).toHaveCount(0);

		await page.goto(`/log/${friday}`);
		await skipButton(page).click();
		await expect(stepTitle(page)).toHaveText('Deadlift · 1 of 3');
		await expect(skipButton(page)).toHaveCount(0);
		expect(await localRecords(page)).toEqual([]);
		await doneButton(page).click();
		await expect(page.getByTestId('saved')).toBeVisible();
		await page.reload();
		await expect(stepTitle(page)).toHaveText('Deadlift · 1 of 3');
		await expect(page.getByTestId('saved')).toBeVisible();
		await page.getByRole('button', { name: 'Next', exact: true }).click();
		expect(await throughTheSets(page)).toMatch(/^Metcon · 3 rounds for time/);
		await expect(skipButton(page)).toHaveCount(0);
		await effort(page, 6).click();
		await saveButton(page).click();
		await expect(page.getByTestId('saved')).toContainText('Session saved');

		await page.goto(`/day/${friday}`);
		await openDisclosure(page, /^Clean and jerk single/);
		await expect(page.getByText('Skipped', { exact: true })).toBeVisible();
		await captureEvidence(page, testInfo, 'single-skipped');
	});

	test('a logged single reads its weight on the day, not Skipped (rules out Skipped whenever later sets exist)', async ({ page }) => {
		await openSingle(page);
		await weight(page).fill('132.5');
		await doneButton(page).click();
		await page.getByRole('button', { name: 'Next', exact: true }).click();
		await doneButton(page).click();
		await expect(page.getByTestId('saved')).toBeVisible();
		await page.goto(`/day/${friday}`);
		await openDisclosure(page, /^Clean and jerk single/);
		await expect(page.getByText('✓ 132.5 lb')).toBeVisible();
		await expect(page.getByText('Skipped', { exact: true })).toHaveCount(0);
	});

	test("the single's skip line and unwell line are on its face, and the clean-or-not line on the face of Deadlift (rules out any of them behind More, or in another block)", async ({ page }, testInfo) => {
		await openOn(page, friday);
		const single = (await openDisclosure(page, /^Clean and jerk single/)).locator('xpath=..');
		await expect(single.getByText("Not back to normal, or Thursday's run above RPE 4: skip it, log nothing, do the main sets.", { exact: true })).toBeVisible();
		await expect(single.getByText('Still unwell: rest the whole session; dropped, not made up.', { exact: true })).toBeVisible();
		await captureEvidence(page, testInfo, 'single-face');
		const deadlift = (await openDisclosure(page, /^Deadlift/)).locator('xpath=..');
		await expect(deadlift.getByText('Log every set as clean or not. One missed or ugly rep: the next training max does not rise.', { exact: true })).toBeVisible();
	});
});

test.describe('the run text after Start', () => {
	for (const [date, first, last] of [
		// why: was Dec 9 (week 2, replaced by the head coach); Dec 2 is the same shape (one conditioning block of free text) in week 1, which is behind the athlete
		['2026-12-02', 'First yes decides.', 'Write pace per rep, minutes and label in the note.'],
		// why: re-prescribed for session phases: runLines drops contingencies, and the rating step leaves out the RPE 4 talk-test line, so the checkpoint line, less its RPE, ends the Jan 12 run text
		['2027-01-12', '1.5 mi easy, no faster than 10:04/mi', 'every Week 5-6 run was pain-free. Otherwise skip it, not moved.']
	] as const) {
		test(`${date}: is above the effort buttons and gone once saved (rules out it below the buttons, on run-only days, or beside the saved session)`, async ({ page }, testInfo) => {
			await openOn(page, date, `/log/${date}`);
			await expect(page.locator('footer button').first()).toBeVisible();
			await throughTheSets(page);
			const run = page.getByTestId('run-text');
			await expect(run.locator('p').first()).toContainText(first);
			await expect(run.locator('p').last()).toContainText(last);
			await expect(run).not.toContainText('Pain or calf tightness');
			await settled(page.locator('.session-fields'));
			const text = (await run.boundingBox())!;
			const buttons = (await wholeDay(page).boundingBox())!;
			expect(text.y + text.height).toBeLessThanOrEqual(buttons.y);
			await captureEvidence(page, testInfo, `run-text-${date}`);
			await effort(page, 4).click();
			await saveButton(page).click();
			await expect(page.getByTestId('saved')).toContainText('Session saved');
			await expect(run).toHaveCount(0);
			await page.reload();
			await expect(page.getByTestId('saved')).toContainText('Session saved');
			await expect(run).toHaveCount(0);
		});
	}

	test('is not shown on a day without a run (rules out an empty box, or lifting lines)', async ({ page }) => {
		// why: was Dec 7 (week 2, replaced by the head coach); Dec 1 (press + pull-ups, no run) is in week 1, which is behind the athlete
		await openOn(page, '2026-12-01', '/log/2026-12-01');
		await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
		await throughTheSets(page);
		await expect(efforts(page).first()).toBeVisible();
		await expect(page.getByTestId('run-text')).toHaveCount(0);
	});
});

test('the third CrossFit Total squat is captioned Attempt 3, starts empty and can be skipped (rules out the clean and jerk caption, or Skip on the ramp)', async ({ page }, testInfo) => {
	await openOn(page, '2027-02-15', '/log/2027-02-15');
	const skip = page.getByRole('button', { name: 'Skip', exact: true });
	for (let set = 0; set < 6; set++) {
		await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
		await expect(skip).toHaveCount(0);
		await page.getByRole('button', { name: 'Done' }).click();
		await page.getByRole('button', { name: 'Next', exact: true }).click();
	}
	await expect(page.getByText('Attempt 3', { exact: true })).toBeVisible();
	await expect(page.getByText('Last sound single')).toHaveCount(0);
	await expect(page.getByRole('spinbutton', { name: 'Weight' })).toHaveValue('');
	await expect(page.getByRole('button', { name: 'Done' })).toBeDisabled();
	await captureEvidence(page, testInfo, 'total-attempt-3');
	await skip.click();
	await expect(stepTitle(page)).toHaveText(/^Shoulder press/);
});

for (const [from, date, open] of [
	['a rest day', '2026-12-06', ['Add activity']],
	['taking a planned day off', '2026-12-04', ['Time off', 'Did something else']]
] as const) {
	test(`another activity from ${from} offers ten efforts, none chosen, and cannot be saved until one is (rules out a default of 5, by button or by Enter)`, async ({ page }, testInfo) => {
		await openOn(page, date);
		for (const name of open) await page.getByRole('button', { name, exact: true }).click();
		const group = page.getByRole('group', { name: 'Effort' });
		const chosen = group.getByRole('button', { pressed: true });
		await expect(group.getByRole('button')).toHaveText(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
		await expect(chosen).toHaveCount(0);
		await page.getByRole('textbox', { name: 'Activity' }).fill('Hike');
		const minutes = page.getByRole('spinbutton', { name: 'Minutes' });
		await minutes.fill('90');
		const save = page.getByRole('dialog').getByRole('button', { name: 'Save' });
		await expect(save).toBeDisabled();
		await captureEvidence(page, testInfo, `activity-effort-${date}`);
		await minutes.press('Enter');
		await expect(page.getByRole('dialog')).toBeVisible();
		await page.getByRole('dialog').locator('form').evaluate((form) => form.dispatchEvent(new SubmitEvent('submit', { cancelable: true, bubbles: true })));
		await expect(page.getByRole('dialog')).toBeVisible();

		for (const value of [5, 10, 3]) {
			await group.getByRole('button', { name: String(value), exact: true }).click();
			await expect(chosen).toHaveText([String(value)]);
		}
		await save.click();
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expect(page.getByText('Hike · 90 min · RPE 3')).toHaveCount(1);
	});
}

test('without a token a set waits as Not synced, and the token entered once on /sync sends it', async ({ page }) => {
	await openOn(page, logDate, `/log/${logDate}`);
	await page.getByRole('button', { name: 'Done' }).click();
	await expect(page.getByTestId('saved')).toBeVisible();
	await expect(page.getByRole('img', { name: '1 of 3 sets done' })).toBeVisible();

	await page.getByRole('link', { name: 'Not synced' }).click();
	await expect(page).toHaveURL('/sync');
	await expect(page.getByText('1 entry waiting to sync')).toBeVisible();

	const accepted = syncAccepted(page);
	await saveToken(page);
	await accepted;
	await expect(page.getByText('0 entries waiting to sync')).toBeVisible();
});

test('Undo tombstones the saved set instead of deleting it', async ({ page }) => {
	await openOn(page, logDate, `/log/${logDate}`);
	await page.getByRole('button', { name: 'Done' }).click();
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
	await expect(page.getByText('Back squat · 1 of 3')).toBeVisible();

	const [undone] = await localRecords(page);
	expect(undone).toMatchObject({ pending: 1, record: { setIndex: 0, deletedAt: expect.any(String) } });
});
