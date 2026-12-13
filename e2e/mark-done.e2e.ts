import type { Locator, Page } from '@playwright/test';
import { disclosure, expect, openDisclosure, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { servedPlan } from './served-plan.ts';

interface Stored {
	id: string;
	pending: 0 | 1;
	record: {
		kind?: string;
		sessionId?: string;
		sessionDate: string;
		blockIndex: number;
		prescriptionIndex: number;
		setIndex: number;
		movement: string;
		reps: number;
		load?: number;
		loggedAt: string;
		deletedAt?: string;
	};
}

const dec1 = '2026-12-01';
const dec2 = '2026-12-02';
const markButton = (scope: Page | Locator) => scope.getByRole('button', { name: 'Mark done', exact: true });
const undoButton = (scope: Page | Locator) => scope.getByRole('button', { name: 'Undo', exact: true });
const doneMark = (scope: Locator) => scope.getByRole('img', { name: 'Done' });
const startLink = (page: Page) => page.getByRole('link', { name: /^(Start|Continue|Review)$/ });
const doneButton = (page: Page) => page.getByRole('button', { name: 'Done', exact: true });
// why: re-prescribed for session phases: the Session step saves with Save, and its RPE group is "Whole-day RPE"
const saveButton = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });
const wholeDayRpe = (page: Page, value: number) => page.getByRole('group', { name: 'Whole-day RPE' }).getByRole('button', { name: new RegExp(`^${value}(, planned)?$`) });
const nextButton = (page: Page) => page.getByRole('button', { name: 'Next', exact: true });
const stepTitle = (page: Page) => page.locator('header .title');

async function openBlock(page: Page, name: RegExp): Promise<{ summary: Locator; block: Locator }> {
	const summary = await openDisclosure(page, name);
	return { summary, block: summary.locator('xpath=../..') };
}

async function records(page: Page): Promise<Stored[]> {
	return page.evaluate(
		() =>
			new Promise<Stored[]>((resolve, reject) => {
				const open = indexedDB.open('golden-hour-log');
				open.onerror = () => reject(open.error);
				open.onsuccess = () => {
					const all = open.result.transaction('records').objectStore('records').getAll();
					all.onerror = () => reject(all.error);
					all.onsuccess = () => {
						open.result.close();
						resolve(all.result as Stored[]);
					};
				};
			})
	);
}

const setsIn = async (page: Page, date: string, blockIndex: number) =>
	(await records(page))
		.filter((s) => s.record.kind === undefined && s.record.sessionDate === date && s.record.blockIndex === blockIndex)
		.toSorted((a, b) => a.record.loggedAt.localeCompare(b.record.loggedAt));
const live = (stored: Stored[]) => stored.filter((s) => !s.record.deletedAt);

async function seedLog(page: Page, seeded: Record<string, unknown>[]): Promise<void> {
	await page.evaluate(
		(rows) =>
			new Promise<void>((done, fail) => {
				const open = indexedDB.open('golden-hour-log', 1);
				open.onupgradeneeded = () => {
					open.result.createObjectStore('records', { keyPath: 'id' }).createIndex('pending', 'pending');
				};
				open.onerror = () => fail(open.error);
				open.onsuccess = () => {
					const tx = open.result.transaction('records', 'readwrite');
					for (const record of rows) tx.objectStore('records').put({ id: record['id'], pending: 1, record: { ...record, revision: 1 } });
					tx.oncomplete = () => {
						open.result.close();
						done();
					};
				};
			}),
		seeded
	);
}

const dec1Saved = {
	id: '01938a5e-0000-7000-8000-000000000301',
	kind: 'session',
	sessionId: 'evo5-w01-tue',
	sessionDate: dec1,
	rpe: 7,
	loggedAt: '2026-12-01T18:00:00.000-07:00',
	deviceId: 'e2e'
};

async function logSets(page: Page, date: string, count: number): Promise<void> {
	await page.goto(`/log/${date}`);
	for (let i = 0; i < count; i++) {
		await expect(doneButton(page).or(nextButton(page))).toBeVisible();
		if (await nextButton(page).isVisible()) await nextButton(page).click();
		await doneButton(page).click();
		await expect(nextButton(page)).toBeVisible();
	}
}

async function expectMinutesOnly(summary: Locator, minutes: string): Promise<void> {
	await expect(summary).toContainText(minutes);
	await expect(summary).not.toContainText('/');
	await expect(doneMark(summary)).toHaveCount(0);
}

