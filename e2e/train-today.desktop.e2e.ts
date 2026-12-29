import type { Page } from '@playwright/test';
import { expect, openDisclosure, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { seedLog } from './seed-log.ts';
import { servedPlan, servedSession } from './served-plan.ts';
import { toTimer } from './session-mode.ts';

// why: a day with one block of sets to mark and then one scored AMRAP, found in the served plan so that a rewrite re-points the spec
const day = servedSession('one percent-sets block, then one AMRAP as the only timed work', (s) => {
	const kinds = s.blocks.map((b) => b.prescriptions.map((p) => p.kind));
	const timed = kinds.flat().filter((k) => k !== 'freeText' && k !== 'percentSets');
	return timed.length === 1 && timed[0] === 'amrap' && kinds.filter((k) => k.includes('percentSets')).length === 1;
});
const setBlock = day.blocks.find((b) => b.prescriptions.some((p) => p.kind === 'percentSets'))!.name;
const amrap = day.blocks.flatMap((b) => b.prescriptions).find((p) => p.kind === 'amrap')!;
const today = day.date;
const neighbour = (step: 1 | -1) => servedPlan[servedPlan.findIndex((s) => s.date === today) + step]!;
const future = neighbour(1);
const past = neighbour(-1);

const pane = (page: Page) => page.getByRole('complementary', { name: 'Selected' });
const primaries = (page: Page) => page.locator('.button.primary');
const trainLinks = (page: Page) => page.getByRole('link', { name: /^(Start|Continue)$/ });
const cellOf = (page: Page, date: string) => {
	const name = new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '');
	return page.getByRole('grid', { name: 'Weeks and days' }).getByRole('button', { name: new RegExp(`^${name}, `) });
};

const loggedAt = (date: string) => `${date}T08:00:00.000-07:00`;
const aSet = (date: string) => ({ id: '01938a5e-0000-7000-8000-000000000901', sessionDate: date, blockIndex: 1, prescriptionIndex: 0, setIndex: 0, movement: 'deadlift', load: 180, reps: 5, loggedAt: loggedAt(date), deviceId: 'e2e' });
const aSave = (date: string) => ({ id: '01938a5e-0000-7000-8000-000000000902', kind: 'session', sessionDate: date, rpe: 8, loggedAt: loggedAt(date), deviceId: 'e2e' });
const off = (date: string, to?: string) => ({ id: '01938a5e-0000-7000-8000-000000000903', kind: 'timeOff', from: date, ...(to ? { to } : {}), reason: 'sick', loggedAt: loggedAt(date), deviceId: 'e2e' });

async function onlyPrimary(page: Page, label: string, date: string): Promise<void> {
	await expect(primaries(page)).toHaveText([label]);
	await expect(page.getByRole('link', { name: label, exact: true })).toHaveAttribute('href', `/log/${date}`);
}

const screens = {
	'the Plan pane': async (page: Page, date: string) => {
		await page.goto('/');
		await cellOf(page, date).click();
		await expect(cellOf(page, date)).toHaveAttribute('aria-pressed', 'true');
	},
	'the Day page': async (page: Page, date: string) => {
		await page.goto(`/day/${date}`);
	}
};
// why: the secondary actions render with the primary once the log is read, so an absent primary is not just one that has yet to load
const settled = (page: Page, name: 'Time off' | 'Change') => expect(page.getByRole('button', { name, exact: true })).toBeVisible();

