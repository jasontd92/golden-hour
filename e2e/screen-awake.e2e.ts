import type { Page } from '@playwright/test';
import { logSteps } from '../src/lib/features/log/steps.ts';
import { seedLog } from './seed-log.ts';
import { servedSession } from './served-plan.ts';
import { setsAsPlanned } from './stored-sets.ts';
import { expect, test } from './test.ts';
import { awake, recordWakeLock, setVisibility } from './wake-lock.ts';

// why: the one served day whose guide has every kind of step: loaded sets, a setup, a timed couplet, then paired sets
const couplet = servedSession('deadlifts, a setup, a couplet and rows', (s) => s.date === '2026-12-25');
const easyRun = servedSession('presses, a setup and a 25 min run', (s) => s.date === '2026-12-22');
const uncapped = servedSession('deadlifts and rounds for time with no cap', (s) => s.date === '2026-12-04');

type Session = typeof couplet;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const title = (page: Page) => page.locator('header .title');
const minutes = (page: Page, count: number) => page.clock.runFor(count * 60_000);
const allSets = (session: Session) => logSteps(session).length;

async function openLog(page: Page, session: Session, logged = 0): Promise<void> {
	await page.clock.install({ time: new Date(`${session.date}T09:00:00`) });
	await page.goto('/');
	if (logged > 0) await seedLog(page, setsAsPlanned(session, 0, logged));
	await page.goto(`/log/${session.date}`);
	await expect(page.locator('footer button').first()).toBeVisible();
	await page.clock.pauseAt(new Date(`${session.date}T09:01:00`));
}

const staysAwake = (page: Page, when: string) => expect.poll(() => awake(page), { message: when }).toBe(true);
const mayLock = (page: Page, when: string) => expect.poll(() => awake(page), { message: when }).toBe(false);

async function setDone(page: Page): Promise<void> {
	await button(page, 'Done').click();
	await expect(button(page, 'Undo')).toBeVisible();
}

async function pastSetup(page: Page, to: string): Promise<void> {
	await expect(title(page)).toHaveText(new RegExp(`^(Transition|${to})$`));
	if ((await title(page).textContent()) === 'Transition') await button(page, 'Next').click();
	await expect(title(page)).toHaveText(to);
}

/* why: the walk this judges: each step is left alone for minutes, as when training, with no tap to keep the phone awake
   deadlifts   5 min under the bar; rest to its end and 5 min past it
   Transition  its 5 min and 5 more
   couplet     Start; its clock to the 10 min cap; its score left open
   rows        a pair with no rest between
   session     RPE, Save: done */
test('the whole walk of Dec 25: awake through a set, a rest run over, the setup run over, the couplet, its score, the pairs after it and the session step, and let go once saved (rules out a lock held only by running clocks, or one kept after the session is over)', async ({ page }) => {
	test.setTimeout(120_000);
	await recordWakeLock(page);
	await openLog(page, couplet);
	for (let set = 1; set <= 3; set++) {
		await expect(title(page)).toHaveText(`Deadlift · ${set} of 3`);
		await minutes(page, 5);
		await staysAwake(page, `deadlift ${set}`);
		await setDone(page);
		await minutes(page, 1);
		await staysAwake(page, `rest ${set}`);
		await minutes(page, 6);
		await staysAwake(page, `rest ${set}, run over`);
		await button(page, 'Next').click();
	}
	await expect(title(page)).toHaveText('Transition');
	for (const when of ['the setup', 'the setup, run over']) {
		await minutes(page, 5);
		await staysAwake(page, when);
	}
	await button(page, 'Next').click();
	await expect(title(page)).toHaveText('Bike and burpees');
	await minutes(page, 3);
	await staysAwake(page, 'before the couplet');
	await button(page, 'Start timer').click();
	for (const at of [4, 8]) {
		await minutes(page, 4);
		await staysAwake(page, `${at} min into the couplet`);
	}
	await minutes(page, 5);
	await staysAwake(page, 'its score');
	await button(page, 'Next').click();
	for (let set = 1; set <= 6; set++) {
		await minutes(page, 3);
		await staysAwake(page, `row or sit-up ${set}`);
		await setDone(page);
		await button(page, 'Next').click();
	}
	await expect(title(page)).toHaveText('Session');
	await minutes(page, 3);
	await staysAwake(page, 'the session step');
	await page.getByRole('group', { name: 'Whole-day RPE' }).getByRole('button', { name: '6', exact: true }).click();
	await button(page, 'Save').click();
	await expect(page.getByTestId('saved')).toContainText('Session saved');
	await mayLock(page, 'the session is saved');
	await title(page).click();
	await minutes(page, 1);
	await mayLock(page, 'a tap on the saved screen');
});

