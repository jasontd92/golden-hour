import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { servedSession } from './served-plan.ts';
import { pastTheTimers, stepTitle, toSessionFields, toTimer } from './session-mode.ts';
import { sessionMinutes } from '../src/lib/domain/plan.ts';

const fran = servedSession('Fran with a planned rpe that is not 6', (s) => s.tests?.[0] === 'fran' && s.rpe !== undefined && s.rpe !== 6);
const cue = /Planned session RPE \d/;
const cuedRun = servedSession(
	'a timed run with an RPE cue in its text and no planned rpe',
	(s) => s.rpe === undefined && s.blocks.some((b) => b.kind === 'conditioning' && b.prescriptions.some((p) => p.kind === 'forTime') && b.prescriptions.some((p) => p.kind === 'freeText' && cue.test(p.text)))
);

const wholeDay = (page: Page) => page.getByRole('group', { name: 'Whole-day RPE' });
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });
const saved = (page: Page) => page.getByTestId('saved');
const metaLine = (page: Page) => page.getByRole('heading', { level: 1 }).locator('xpath=following-sibling::*[1]').getByRole('paragraph').first();
const runLines = (page: Page) => page.getByTestId('run-text').locator('p');

async function expectBlind(page: Page): Promise<void> {
	await expect(stepTitle(page)).toHaveText('Session');
	await expect(wholeDay(page).getByRole('button')).toHaveCount(10);
	const looks = await wholeDay(page)
		.getByRole('button')
		.evaluateAll((all) => all.map((b) => [b.className, b.getAttribute('aria-label'), b.getAttribute('title'), getComputedStyle(b, '::after').content].join('|')));
	expect(new Set(looks).size, 'no choice on the scale is marked apart from the others').toBe(1);
	expect(await page.locator('.screen').innerHTML()).not.toMatch(/planned|\bRPE\s*\d/i);
}

test(`the planned RPE is on Today and Day before Save and beside the rating after it, but nowhere while rating, first time or after Undo (${fran.date}) (rules out a mark kept under another name, a target dropped everywhere, or one that comes back with Undo)`, async ({ page }, testInfo) => {
	const minutes = sessionMinutes(fran);
	await openOn(page, fran.date);
	await expect(metaLine(page)).toHaveText(`${minutes} min · Planned RPE ${fran.rpe}`);
	await captureEvidence(page, testInfo, 'blind-rpe-today-before');
	await page.goto(`/day/${fran.date}`);
	await expect(metaLine(page)).toHaveText(`${minutes} min · Planned RPE ${fran.rpe}`);

	await page.goto(`/log/${fran.date}`);
	await toSessionFields(page, fran.date);
	await expectBlind(page);
	await captureEvidence(page, testInfo, 'blind-rpe-rating');
	await wholeDay(page).getByRole('button', { name: '6', exact: true }).click();
	await expectBlind(page);
	await save(page).click();
	await expect(saved(page)).toContainText(`RPE 6 · planned ${fran.rpe}`);
	await captureEvidence(page, testInfo, 'blind-rpe-saved');

	await page.getByRole('button', { name: 'Undo', exact: true }).click();
	await expectBlind(page);
	await save(page).click();
	await expect(saved(page)).toContainText(`RPE 6 · planned ${fran.rpe}`);

	for (const path of ['/', `/day/${fran.date}`]) {
		await page.goto(path);
		await expect(metaLine(page)).toHaveText(`${minutes} min · Done · RPE 6 · planned ${fran.rpe}`);
	}
	await captureEvidence(page, testInfo, 'blind-rpe-day-after');
});

test(`a run's RPE cues stay on Day and its timer step, and leave the rating step with every line that has none still there; with no planned rpe, header and saved screen show no planned text (${cuedRun.date}) (rules out all run text hidden, cues cut from the timer, or "planned undefined")`, async ({ page }) => {
	await openOn(page, cuedRun.date, `/day/${cuedRun.date}`);
	await expect(metaLine(page)).toHaveText(`${sessionMinutes(cuedRun)} min`);
	await expect(page.locator('main')).toContainText(cue);

	await page.goto(`/log/${cuedRun.date}`);
	await toTimer(page, cuedRun.date);
	await expect(runLines(page).filter({ hasText: cue })).toBeVisible();
	const others = (await runLines(page).allTextContents()).filter((line) => !line.includes('RPE'));
	expect(others.length).toBeGreaterThan(0);
	await pastTheTimers(page);
	await expectBlind(page);
	for (const line of others) await expect(page.getByTestId('run-text').getByText(line, { exact: true })).toBeVisible();

	await wholeDay(page).getByRole('button', { name: '6', exact: true }).click();
	await save(page).click();
	await expect(saved(page)).toContainText('RPE 6');
	await expect(saved(page)).not.toContainText(/planned|undefined/i);
});
