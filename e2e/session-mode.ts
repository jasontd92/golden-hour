import type { Page } from '@playwright/test';
import { servedPlan } from './served-plan.ts';
import { expect } from './test.ts';

// why: Session mode walks sets, setups and timed work in plan order, and each timed step is titled with its block's name; every spec that needs the timer or the score fields gets there the same way, and fails if the guide stops somewhere else
const timedKinds = new Set(['amrap', 'emom', 'forTime', 'intervals', 'steady']);

export const stepTitle = (page: Page) => page.locator('header .title');
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });

export const timedSteps = (date: string): string[] =>
	servedPlan.filter((s) => s.date === date).flatMap((s) => s.blocks.flatMap((b) => b.prescriptions.filter((p) => timedKinds.has(p.kind)).map(() => b.name)));

// why: from a set, Finish goes to the first timed work left; a day that opens on its setup goes there with Next. A day with nothing timed goes to the session step
export async function toTimer(page: Page, date: string): Promise<void> {
	const [first = 'Session'] = timedSteps(date);
	await expect(page.locator('footer button').first()).toBeVisible();
	if ((await stepTitle(page).textContent()) !== first) await ((await button(page, 'Next').isVisible()) ? button(page, 'Next') : button(page, 'Finish')).click();
	await expect(stepTitle(page)).toHaveText(first);
}

// why: "Enter score" or "Skip timer" leaves the last timer for the session step; on a timer with work after it, it opens that piece's own result, left blank here with Next
export async function pastTheTimers(page: Page): Promise<void> {
	const leave = button(page, /^(Enter score|Skip timer)$/);
	for (let timer = 0; timer < 4 && (await stepTitle(page).textContent()) !== 'Session'; timer++) {
		await leave.click();
		if (await page.getByTestId('piece-result').isVisible()) await button(page, 'Next').click();
	}
	await expect(stepTitle(page)).toHaveText('Session');
}

const openDate = (page: Page) => /\/log\/(\d{4}-\d{2}-\d{2})/.exec(page.url())?.[1] ?? '';

export async function toSessionFields(page: Page, date = openDate(page)): Promise<void> {
	await toTimer(page, date);
	await pastTheTimers(page);
}

// why: logs every set as prescribed, stopping at the first step with that title
export async function logSetsUntil(page: Page, title: string): Promise<void> {
	const done = button(page, 'Done');
	const next = button(page, 'Next');
	await expect(done.or(next)).toBeVisible();
	for (let set = 0; set < 60 && (await stepTitle(page).textContent()) !== title; set++) {
		if (!(await next.isVisible())) await done.click();
		await next.click();
	}
	await expect(stepTitle(page)).toHaveText(title);
}
