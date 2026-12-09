import type { Locator, Page } from '@playwright/test';
import { disclosure, expect, openDisclosure, test } from './test.ts';
import { estimatedOneRm } from '../src/lib/domain/strength.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { e2eSyncToken } from './sync-env.ts';

const pressDay = '2026-12-01';
const squatDay = '2027-01-25';
const accent = 'rgb(47, 216, 198)';

const startLink = (page: Page) => page.getByRole('link', { name: /^(Start|Continue|Review)$/ });
const doneButton = (page: Page) => page.getByRole('button', { name: 'Done', exact: true });
const nextButton = (page: Page) => page.getByRole('button', { name: /^Next: / });
const stepTitle = (page: Page) => page.locator('header .title');
const target = (page: Page) => page.locator('main .target');
const weightButton = (page: Page, load: number) => page.locator('main').getByRole('button', { name: new RegExp(`^${load}\\b`) });
const doneMark = (scope: Locator) => scope.getByRole('img', { name: 'Done' });
// why: the block names have no digits, so the summary holding the minutes and no "/" means minutes, not a k/N count
async function expectMinutesOnly(summary: Locator, minutes: string): Promise<void> {
	await expect(summary).toContainText(minutes);
	await expect(summary).not.toContainText('/');
	await expect(doneMark(summary)).toHaveCount(0);
}
const fontSize = async(el: Locator) => parseFloat(await el.evaluate((node) => getComputedStyle(node).fontSize));

async function logSets(page: Page, date: string, count: number): Promise<void> {
	await page.goto(`/log/${date}`);
	for (let i = 0; i < count; i++) {
		await expect(doneButton(page).or(nextButton(page))).toBeVisible();
		if (await nextButton(page).isVisible()) await nextButton(page).click();
		await doneButton(page).click();
		await expect(nextButton(page)).toBeVisible();
	}
}

// why: re-prescribed for session phases: Finish early shows only when the header has no Offline/Not synced status, so these days sync their sets
async function syncing(page: Page): Promise<void> {
	await page.goto('/sync');
	await page.getByRole('textbox', { name: 'Sync token' }).fill(e2eSyncToken);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByPlaceholder('Token saved on this device')).toBeVisible();
	await page.goto('/');
}

async function saveSessionEarly(page: Page, date: string): Promise<void> {
	await page.goto(`/log/${date}`);
	await expect(doneButton(page).or(nextButton(page))).toBeVisible();
	if (await nextButton(page).isVisible()) await nextButton(page).click();
	// why: re-prescribed for session phases: Finish early is in the header (not behind Add a note); the Session step saves with Save and asks "Whole-day RPE"
	await page.getByRole('button', { name: 'Finish early' }).click();
	await expect(stepTitle(page)).toHaveText('Session');
	await page.getByRole('group', { name: 'Whole-day RPE' }).getByRole('button', { name: /^6(, planned)?$/ }).click();
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByTestId('saved')).toContainText('Session saved');
}

