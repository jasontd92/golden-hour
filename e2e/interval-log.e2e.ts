import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { PlanSession } from '../src/lib/domain/plan.ts';
import { logSteps } from '../src/lib/features/log/steps.ts';
import { clips, cuesSince, heardSince, recordCues, wordsLoaded } from './cue-recorder.ts';
import { captureEvidence } from './evidence.ts';
import { servedSession } from './served-plan.ts';
import { serverRows } from './server-db.ts';
import { stepTitle } from './session-mode.ts';
import { e2eSyncToken } from './sync-env.ts';
import { expect, openDisclosure, test } from './test.ts';

const repeatsAlone = servedSession('5 x 800 m and no easy run', (s) => s.date === '2026-12-09' && s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'intervals' && p.rounds === 5)));
const presses = servedSession('3 press sets, then a setup', (s) => s.date === '2026-12-22');
const holds = servedSession('L-sit 4 x 15 s', (s) => s.date === '2026-12-24' && s.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'holdSets' && p.seconds === 15)));
// why: the athlete's real day, 4 x 800 m then an easy run, copied from head-coach/weeks/week-05.json; the frozen plan has no intervals with work after them
const repeatsThenRun = PlanSession.parse(JSON.parse(readFileSync('e2e/fixtures/interval-day/2026-12-30.json', 'utf8')));

// why: the session starts with "session:{" in the page's inline data; only that object is swapped, so the page, its loader's shape and the app are the served ones
function withSession(html: string, session: PlanSession): string {
	const from = html.indexOf('session:{') + 'session:'.length;
	if (from < 'session:'.length) throw new Error('the page carries no inline session');
	let depth = 0;
	let quoted = false;
	for (let i = from; i < html.length; i++) {
		const c = html[i];
		if (quoted) {
			if (c === '\\') i++;
			else if (c === '"') quoted = false;
		} else if (c === '"') quoted = true;
		else if (c === '{') depth++;
		else if (c === '}' && --depth === 0) return html.slice(0, from) + JSON.stringify(session) + html.slice(i + 1);
	}
	throw new Error('the inline session never ends');
}

async function serve(page: Page, session: PlanSession): Promise<void> {
	await page.route(new RegExp(`/(log|day)/${session.date}$`), async (route) => {
		const response = await route.fetch();
		await route.fulfill({ response, body: withSession(await response.text(), session) });
	});
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const timer = (page: Page) => page.getByRole('region', { name: 'Timer' });
const inTimer = (page: Page, name: string) => timer(page).getByRole('button', { name, exact: true });
const footer = (page: Page, name: string) => page.locator('footer').getByRole('button', { name, exact: true });
const round = (page: Page, n: number) => page.getByRole('textbox', { name: `Round ${n}`, exact: true });
const rounds = (page: Page) => page.getByRole('textbox', { name: /^Round \d+$/ });
const rpe = (page: Page, value: number) => page.getByRole('group', { name: 'Whole-day RPE' }).getByRole('button', { name: String(value), exact: true });
const run = (page: Page, seconds: number) => page.clock.runFor(seconds * 1000);
const pageText = async (page: Page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim();
const values = (page: Page) => rounds(page).evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));

async function openPaused(page: Page, date: string): Promise<void> {
	await recordCues(page);
	await page.clock.install({ time: new Date(`${date}T09:00:00`) });
	await page.goto(`/log/${date}`);
	await expect(page.locator('footer button').first()).toBeVisible();
	await page.clock.pauseAt(new Date(`${date}T09:30:00`));
}

async function startTimer(page: Page): Promise<void> {
	await inTimer(page, 'Start timer').click();
	await wordsLoaded(page);
}

