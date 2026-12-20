import { readFileSync } from 'node:fs';
import { disclosure, expect, expectDisclosure, hydrated, openDisclosure, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import { servedSession } from './served-plan.ts';
import type { Prescription } from '../src/lib/domain/plan.ts';

// why: was Dec 7 (week 2, replaced by the head coach); Dec 4 is in week 1, behind the athlete, and signed by Wendler and Glassman like Dec 7
const whySession = 'Learn the metcon load on a light single';
const whyDate = '2026-12-04';

test('before the plan starts, Today shows the first session, Tue Dec 1, with its date', async ({ page }, testInfo) => {
	await openOn(page, '2026-11-17');
	const heading = page.getByRole('heading', { level: 1, name: 'Press + Pull-ups' });
	await expect(heading).toBeVisible();
	await expect(heading).toHaveCSS('color', 'rgb(238, 244, 243)');
	await expect(page.getByText('Tuesday, Dec 1')).toBeVisible();
	await expect(page.getByText('50 min')).toBeVisible();
	await expect(page.getByRole('img', { name: 'Hard effort' })).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Start' })).toHaveAttribute('href', '/log/2026-12-01');
	await expect(page.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');
	await captureEvidence(page, testInfo, 'today');
});

test('a hard block on Today carries the effort dot in amber, never the accent teal', async ({ page }) => {
	await openOn(page, '2026-12-02');
	const hard = page.getByRole('img', { name: 'Hard effort' });
	await expect(hard).not.toHaveCount(0);
	for (const dot of await hard.all()) await expect(dot).toHaveCSS('background-color', 'rgb(245, 181, 74)');
});

test('week 1 Tuesday: press 90/100/115 x 5, then 3 x 5 at 90', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-01');
	await expect(page.getByRole('heading', { level: 1, name: 'Press + Pull-ups' })).toBeVisible();
	await openDisclosure(page, /^Shoulder press/);
	for (const line of ['90 lb × 5', '100 lb × 5', '115 lb × 5', '3 × 5 at 90 lb']) await expect(page.getByText(line, { exact: true })).toBeVisible();
	await captureEvidence(page, testInfo, 'today-week-1');
});

for (const [date, title, line] of [
	[
		'2026-12-02',
		'4 x 4 min',
		'Fever in the last 24 h, chest symptoms or worse than Tuesday: rest. Any other symptom, or Tuesday skipped or cut short because of how you felt: easy run only. In doubt: easy.'
	],
	['2026-12-04', 'Deadlift + Metcon', 'Still unwell: rest, the whole session.']
] as const) {
	// why: re-prescribed for session phases: the go/no-go line moved from under the title into "Why this session" (details on tap)
	test(`${date}: the go/no-go line is hidden under the title and shows inside "Why this session" once opened (rules out a line left in the header, or inside a block)`, async ({ page }, testInfo) => {
		await openOn(page, date);
		await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
		const check = page.getByText(line, { exact: true });
		await expect(check).toBeHidden();
		await expect(page.locator('header').getByText(line, { exact: true })).toHaveCount(0);
		await disclosure(page, 'Why this session').click();
		await expectDisclosure(disclosure(page, 'Hide why'), { name: 'Hide why', expanded: true });
		await expect(check).toBeVisible();
		await expect(page.locator('details.why').getByText(line, { exact: true })).toBeVisible();
		await captureEvidence(page, testInfo, `go-no-go-${date}`);
	});
}

test('Dec 1, 3 and 5 show only the day and minutes with the title (rules out an empty or default go/no-go line)', async ({ page }) => {
	for (const date of ['2026-12-01', '2026-12-03', '2026-12-05']) {
		await openOn(page, date);
		const header = page.locator('header').filter({ has: page.getByRole('heading', { level: 1 }) });
		await expect(header.locator('p')).toHaveText([/day/, /^\d+ min$/]);
	}
});

test('coach detail opens behind More, inside its block, without closing the block', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-01');
	const detail = page.getByText(/Every rep clean, bar speed steady/);
	await expect(detail).toBeHidden();
	const press = await openDisclosure(page, /^Shoulder press/);
	await expect(page.getByText('3 × 5 at 90 lb', { exact: true })).toBeVisible();
	await expect(detail).toBeHidden();
	const block = press.locator('xpath=..');
	await openDisclosure(block, /^More$/);
	await expect(detail).toBeVisible();
	await expectDisclosure(press, { name: /^Shoulder press/, expanded: true });
	await captureEvidence(page, testInfo, 'today-more');
	await disclosure(block, /^More$/).click();
	await expect(detail).toBeHidden();
	await expect(page.getByText('3 × 5 at 90 lb', { exact: true })).toBeVisible();
});

