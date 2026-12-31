import type { Page } from '@playwright/test';
import { logSteps } from '../src/lib/features/log/steps.ts';
import { cuesSince, recordCues, wordsLoaded } from './cue-recorder.ts';
import { servedPlan } from './served-plan.ts';
import { stepTitle } from './session-mode.ts';
import { expect, test } from './test.ts';

test.describe.configure({ mode: 'parallel' });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const run = (page: Page, seconds: number) => page.clock.runFor(seconds * 1000);

async function toNextSet(page: Page): Promise<void> {
	const piece = page.getByTestId('piece');
	for (let i = 0; i < 12 && (await piece.isVisible()); i++) await page.locator('footer button').last().click();
	await expect(piece).toHaveCount(0);
}

const rested = servedPlan.map((session) => ({ session, steps: logSteps(session) })).filter(({ steps }) => steps.some((step) => step.restSeconds !== undefined));

test('the plan walked below has a rest before a set, before a hold, between holds and before other work (rules out a property with nothing to prove)', () => {
	const kinds = rested.flatMap(({ steps }) => steps.map((step, i) => `${step.hold ? 'hold' : 'set'}>${steps[i + 1] ? (steps[i + 1]!.hold ? 'hold' : 'set') : 'end'}`));
	expect([...new Set(kinds)].sort()).toEqual(['hold>end', 'hold>hold', 'hold>set', 'set>end', 'set>hold', 'set>set']);
});

for (const { session, steps } of rested) {
	test(`claim 2: ${session.date}, after each of its rests Work is said only with a work clock running or a set that needs none, and one long tone before anything else (rules out Work while a clock waits for Start, before a setup or a workout, or a rest that ends in silence)`, async ({ page, browserName }) => {
		test.skip(browserName === 'webkit', 'the cue is chosen by the same code in both engines; hold-timer.e2e.ts and interval-log.e2e.ts hear it in WebKit');
		await recordCues(page);
		await page.clock.install({ time: new Date(`${session.date}T09:00:00`) });
		await page.goto(`/log/${session.date}`);
		await expect(page.locator('footer button').first()).toBeVisible();
		await page.clock.pauseAt(new Date(`${session.date}T09:30:00`));

		for (const [i, step] of steps.entries()) {
			const at = `set ${i + 1}, ${step.movement}`;
			await toNextSet(page);
			await expect(stepTitle(page), at).toContainText(`· ${step.setIndex + 1} of ${step.setCount}`);
			if (step.enterLoad) await page.getByRole('spinbutton', { name: 'Weight' }).fill('100');
			await button(page, 'Done').click();
			await expect(button(page, 'Undo')).toBeVisible();
			await wordsLoaded(page);
			await run(page, 1);
			const rests = step.restSeconds !== undefined && !step.noRest;
			expect(await cuesSince(page), at).toEqual(rests ? ['rest'] : []);
			if (!rests) {
				await button(page, 'Next').click();
				continue;
			}
			await page.clock.fastForward((step.restSeconds! - 5) * 1000);
			await run(page, 4.6);
			const cues = await cuesSince(page);
			const running = button(page, 'Stop');
			if (await running.isVisible()) {
				expect(cues, at).toEqual(['work']);
				await expect(page.getByRole('timer')).toHaveText(/^[01]$/);
				await button(page, 'Reset').click();
				continue;
			}
			await button(page, 'Next').click();
			const readyNow = (await button(page, 'Done').isVisible()) && !(await button(page, 'Start').isVisible());
			expect(cues, at).toEqual([readyNow ? 'work' : 'long']);
		}
	});
}