for (const [width, height] of [[1024, 768], [1440, 900]] as const) {
	test.describe(`at ${width} px`, () => {
		test.use({ viewport: { width, height } });

		for (const [screen, open] of Object.entries(screens)) {
			const shot = `train-today-${screen === 'the Day page' ? 'day' : 'pane'}-${width}`;

			test(`claims 1 and 2: today on ${screen} has one primary to /log/<today>: Start, then Continue once a set is logged, then Review once saved (rules out no Start on desktop, a second primary, and a label that ignores the log)`, async ({ page }, testInfo) => {
				await openOn(page, today);
				await open(page, today);
				await onlyPrimary(page, 'Start', today);
				await captureEvidence(page, testInfo, `${shot}-start`);
				await seedLog(page, [aSet(today)]);
				await open(page, today);
				await onlyPrimary(page, 'Continue', today);
				await captureEvidence(page, testInfo, `${shot}-continue`);
				await seedLog(page, [aSave(today)]);
				await open(page, today);
				await onlyPrimary(page, 'Review', today);
			});

			test(`claims 1 and 2: Mark done on ${screen} turns Start into Continue in place, and Undo turns it back (rules out a primary read only on load)`, async ({ page }) => {
				await openOn(page, today);
				await open(page, today);
				await onlyPrimary(page, 'Start', today);
				await openDisclosure(page, new RegExp(`^${setBlock}`));
				await page.getByRole('button', { name: 'Mark done', exact: true }).click();
				await onlyPrimary(page, 'Continue', today);
				await page.getByRole('button', { name: 'Undo', exact: true }).click();
				await onlyPrimary(page, 'Start', today);
			});

			test(`claim 3: a future day on ${screen} offers no Start, nor Continue with a set already on it (rules out Start on every day the desktop shows)`, async ({ page }) => {
				await openOn(page, today);
				await open(page, future.date);
				await settled(page, 'Time off');
				await expect(primaries(page)).toHaveCount(0);
				await expect(trainLinks(page)).toHaveCount(0);
				await seedLog(page, [aSet(future.date)]);
				await open(page, future.date);
				await expect(page.locator('header p').filter({ hasText: `min · Planned RPE ${future.rpe} · In progress` })).toBeVisible();
				await expect(trainLinks(page)).toHaveCount(0);
			});

			test(`claim 3: a past day on ${screen} still reads Log it, Continue, Review (rules out Start on a past day, or a past Continue lost to the today rule)`, async ({ page }) => {
				await openOn(page, today);
				await open(page, past.date);
				await onlyPrimary(page, 'Log it', past.date);
				await seedLog(page, [aSet(past.date)]);
				await open(page, past.date);
				await onlyPrimary(page, 'Continue', past.date);
				await seedLog(page, [aSave(past.date)]);
				await open(page, past.date);
				await onlyPrimary(page, 'Review', past.date);
			});

			test(`claim 3: today taken off on ${screen} offers no Start, for one day or open-ended, where I’m back is the one primary (rules out Start drawn from the date alone)`, async ({ page }) => {
				await openOn(page, today);
				await seedLog(page, [off(today, today)]);
				await open(page, today);
				await settled(page, 'Change');
				await expect(primaries(page)).toHaveCount(0);
				await expect(trainLinks(page)).toHaveCount(0);
				await seedLog(page, [off(today)]);
				await open(page, today);
				await settled(page, 'Change');
				await expect(primaries(page)).toHaveText(['I’m back']);
				await expect(trainLinks(page)).toHaveCount(0);
			});
		}

		test('claim 4: from the pane, mark the sets done, Continue, run the timer, enter the score and whole-day RPE, save, and the plan shows the day done (rules out a link to a session that cannot time, score or save on desktop, or a save the plan does not show)', async ({ page }, testInfo) => {
			await page.clock.install({ time: new Date(`${today}T09:00:00`) });
			await page.goto('/');
			await openDisclosure(pane(page), new RegExp(`^${setBlock}`));
			await pane(page).getByRole('button', { name: 'Mark done', exact: true }).click();
			await pane(page).getByRole('link', { name: 'Continue', exact: true }).click();
			await expect(page).toHaveURL(new RegExp(`/log/${today}$`));

			await toTimer(page, today);
			await page.clock.pauseAt(new Date(`${today}T09:30:00`));
			const timer = page.getByRole('region', { name: 'Timer' });
			await timer.getByRole('button', { name: 'Start timer' }).click();
			await page.clock.runFor(10_000 + 60_000);
			await expect(timer.getByRole('timer')).toHaveText(`${amrap.minutes - 1}:00`);
			await captureEvidence(page, testInfo, `train-today-timer-${width}`);
			await page.clock.runFor(30_000);
			await expect(timer.getByRole('timer')).toHaveText(`${amrap.minutes - 2}:30`);

			await page.getByRole('button', { name: 'Enter score', exact: true }).click();
			await page.getByRole('textbox', { name: 'Rounds + reps' }).fill('5+12');
			await page.getByRole('group', { name: 'Whole-day RPE' }).getByRole('button', { name: /^8$/ }).click();
			await page.getByRole('button', { name: 'Save', exact: true }).click();
			await expect(page.getByTestId('saved')).toContainText('Session saved');
			await expect(page.getByTestId('saved')).toContainText('5+12');
			// why: the client-side navigation waits on timers, and the clock is paused
			await page.clock.resume();
			await page.getByRole('link', { name: 'Done', exact: true }).click();

			await expect(cellOf(page, today)).toHaveAccessibleName(/, today, done$/);
			await expect(cellOf(page, today).locator('[data-mark="done"]')).toHaveCount(1);
			await onlyPrimary(page, 'Review', today);
			await captureEvidence(page, testInfo, `train-today-done-${width}`);
		});
	});
}