test.describe('Today marks each block and the Start link follows the log (Dec 1 Press + Pull-ups)', () => {
	// why: re-prescribed for PR #56: on a saved day a set block with nothing logged shows its minutes, like an unstarted block, not 0/N
	test('Start shows minutes; one set reads Continue and 1/6; all press sets read a Done check; saved with pull-ups and the alternating accessory unlogged reads Review, their minutes (8 and 12) with no count and no check, and Done on the free-text blocks (rules out "0/5" and "0/6", a check on unlogged set blocks, Start after logging, or minutes on the free-text blocks of a saved day)', async ({ page }, testInfo) => {
		await openOn(page, pressDay);
		await syncing(page);
		const block = (name: RegExp) => disclosure(page, name);
		await expect(startLink(page)).toHaveText('Start');
		await expect(startLink(page)).toHaveAttribute('href', `/log/${pressDay}`);
		await expect(block(/^Shoulder press/)).toContainText('15');
		await expect(doneMark(page.locator('main'))).toHaveCount(0);

		await logSets(page, pressDay, 1);
		await page.goto('/');
		await expect(startLink(page)).toHaveText('Continue');
		await expect(block(/^Shoulder press/)).toContainText('1/6');
		await expect(block(/^Shoulder press/)).not.toContainText('15');
		await expect(block(/^Warm-up/)).toContainText('10');
		await expect(block(/^Pull-ups/)).toContainText('8');
		await expect(doneMark(page.locator('main'))).toHaveCount(0);
		await captureEvidence(page, testInfo, 'today-partial');

		await logSets(page, pressDay, 5);
		await page.goto('/');
		await expect(startLink(page)).toHaveText('Continue');
		await expect(doneMark(block(/^Shoulder press/))).toBeVisible();
		await expect(block(/^Shoulder press/)).not.toContainText('6/6');
		await expect(block(/^Warm-up/)).toContainText('10');
		await expect(doneMark(block(/^Warm-up/))).toHaveCount(0);
		await expect(block(/^Pull-ups/)).toContainText('8');

		await saveSessionEarly(page, pressDay);
		await page.goto('/');
		await expect(startLink(page)).toHaveText('Review');
		await expect(startLink(page)).toHaveAttribute('href', `/log/${pressDay}`);
		await expectMinutesOnly(block(/^Pull-ups/), '8');
		await expectMinutesOnly(block(/^Accessory/), '12');
		for (const name of [/^Warm-up/, /^Shoulder press/, /^Cool-down/]) await expect(doneMark(block(name)), String(name)).toBeVisible();
		await captureEvidence(page, testInfo, 'today-review');

		await page.goto(`/day/${pressDay}`);
		await expectMinutesOnly(block(/^Pull-ups/), '8');
		await expectMinutesOnly(block(/^Accessory/), '12');
		await expect(doneMark(block(/^Shoulder press/))).toBeVisible();
		await expect(doneMark(block(/^Warm-up/))).toBeVisible();
	});

	test('PR #56 claim 4: saved with one pull-up logged, Pull-ups still reads 1/5 while the unlogged Accessory shows its 12 minutes, on Today and the day view (rules out minutes replacing a partial count on a saved day)', async ({ page }) => {
		await openOn(page, pressDay);
		await syncing(page);
		const block = (name: RegExp) => disclosure(page, name);
		await logSets(page, pressDay, 7);
		await saveSessionEarly(page, pressDay);
		for (const path of ['/', `/day/${pressDay}`]) {
			await page.goto(path);
			await expect(block(/^Pull-ups/), path).toContainText('1/5');
			await expect(doneMark(block(/^Pull-ups/)), path).toHaveCount(0);
			await expectMinutesOnly(block(/^Accessory/), '12');
			await expect(doneMark(block(/^Shoulder press/)), path).toBeVisible();
		}
		await page.goto('/');
		await expect(startLink(page)).toHaveText('Review');
	});

	test('the optional clean and jerk single reads Done once passed over by a deadlift set, without being logged, and Deadlift reads 1/6 across its 3 main and 3 back-off sets (rules out a skipped single holding the block partial, or the skipped single counted as a deadlift set)', async ({ page }) => {
		const friday = '2026-12-04';
		await openOn(page, friday, `/log/${friday}`);
		await page.getByRole('button', { name: 'Skip', exact: true }).click();
		await expect(stepTitle(page)).toHaveText('Deadlift · 1 of 3');
		await doneButton(page).click();
		await expect(nextButton(page)).toBeVisible();
		await page.goto('/');
		await expect(doneMark(disclosure(page, /^Clean and jerk single/))).toBeVisible();
		await expect(disclosure(page, /^Deadlift/)).toContainText('1/6');
		await expect(startLink(page)).toHaveText('Continue');
	});
});

