import type { Locator, Page } from '@playwright/test';
import { expect, openDisclosure, disclosure, test } from './test.ts';
import { openOn } from './clock.ts';

// why: the e2e build serves the frozen history in e2e/fixtures/coach (e2e/vite.config.ts), never the live head-coach/: the real 2026-12-08 rewrite of week 2 (block plan → coach week 2, from Tue, for the away stay 12-08 to 12-10), the 12-07 failure it answered, a weekly write of week 2 that failed on 12-04 and 12-05, and one open failure from 12-02 (sick on 12-03); the coach has written week 2 only

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const tab = (page: Page, name: string) => nav(page).getByRole('link', { name, exact: true });
const shown = (locator: Locator) => locator.filter({ visible: true });
const coachLink = (page: Page) => shown(page.getByRole('link', { name: 'Coach', exact: true }));
const todayRow = (page: Page) => shown(page.getByRole('link', { name: /^Coach / }));
const group = (page: Page, week: number) => page.getByRole('region', { name: `Week ${week}`, exact: true });
const feedRow = (page: Page, title: string | RegExp) => page.getByRole('link', { name: title });

test.describe('reaching Coach', () => {
	test('a quiet Coach link sits beside Rules on the phone Plan week; it opens Coach with the Plan tab highlighted and a back control to Plan (rules out a Coach screen with no path to it, or one that highlights Today)', async ({ page }) => {
		await openOn(page, '2026-12-10', '/week');
		await expect(coachLink(page)).toHaveCount(1);
		const rules = shown(page.getByRole('link', { name: 'Rules', exact: true }));
		const [coachBox, rulesBox] = [await coachLink(page).boundingBox(), await rules.boundingBox()];
		expect(Math.abs(coachBox!.y - rulesBox!.y), 'Coach and Rules share the header row').toBeLessThan(4);
		expect(coachBox!.height).toBeGreaterThanOrEqual(44);
		expect(coachBox!.width).toBeGreaterThanOrEqual(44);

		await coachLink(page).click();
		await expect(page).toHaveURL(/\/coach$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Coach' })).toBeVisible();
		await expect(tab(page, 'Plan')).toHaveAttribute('aria-current', 'page');
		await expect(page.getByRole('link', { name: 'Back to Plan' })).toBeVisible();
	});
});

test.describe('the Coach feed', () => {
	test('on Tue 12-15, with only week 2 written, next week\'s plan is week 4 on Fri Dec 18; on that Friday it reads Today (rules out the next write computed from the block plan, or a date in the past)', async ({ page }) => {
		await openOn(page, '2026-12-15', '/coach');
		const next = page.getByRole('main').getByText(/Week 4/);
		await expect(next).toBeVisible();
		await expect(next).toContainText('Dec 18');

		await openOn(page, '2026-12-18', '/coach');
		await expect(page.getByRole('main').getByText(/Week 4/)).toContainText('Today');
	});

	test('updates are grouped by week, newest week first: Week 2 holds "Rewrote Tue–Sat" with its away mark and "+43 min"; the failure it answered is gone', async ({ page }) => {
		await openOn(page, '2026-12-10', '/coach');
		const headings = page.getByRole('main').getByRole('heading', { level: 2 });
		await expect(headings).toHaveText(['Week 2', 'Week 1']);

		const rewrite = group(page, 2).getByRole('link');
		await expect(rewrite).toHaveCount(1);
		await expect(rewrite).toContainText('Rewrote Tue–Sat');
		await expect(rewrite).toContainText('+43 min');
		await expect(rewrite).not.toContainText(/session|hard/);
		await expect(rewrite.getByRole('img', { name: /^Away/ })).toHaveCount(1);
		await expect(page.getByRole('main')).not.toContainText("Couldn't rewrite Mon");
		await expect(group(page, 2)).not.toContainText("Couldn't");
	});

	// why: corrected by the oracle: this test asserted "Tries again tomorrow" for the 12-02 failure seen on 12-10, a promise the next tick does not keep unless the reason still stands; eight days on it is "Not applied"
	test('Week 1 shows the weekly write stopped after two tries, with no mark, and the 12-02 open failure as not applied on 12-10, with its time-off mark (rules out marking the default weekly write, one row per failure, or a retry promised forever)', async ({ page }) => {
		await openOn(page, '2026-12-10', '/coach');
		const rows = group(page, 1).getByRole('link');
		await expect(rows).toHaveCount(2);
		await expect(rows.nth(0)).toContainText("Couldn't write week 2");
		await expect(rows.nth(0)).toContainText('Stopped after two tries');
		await expect(rows.nth(0).getByRole('img')).toHaveCount(0);
		await expect(rows.nth(1)).toContainText(/Couldn't rewrite Thu/);
		await expect(rows.nth(1)).toContainText('Wed Dec 2 · Not applied');
		await expect(rows.nth(1)).not.toContainText('Tries again');
		await expect(rows.nth(1).getByRole('img')).toHaveCount(1);
	});

	test('the 12-02 open failure says "Tries again tomorrow" in the feed and on its page on 12-02, and "Not applied" in both on 12-03 (rules out a caption that ignores the athlete\'s date, or a page that disagrees with the feed)', async ({ page }) => {
		for (const [date, status, not] of [
			['2026-12-02', 'Tries again tomorrow', 'Not applied'],
			['2026-12-03', 'Not applied', 'Tries again']
		] as const) {
			await openOn(page, date, '/coach');
			const row = group(page, 1).getByRole('link').filter({ hasText: /Couldn't rewrite Thu/ });
			await expect(row, date).toContainText(`Wed Dec 2 · ${status}`);
			await expect(row, date).not.toContainText(not);
			await row.click();
			await expect(page.getByRole('heading', { level: 1, name: /Couldn't rewrite Thu/ })).toBeVisible();
			// why: the status sits in the screen header's meta line, above main
			const header = page.locator('header').filter({ has: page.getByRole('heading', { level: 1 }) });
			await expect(header, date).toContainText(status);
			await expect(page.locator('body'), date).not.toContainText(not);
		}
	});

	test('the feed caption of the rewrite has a space on both sides of the middle dot: "Tue Dec 8 · +43 min" (rules out "Tue Dec 8· +43 min")', async ({ page }) => {
		await openOn(page, '2026-12-10', '/coach');
		await expect(group(page, 2).getByRole('link')).toContainText('Tue Dec 8 · +43 min');
	});

	// why: the wording is proven against the tick's sources in coach-feed.spec.ts; this proves it is one tap down in a real browser, with its marks drawn
	test("What the coach reads opens one tap down to 'Acts on', with the off, away and open marks, and 'Reads when it writes', naming loads, reps, effort and scores (rules out a disclosure that is not reachable, or one that still says the coach does not read the log)", async ({ page }) => {
		await openOn(page, '2026-12-10', '/coach');
		const summary = await openDisclosure(page, 'What the coach reads');
		const body = summary.locator('xpath=..');
		await expect(body.getByRole('heading', { name: 'Acts on' })).toBeVisible();
		await expect(body.getByRole('heading', { name: 'Reads when it writes' })).toBeVisible();
		for (const kind of ['off', 'away', 'open']) await expect(body.locator(`[data-mark="${kind}"]`)).toBeVisible();
		const logged = body.getByRole('listitem').filter({ hasText: 'loads' });
		await expect(logged).toHaveCount(1);
		for (const word of ['logged', 'reps', 'effort', 'scores']) await expect(logged).toContainText(word);
	});
});

test.describe('a coach update', () => {
	test('opened from the feed: its title, a back control to Coach, the Plan tab, and From your record naming the away days (rules out an update page that loses where it came from)', async ({ page }) => {
		await openOn(page, '2026-12-10', '/coach');
		await feedRow(page, /Rewrote Tue–Sat/).click();
		await expect(page).toHaveURL(/\/coach\/[^/]+$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Rewrote Tue–Sat' })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Back to Coach' })).toBeVisible();
		await expect(tab(page, 'Plan')).toHaveAttribute('aria-current', 'page');

		const record = page.getByRole('region', { name: 'From your record' });
		await expect(record.getByRole('img', { name: /^Away/ })).toHaveCount(1);
		await expect(record).toContainText('Tue, Wed, Thu');
	});

	test('Changes lists Tue to Fri with what each replaced and Saturday as edited, not Monday; each day\'s why is one tap down (rules out listing unchanged days, or the coach\'s prose on the first layer)', async ({ page }) => {
		await openOn(page, '2026-12-10', '/coach');
		await feedRow(page, /Rewrote Tue–Sat/).click();
		const changes = page.getByRole('region', { name: 'Changes' });
		await expect(changes).toBeVisible();
		// why: exactly these five, in order, so Monday (changed by the coach too, but before from) is not listed
		const expected: [string, string, string][] = [
			['Tue', 'Easy run + Trunk', 'Was Press + Handstand push-up max'],
			['Wed', '5 x 800 m', 'Was 8 x 200'],
			['Thu', 'Press + Upper volume', 'Was Easy run + Ring dip and L-sit max'],
			['Fri', 'Deadlift + Triplet', 'Was Deadlift + Metcon'],
			['Sat', 'Long run', 'Edited']
		];
		const summaries = changes.locator('details > summary:first-of-type');
		await expect(summaries).toHaveCount(expected.length);
		for (const [i, [day, title, caption]] of expected.entries()) {
			await expect(summaries.nth(i)).toContainText(day);
			await expect(summaries.nth(i)).toContainText(title);
			await expect(summaries.nth(i)).toContainText(caption);
		}

		const why = changes.getByText(/^Easy day after squats and Fran/);
		await expect(why).toBeHidden();
		await disclosure(changes, 'Easy run + Trunk').click();
		await expect(why).toBeVisible();
	});

	test('the week\'s numbers show minutes 285 → 328, and Open week 2 goes to the Plan week (rules out numbers without the old value, or a dead end)', async ({ page }) => {
		await openOn(page, '2026-12-10', '/coach');
		await feedRow(page, /Rewrote Tue–Sat/).click();
		const numbers = page.getByRole('region', { name: /^Week, before and after/ });
		const minutes = numbers.locator('dd').filter({ hasText: '328' });
		await expect(minutes).toHaveCount(1);
		await expect(minutes).toContainText(/285\s*→\s*328\s*min/);

		await page.getByRole('link', { name: 'Open week 2' }).click();
		await expect(page).toHaveURL(/\/week\?w=2$/);
	});
});

test.describe('Today\'s coach row', () => {
	test('on Thu 12-10 Today shows exactly one "Coach rewrote Tue–Sat" row with its away mark, which opens the update (rules out the whole feed on Today, or a row for a failure the coach answered)', async ({ page }) => {
		await openOn(page, '2026-12-10', '/');
		await expect(todayRow(page)).toHaveCount(1);
		await expect(todayRow(page)).toContainText('Coach rewrote Tue–Sat');
		await expect(todayRow(page).getByRole('img', { name: /^Away/ })).toHaveCount(1);
		await todayRow(page).click();
		await expect(page.getByRole('heading', { level: 1, name: 'Rewrote Tue–Sat' })).toBeVisible();
	});

	test('once the update is opened the row is gone from Today on this device (rules out a row that never clears)', async ({ page }) => {
		await openOn(page, '2026-12-10', '/');
		await todayRow(page).click();
		await expect(page.getByRole('heading', { level: 1, name: 'Rewrote Tue–Sat' })).toBeVisible();
		await page.goto('/');
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(todayRow(page)).toHaveCount(0);
	});

	test('opening Coach alone also clears it, and it stays cleared after a reload (rules out clearing only from the update, or in memory only)', async ({ page }) => {
		await openOn(page, '2026-12-10', '/coach');
		await expect(group(page, 2)).toBeVisible();
		await page.goto('/');
		await page.reload();
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(todayRow(page)).toHaveCount(0);
	});

	test('on Fri 12-11, a hard day, the row comes after every block, the Why disclosure and the Hard effort key, in reading order and on screen (rules out the row left in the slot under the header, above the blocks)', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await openOn(page, '2026-12-11', '/');
		await expect(todayRow(page)).toHaveCount(1);
		const why = disclosure(page, 'Why this session');
		const key = shown(page.getByText('Hard effort', { exact: true }));
		await expect(key).toHaveCount(1);
		const blocks = shown(page.locator('main details > summary:first-of-type')).filter({ hasNotText: 'Why this session' });
		expect(await blocks.count()).toBeGreaterThan(0);
		const row = (await todayRow(page).boundingBox())!;
		for (const before of [blocks.last(), why, key]) {
			const box = (await before.boundingBox())!;
			expect(row.y, 'the coach row sits below it').toBeGreaterThanOrEqual(box.y + box.height - 1);
			// why: DOCUMENT_POSITION_FOLLOWING (4): the row follows it for a screen reader too, not only visually
			expect(await before.evaluate((el, r) => el.compareDocumentPosition(r!) & 4, await todayRow(page).elementHandle())).toBe(4);
		}
	});

	// why: every heading, disclosure, button and link on the page except the row, with its top edge, read until two reads 300 ms apart agree: the day's actions and the 7-day strip also load after hydration, and this compares settled layouts, not the moment each arrives
	async function settledLayout(page: Page): Promise<string[]> {
		const read = () =>
			shown(page.locator('h1, details > summary:first-of-type, button, a'))
				.filter({ hasNotText: /^Coach / })
				.evaluateAll((els) => els.map((el) => `${el.textContent?.trim().slice(0, 30)}@${Math.round(el.getBoundingClientRect().y)}`));
		let last: string[] = [];
		await expect
			.poll(
				async () => {
					const now = await read();
					const same = JSON.stringify(now) === JSON.stringify(last);
					last = now;
					return same;
				},
				{ intervals: [300] }
			)
			.toBe(true);
		return last;
	}

	for (const [date, kind] of [
		['2026-12-10', 'a session day'],
		['2026-12-11', 'a hard day'],
		['2026-12-13', 'a rest day']
	] as const) {
		test(`on ${kind} (${date}) at 390 × 844, the header, every block and the day's actions sit exactly where they sit once the row is gone (rules out a row that pushes the session down when it arrives)`, async ({ page }) => {
			await page.setViewportSize({ width: 390, height: 844 });
			await openOn(page, date, '/');
			await expect(todayRow(page)).toHaveCount(1);
			const withRow = await settledLayout(page);
			expect(withRow.length).toBeGreaterThan(3);

			// why: opening Coach marks the update seen on this device, so the same day renders again without the row
			await page.goto('/coach');
			await expect(group(page, 2)).toBeVisible();
			await page.goto('/');
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
			const without = await settledLayout(page);
			await expect(todayRow(page)).toHaveCount(0);
			expect(without).toEqual(withRow);
		});
	}

	test('the row shows for 7 days: still on Tue 12-15, gone on Wed 12-16 (rules out news that never expires on a new device)', async ({ page }) => {
		await openOn(page, '2026-12-15', '/');
		await expect(todayRow(page)).toContainText('Coach rewrote Tue–Sat');
		await openOn(page, '2026-12-16', '/');
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(todayRow(page)).toHaveCount(0);
	});
});

interface Frame {
	coach: number[];
	rules: number[];
	sync: number[];
	search: boolean;
}

// why: records Coach, Rules and Sync in the phone header on every painted frame from the first, so a shift between frames is seen, not only the settled layout (as e2e/phone-header-search-slot.e2e.ts does for Rules and Sync)
function recordHeaderFrames(): void {
	const frames: Frame[] = [];
	(window as unknown as { headerFrames: Frame[] }).headerFrames = frames;
	const visible = (el: Element) => (el as HTMLElement).offsetParent !== null;
	const at = (el: Element) => {
		const r = el.getBoundingClientRect();
		return [Math.round(r.x * 2) / 2, Math.round(r.y * 2) / 2, Math.round(r.width * 2) / 2];
	};
	const tick = () => {
		const links = [...document.querySelectorAll('a')].filter(visible);
		const coach = links.find((a) => a.textContent?.trim() === 'Coach');
		const rules = links.find((a) => a.textContent?.trim() === 'Rules');
		const sync = links.find((a) => a.getAttribute('href')?.endsWith('/sync'));
		const search = [...document.querySelectorAll('input')].some((i) => visible(i) && (i.type === 'search' || i.getAttribute('role') === 'searchbox'));
		if (coach && rules && sync) frames.push({ coach: at(coach), rules: at(rules), sync: at(sync), search });
		requestAnimationFrame(tick);
	};
	requestAnimationFrame(tick);
}

// why: on the phone the quiet links live in the /week header only (pushed screens carry a back control there instead)
test('at 390 × 844 on /week, Coach, Rules and Sync hold their place on every frame from the first, through hydration and the search field arriving (rules out a Coach link that appears late and pushes Rules and Sync)', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.addInitScript(recordHeaderFrames);
	await openOn(page, '2026-12-10', '/week');
	await expect(page.getByRole('searchbox').filter({ visible: true })).toBeVisible();
	await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

	// why: WebKit paints a few frames before the stylesheet applies, with the links unstyled at the foot of the page; the header's frames are the ones at the top
	const frames = (await page.evaluate(() => (window as unknown as { headerFrames: Frame[] }).headerFrames)).filter((f) => f.rules[1]! < 100);
	expect(frames.length).toBeGreaterThan(0);
	const settled = frames.at(-1)!;
	expect(settled.coach[0]!, 'Coach sits before Rules').toBeLessThan(settled.rules[0]!);
	// why: the same 1 px allowance as e2e/phone-header-search-slot.e2e.ts, for the web font replacing the fallback; a late Coach link moves Rules by its whole width
	for (const frame of frames) {
		for (const key of ['coach', 'rules', 'sync'] as const) {
			for (const [i, v] of frame[key].entries()) expect(Math.abs(v - settled[key][i]!), `${key} on a frame ${frame.search ? 'with' : 'without'} search`).toBeLessThanOrEqual(1);
		}
	}
});