test.describe('claim 1: where Mark done shows', () => {
	test('an opened set block on Today shows one quiet "Mark done" button inside it, below its lines and More, and nothing while closed (rules out a link, a button in the header or start bar, or one on a closed block)', async ({ page }, testInfo) => {
		await openOn(page, dec1);
		await expect(markButton(page).filter({ visible: true })).toHaveCount(0);
		const { block } = await openBlock(page, /^Accessory/);
		await expect(markButton(block)).toBeVisible();
		await expect(markButton(block)).toHaveText('Mark done');
		await expect(markButton(page).filter({ visible: true })).toHaveCount(1);
		await expect(page.getByRole('link', { name: /Mark done/ })).toHaveCount(0);
		await expect(page.locator('header').getByRole('button', { name: /Mark done/ })).toHaveCount(0);
		await expect(startLink(page)).toHaveText('Start');
		const more = await disclosure(block, /^More$/).boundingBox();
		const lastLine = await block.getByText('Pain: stop.').boundingBox();
		const button = await markButton(block).boundingBox();
		expect(button!.y).toBeGreaterThanOrEqual(more!.y + more!.height);
		expect(button!.y).toBeGreaterThan(lastLine!.y);
		await captureEvidence(page, testInfo, 'mark-done-open-block');
	});

	test('no Mark done on a free-text-only block or a fully logged block, while a partly done one keeps it (rules out a button on every block)', async ({ page }) => {
		await openOn(page, dec1);
		await logSets(page, dec1, 6);
		await page.goto('/');
		await expect(doneMark(disclosure(page, /^Shoulder press/))).toBeVisible();
		for (const name of [/^Shoulder press/, /^Warm-up/, /^Cool-down/]) {
			const { block } = await openBlock(page, name);
			await expect(markButton(block), String(name)).toHaveCount(0);
		}
		const { block } = await openBlock(page, /^Pull-ups/);
		await expect(markButton(block)).toBeVisible();
	});

	test('a partly logged block shows its n/total and a visible Mark done while closed, and Undo takes its place after the tap (rules out Mark done only inside an opened block)', async ({ page }, testInfo) => {
		await openOn(page, dec1);
		await logSets(page, dec1, 1);
		await page.goto('/');
		const press = disclosure(page, /^Shoulder press/);
		await expect(press).toContainText('1/6');
		const row = press.locator('xpath=../..');
		await expect(press.locator('xpath=..')).not.toHaveAttribute('open');
		const mark = markButton(row).filter({ visible: true });
		await expect(mark).toHaveCount(1);
		await captureEvidence(page, testInfo, 'mark-done-partial-closed');
		const before = (await mark.boundingBox())!;
		await mark.click();
		await expect(doneMark(press)).toBeVisible();
		const undo = undoButton(row).filter({ visible: true });
		await expect(undo).toHaveCount(1);
		const after = (await undo.boundingBox())!;
		expect(Math.abs(after.y - before.y)).toBeLessThan(2);
		await undo.click();
		await expect(press).toContainText('1/6');
		await expect(markButton(row).filter({ visible: true })).toHaveCount(1);
	});

	test('on the day view, today\'s set block shows Mark done and a future day\'s does not (rules out ignoring the session date)', async ({ page }) => {
		await openOn(page, dec1, `/day/${dec1}`);
		await expect(markButton((await openBlock(page, /^Pull-ups/)).block)).toBeVisible();
		await page.goto('/day/2026-12-04');
		const { block } = await openBlock(page, /^Deadlift/);
		await expect(block.getByText(/× \d/).first()).toBeVisible();
		await expect(markButton(block)).toHaveCount(0);
	});
});

