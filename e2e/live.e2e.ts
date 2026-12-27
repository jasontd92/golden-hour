import type { Page } from '@playwright/test';
import { weekdayShort } from '../src/lib/domain/calendar.ts';
import type { PlanSession } from '../src/lib/domain/plan.ts';
import { openOn } from './clock.ts';
import { weeksServed } from './served-plan.ts';
import { expect, test } from './test.ts';

// why: what the coach writes goes live unattended, so this runs on the app built from the live plan/ and head-coach/. Every expectation comes from the week's own file or from the app's own controls; never name a session, block, movement, count or wording here, or a valid week will fail it
const { coach, plan } = weeksServed('plan/', 'head-coach/');
const days = [...coach.flat(), ...plan.map((week, i) => week[i % week.length]!)];

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(`page error: ${error.message}`));
	page.on('console', (message) => {
		if (message.type() === 'error') errors.push(`console error: ${message.text()} (${message.location().url})`);
	});
	return errors;
}

const expectFits = (page: Page, where: string) =>
	expect
		.poll(() => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth), `${where}: pixels wider than the phone`)
		.toBeLessThanOrEqual(0);

const writtenText = (block: PlanSession['blocks'][number]) => [
	...block.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [p.text] : [])),
	...(block.notes ? [block.notes] : []),
	...(block.detail ?? []).flatMap((part) => [part.label, part.text])
];

const setCount = (p: PlanSession['blocks'][number]['prescriptions'][number]) => (p.kind === 'percentSets' ? p.sets.length : p.kind === 'fixedSets' || p.kind === 'holdSets' ? p.sets : p.kind === 'maxReps' ? 1 : undefined);

// why: re-prescribed for the plan-order guide: the log opens on the file's first work, a set, a timed block or a text-only setup with work after it (DESIGN-SYSTEM.md §1); warm-ups and cool-downs are not steps
function firstStep(session: PlanSession): string | RegExp {
	const blocks = session.blocks.filter((b) => b.kind !== 'warmup' && b.kind !== 'cooldown');
	const hasWork = (b: PlanSession['blocks'][number]) => b.prescriptions.some((p) => p.kind !== 'freeText');
	for (const [i, block] of blocks.entries()) {
		const work = block.prescriptions.find((p) => p.kind !== 'freeText');
		if (work) return setCount(work) === undefined ? block.name : new RegExp(` · 1 of ${setCount(work)}$`);
		if ((block.kind === 'skill' || block.kind === 'strength') && blocks.slice(i + 1).some(hasWork)) return block.name;
	}
	return 'Session';
}

for (const session of days) {
	test(`live ${session.date}: the day page shows its own title and every block its file holds, and its log flow opens on the first step (rules out a served week the app cannot render, open or log)`, async ({ page }) => {
		const errors = watchErrors(page);
		await openOn(page, session.date, `/day/${session.date}`);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(session.title);

		const rows = page.locator('main .block-row');
		await expect(rows.locator('.name')).toHaveText(session.blocks.map((b) => b.name));
		await expect(rows.locator('.minutes')).toHaveText(session.blocks.map((b) => String(b.minutes)));
		await expectFits(page, 'day');
		for (const [i, block] of session.blocks.entries()) {
			const row = rows.nth(i);
			await row.locator('summary').first().click();
			const more = row.locator('details details > summary');
			if ((await more.count()) > 0) await more.click();
			const content = row.locator('.lines');
			await expect(content).toBeVisible();
			const shown = squash(await content.innerText());
			expect(shown, `block ${i + 1} is empty`).not.toBe('');
			for (const text of writtenText(block)) expect(shown, `block ${i + 1}`).toContain(squash(text));
			const file = JSON.stringify(block);
			for (const leak of ['undefined', 'NaN', '[object Object]']) if (!file.includes(leak)) expect(shown, `block ${i + 1}`).not.toContain(leak);
			await expectFits(page, `block ${i + 1}, open`);
		}

		await page.locator(`.dock a[href="/log/${session.date}"]`).click();
		await expect(page).toHaveURL(`/log/${session.date}`);
		await expect(page.locator('header .kicker')).toHaveText(`${weekdayShort(session.date)} · ${session.title}`);
		await expect(page.locator('header .title')).toHaveText(firstStep(session));
		await expect(page.locator('main')).toBeVisible();
		await expect(page.locator('footer').getByRole('button').first()).toBeVisible();
		await expectFits(page, 'log');
		expect(errors).toEqual([]);
	});
}

for (const week of [...coach, ...plan]) {
	const number = week[0]!.week;
	test(`live week ${number}: the week view lists every session in its file, in order, each opening its own day (rules out a week served short, or shown as another week)`, async ({ page }) => {
		const errors = watchErrors(page);
		const today = week[0]!.date;
		await openOn(page, today, `/week?w=${number}`);
		// why: a week the coach has outlined but not written also links to that update, below its days
		const rows = page.locator('main a:not([href^="/coach/"])');
		const links = await page.locator('main a').evaluateAll((all) => all.map((link) => link.getAttribute('href') ?? ''));
		const outlines = links.filter((href) => href.startsWith('/coach/'));
		expect(links.slice(links.length - outlines.length), 'the outline comes after every day').toEqual(outlines);
		if (coach.includes(week)) expect(outlines, 'a written week shows no outline').toEqual([]);
		for (const href of new Set(outlines)) expect((await page.request.get(href)).status(), href).toBe(200);
		await expect(rows.locator('.title')).toHaveText(week.map((s) => s.title));
		await expect(rows.locator('.day')).toHaveText(week.map((s) => weekdayShort(s.date)));
		expect(await rows.evaluateAll((links) => links.map((link) => link.getAttribute('href')))).toEqual(week.map((s) => (s.date === today ? '/' : `/day/${s.date}`)));
		await expectFits(page, 'week');
		expect(errors).toEqual([]);
	});
}