test.describe('the set screen after Done (Jan 25 back squat 165 / 190 / 210 × 3+)', () => {
	test('a fixed set: the hero keeps the logged load, the line shows the logged 4 reps with the planned 3 struck through, the dot fills, and there is no "reps saved" or estimated max (rules out the old saved line, or an estimate on fixed sets)', async ({ page }, testInfo) => {
		await openOn(page, squatDay, `/log/${squatDay}`);
		await expect(page.getByRole('img', { name: '0 of 3 sets done' })).toBeVisible();
		await page.getByRole('button', { name: 'One more rep' }).click();
		await doneButton(page).click();

		await expect(target(page)).toContainText('165');
		await expect(target(page)).toContainText(/4\s*reps/);
		await expect(target(page).locator('s')).toHaveText(['3']);
		await expect(page.getByRole('img', { name: '1 of 3 sets done' })).toBeVisible();
		await expect(page.getByText(/reps saved/)).toHaveCount(0);
		await expect(page.getByText(/estimated max/i)).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'One more rep' })).toHaveCount(0);
		await captureEvidence(page, testInfo, 'set-saved-fixed');
	});

	test('logged as planned: nothing is struck through (rules out a strike on every saved set)', async ({ page }) => {
		await openOn(page, squatDay, `/log/${squatDay}`);
		await doneButton(page).click();
		await expect(target(page)).toContainText('165');
		await expect(target(page)).toContainText(/3\s*reps/);
		await expect(target(page).locator('s')).toHaveCount(0);
	});

	test('tap the weight to correct it: Lighter/Heavier appear only after the tap, Done saves the corrected load with the planned one struck, and the next set starts closed at its own prescribed weight (rules out a fixed weight, or a correction carried forward)', async ({ page }, testInfo) => {
		await openOn(page, squatDay, `/log/${squatDay}`);
		await doneButton(page).click();
		await nextButton(page).click();
		await expect(stepTitle(page)).toHaveText('Back squat · 2 of 3');
		const lighter = page.getByRole('button', { name: 'Lighter' });
		const heavier = page.getByRole('button', { name: 'Heavier' });
		await expect(lighter).toHaveCount(0);
		await expect(heavier).toHaveCount(0);

		await weightButton(page, 190).click();
		await expect(lighter).toBeVisible();
		await expect(heavier).toBeVisible();
		await heavier.click();
		await heavier.click();
		await expect(weightButton(page, 200)).toBeVisible();
		await expect(target(page).locator('s')).toHaveText(['190']);
		await captureEvidence(page, testInfo, 'weight-corrected');
		await doneButton(page).click();
		await expect(target(page)).toContainText('200');
		await expect(target(page).locator('s')).toHaveText(['190']);
		const loads = await page.evaluate(
			() =>
				new Promise<number[]>((resolve) => {
					const open = indexedDB.open('golden-hour-log');
					open.onsuccess = () => {
						const all = open.result.transaction('records').objectStore('records').getAll();
						all.onsuccess = () => resolve((all.result as { record: { setIndex: number; load: number } }[]).toSorted((a, b) => a.record.setIndex - b.record.setIndex).map((r) => r.record.load));
					};
				})
		);
		expect(loads).toEqual([165, 200]);

		await nextButton(page).click();
		await expect(stepTitle(page)).toHaveText('Back squat · 3 of 3');
		await expect(weightButton(page, 210)).toBeVisible();
		await expect(lighter).toHaveCount(0);
		await expect(heavier).toHaveCount(0);
		await expect(target(page).locator('s')).toHaveCount(0);
	});

	test('Lighter stops at 45 on a prescribed weight (rules out clearing the weight, or going below the bar)', async ({ page }) => {
		await openOn(page, squatDay, `/log/${squatDay}`);
		await weightButton(page, 165).click();
		const lighter = page.getByRole('button', { name: 'Lighter' });
		for (let i = 0; i < 30; i++) await lighter.click();
		await expect(weightButton(page, 45)).toBeVisible();
		await expect(doneButton(page)).toBeEnabled();
	});

	test('the max-reps set shows an accent "+" before Done and an estimated max after; the fixed sets before it show neither (rules out the estimate on every loaded set)', async ({ page }, testInfo) => {
		await openOn(page, squatDay, `/log/${squatDay}`);
		const plus = target(page).getByText('+', { exact: true });
		for (let set = 0; set < 2; set++) {
			await expect(plus).toHaveCount(0);
			await doneButton(page).click();
			await expect(page.getByText(/estimated max/i)).toHaveCount(0);
			await nextButton(page).click();
		}
		await expect(stepTitle(page)).toHaveText('Back squat · 3 of 3');
		await expect(plus).toBeVisible();
		await expect(plus).toHaveCSS('color', accent);
		await captureEvidence(page, testInfo, 'amrap-target');
		await page.getByRole('button', { name: 'One more rep' }).click();
		await doneButton(page).click();
		await expect(page.getByTestId('saved').getByText(`Estimated max ${estimatedOneRm(210, 4)} lb`)).toBeVisible();
		await expect(page.getByRole('img', { name: '3 of 3 sets done' })).toBeVisible();
	});
});