test.describe('claim 5 and claim 3: the real Dec 1 case on the day view', () => {
	test('session saved, Accessory unlogged: Mark done records 6 alternating sets (floor press and row, 3 each, 8 reps, no load), pending sync; Accessory reads Done and the button reads Undo (rules out the top of the 8-10 range, a load, or a mark that never reaches the store)', async ({ page }, testInfo) => {
		await openOn(page, dec2, `/day/${dec1}`);
		await seedLog(page, [dec1Saved]);
		await page.reload();
		const { summary, block } = await openBlock(page, /^Accessory/);
		await expectMinutesOnly(summary, '12');

		await markButton(block).click();
		await expect(doneMark(summary)).toBeVisible();
		await expect(undoButton(block)).toBeVisible();
		await expect(markButton(block)).toHaveCount(0);

		const marked = await setsIn(page, dec1, 3);
		expect(marked.map((s) => [s.record.movement, s.record.prescriptionIndex, s.record.setIndex])).toEqual([
			['bench_press', 0, 0], ['weighted_row', 1, 0],
			['bench_press', 0, 1], ['weighted_row', 1, 1],
			['bench_press', 0, 2], ['weighted_row', 1, 2]
		]);
		for (const s of marked) {
			expect(s.pending).toBe(1);
			expect(s.record).toMatchObject({ sessionId: 'evo5-w01-tue', sessionDate: dec1, blockIndex: 3, reps: 8 });
			expect(s.record).not.toHaveProperty('load');
			expect(s.record).not.toHaveProperty('deletedAt');
		}
		await captureEvidence(page, testInfo, 'mark-done-dec1-accessory');
	});

	test('Undo tombstones exactly those 6 (pending, to sync), keeps the saved session, and Accessory returns to its 12 minutes with Mark done back (rules out deleting rows, undoing the session, or a mark that sticks)', async ({ page }) => {
		await openOn(page, dec2, `/day/${dec1}`);
		await seedLog(page, [dec1Saved]);
		await page.reload();
		const { summary, block } = await openBlock(page, /^Accessory/);
		await markButton(block).click();
		await expect(doneMark(summary)).toBeVisible();
		const ids = (await setsIn(page, dec1, 3)).map((s) => s.id);
		expect(ids).toHaveLength(6);

		await undoButton(block).click();
		await expectMinutesOnly(summary, '12');
		await expect(markButton(block)).toBeVisible();
		const after = await setsIn(page, dec1, 3);
		expect(after.map((s) => s.id).toSorted()).toEqual(ids.toSorted());
		for (const s of after) expect(s).toMatchObject({ pending: 1, record: { deletedAt: expect.any(String) } });
		const session = (await records(page)).find((s) => s.id === dec1Saved.id);
		expect(session?.record).not.toHaveProperty('deletedAt');
		await page.reload();
		await expectMinutesOnly(disclosure(page, /^Accessory/), '12');
	});
});

test.describe('claim 2 and claim 3 on Today: a partly logged block', () => {
	test('with the first press set logged in the guided flow, Mark done adds the other 5 at 100/115 then 90 × 3 with no duplicate, reads Done; Undo takes back only those 5 and the block reads 1/6 (rules out re-recording the logged set, or Undo removing it)', async ({ page }) => {
		await openOn(page, dec1);
		await logSets(page, dec1, 1);
		await page.goto('/');
		const { summary, block } = await openBlock(page, /^Shoulder press/);
		await expect(summary).toContainText('1/6');
		const [guided] = live(await setsIn(page, dec1, 1));

		await markButton(block).click();
		await expect(doneMark(summary)).toBeVisible();
		const all = live(await setsIn(page, dec1, 1));
		expect(all.map((s) => [s.record.prescriptionIndex, s.record.setIndex, s.record.load, s.record.reps]).toSorted()).toEqual(
			[[0, 0, 90, 5], [0, 1, 100, 5], [0, 2, 115, 5], [1, 0, 90, 5], [1, 1, 90, 5], [1, 2, 90, 5]].toSorted()
		);
		expect(all.filter((s) => s.id === guided!.id)).toHaveLength(1);

		await undoButton(block).click();
		await expect(summary).toContainText('1/6');
		expect(live(await setsIn(page, dec1, 1)).map((s) => s.id)).toEqual([guided!.id]);
		await expect(markButton(block)).toBeVisible();
	});

	test('a marked block stays Done after a reload (rules out a mark held only on screen)', async ({ page }) => {
		await openOn(page, dec1);
		const { summary, block } = await openBlock(page, /^Pull-ups/);
		await markButton(block).click();
		await expect(doneMark(summary)).toBeVisible();
		await page.reload();
		await expect(doneMark(disclosure(page, /^Pull-ups/))).toBeVisible();
		await expect(startLink(page)).toHaveText('Continue');
	});

	test('what cannot be recorded is left: Feb 15 CrossFit Total reads 20/21 after Mark done, the last enter-load attempt still open (rules out Done when an attempt was never recorded)', async ({ page }) => {
		await openOn(page, '2027-02-15');
		const { summary, block } = await openBlock(page, /^CrossFit Total/);
		await markButton(block).click();
		await expect(summary).toContainText('20/21');
		await expect(doneMark(summary)).toHaveCount(0);
		await expect(undoButton(block)).toBeVisible();
	});
});

