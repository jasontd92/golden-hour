import type { Locator, Page } from '@playwright/test';
import { logSteps } from '../src/lib/features/log/steps.ts';
import { cuesSince, recordCues, wordsLoaded } from './cue-recorder.ts';
import { captureEvidence } from './evidence.ts';
import { seedLog } from './seed-log.ts';
import { servedSession } from './served-plan.ts';
import { serverRows } from './server-db.ts';
import { setsAsPlanned, storedRows, storedSets, untouched } from './stored-sets.ts';
import { e2eSyncToken } from './sync-env.ts';
import { expect, test } from './test.ts';
import { setVisibility } from './wake-lock.ts';

// why: the one served day with a rated pair, plain sets and timed holds: 5 cleans, 4 x push-up and row, 4 pull-ups, 4 L-sits
const session = servedSession('cleans, a rated pair, pull-ups and L-sits', (s) => s.date === '2026-12-24');
const steps = logSteps(session);
const firstHold = steps.findIndex((step) => step.hold);
const lastPair = steps.findLastIndex((step) => step.noRest);

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const title = (page: Page) => page.locator('header .title');
const clock = (page: Page) => page.getByRole('timer');
const noteBox = (page: Page) => page.getByRole('textbox', { name: 'Note' });
const primary = (page: Page) => page.locator('footer button.primary');
const run = (page: Page, seconds: number) => page.clock.runFor(seconds * 1000);
// why: a tap on an iPhone does not take the focus from a text field, so the keyboard stays up and the field neither blurs nor reports a change
const tapWithKeyboardUp = (control: Locator) => control.evaluate((el) => (el as HTMLElement).click());
const notes = async (page: Page) => (await storedSets(page, session)).map((r) => r.record.note);

async function shown(page: Page): Promise<number> {
	const [seconds = 0, minutes = 0] = (await clock(page).innerText()).trim().split(':').map(Number).reverse();
	return minutes * 60 + seconds;
}
const restTo = async (page: Page, left: number) => run(page, (await shown(page)) - left);

async function openAt(page: Page, index: number): Promise<void> {
	await recordCues(page);
	await page.clock.install({ time: new Date(`${session.date}T09:00:00`) });
	await page.goto('/');
	await seedLog(page, setsAsPlanned(session, 0, index));
	await page.goto(`/log/${session.date}`);
	await expect(primary(page)).toBeVisible();
	await page.clock.pauseAt(new Date(`${session.date}T09:01:00`));
}

async function done(page: Page): Promise<void> {
	await button(page, 'Done').click();
	await expect(button(page, 'Undo')).toBeVisible();
	await wordsLoaded(page);
	await run(page, 1.2);
}

async function saveToken(page: Page): Promise<void> {
	await page.goto('/sync');
	await page.getByRole('textbox', { name: 'Sync token' }).fill(e2eSyncToken);
	await button(page, 'Save').click();
	await expect(page.getByPlaceholder('Token saved on this device')).toBeVisible();
}

/* why: the walk this judges, on the real day, saying something after five of its sets
   push-up 4     Done; no rest, no sound; a note; Next
   row 4         Done; hears Rest; a note while it runs; at zero hears Work, since pull-ups need no setting up; Next
   pull-ups 1-3  Done, Next
   pull-up 4     Done; a note, then a second thought; at zero the long tone, since the hold waits for Start; Next
   L-sit 1       Start; saves itself; hears Rest; a note; no tap: long tone at 10 s, Work at zero with the clock running
   L-sit 2, 3    no tap
   L-sit 4       saves itself; a note with the keyboard still up at Next
   session       RPE, Save; its own note is empty */
