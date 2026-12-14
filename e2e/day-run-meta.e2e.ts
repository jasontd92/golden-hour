import type { Page } from '@playwright/test';
import { expect, test } from './test.ts';
import { openOn } from './clock.ts';
import { servedSession } from './served-plan.ts';
import { sessionMinutes } from '../src/lib/domain/plan.ts';

const longRun = '2027-01-16';
const minutes = sessionMinutes(servedSession(`a session on ${longRun}`, (s) => s.date === longRun));

const effort = (page: Page, value: number) => page.getByRole('group', { name: 'Whole-day RPE' }).getByRole('button', { name: new RegExp(`^${value}(, planned)?$`) });
// why: the meta line is the first line under the Day view's title; any run of whitespace (a non-breaking space, the state mark's markup) reads as one space
const metaLine = async (page: Page) =>
	((await page.getByRole('heading', { level: 1 }).locator('xpath=following-sibling::*[1]').getByRole('paragraph').first().textContent()) ?? '').replaceAll(/\s+/g, ' ').trim();

test('after a long run is logged with distance and time, the Day view meta line reads minutes, Done, RPE 4, 6.5 mi, 1:04:21 and 9:54 min/mi (rules out a meta line that stops at the RPE, or drops a unit)', async ({ page }) => {
	await openOn(page, longRun, `/log/${longRun}`);
	await page.getByRole('textbox', { name: 'Distance' }).fill('6.5');
	await page.getByRole('textbox', { name: 'Duration' }).pressSequentially('10421');
	await effort(page, 4).click();
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByTestId('saved')).toContainText('Session saved');

	await page.goto(`/day/${longRun}`);
	await expect(page.getByRole('heading', { level: 1, name: 'Long run' })).toBeVisible();
	await expect.poll(() => metaLine(page)).toBe(`${minutes} min · Done · RPE 4 · 6.5 mi · 1:04:21 · 9:54 min/mi`);
});

test('a long run saved on RPE alone shows no run values on the Day view meta line (rules out empty or zero distance, time or pace)', async ({ page }) => {
	await openOn(page, longRun, `/log/${longRun}`);
	await effort(page, 3).click();
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByTestId('saved')).toContainText('Session saved');

	await page.goto(`/day/${longRun}`);
	await expect.poll(() => metaLine(page)).toBe(`${minutes} min · Done · RPE 3`);
});