test.describe('claim 4: saving the session after marking, with no new UI', () => {
	test('Today: with every set block marked, Continue opens the guided flow on its Session step, which saves as before, and the link then reads Review (rules out reopening on a set)', async ({ page }) => {
		await openOn(page, dec1);
		for (const name of [/^Shoulder press/, /^Pull-ups/, /^Accessory/]) {
			const { summary, block } = await openBlock(page, name);
			await markButton(block).click();
			await expect(doneMark(summary), String(name)).toBeVisible();
		}
		await expect(startLink(page)).toHaveText('Continue');
		await startLink(page).click();
		await expect(page).toHaveURL(new RegExp(`/log/${dec1}$`));
		await expect(stepTitle(page)).toHaveText('Session');
		await wholeDayRpe(page, 6).click();
		await saveButton(page).click();
		await expect(page.getByTestId('saved')).toContainText('Session saved');
		await page.goto('/');
		await expect(startLink(page)).toHaveText('Review');
		for (const name of [/^Warm-up/, /^Shoulder press/, /^Pull-ups/, /^Accessory/, /^Cool-down/]) await expect(doneMark(disclosure(page, name)), String(name)).toBeVisible();
	});

	// why: re-prescribed for the typed-rest change: once saved, the link reads "Review" (to add or edit a note) instead of disappearing
	test('a past day with nothing logged: after every set block is marked on the day view, a "Continue" link opens the guided flow on its Session step, the session saves as before, and once saved the link reads "Review" to the same /log/<date> (rules out marking hiding the only way to save that day, a "Continue" that outlives the save, or no way back to the saved day)', async ({ page }) => {
		await openOn(page, dec2, `/day/${dec1}`);
		await expect(page.getByRole('link', { name: 'Log it' })).toHaveAttribute('href', `/log/${dec1}`);
		for (const name of [/^Shoulder press/, /^Pull-ups/, /^Accessory/]) {
			const { summary, block } = await openBlock(page, name);
			await markButton(block).click();
			await expect(doneMark(summary), String(name)).toBeVisible();
		}
		const toLog = page.getByRole('link', { name: 'Continue', exact: true });
		await expect(toLog).toHaveAttribute('href', `/log/${dec1}`);
		await toLog.click();
		await expect(stepTitle(page)).toHaveText('Session');
		await wholeDayRpe(page, 7).click();
		await saveButton(page).click();
		await expect(page.getByTestId('saved')).toContainText('Session saved');
		const session = (await records(page)).find((s) => s.record.kind === 'session' && s.record.sessionDate === dec1);
		expect(session).toMatchObject({ pending: 1, record: { sessionId: 'evo5-w01-tue' } });

		await page.goto(`/day/${dec1}`);
		await expect(doneMark(disclosure(page, /^Accessory/))).toBeVisible();
		await expect(page.getByRole('link', { name: 'Continue', exact: true })).toHaveCount(0);
		await expect(page.getByRole('link', { name: 'Review', exact: true })).toHaveAttribute('href', `/log/${dec1}`);
		await expect(page.getByRole('link', { name: 'Log it' })).toHaveCount(0);
	});

	test('a past day with only one block marked also offers "Continue" to /log/<date> (rules out the link needing every block marked, or needing "Log it" first)', async ({ page }) => {
		await openOn(page, dec2, `/day/${dec1}`);
		const { summary, block } = await openBlock(page, /^Pull-ups/);
		await markButton(block).click();
		await expect(doneMark(summary)).toBeVisible();
		await expect(page.getByRole('link', { name: 'Continue', exact: true })).toHaveAttribute('href', `/log/${dec1}`);
	});

	test('today\'s day view shows Start, and after a mark exactly one primary, Continue (rules out two primaries, or no way into the flow from the day view)', async ({ page }) => {
		await openOn(page, dec1, `/day/${dec1}`);
		await expect(startLink(page)).toHaveText('Start');
		const { summary, block } = await openBlock(page, /^Pull-ups/);
		await markButton(block).click();
		await expect(doneMark(summary)).toBeVisible();
		await expect(undoButton(block)).toBeVisible();
		await expect(startLink(page)).toHaveText('Continue');
		await expect(startLink(page)).toHaveAttribute('href', `/log/${dec1}`);
	});

	test('a future day with a set on record shows no "Continue" link (rules out a link keyed on sets logged alone)', async ({ page }) => {
		await openOn(page, dec2, '/day/2026-12-04');
		await seedLog(page, [{
			id: '01938a5e-0000-7000-8000-000000000302',
			sessionId: 'evo5-w01-fri',
			sessionDate: '2026-12-04',
			blockIndex: 2,
			prescriptionIndex: 0,
			setIndex: 0,
			movement: 'deadlift',
			reps: 5,
			load: 180,
			loggedAt: '2026-12-02T08:00:00.000-07:00',
			deviceId: 'e2e'
		}]);
		await page.reload();
		await expect(disclosure(page, /^Deadlift/)).toContainText('1/6');
		await expect(page.getByRole('link', { name: 'Continue', exact: true })).toHaveCount(0);
	});
});