test('a block without coach detail has no More', async ({ page }) => {
	await openOn(page, '2026-12-01');
	const coolDown = await openDisclosure(page, /^Cool-down/);
	await expect(page.getByText('Easy walk · stretch')).toBeVisible();
	await expect(disclosure(coolDown.locator('xpath=..'), /^More$/)).toHaveCount(0);
});

// why: was Dec 11's 0.2 mi bike (week 2); the head coach replaces weeks, so the first served bike under a mile is used, shown to 2 decimals
test('fractional miles read as miles', async ({ page }) => {
	const under = (p: Prescription) => ('movements' in p ? p.movements : []).find((m) => m.movement === 'bike' && 'meters' in m && m.meters < 1609);
	const session = servedSession('a bike distance under a mile', (s) => s.blocks.some((b) => b.prescriptions.some(under)));
	const block = session.blocks.find((b) => b.prescriptions.some(under));
	const work = block?.prescriptions.map(under).find((m) => m !== undefined);
	const meters = work && 'meters' in work ? work.meters : 0;
	await openOn(page, session.date);
	await openDisclosure(page, new RegExp(`^${(block?.name ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
	await expect(page.getByText(`${Math.round((meters / 1609.344) * 100) / 100} mi bike`, { exact: true })).toBeVisible();
});

test('week 5: New Year keeps its lift-only session, with no hard block', async ({ page }) => {
	await openOn(page, '2027-01-01');
	await expect(page.getByRole('heading', { level: 1, name: 'Deadlift' })).toBeVisible();
	await expect(page.getByText('30 min', { exact: true })).toBeVisible();
	await expect(page.getByRole('img', { name: 'Hard effort' })).toHaveCount(0);
});

test('a block expands to its prescription on tap, one at a time, and collapses on a second tap', async ({ page }, testInfo) => {
	await openOn(page, '2027-01-25');
	const squat = disclosure(page, /^Back squat/);
	const grace = disclosure(page, /^Grace/);
	const topSet = page.getByText('210 lb × 3+');
	const cleanAndJerks = page.getByText('30 clean and jerks, 135 lb');

	await expect(topSet).toBeHidden();
	await expectDisclosure(squat, { name: /^Back squat/, expanded: false });
	await squat.click();
	await expectDisclosure(squat, { name: /^Back squat/, expanded: true });
	await expect(topSet).toBeVisible();
	await expect(topSet).toHaveCSS('font-weight', '600');
	await captureEvidence(page, testInfo, 'today-expanded');

	await grace.click();
	await expectDisclosure(grace, { name: /^Grace/, expanded: true });
	await expectDisclosure(squat, { name: /^Back squat/, expanded: false });
	await expect(cleanAndJerks).toBeVisible();
	await expect(topSet).toBeHidden();

	await grace.click();
	await expectDisclosure(grace, { name: /^Grace/, expanded: false });
	await expect(cleanAndJerks).toBeHidden();
});

test('"Why this session" discloses the reason and the signature, and hides both again', async ({ page }, testInfo) => {
	await openOn(page, whyDate);
	const why = page.getByText(whySession);
	const signed = page.getByText('Signed, Wendler, Glassman', { exact: true });
	await expect(why).toBeHidden();
	await expect(signed).toBeHidden();
	await expectDisclosure(disclosure(page, 'Why this session'), { name: 'Why this session', expanded: false });
	await disclosure(page, 'Why this session').click();
	await expectDisclosure(disclosure(page, 'Hide why'), { name: 'Hide why', expanded: true });
	await expect(why).toBeVisible();
	await expect(signed).toBeVisible();
	await captureEvidence(page, testInfo, 'today-signed');
	await disclosure(page, 'Hide why').click();
	await expectDisclosure(disclosure(page, 'Why this session'), { name: 'Why this session', expanded: false });
	await expect(why).toBeHidden();
	await expect(signed).toBeHidden();
});

test.describe('before the app script runs', () => {
	test.use({ javaScriptEnabled: false });

	test('with JavaScript off, a block and "Why this session" still open on tap', async ({ page }) => {
		await page.goto(`/day/${whyDate}`);
		await expect(page.getByRole('heading', { level: 1, name: 'Deadlift + Metcon' })).toBeVisible();
		await openDisclosure(page, /^Deadlift/);
		await expect(page.getByText('3 × 5 at 180 lb')).toBeVisible();
		await disclosure(page, 'Why this session').click();
		await expectDisclosure(disclosure(page, 'Hide why'), { name: 'Hide why', expanded: true });
		await expect(page.getByText(whySession)).toBeVisible();
	});
});

test('a disclosure opened while the app script is held back stays open once the app starts', async ({ page }) => {
	let release = () => {};
	const held = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/_app/immutable/entry/app.*.js', async (route) => {
		await held;
		await route.continue();
	});
	await page.goto(`/day/${whyDate}`, { waitUntil: 'commit' });
	await disclosure(page, 'Why this session').click();
	const why = page.getByText(whySession);
	await expect(why).toBeVisible();
	await expectDisclosure(disclosure(page, 'Hide why'), { name: 'Hide why', expanded: true });
	await expect(page.locator('html[data-hydrated]')).toHaveCount(0);
	release();
	await hydrated(page);
	await expect(why).toBeVisible();
	await expectDisclosure(disclosure(page, 'Hide why'), { name: 'Hide why', expanded: true });
	await disclosure(page, 'Hide why').click();
	await expectDisclosure(disclosure(page, 'Why this session'), { name: 'Why this session', expanded: false });
	await expect(why).toBeHidden();
});

test("today's date picks the session, and a day without one is rest", async ({ page }) => {
	// why: re-pointed from Thu Dec 10 (week 2) to Thu Dec 3 (week 1) when the head coach replaced week 2; week 1 is behind the athlete
	await openOn(page, '2026-12-03');
	await expect(page.getByRole('heading', { level: 1, name: 'Easy run + Skill practice' })).toBeVisible();
	await expect(page.getByText('Thursday · Week 1 · Leader', { exact: true })).toBeVisible();

	for (const restDay of ['2026-12-13', '2027-02-16', '2027-02-24']) {
		await openOn(page, restDay);
		await expect(page.getByRole('heading', { level: 1, name: 'Rest' })).toBeVisible();
	}
});

const rules = (JSON.parse(readFileSync('e2e/fixtures/plan/rules.json', 'utf8')) as { sections: { title: string; lines: string[] }[] }).sections;
const oldReturnParagraph = 'Days off 1-2: the next planned hard day; 3-6: back day 2; 7-13: day 4; 14 or more: day 8.';
const everyReturn = ['Start here', 'Runs: every reason', 'Hard days', 'Lifting', 'Metcons and skills', 'Tests'];
const returnTitles = (extra: string[]) => rules.map((s) => s.title).filter((title) => everyReturn.includes(title) || extra.includes(title));

// why: re-prescribed for session phases: the always-on pain line is gone from every day; the Rules page carries the pain rules
test('no session shows the always-on pain line or a "Read this first" link, and the Rules page has the pain rules (rules out the line kept on some days, the old link left in, or pain rules lost entirely)', async ({ page }) => {
	test.slow();
	const dates = Array.from({ length: 13 }, (_, i) => i + 1).flatMap((week) =>
		(JSON.parse(readFileSync(`e2e/fixtures/plan/week-${String(week).padStart(2, '0')}.json`, 'utf8')) as { date: string }[]).map((s) => s.date)
	);
	expect(dates.length).toBeGreaterThan(70);
	const painRules = rules.flatMap((s) => s.lines).filter((line) => /\bpain\b/i.test(line));
	expect(painRules.length).toBeGreaterThan(0);
	await openOn(page, '2026-12-08', '/rules');
	await expect(page.locator('main').getByText(painRules[0]!, { exact: true })).toHaveCount(1);
	for (const date of dates) {
		await page.goto(`/day/${date}`);
		await expect(page.locator('h1').filter({ visible: true }), date).toBeVisible();
		await expect(page.getByText('Pain: stop that exercise and log it.'), date).toHaveCount(0);
		await expect(page.getByText(/Read this first/), date).toHaveCount(0);
		await expect(page.getByRole('link', { name: 'Rules', exact: true }), date).toHaveCount(0);
	}
});

test('the Rules page alone lists every section of plan/rules.json, with no All rules link, and opens to its lines (rules out a hand-kept list, a filter left on, or lines cut short)', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-08', '/rules');
	await expect(page.locator('main details > summary')).toHaveText(rules.map((s) => s.title));
	await expect(page.getByRole('link', { name: 'All rules' })).toHaveCount(0);
	for (const [i, section] of rules.entries()) {
		const group = page.locator('main details').nth(i);
		if (!(await group.evaluate((el) => (el as HTMLDetailsElement).open))) await group.locator('summary').click();
		await expect(group.locator('p')).toHaveText(section.lines);
		await expect(group.locator('p').first()).toBeVisible();
	}
	await captureEvidence(page, testInfo, 'rules');
});

test('/rules?for=sick opens with "When can I train hard again?" and its conditions in the coach\'s words, above the rule sections, all closed (rules out the prose first, a reworded condition, or a section left open over the answer)', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-08', '/rules?for=sick');
	await expect(page.getByRole('heading', { level: 1, name: 'Rules', exact: true })).toBeVisible();
	const answer = page.getByRole('region', { name: 'When can I train hard again?' });
	await expect(answer).toBeInViewport();
	await expect(answer.locator(':scope > ol > li')).toHaveCount(2);
	await expect(answer.locator(':scope > ol > li').first()).toHaveText('Sick: 24 h with no fever and no symptoms first.');
	await expect(answer.locator('ol ol > li')).toHaveText(['1-2 days off: the next planned one.', '3-6: day 2.', '7-13: day 4.', '14 or more: day 8.']);
	const coachText = rules.flatMap((s) => s.lines).join('\n');
	for (const text of await answer.locator('li').allInnerTexts()) for (const line of text.split('\n')) expect(coachText).toContain(line.trim());
	const firstSection = page.locator('main details').first();
	expect((await answer.boundingBox())!.y).toBeLessThan((await firstSection.boundingBox())!.y);
	await expect(page.locator('main details[open]')).toHaveCount(0);
	await captureEvidence(page, testInfo, 'rules-for-sick');
});

for (const [label, reason, runs] of [
	['Sick', 'sick', ['Runs: sick']],
	['Hurt', 'hurt', ['Runs: hurt']],
	['Traveling', 'travel', ['Runs: travel or other']],
	['Couldn’t make it', 'unavailable', ['Runs: travel or other']]
] as const) {
	test(`a day off, ${label}, shows a Rules link to its own rules, and no return paragraph; a planned day does not (rules out sick days only, every day, or one link for every reason)`, async ({ page }, testInfo) => {
		await openOn(page, '2026-12-08');
		const link = page.getByRole('link', { name: 'Rules', exact: true });
		const skip = page.getByRole('button', { name: 'Time off', exact: true });
		await expect(skip).toBeVisible();
		await expect(link).toHaveCount(0);
		await skip.click();
		await page.getByRole('button', { name: label, exact: true }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click();
		await expect(link).toHaveAttribute('href', `/rules?for=${reason}`);
		await expect(page.getByText(oldReturnParagraph)).toHaveCount(0);
		await captureEvidence(page, testInfo, `day-off-${reason}`);

		await link.click();
		await expect(page).toHaveURL(`/rules?for=${reason}`);
		await expect(page.locator('main details > summary')).toHaveText(returnTitles([...runs]));
		await page.getByRole('link', { name: 'All rules' }).click();
		await expect(page).toHaveURL('/rules');
		await expect(page.locator('main details > summary')).toHaveText(rules.map((s) => s.title));
	});
}

test('did something else: Rules adds Ski days and the travel-or-other runs (rules out the ski section dropped for other activity)', async ({ page }) => {
	await openOn(page, '2026-12-08');
	await page.getByRole('button', { name: 'Time off', exact: true }).click();
	await page.getByRole('button', { name: 'Did something else', exact: true }).click();
	await page.getByRole('textbox', { name: 'Activity' }).fill('Ski');
	await page.getByRole('spinbutton', { name: 'Minutes' }).fill('120');
	await page.getByRole('group', { name: 'Effort' }).getByRole('button', { name: '6', exact: true }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
	const link = page.getByRole('link', { name: 'Rules', exact: true });
	await expect(link).toHaveAttribute('href', '/rules?for=other_activity');
	await link.click();
	await expect(page.locator('main details > summary')).toHaveText(returnTitles(['Runs: travel or other', 'Ski days']));
});

test('a one-day sick day already behind you shows no Rules link; one left open (Not sure yet) still does (rules out the link on every past day off, or only on today)', async ({ page }) => {
	await openOn(page, '2026-12-08');
	await page.getByRole('button', { name: 'Time off', exact: true }).click();
	await page.getByRole('button', { name: 'Sick', exact: true }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click();
	await expect(page.getByRole('link', { name: 'Rules', exact: true })).toBeVisible();

	await openOn(page, '2026-12-10', '/day/2026-12-08');
	await expect(page.getByRole('button', { name: 'Change' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Rules', exact: true })).toHaveCount(0);

	await page.getByRole('button', { name: 'Change' }).click();
	await page.getByRole('button', { name: 'Not sure yet' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click();
	await expect(page.getByRole('link', { name: 'Rules', exact: true })).toHaveAttribute('href', '/rules?for=sick');
});

test('phones default to Today, not the desktop Plan', async ({ page }) => {
	// why: re-pointed from Dec 9 (week 2) to Dec 2 (week 1) when the head coach replaced week 2; week 1 is behind the athlete
	await openOn(page, '2026-12-02');
	await expect(page.getByRole('heading', { level: 1, name: '4 x 4 min' })).toBeVisible();
	await expect(page.getByRole('grid', { name: 'Weeks and days' })).toHaveCount(0);
	await expect(page.locator('[data-view="desk"]')).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');
});