test('a 25 min run with no tap: awake to its last second and for the minutes after it (rules out giving up on an athlete whose clock is running, or the moment it stops)', async ({ page }) => {
	await recordWakeLock(page);
	await openLog(page, easyRun, allSets(easyRun));
	await pastSetup(page, 'Easy run');
	await button(page, 'Start timer').click();
	for (const at of [5, 10, 15, 20, 25]) {
		await minutes(page, 5);
		await staysAwake(page, `${at} min`);
	}
	await minutes(page, 2);
	await staysAwake(page, 'just after the run');
});

test('back in the app the screen is held again, on an open set and in a rest run over, and leaving for Today lets it go (rules out a lock the phone dropped and nobody asked for again, or one that follows the athlete out)', async ({ page }) => {
	await recordWakeLock(page);
	await openLog(page, couplet);
	const awayAndBack = async (when: string) => {
		await setVisibility(page, 'hidden');
		await mayLock(page, `${when}, away`);
		await minutes(page, 2);
		await mayLock(page, `${when}, still away`);
		await setVisibility(page, 'visible');
		await staysAwake(page, `${when}, back`);
	};
	await staysAwake(page, 'an open set');
	await awayAndBack('an open set');
	await setDone(page);
	await minutes(page, 4);
	await awayAndBack('a rest run over');
	await page.getByRole('link', { name: 'Back to Today' }).click();
	await expect.poll(async () => (await page.clock.runFor(100), new URL(page.url()).pathname)).toBe('/');
	await mayLock(page, 'Today');
});

test.describe('left open in a gym bag', () => {
	// why: a fast forward fires what is due and moves on, so eight hours cost seconds
	const hours = async (page: Page, count: number) => {
		for (let i = 0; i < count * 6; i++) await page.clock.fastForward(10 * 60_000);
	};

	const leftOn: { where: string; session: Session; logged: number; arrive: (page: Page) => Promise<void> }[] = [
		{ where: 'an open set', session: couplet, logged: 0, arrive: async () => undefined },
		{ where: 'a rest run over', session: couplet, logged: 0, arrive: setDone },
		{
			where: 'the session step',
			session: uncapped,
			logged: allSets(uncapped),
			arrive: async (page) => {
				await button(page, 'Enter score').click();
				await expect(title(page)).toHaveText('Session');
			}
		},
		{
			where: 'a couplet that reached its cap, its time still up',
			session: couplet,
			logged: 3,
			arrive: async (page) => {
				await pastSetup(page, 'Bike and burpees');
				await button(page, 'Start timer').click();
				await minutes(page, 11);
				await expect(button(page, 'Next')).toBeVisible();
			}
		},
		{
			where: 'rounds for time whose clock was never stopped',
			session: uncapped,
			logged: allSets(uncapped),
			arrive: async (page) => {
				await expect(title(page)).toHaveText('Metcon');
				await button(page, 'Start timer').click();
				await minutes(page, 1);
			}
		}
	];

	for (const { where, session, logged, arrive } of leftOn) {
		test(`on ${where}, the phone may lock within 8 hours, and a tap holds the screen again (rules out a lock nothing ever lets go of, or one given up for good)`, async ({ page }) => {
			await recordWakeLock(page);
			await openLog(page, session, logged);
			await arrive(page);
			await staysAwake(page, 'still training');
			await hours(page, 8);
			await mayLock(page, 'forgotten');
			await title(page).click();
			await staysAwake(page, 'picked up again');
		});
	}
});

const phones: { phone: string; support: () => void }[] = [
	{ phone: 'lacks wake lock', support: () => void Reflect.deleteProperty(Navigator.prototype, 'wakeLock') },
	{
		phone: 'refuses it, as in low power mode',
		support: () => void Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: () => Promise.reject(new DOMException('Low power', 'NotAllowedError')) } })
	}
];

for (const { phone, support } of phones) {
	test(`on a browser that ${phone}, a set, its rest and the next set work with no error (rules out training that depends on the lock)`, async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		await page.addInitScript(support);
		await openLog(page, couplet);
		await setDone(page);
		await expect(page.getByRole('timer')).toHaveText(/^(2:00|1:59)$/);
		await minutes(page, 3);
		await expect(page.getByRole('timer')).toHaveText(/^\+/);
		await button(page, 'Next').click();
		await expect(title(page)).toHaveText('Deadlift · 2 of 3');
		expect(errors).toEqual([]);
	});
}