test('the whole walk: a note after a paired set, a rested set, a set before a hold, a hold and the last set, each kept once on its own set, with every rest, sound, next set and record as they are without it (rules out a note that restarts or stops the rest, one carried to the next set or the session, a second record, a chain that stops, or a note lost when Next is tapped with the keyboard up)', async ({ page }, testInfo) => {
	await openAt(page, lastPair);
	const say = async (text: string, name = 'Add a note') => {
		await button(page, name).click();
		await noteBox(page).fill(text);
		await noteBox(page).blur();
		await button(page, 'Hide note').click();
	};

	await expect(title(page)).toHaveText('Vest push-up · 4 of 4');
	await button(page, 'Done').click();
	await expect(button(page, 'Undo')).toBeVisible();
	await run(page, 1.2);
	await say('elbow felt weird on that one');
	expect(await cuesSince(page), 'no rest inside the pair').toEqual([]);
	await button(page, 'Next').click();

	await expect(title(page)).toHaveText('Barbell row · 4 of 4');
	await expect(button(page, 'Add a note')).toBeVisible();
	await done(page);
	expect(await cuesSince(page)).toEqual(['rest']);
	const before = await shown(page);
	await say('grip slipped');
	expect(await shown(page), 'the rest did not restart or stop').toBe(before);
	await run(page, 10);
	expect(await shown(page)).toBe(before - 10);
	await run(page, (await shown(page)) + 0.5);
	expect(await cuesSince(page)).toEqual(['work']);
	await button(page, 'Next').click();

	for (let set = 1; set <= 3; set++) {
		await expect(title(page)).toHaveText(`Strict pull-up · ${set} of 4`);
		await done(page);
		await button(page, 'Next').click();
	}
	await expect(title(page)).toHaveText('Strict pull-up · 4 of 4');
	await done(page);
	await say('last one was a grind');
	await say('last two were a grind', 'Edit note');
	await cuesSince(page);
	await run(page, (await shown(page)) + 0.5);
	expect(await cuesSince(page)).toEqual(['long']);
	await button(page, 'Next').click();

	await expect(title(page)).toHaveText('L-sit · 1 of 4');
	await button(page, 'Start').click();
	await run(page, 10);
	for (let set = 1; set <= 4; set++) {
		await run(page, 15.6);
		await expect(button(page, 'Undo')).toBeVisible();
		await run(page, 1.2);
		expect(await cuesSince(page), `hold ${set}`).toEqual(['work', 'rest']);
		if (set === 4) break;
		if (set === 1) await say('hips dropped');
		await restTo(page, 9);
		expect(await cuesSince(page), `getting ready for hold ${set + 1}`).toEqual(['long']);
		await run(page, await shown(page));
		await expect(title(page)).toHaveText(`L-sit · ${set + 1} of 4`);
	}
	await button(page, 'Add a note').click();
	await noteBox(page).fill('shook at the end');
	await captureEvidence(page, testInfo, 'saved-set-note-open');
	await tapWithKeyboardUp(button(page, 'Next'));

	await expect(title(page)).toHaveText('Session');
	await page.getByRole('group', { name: 'Whole-day RPE' }).getByRole('button', { name: '6', exact: true }).click();
	await button(page, 'Save').click();
	await expect(page.getByTestId('saved')).toContainText('Session saved');
	await expect(button(page, 'Add a note')).toBeVisible();

	const expected: (string | undefined)[] = steps.map(() => undefined);
	expected[lastPair] = 'elbow felt weird on that one';
	expected[lastPair + 1] = 'grip slipped';
	expected[firstHold - 1] = 'last two were a grind';
	expected[firstHold] = 'hips dropped';
	expected[steps.length - 1] = 'shook at the end';
	await expect.poll(() => notes(page)).toEqual(expected);
	const rows = await storedRows(page);
	expect(rows.filter((r) => r.record.kind === 'session').map((r) => r.record.note)).toEqual([undefined]);
	expect(rows, 'one record per set and one for the day').toHaveLength(steps.length + 1);
	expect((await storedSets(page, session)).map((r) => [r.record.reps, r.record.seconds, r.record.load])).toEqual(steps.map((s) => [s.reps ?? 1, s.hold?.seconds, s.load]));
});

test('a note changes nothing else on its set, and can be changed, then taken back, on the phone and on the server (rules out a note that never leaves the phone, a second row, a new time on the set, or an emptied note the server keeps)', async ({ page }) => {
	await saveToken(page);
	await openAt(page, firstHold - 1);
	await done(page);
	const last = async () => (await storedSets(page, session)).at(-1)!;
	const first = await last();
	const onServer = async () => {
		await run(page, 0.5);
		return (await serverRows('log_entries', [first.id])).map((row) => [row['note'], row['reps'], row['logged_at'], row['deleted_at']]);
	};
	await button(page, 'Add a note').click();
	for (const text of ['elbow felt weird', 'elbow fine after all', '']) {
		await noteBox(page).fill(text);
		await noteBox(page).blur();
		await expect.poll(async () => (await last()).record.note ?? '').toBe(text);
		expect(untouched(await last(), 'note')).toEqual(untouched(first));
		await expect.poll(onServer).toEqual([[text || null, 6, first.record.loggedAt, null]]);
	}
	expect(await storedSets(page, session)).toHaveLength(firstHold);
});