test.describe('ruling 7: Mark done shows only when a tap would record at least one set', () => {
	test('Feb 15: Pull-up max (one max-rep set) has no Mark done, while CrossFit Total has one (rules out showing it for any unlogged set)', async ({ page }) => {
		await openOn(page, '2027-02-15');
		await expect(markButton((await openBlock(page, /^CrossFit Total/)).block)).toBeVisible();
		const { summary, block } = await openBlock(page, /^Pull-up max/);
		await expect(block.getByText(/Pull-up/).first()).toBeVisible();
		await expect(summary).not.toContainText('Done');
		await expect(markButton(block)).toHaveCount(0);
	});

	test('Dec 4: the clean and jerk single (enter-load only) has no Mark done, while Deadlift has one (rules out counting enter-load sets as recordable)', async ({ page }) => {
		await openOn(page, '2026-12-04');
		await expect(markButton((await openBlock(page, /^Deadlift/)).block)).toBeVisible();
		const { block } = await openBlock(page, /^Clean and jerk single/);
		await expect(block.getByText(/./).first()).toBeVisible();
		await expect(markButton(block)).toHaveCount(0);
	});

	test('after Mark done leaves only enter-load attempts, CrossFit Total keeps 20/21 with no Mark done, even after a reload (rules out showing it whenever the block is not fully done)', async ({ page }) => {
		await openOn(page, '2027-02-15');
		const { summary, block } = await openBlock(page, /^CrossFit Total/);
		await markButton(block).click();
		await expect(summary).toContainText('20/21');
		await expect(undoButton(block)).toBeVisible();
		await expect(markButton(block)).toHaveCount(0);
		await page.reload();
		const again = await openBlock(page, /^CrossFit Total/);
		await expect(again.summary).toContainText('20/21');
		await expect(again.block.getByText(/./).first()).toBeVisible();
		await expect(markButton(again.block)).toHaveCount(0);
	});

	// why: was Dec 8 HSPU max + 3 pull-up sets (week 2, replaced by the head coach); runs on the first served block of that shape, else skips (mark-done.spec.ts still proves 3/4)
	const maxBlock = (() => {
		for (const s of servedPlan)
			for (const b of s.blocks) {
				const kinds = b.prescriptions.filter((p) => p.kind !== 'freeText');
				const max = kinds.filter((p) => p.kind === 'maxReps');
				const fixed = kinds.flatMap((p) => (p.kind === 'fixedSets' && !p.enterLoad ? [p] : []));
				if (max.length === 1 && fixed.length > 0 && max.length + fixed.length === kinds.length)
					return { date: s.date, name: b.name, sets: fixed.reduce((t, p) => t + p.sets, 0) };
			}
		return { date: '', name: '', sets: 0 };
	})();
	const maxName = new RegExp(`^${maxBlock.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
	const partial = `${maxBlock.sets}/${maxBlock.sets + 1}`;

	test('a block of one max-rep set plus fixed sets shows Mark done (its fixed sets are recordable); after it, sets/(sets + 1) with no Mark done after a reload (rules out hiding it for any block with a max-rep set, or showing it for the max set left)', async ({ page }) => {
		test.skip(maxBlock.date === '', 'no served block has one max-rep set plus fixed sets (the head coach replaced Dec 8); covered by mark-done.spec.ts on the committee plan');
		await openOn(page, maxBlock.date);
		const { summary, block } = await openBlock(page, maxName);
		await markButton(block).click();
		await expect(summary).toContainText(partial);
		await page.reload();
		const again = await openBlock(page, maxName);
		await expect(again.summary).toContainText(partial);
		await expect(again.block.getByText(/./).first()).toBeVisible();
		await expect(markButton(again.block)).toHaveCount(0);
	});
});