test('5 x 800 m: each start of work says Work and each rest Rest, once, by tap and by clock, a double tap on Next ends one round only, and the five times are filled, fixed, saved, undone and shown on the day (rules out a silent end of rest, a tap that swallows its cue, a skipped round, or times lost on the way to the record)', async ({ page }, testInfo) => {
	await page.goto('/sync');
	await page.getByRole('textbox', { name: 'Sync token' }).fill(e2eSyncToken);
	await button(page, 'Save').click();
	await expect(page.getByPlaceholder('Token saved on this device')).toBeVisible();

	await openPaused(page, repeatsAlone.date);
	await startTimer(page);
	await run(page, 9.5);
	expect(await heardSince(page)).toEqual(['beep', 'beep', 'beep']);
	await run(page, 0.5);
	const work = [231, 232, 233, 234, 235];
	for (const [i, seconds] of work.entries()) {
		await run(page, 0.4);
		expect(await cuesSince(page), `work ${i + 1} starts`).toEqual(['work']);
		await expect(timer(page)).toContainText(`${i + 1}/5`);
		// why: a tenth of a second between the timer's own 200 ms ticks, as a real tap lands; on a tick Next is already gone and a double tap proves nothing
		await run(page, seconds + 0.1);
		expect(await heardSince(page), `during work ${i + 1}`).toEqual([]);
		if (i === work.length - 1) break;
		await inTimer(page, 'Next').dblclick();
		await run(page, 0.6);
		expect(await cuesSince(page), `rest ${i + 1} starts`).toEqual(['rest']);
		await expect(timer(page)).toContainText('Rest');
		await run(page, 149);
		expect(await heardSince(page), `during rest ${i + 1}`).toEqual(['beep', 'beep', 'beep']);
		await run(page, 0.4);
	}
	await inTimer(page, 'Stop').click();
	await run(page, 0.6);
	expect(await cuesSince(page)).toEqual(['end']);

	await expect(stepTitle(page)).toHaveText('Session');
	await expect.poll(() => values(page)).toEqual(['3:51', '3:52', '3:53', '3:54', '3:55']);
	await captureEvidence(page, testInfo, 'interval-times-session');
	await rpe(page, 8).click();
	await round(page, 3).fill('375');
	await expect(footer(page, 'Save')).toBeDisabled();
	await expect(page.locator('#save-why')).toHaveText('Fix the times');
	await round(page, 3).fill('350');
	await round(page, 2).fill('');
	const total = page.getByRole('group', { name: 'Total', exact: true });
	await expect(total).toContainText('Total');
	await total.getByLabel('Distance').fill('2.5');
	await run(page, 2);
	const kept = ['3:51', '', '3:50', '3:54', '3:55'];
	expect(await values(page)).toEqual(kept);

	await page.reload();
	await run(page, 2);
	await expect.poll(() => values(page)).toEqual(kept);
	await rpe(page, 8).click();
	await footer(page, 'Save').click();
	const summary = page.getByTestId('interval-summary');
	await expect(summary).toHaveText(/800 m repeats\s*3:51\s*·\s*–\s*·\s*3:50\s*·\s*3:54\s*·\s*3:55/);
	await expect(page.getByTestId('run-summary')).toHaveText(/^\s*Total\s*2\.5\s*mi\s*$/);
	await captureEvidence(page, testInfo, 'interval-times-saved');
	await button(page, 'Undo').click();
	await run(page, 2);
	await expect.poll(() => values(page)).toEqual(kept);
	await footer(page, 'Save').click();
	await expect(summary).toBeVisible();
	const id = await page.evaluate(
		() =>
			new Promise<string>((resolve) => {
				const open = indexedDB.open('golden-hour-log');
				open.onsuccess = () => {
					const rows = open.result.transaction('records').objectStore('records').getAll();
					rows.onsuccess = () => {
						open.result.close();
						resolve((rows.result as { id: string; record: { kind?: string; deletedAt?: string } }[]).find((r) => r.record.kind === 'session' && !r.record.deletedAt)!.id);
					};
				};
			})
	);
	await expect
		.poll(async () => {
			await run(page, 1);
			const [row] = await serverRows('session_logs', [id]);
			return row?.['interval_times'] ? (JSON.parse(String(row['interval_times'])) as unknown) : undefined;
		})
		.toEqual([{ blockIndex: 1, prescriptionIndex: 0, seconds: [231, null, 230, 234, 235] }]);

	await page.goto(`/day/${repeatsAlone.date}`);
	await expect.poll(() => pageText(page)).toMatch(/RPE 8 (· planned 8 )?· Total 2\.5 mi/);
	const block = (await openDisclosure(page, /^800 m repeats/)).locator('xpath=..');
	await expect(block).toContainText('✓ 3:51 · – · 3:50 · 3:54 · 3:55');
});