const waysOut: { how: string; leave: (page: Page) => Promise<unknown> }[] = [
	{ how: 'a reload', leave: (page) => page.reload() },
	{
		how: 'leaving for Today',
		leave: async (page) => {
			await tapWithKeyboardUp(page.getByRole('link', { name: 'Back to Today' }));
			await expect.poll(async () => (await run(page, 0.1), new URL(page.url()).pathname)).toBe('/');
		}
	},
	{
		how: 'putting the app away, where the phone closes it',
		leave: async (page) => {
			await setVisibility(page, 'hidden');
			await expect.poll(async () => (await notes(page)).at(-1)).toBe('elbow felt weird');
			await page.goto('/');
		}
	},
	{
		how: 'Finish',
		leave: async (page) => {
			await tapWithKeyboardUp(button(page, 'Finish'));
			await expect(title(page)).toHaveText('Session');
		}
	}
];

for (const { how, leave } of waysOut) {
	test(`a note still being typed is kept through ${how} (rules out one saved only when its field loses focus)`, async ({ page }) => {
		await openAt(page, firstHold - 2);
		await done(page);
		await button(page, 'Add a note').click();
		await noteBox(page).fill('elbow felt weird');
		await leave(page);
		await expect.poll(async () => (await notes(page)).filter(Boolean)).toEqual(['elbow felt weird']);
		expect((await notes(page)).at(-1)).toBe('elbow felt weird');
		expect(await storedSets(page, session)).toHaveLength(firstHold - 1);
		if (how === 'Finish') return;
		await page.goto(`/log/${session.date}`);
		await expect(title(page)).toHaveText('Strict pull-up · 3 of 4');
		await button(page, 'Edit note').click();
		await expect(noteBox(page)).toHaveValue('elbow felt weird');
	});
}

test.describe('a note in the rest between two holds', () => {
	async function restAfterHold(page: Page): Promise<void> {
		await openAt(page, firstHold);
		await button(page, 'Start').click();
		await wordsLoaded(page);
		await run(page, 25.6);
		await expect(button(page, 'Undo')).toBeVisible();
		await run(page, 1.2);
		await cuesSince(page);
	}

	test('while it is still being typed at zero, nothing starts, is logged or says Work, the words stay, and Start then gives the full 10 s (rules out a hold logged to an athlete who is typing, or a field pulled away mid-word)', async ({ page }) => {
		await restAfterHold(page);
		await button(page, 'Add a note').click();
		await noteBox(page).fill('hips dr');
		await run(page, 120);
		expect(await cuesSince(page)).not.toContain('work');
		expect(await storedSets(page, session)).toHaveLength(firstHold + 1);
		await expect(noteBox(page)).toBeFocused();
		await expect(noteBox(page)).toHaveValue('hips dr');
		await expect(primary(page)).toHaveText('Start');
		await noteBox(page).fill('hips dropped');
		await tapWithKeyboardUp(primary(page));
		await expect(title(page)).toHaveText('L-sit · 2 of 4');
		await expect(clock(page)).toHaveText('10');
		await expect.poll(async () => (await notes(page)).at(-1)).toBe('hips dropped');
	});

	test('put away with Hide note while the keyboard is up, it lets the next hold start by itself, with its long tone and Work (rules out an app that still thinks the athlete is typing, and a hold that never comes)', async ({ page }) => {
		await restAfterHold(page);
		await button(page, 'Add a note').click();
		await noteBox(page).fill('hips dropped');
		await tapWithKeyboardUp(button(page, 'Hide note'));
		await expect(noteBox(page)).toHaveCount(0);
		await restTo(page, 9);
		expect(await cuesSince(page)).toEqual(['long']);
		await run(page, (await shown(page)) + 0.4);
		expect(await cuesSince(page)).toEqual(['work']);
		await expect(title(page)).toHaveText('L-sit · 2 of 4');
		await expect(primary(page)).toHaveText('Stop');
		await expect.poll(async () => (await notes(page)).at(-1)).toBe('hips dropped');
	});

	test('put away with Hide note while the keyboard is up, it reads Edit note at once and is on the record (rules out a screen that says nothing was written)', async ({ page }) => {
		await restAfterHold(page);
		await button(page, 'Add a note').click();
		await noteBox(page).fill('hips dropped');
		await tapWithKeyboardUp(button(page, 'Hide note'));
		await expect(button(page, 'Edit note')).toBeVisible();
		await expect.poll(async () => (await notes(page)).at(-1)).toBe('hips dropped');
	});

	test('opening it leaves the primary where it was (rules out Skip rest jumping from under the thumb)', async ({ page }) => {
		await restAfterHold(page);
		const at = await primary(page).boundingBox();
		await button(page, 'Add a note').click();
		await expect(noteBox(page)).toBeVisible();
		expect(await primary(page).boundingBox()).toEqual(at);
	});
});