test('bodyweight sets: the rep stepper is the hero with no "Bodyweight" label, and after Done the hero is the logged reps (Dec 1 pull-ups; rules out a small stepper under a label, or the plan reps after Done)', async ({ page }, testInfo) => {
	await openOn(page, pressDay, `/log/${pressDay}`);
	const heroSize = await fontSize(weightButton(page, 90));
	await logSets(page, pressDay, 6);
	await nextButton(page).click();
	await expect(stepTitle(page)).toHaveText('Pull-up · 1 of 5');
	await expect(page.getByText(/bodyweight/i)).toHaveCount(0);
	const reps = page.locator('main').getByText('5', { exact: true });
	await expect(reps).toBeVisible();
	expect(await fontSize(reps)).toBeGreaterThanOrEqual(heroSize);
	await captureEvidence(page, testInfo, 'bodyweight-hero');

	await page.getByRole('button', { name: 'One fewer rep' }).click();
	await doneButton(page).click();
	await expect(page.getByRole('button', { name: 'One fewer rep' })).toHaveCount(0);
	const logged = target(page).getByText('4', { exact: true });
	await expect(logged).toBeVisible();
	expect(await fontSize(logged)).toBeGreaterThanOrEqual(heroSize);
	await expect(target(page).locator('s')).toHaveText(['5']);
	await expect(page.getByText(/bodyweight/i)).toHaveCount(0);
});

test.describe('back-off sets (Dec 1 press: 90 / 100 / 115 × 5, then 3 × 5 at 90)', () => {
	test('Today shows "Back-off" above the 3 × 5 at 90 line, below the main sets (rules out no label, or a label over the whole block)', async ({ page }, testInfo) => {
		await openOn(page, pressDay);
		await openDisclosure(page, /^Shoulder press/);
		const label = page.locator('main').getByText('Back-off', { exact: true });
		await expect(label).toHaveCount(1);
		const y = async (el: Locator) => (await el.boundingBox())!.y;
		expect(await y(label)).toBeGreaterThan(await y(page.getByText('115 × 5', { exact: true })));
		expect(await y(label)).toBeLessThan(await y(page.getByText('3 × 5 at 90', { exact: true })));
		await captureEvidence(page, testInfo, 'today-back-off');
	});

	test('the set screen labels only the back-off sets "Back-off", and the title stays "Shoulder press · 1 of 3" (rules out a label on main sets, or a renamed title)', async ({ page }) => {
		await openOn(page, pressDay, `/log/${pressDay}`);
		const label = page.getByText('Back-off', { exact: true });
		await expect(stepTitle(page)).toHaveText('Shoulder press · 1 of 3');
		await expect(label).toHaveCount(0);
		for (let i = 0; i < 3; i++) {
			await doneButton(page).click();
			await nextButton(page).click();
		}
		await expect(stepTitle(page)).toHaveText('Shoulder press · 1 of 3');
		await expect(label).toBeVisible();
		await expect(weightButton(page, 90)).toBeVisible();
	});
});

test.describe('the day sheet', () => {
	const openSheet = async (page: Page) => {
		await page.getByRole('button', { name: 'Skip', exact: true }).click();
		await expect(page.getByRole('dialog')).toBeVisible();
	};

	test('has a visible Close button, takes focus on the sheet not on Close, and Close, Escape and a backdrop tap each close it with nothing logged (rules out a sheet only Done can close, or focus ringing Close)', async ({ page }, testInfo) => {
		await openOn(page, '2026-12-08');
		await openSheet(page);
		const close = page.getByRole('dialog').getByRole('button', { name: 'Close' });
		await expect(close).toBeVisible();
		await expect(close).toBeInViewport();
		const focus = await page.evaluate(() => {
			const el = document.activeElement;
			return { inDialog: Boolean(el?.closest('dialog')), tag: el?.tagName, label: el?.getAttribute('aria-label') ?? null };
		});
		expect(focus.inDialog).toBe(true);
		expect(focus.tag).not.toBe('BUTTON');
		expect(focus.label).not.toBe('Close');
		await captureEvidence(page, testInfo, 'day-sheet');

		await close.click();
		await expect(page.getByRole('dialog')).toHaveCount(0);

		await openSheet(page);
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog')).toHaveCount(0);

		await openSheet(page);
		const box = (await page.getByRole('dialog').boundingBox())!;
		expect(box.y).toBeGreaterThan(20);
		await page.mouse.click(10, 10);
		await expect(page.getByRole('dialog')).toHaveCount(0);

		await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Coming back' })).toHaveCount(0);
	});
});