test('4 x 800 m then an easy run: Enter times opens the rounds on their own step while the timer goes on cueing behind them, a typed time stays, and the distance and duration carry the easy run\'s name in Session, saved and on the day (rules out fields only at the end, a timer silenced by typing, a clock that overwrites, or an unnamed run)', async ({ page }, testInfo) => {
	await serve(page, repeatsThenRun);
	await openPaused(page, repeatsThenRun.date);
	await expect(stepTitle(page)).toHaveText('4 x 800 m');
	await startTimer(page);
	await run(page, 10 + 251.4);
	await inTimer(page, 'Next').click();
	await run(page, 1);
	expect(await cuesSince(page)).toEqual(['work', 'rest']);

	await footer(page, 'Enter times').click();
	await expect.poll(() => values(page)).toEqual(['4:11', '', '', '']);
	await captureEvidence(page, testInfo, 'interval-times-mid-workout');
	await round(page, 1).fill('409');
	await run(page, 150);
	expect(await cuesSince(page), 'the rest ends while times are typed').toEqual(['work']);
	await expect(footer(page, 'Next')).toBeEnabled();
	await round(page, 1).fill('475');
	await expect(footer(page, 'Next')).toBeDisabled();
	await expect(page.locator('#save-why')).toHaveText('Fix the times');
	await round(page, 1).fill('409');

	await button(page, 'Timer').click();
	await expect(timer(page)).toContainText('2/4');
	await run(page, 249);
	await inTimer(page, 'Next').click();
	await run(page, 1);
	expect(await cuesSince(page), 'after the fields were open').toEqual(['rest']);
	await footer(page, 'Enter times').click();
	await expect.poll(() => values(page)).toEqual(['4:09', '4:10', '', '']);
	await footer(page, 'Next').click();

	await expect(stepTitle(page)).toHaveText('Easy running');
	await button(page, 'Finish').click();
	await expect(stepTitle(page)).toHaveText('Session');
	expect(await values(page)).toEqual(['4:09', '4:10', '', '']);
	const easy = page.getByRole('group', { name: 'Easy running', exact: true });
	await expect(easy).toContainText('Easy running');
	await easy.getByLabel('Distance').fill('1.7');
	await easy.getByLabel('Duration').fill('1700');
	await captureEvidence(page, testInfo, 'interval-times-easy-run');
	await rpe(page, 8).click();
	await footer(page, 'Save').click();
	await expect(page.getByTestId('interval-summary')).toHaveText(/4 x 800 m\s*4:09\s*·\s*4:10\s*·\s*–\s*·\s*–/);
	await expect(page.getByTestId('run-summary')).toHaveText(/^\s*Easy running\s*1\.7\s*mi\s*·\s*17:00/);
	await page.goto(`/day/${repeatsThenRun.date}`);
	await expect.poll(() => pageText(page)).toMatch(/· Easy running 1\.7 mi · 17:00/);
});

