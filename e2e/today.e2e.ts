import { readFileSync } from 'node:fs';
import { disclosure, expect, expectDisclosure, hydrated, openDisclosure, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';

const whyWeekTwo = 'First squat of the block';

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

test('week 1 Tuesday: press 90/100/115 x 5, then 3 x 5 at 90', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-01');
	await expect(page.getByRole('heading', { level: 1, name: 'Press + Pull-ups' })).toBeVisible();
	await openDisclosure(page, /^Shoulder press/);
	for (const line of ['90 × 5', '100 × 5', '115 × 5', '3 × 5 at 90']) await expect(page.getByText(line, { exact: true })).toBeVisible();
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
	test(`${date}: the go/no-go line is in view under the title with every block closed (rules out a line inside a block or under the blocks)`, async ({ page }, testInfo) => {
		await openOn(page, date);
		const heading = page.getByRole('heading', { level: 1, name: title });
		const check = page.getByText(line, { exact: true });
		await expect(check).toBeInViewport({ ratio: 1 });
		await expect(page.locator('details[open]')).toHaveCount(0);
		const top = async (of: typeof check) => (await of.boundingBox())!.y;
		expect(await top(check)).toBeGreaterThan(await top(heading));
		expect(await top(check)).toBeLessThan(await top(page.locator('main summary').filter({ visible: true }).first()));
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
	await expect(page.getByText('3 × 5 at 90', { exact: true })).toBeVisible();
	await expect(detail).toBeHidden();
	const block = press.locator('xpath=..');
	await openDisclosure(block, /^More$/);
	await expect(detail).toBeVisible();
	await expectDisclosure(press, { name: /^Shoulder press/, expanded: true });
	await captureEvidence(page, testInfo, 'today-more');
	await disclosure(block, /^More$/).click();
	await expect(detail).toBeHidden();
	await expect(page.getByText('3 × 5 at 90', { exact: true })).toBeVisible();
});

test('a block without coach detail has no More', async ({ page }) => {
	await openOn(page, '2026-12-01');
	const coolDown = await openDisclosure(page, /^Cool-down/);
	await expect(page.getByText('Easy walk · stretch')).toBeVisible();
	await expect(disclosure(coolDown.locator('xpath=..'), /^More$/)).toHaveCount(0);
});

test('fractional miles read as miles', async ({ page }) => {
	await openOn(page, '2026-12-11');
	await openDisclosure(page, /^Metcon/);
	await expect(page.getByText('0.2 mi bike', { exact: true })).toBeVisible();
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
	const topSet = page.getByText('210 × 3+');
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
	await openOn(page, '2026-12-07');
	const why = page.getByText(whyWeekTwo);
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
		await page.goto('/day/2026-12-07');
		await expect(page.getByRole('heading', { level: 1, name: 'Squat + Fran' })).toBeVisible();
		await openDisclosure(page, /^Back squat/);
		await expect(page.getByText('3 × 5 at 140')).toBeVisible();
		await disclosure(page, 'Why this session').click();
		await expectDisclosure(disclosure(page, 'Hide why'), { name: 'Hide why', expanded: true });
		await expect(page.getByText(whyWeekTwo)).toBeVisible();
	});
});

test('a disclosure opened while the app script is held back stays open once the app starts', async ({ page }) => {
	let release = () => {};
	const held = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/_app/immutable/entry/app.*.js', async (route) => {
		await held;
		await route.continue();
	});
	await page.goto('/day/2026-12-07', { waitUntil: 'commit' });
	await disclosure(page, 'Why this session').click();
	const why = page.getByText(whyWeekTwo);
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
	await openOn(page, '2026-12-10');
	await expect(page.getByRole('heading', { level: 1, name: 'Easy run + Ring dip and L-sit max' })).toBeVisible();
	await expect(page.getByText('Thursday', { exact: true })).toBeVisible();

	for (const restDay of ['2026-12-13', '2027-02-16', '2027-02-24']) {
		await openOn(page, restDay);
		await expect(page.getByRole('heading', { level: 1, name: 'Rest' })).toBeVisible();
	}
});

const rules = (JSON.parse(readFileSync('plan/rules.json', 'utf8')) as { sections: { title: string; lines: string[] }[] }).sections;
const returnLine = rules[0]!.lines[0]!.split(' Any pain:')[0]!;

test('every session has the pain line and the link to the rules, with every block closed (rules out lift days only, or lines inside a block)', async ({ page }) => {
	test.slow();
	const dates = Array.from({ length: 13 }, (_, i) => i + 1).flatMap((week) =>
		(JSON.parse(readFileSync(`plan/week-${String(week).padStart(2, '0')}.json`, 'utf8')) as { date: string }[]).map((s) => s.date)
	);
	expect(dates.length).toBeGreaterThan(70);
	await openOn(page, '2026-12-08');
	for (const date of dates) {
		await page.goto(`/day/${date}`);
		await expect(page.getByText('Pain: stop that exercise and log it.'), date).toBeVisible();
		await expect(page.getByRole('link', { name: 'Missed days, sick, hurt or skied? Read this first.' }), date).toHaveAttribute('href', '/rules');
	}
});

test('the Rules page, reached from a session, lists every section of plan/rules.json and opens to its lines (rules out a hand-kept list, or lines cut short)', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-08');
	await page.getByRole('link', { name: 'Missed days, sick, hurt or skied? Read this first.' }).click();
	await expect(page).toHaveURL('/rules');
	await expect(page.locator('main details > summary')).toHaveText(rules.map((s) => s.title));
	for (const [i, section] of rules.entries()) {
		const group = page.locator('main details').nth(i);
		if (!(await group.evaluate((el) => (el as HTMLDetailsElement).open))) await group.locator('summary').click();
		await expect(group.locator('p')).toHaveText(section.lines);
		await expect(group.locator('p').first()).toBeVisible();
	}
	await captureEvidence(page, testInfo, 'rules');
});

for (const reason of ['Sick', 'Hurt', 'Traveling', 'Couldn’t make it']) {
	test(`a day off, ${reason}, shows the return line; a planned day does not (rules out sick days only, or every day)`, async ({ page }, testInfo) => {
		await openOn(page, '2026-12-08');
		const line = page.getByText(returnLine);
		const skip = page.getByRole('button', { name: 'Skip', exact: true });
		await expect(skip).toBeVisible();
		await expect(line).toHaveCount(0);
		await skip.click();
		await page.getByRole('button', { name: reason, exact: true }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click();
		await expect(line).toBeVisible();
		await expect(line).toContainText('Days off 1-2: the next planned hard day; 3-6: back day 2; 7-13: day 4; 14 or more: day 8.');
		await captureEvidence(page, testInfo, `day-off-${reason.split(/\W/)[0]!.toLowerCase()}`);
	});
}

test('phones default to Today, not the desktop Plan', async ({ page }) => {
	await openOn(page, '2026-12-09');
	await expect(page.getByRole('heading', { level: 1, name: '8 x 200' })).toBeVisible();
	await expect(page.getByRole('grid', { name: 'Weeks and days' })).toHaveCount(0);
	await expect(page.locator('[data-view="desk"]')).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');
});