test('a rest that ended while the phone slept is not announced on waking, and the next change is (rules out Work spoken 20 s into the work, or a timer left silent after a sleep)', async ({ page }) => {
	await openPaused(page, repeatsAlone.date);
	await startTimer(page);
	await run(page, 10 + 230);
	await inTimer(page, 'Next').click();
	await run(page, 1);
	expect(await cuesSince(page)).toEqual(['work', 'rest']);
	await page.clock.fastForward(170_000);
	await run(page, 1);
	await expect(timer(page)).toContainText('2/5');
	expect(await heardSince(page)).toEqual([]);
	await inTimer(page, 'Next').click();
	await run(page, 1);
	expect(await cuesSince(page)).toEqual(['rest']);
});

test('presses: Done into a timed rest says Rest, the end of the rest says Work when a set is next, and is one long tone when a setup is (rules out a silent rest, Work before a setup, or two cues at once)', async ({ page }) => {
	const steps = logSteps(presses).slice(0, 3);
	expect(steps.map((s) => s.restSeconds !== undefined && s.restSeconds > 10)).toEqual([true, true, true]);
	await openPaused(page, presses.date);
	for (const [i, { restSeconds }] of steps.entries()) {
		await button(page, 'Done').click();
		await expect(button(page, 'Undo')).toBeVisible();
		if (i === 0) await wordsLoaded(page);
		await run(page, 1);
		expect(await cuesSince(page), `set ${i + 1} done`).toEqual(['rest']);
		await run(page, restSeconds! + 5);
		expect(await cuesSince(page), `rest ${i + 1} over`).toEqual([i < 2 ? 'work' : 'long']);
		await button(page, 'Next').click();
	}
	await expect(stepTitle(page)).toHaveText('Transition');
});

test('an L-sit: its get-ready ends on Work, the clock ends it on Rest alone, and Stop does the same (rules out the finish cue on top of Rest, or a hold stopped by hand going into a silent rest)', async ({ page }) => {
	const first = logSteps(holds).findIndex((step) => step.hold);
	const { restSeconds } = logSteps(holds)[first]!;
	expect(restSeconds).toBeGreaterThan(10);
	await openPaused(page, holds.date);
	for (let i = 0; i < first; i++) {
		await button(page, 'Done').click();
		await expect(button(page, 'Undo')).toBeVisible();
		await run(page, 1);
		await button(page, 'Next').click();
	}
	await expect(stepTitle(page)).toHaveText('L-sit · 1 of 4');
	await cuesSince(page);
	await button(page, 'Start').click();
	await wordsLoaded(page);
	await run(page, 10.4);
	expect(await cuesSince(page)).toEqual(['work']);
	await run(page, 15);
	await expect(button(page, 'Undo')).toBeVisible();
	await run(page, 1.2);
	expect(await cuesSince(page)).toEqual(['rest']);
	await run(page, restSeconds! + 2);
	expect(await cuesSince(page)).toEqual(['work']);
	await button(page, 'Next').click();
	await button(page, 'Start').click();
	await run(page, 20);
	expect(await cuesSince(page)).toEqual(['work']);
	await button(page, 'Stop').click();
	await expect(button(page, 'Undo')).toBeVisible();
	await run(page, 1.2);
	expect(await cuesSince(page)).toEqual(['rest']);
});

test('both spoken clips decode in this browser, last under a second and a half, and are louder than the old beep (rules out a format the phone cannot play, or a silent file)', async ({ page }) => {
	await page.goto('/');
	for (const [word, clip] of Object.entries(clips)) {
		const heard = await page.evaluate(async (base64) => {
			const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
			const buffer = await new OfflineAudioContext(1, 44100, 44100).decodeAudioData(bytes.buffer);
			return { seconds: buffer.duration, peak: buffer.getChannelData(0).reduce((max, v) => Math.max(max, Math.abs(v)), 0) };
		}, clip.toString('base64'));
		expect(heard.peak, word).toBeGreaterThan(0.25);
		expect(heard.seconds, word).toBeGreaterThan(0.2);
		expect(heard.seconds, word).toBeLessThan(1.5);
	}
});
