import type { Page } from '@playwright/test';
import { disclosure, expect, expectDisclosure, openDisclosure, test } from './test.ts';
import { openOn } from './clock.ts';
import { captureEvidence } from './evidence.ts';
import type { PlanSession } from '../src/lib/domain/plan.ts';
import { isHard, servedPlan, servedSession } from './served-plan.ts';

const pane = (page: Page) => page.getByRole('complementary', { name: 'Selected' });
const grid = (page: Page) => page.getByRole('grid', { name: 'Weeks and days' });
const cell = (page: Page, name: RegExp) => grid(page).getByRole('button', { name });
// why: the head coach plans some days away from home (week 2 has Dec 8-10 away), and the key lists Away exactly when the grid draws it
const awayDrawn = async (page: Page) => ((await grid(page).locator('[data-mark="away"]').count()) > 0 ? ['Away'] : []);
const escaped =(text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// why: grid cells are named "Mon Dec 7, <title>, …"
const cellDate = (date: string) =>
	new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '');
// why: the coach writes a day's title, label and hard blocks, so a later day's cell is found by its date and served title
const cellNamed = (session: PlanSession) => new RegExp(`^${escaped(`${cellDate(session.date)}, ${session.title}${isHard(session) ? ', hard' : ''}`)}(,|$)`);
// why: a label the coach gives a day takes the place of the holiday's name in its cell, so only a holiday session without one proves the name
const holidays = ([['2026-12-25', 'Christmas'], ['2027-01-01', "New Year's"]] as const).flatMap(([date, name]) => servedPlan.filter((s) => s.date === date && s.label === undefined).map((session) => ({ session, name })));

async function seedLog(page: Page, records: ({ id: string } & Record<string, unknown>)[]): Promise<void> {
	await page.evaluate(
		(seeded) =>
			new Promise<void>((done, fail) => {
				const open = indexedDB.open('golden-hour-log', 1);
				open.onupgradeneeded = () => {
					open.result.createObjectStore('records', { keyPath: 'id' }).createIndex('pending', 'pending');
				};
				open.onerror = () => fail(open.error);
				open.onsuccess = () => {
					const tx = open.result.transaction('records', 'readwrite');
					for (const record of seeded) tx.objectStore('records').put({ id: record.id, pending: 1, record: { ...record, revision: 1 } });
					tx.oncomplete = () => {
						open.result.close();
						done();
					};
				};
			}),
		records
	);
}

// why: re-pointed from week 2 to week 1 when the head coach replaced week 2; week 1 is behind the athlete, so no coach rewrites it
test('the default view at desktop width is Plan, with today open in the pane', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-04');
	await seedLog(page, [
		{ id: '01938a5e-0000-7000-8000-000000000001', kind: 'session', sessionDate: '2026-12-01', rpe: 7, loggedAt: '2026-12-01T17:00:00.000-07:00', deviceId: 'e2e' },
		{ id: '01938a5e-0000-7000-8000-000000000002', kind: 'session', sessionDate: '2026-12-02', rpe: 8, loggedAt: '2026-12-02T17:00:00.000-07:00', deviceId: 'e2e' }
	]);
	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Week 1 of 13' })).toBeVisible();
	await expect(page.getByText('Evolution 5 · Nov 30 – Feb 28')).toBeVisible();
	await expect(grid(page).getByRole('row')).toHaveCount(14);
	await expect(grid(page).getByRole('columnheader')).toHaveText([
		'Phase', 'Week', /^Mon\s*Squat$/, /^Tue\s*Press$/, /^Wed\s*Hard run$/, /^Thu\s*Easy run$/, /^Fri\s*Deadlift$/, /^Sat\s*Long run$/
	]);
	await expect(grid(page).getByRole('rowheader').filter({ hasText: /\w/ })).toHaveText(['Leader', 'Max test', 'Anchor', 'Deload', 'Retest']);
	await expect(page.getByRole('link', { name: 'Plan' })).toHaveAttribute('aria-current', 'page');
	await expect(pane(page).getByRole('link', { name: 'Start', exact: true })).toHaveAttribute('href', '/log/2026-12-04');
	const today = cell(page, /^Fri Dec 4, Deadlift \+ Metcon, hard, today$/);
	await expect(today).toHaveAttribute('aria-pressed', 'true');
	await expect(today).toHaveCSS('box-shadow', /rgb\(47, 216, 198\)/);
	await expect(cell(page, /^Tue Dec 1, .*, done$/).locator('[data-mark="done"]')).toHaveCount(1);
	await expect(cell(page, /^Wed Dec 2, .*, done$/).locator('[data-mark="done"]')).toHaveCount(1);
	// why: DESIGN.md §4, the swatch that once marked a logged day is gone; a cell's fill never carries state
	for (const name of [/^Tue Dec 1, /, /^Sat Dec 5, /]) await expect(cell(page, name)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
	await expect(today).toHaveText('Metcon');
	await expect(cell(page, /^Mon Nov 30, Rest$/)).toHaveText('');
	await expect(cell(page, /^Mon Jan 11, Squat/)).toHaveText('Max-rep set');
	await expect(cell(page, /^Sat Feb 27, 400 test \+ Grace/)).toHaveText('400 + Grace');
	expect(holidays.length, 'holiday sessions with no label of their own').toBeGreaterThan(0);
	for (const { session, name } of holidays) await expect(cell(page, cellNamed(session))).toHaveText(name);
	await expect(pane(page).getByRole('heading', { level: 2, name: 'Deadlift + Metcon' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(pane(page)).toHaveCount(0);
	await captureEvidence(page, testInfo, 'plan');
});

test('a week 1 or 2 hard day looks the same as a later one, and nothing says scaled (rules out a hollow dot, legend entry or label)', async ({ page }) => {
	await openOn(page, '2026-12-01');
	const dot = async (name: RegExp) => {
		const mark = cell(page, name).locator('[data-mark="hard"]');
		await expect(mark).toHaveCount(1);
		return mark.evaluate((el) => {
			const { backgroundColor, borderColor, borderWidth, borderStyle, opacity, width, height } = getComputedStyle(el);
			return { backgroundColor, borderColor, borderWidth, borderStyle, opacity, width, height };
		});
	};
	const later = await dot(cellNamed(servedSession('a hard day after week 2', (s) => s.week > 2 && isHard(s))));
	expect(later.backgroundColor).toBe('rgb(245, 181, 74)');
	// why: week 2's hard day is read from the served plan, since the head coach rewrites week 2
	const weekTwoHard = servedSession('a hard day in week 2', (s) => s.week === 2 && isHard(s));
	const weekTwo = new RegExp(`^${cellDate(weekTwoHard.date)}, ${escaped(weekTwoHard.title)}, hard$`);
	for (const name of [/^Wed Dec 2, 4 x 4 min, hard$/, /^Fri Dec 4, Deadlift \+ Metcon, hard$/, weekTwo]) expect(await dot(name)).toEqual(later);
	await expect(cell(page, /^Thu Dec 3, /).locator('[data-mark="hard"]')).toHaveCount(0);
	await expect(page.locator('.key > span')).toHaveText(['Hard', ...(await awayDrawn(page))]);
	await expect(page.locator('.key [data-mark="hard"]')).toHaveCSS('background-color', 'rgb(245, 181, 74)');
	await expect(page.locator('.key')).not.toContainText(/scaled/i);
	await expect(cell(page, /scaled/i)).toHaveCount(0);
});

// why: re-prescribed for session phases: the go/no-go line is inside the pane's "Why this session", shown on tap
test('the pane shows the go/no-go line of the selected day under "Why this session", and only the day and minutes in its header (rules out a line left over from the last day, or left in the header)', async ({ page }) => {
	await openOn(page, '2026-12-01');
	await cell(page, /^Wed Dec 2, /).click();
	const check = pane(page).getByText(
		'Fever in the last 24 h, chest symptoms or worse than Tuesday: rest. Any other symptom, or Tuesday skipped or cut short because of how you felt: easy run only. In doubt: easy.',
		{ exact: true }
	);
	await expect(check).toBeHidden();
	await pane(page).locator('details.why > summary').click();
	await expect(check).toBeVisible();
	await expect(pane(page).locator('header').filter({ has: page.getByRole('heading', { level: 2 }) }).locator('p')).toHaveText(['Wednesday, Dec 2', /^\d+ min$/]);
	await cell(page, /^Thu Dec 3, /).click();
	const header = pane(page).locator('header').filter({ has: page.getByRole('heading', { level: 2 }) });
	await expect(header.locator('p')).toHaveText(['Thursday, Dec 3', /^\d+ min$/]);
});

// why: re-pointed from week 2 to week 1 when the head coach replaced week 2; week 1 is behind the athlete, so no coach rewrites it
test('clicking a day opens the pane with that session', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-03');
	await cell(page, /^Fri Dec 4, Deadlift \+ Metcon/).click();
	await expect(pane(page).getByText('Friday, Dec 4')).toBeVisible();
	await expect(pane(page).getByRole('heading', { level: 2, name: 'Deadlift + Metcon' })).toBeVisible();
	await openDisclosure(pane(page), /^Deadlift/);
	await expect(pane(page).getByText(/× 5/).filter({ visible: true }).first()).toBeVisible();
	await cell(page, /^Tue Dec 1, /).click();
	await expect(pane(page).getByText(/min · Not logged$/)).toBeVisible();
	await captureEvidence(page, testInfo, 'plan-pane');
	await pane(page).getByRole('button', { name: 'Today' }).click();
	await expect(pane(page).getByRole('heading', { level: 2, name: 'Easy run + Skill practice' })).toBeVisible();
	await expect(pane(page).getByRole('button', { name: 'Today' })).toHaveCount(0);
});

test('clicking a week number opens that week’s summary', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-09');
	await cell(page, /^Week 5, Leader, starts Dec 28$/).click();
	await expect(pane(page).getByRole('heading', { level: 2, name: 'Week 5 · Leader' })).toBeVisible();
	await expect(pane(page).getByText('Dec 28 – Jan 3')).toBeVisible();
	const facts = pane(page).locator('dl > div');
	await expect(facts.filter({ hasText: 'Main lifts' })).toContainText('% × 5');
	await expect(facts.filter({ hasText: 'Squat TM' })).toContainText('225');
	await expect(facts.filter({ hasText: 'Press TM' })).toBeVisible();
	await expect(facts.filter({ hasText: 'Deadlift TM' })).toBeVisible();
	await expect(facts.filter({ hasText: 'Long run' })).toContainText('min');
	await expect(facts.filter({ hasText: 'Done' })).toHaveCount(0);
	await cell(page, /^Week 1, Leader/).click();
	await expect(facts.filter({ hasText: 'Done' })).toContainText('0 of 5');
	await captureEvidence(page, testInfo, 'week-summary');
});

test('arrow keys move through the grid and Esc closes the pane', async ({ page }) => {
	await openOn(page, '2026-12-09');
	await cell(page, /today$/).focus();
	await page.keyboard.press('ArrowRight');
	await expect(cell(page, /^Thu Dec 10/)).toBeFocused();
	await expect(pane(page).getByText('Thursday, Dec 10')).toBeVisible();
	await page.keyboard.press('ArrowDown');
	await expect(cell(page, /^Thu Dec 17/)).toBeFocused();
	await expect(cell(page, /^Thu Dec 17/)).toHaveCSS('outline-color', 'rgb(47, 216, 198)');
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('ArrowLeft');
	await expect(cell(page, /^Week 3,/)).toBeFocused();
	await expect(pane(page).getByRole('heading', { level: 2, name: 'Week 3 · Leader' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(pane(page)).toHaveCount(0);
});

test('Progress charts Fran and a lift on the 13-week axis', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-09', '/progress');
	await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Progress' })).toHaveAttribute('aria-current', 'page');
	await page.getByRole('button', { name: /^Fran/ }).click();
	const detail = page.getByRole('article', { name: 'Fran' });
	await expect(detail.getByRole('heading', { level: 2, name: 'Fran' })).toBeVisible();
	await expect(detail.locator('dl')).toContainText(/Best\s*4:43/);
	await expect(detail.locator('dl')).toContainText(/Next\s*Wk 11/);
	await expect(detail.getByRole('figure', { name: /^Fran over Evolution 5: start 6:34/ })).toBeVisible();
	await expect(detail.locator('figure circle.point')).toHaveCount(1);
	await expect(detail.getByRole('list', { name: 'Fran history' }).getByRole('listitem')).toHaveCount(2);

	await page.getByRole('button', { name: /^Back squat/ }).click();
	const squat = page.getByRole('article', { name: 'Back squat' });
	await expect(squat.locator('dl')).toContainText(/Best\s*295/);
	await expect(squat.locator('dl')).not.toContainText('Target');
	await expect(squat.getByRole('figure', { name: /^Back squat over Evolution 5: start 255$/ })).toBeVisible();
	await expect(squat.locator('figure path.plan')).toHaveCount(1);
	await expect(squat.locator('figure figcaption')).toContainText('Training max');
	await captureEvidence(page, testInfo, 'progress');
});

const truncated = (locator: ReturnType<Page['locator']>) =>
	locator.evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent));

// why: a day label wraps rather than truncating, so a cell is cut off only if its content spills past the button's box
const spilled = (page: Page) =>
	grid(page)
		.locator('button.day')
		.evaluateAll((cells) =>
			cells
				.filter((c) => {
					const box = c.getBoundingClientRect();
					return c.scrollWidth > c.clientWidth || c.scrollHeight > c.clientHeight || [...c.querySelectorAll('.label, [data-mark]')].some((el) => el.getBoundingClientRect().right > box.right + 0.5);
				})
				.map((c) => c.getAttribute('aria-label'))
		);

// why: the block plan's holiday sessions were lift-only; the coach may plan any session there, so the claim is that the cell opens the session served that day
test('holiday cells name the holiday and open the session served that day, and a labelled test day shows its label (rules out the title shown instead of either, or a holiday pane with no session)', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-09');
	const labelled = servedSession('a test after week 2 whose label is not its title', (s) => s.week > 2 && s.tests !== undefined && s.label !== undefined && s.label !== s.title);
	await expect(cell(page, cellNamed(labelled))).toHaveText(labelled.label!);
	expect(holidays.length, 'holiday sessions with no label of their own').toBeGreaterThan(0);
	for (const { session, name } of holidays) {
		await expect(cell(page, cellNamed(session))).toHaveText(name);
		await cell(page, cellNamed(session)).click();
		await expect(pane(page).getByText(`${cellDate(session.date).replace('Fri', 'Friday,')} · ${name}`)).toBeVisible();
		await expect(pane(page).getByRole('heading', { level: 2, name: session.title, exact: true })).toBeVisible();
	}
	expect(await truncated(grid(page).locator('.trunc'))).toEqual([]);
	expect(await spilled(page)).toEqual([]);
	await captureEvidence(page, testInfo, 'plan-holiday-weeks');
});

for (const [width, height] of [[1024, 768], [1280, 900], [1440, 900]] as const) {
	test(`no cell or column header truncates at ${width} with the pane open`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await openOn(page, '2026-12-09');
		await expect(pane(page)).toBeVisible();
		const headers = grid(page).getByRole('columnheader');
		await expect(headers.filter({ hasText: /^Wed\s*Hard run$/ })).toHaveAttribute('title', 'Hard run');
		expect(await truncated(grid(page).locator('.trunc'))).toEqual([]);
		expect(await spilled(page)).toEqual([]);
		await expect(grid(page).locator('button.day .label')).not.toHaveCount(0);
	});
}

test('at 1440 every column, gutter and padding keeps its pre-fluid px value', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await openOn(page, '2026-12-09');
	await expect(pane(page)).toBeVisible();
	const measured = await page.evaluate(() => {
		const style = (selector: string) => getComputedStyle(document.querySelector(selector) as Element);
		const tracks = (selector: string) => style(selector).gridTemplateColumns.split(' ');
		return {
			planTracks: tracks('.plan'),
			planPadding: [style('.plan').paddingLeft, style('.plan').paddingRight],
			paneGap: style('.plan').columnGap,
			paneInset: style('aside').paddingLeft,
			rowTracks: tracks('.row.columns'),
			headerPadding: [style('.column').paddingLeft, style('.column').paddingRight],
			cellPadding: [style('button.day').paddingLeft, style('button.day').paddingRight],
			navPadding: [style('nav[aria-label="Main"]').paddingLeft, style('nav[aria-label="Main"]').paddingRight]
		};
	});
	const days = measured.rowTracks.slice(2);
	expect(days).toHaveLength(6);
	const dayWidths = days.map((track) => Number.parseFloat(track));
	expect(dayWidths.reduce((sum, width) => sum + width, 0)).toBeCloseTo(904 - 76 - 96 - 7 * 4, 3);
	// why: Chromium lays out in 1/64 px units, so six equal 1fr tracks of 704/6 px land on 117.328 or 117.344
	for (const width of dayWidths) expect(Math.abs(width - 704 / 6)).toBeLessThanOrEqual(1 / 64);
	expect(measured).toEqual({
		planTracks: ['904px', '400px'],
		planPadding: ['48px', '48px'],
		paneGap: '40px',
		paneInset: '40px',
		rowTracks: ['76px', '96px', ...days],
		headerPadding: ['10px', '10px'],
		cellPadding: ['10px', '10px'],
		navPadding: ['48px', '48px']
	});
	await page.goto('/progress');
	const progress = await page.evaluate(() => {
		const style = getComputedStyle(document.querySelector('.progress') as Element);
		return [style.paddingLeft, style.paddingRight, style.columnGap];
	});
	expect(progress).toEqual(['48px', '48px', '40px']);
});

test('at 1024 with the pane open, every session cell shows its whole label, wrapping onto a second line where it must, and the grid scrolls inside its region (rules out an ellipsis or a cell left empty)', async ({ page }) => {
	await page.setViewportSize({ width: 1024, height: 768 });
	await openOn(page, '2026-12-09');
	await expect(pane(page)).toBeVisible();
	expect(await truncated(grid(page).getByRole('columnheader').locator('.trunc'))).toEqual([]);
	const cells = await grid(page)
		.locator('button.day')
		.evaluateAll((all) =>
			all.map((c) => {
				const label = c.querySelector('.label');
				const lines = label ? Math.round(label.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(label).lineHeight)) : 0;
				return { name: c.getAttribute('aria-label') ?? '', label: label?.textContent ?? '', lines, ellipsis: label ? getComputedStyle(label).textOverflow : '' };
			})
		);
	const sessions = cells.filter((c) => !/, Rest$/.test(c.name));
	expect(sessions.length).toBeGreaterThan(60);
	expect(sessions.filter((c) => c.label === '')).toEqual([]);
	expect(sessions.filter((c) => c.ellipsis === 'ellipsis')).toEqual([]);
	expect(sessions.some((c) => c.lines >= 2)).toBe(true);
	expect(await spilled(page)).toEqual([]);
	expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(768);
	const region = await grid(page).evaluate((g) => ({ overflow: getComputedStyle(g).overflowY, scrolls: g.scrollHeight > g.clientHeight }));
	expect(region).toEqual({ overflow: 'auto', scrolls: true });
});

// why: re-pointed from Dec 7 (week 2, replaced by the head coach) to Dec 4 in week 1, which is behind the athlete; deadlift TM 280 gives 180/210/240, back-off 3 x 5 at 180
test('a logged day shows the logged reps, the session RPE and the score in the pane', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-04');
	const at = (minute: number) => `2026-12-04T17:${String(minute).padStart(2, '0')}:00.000-07:00`;
	const set = (n: number, prescriptionIndex: number, setIndex: number, reps: number) => ({
		id: `01938a5e-0000-7000-8000-0000000001${String(n).padStart(2, '0')}`,
		...(n % 2 ? { sessionId: 'evo5-w01-fri' } : {}),
		sessionDate: '2026-12-04',
		blockIndex: 2,
		prescriptionIndex,
		setIndex,
		movement: 'deadlift',
		reps,
		loggedAt: at(n),
		deviceId: 'e2e'
	});
	await seedLog(page, [
		set(1, 0, 0, 5),
		set(2, 0, 1, 5),
		set(3, 0, 2, 7),
		...[0, 1, 2].map((i) => set(4 + i, 1, i, 5)),
		{
			id: '01938a5e-0000-7000-8000-000000000199',
			kind: 'session',
			sessionDate: '2026-12-04',
			rpe: 8,
			score: { blockIndex: 3, prescriptionIndex: 0, type: 'time', value: 412 },
			loggedAt: at(30),
			deviceId: 'e2e'
		}
	]);
	await page.reload();
	await cell(page, /^Fri Dec 4, .*, done/).click();
	// why: DESIGN.md §4, a saved session is done even with blocks unlogged; the blocks still show their own n/total
	await expect(pane(page).getByText(/^\d+ min · Done · RPE 8$/)).toBeVisible();
	await openDisclosure(pane(page), /^Metcon/);
	await expect(pane(page).getByText('✓ 6:52')).toBeVisible();
	await openDisclosure(pane(page), /^Deadlift/);
	const lines = pane(page).locator('.lines p');
	await expect(lines.filter({ hasText: '180 lb × 5' }).first()).toHaveText(/^180 lb × 5\s*✓ 5$/);
	await expect(lines.filter({ hasText: '240 lb × 5' })).toHaveText(/✓ 7$/);
	await expect(lines.filter({ hasText: '3 × 5 at 180 lb' })).toHaveText(/✓ 5\/5\/5$/);
	await captureEvidence(page, testInfo, 'plan-pane-logged');

	await cell(page, /^Sat Dec 5/).click();
	const first = disclosure(pane(page), /^Long run/);
	await first.click();
	await expectDisclosure(first, { name: /^Long run/, expanded: true });
	await expect(pane(page).getByText(/^\d+ min$/)).toBeVisible();
	await expect(pane(page).getByText(/✓/)).toHaveCount(0);
});

// why: re-prescribed for PR #56 claim 4: on a saved day a set block with no sets logged shows its minutes, like Today, not 0/N
test('the Plan pane marks each block like Today: n/m while partly logged, a Done check once all sets are in, minutes otherwise, including a set block with no sets logged on a saved day; free-text blocks read Done once the session is saved (rules out marks on the phone only, and "0/5" or "0/6" on a saved day)', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-09');
	const at = (minute: number) => `2026-12-01T17:${String(minute).padStart(2, '0')}:00.000-07:00`;
	const press = (n: number, prescriptionIndex: number, setIndex: number) => ({
		id: `01938a5e-0000-7000-8000-0000000002${String(n).padStart(2, '0')}`,
		sessionId: 'evo5-w01-tue',
		sessionDate: '2026-12-01',
		blockIndex: 1,
		prescriptionIndex,
		setIndex,
		movement: 'shoulder_press',
		reps: 5,
		loggedAt: at(n),
		deviceId: 'e2e'
	});
	const block = (name: RegExp) => disclosure(pane(page), name);
	const doneMark = (name: RegExp) => block(name).getByRole('img', { name: 'Done' });

	await seedLog(page, [press(1, 0, 0), press(2, 0, 1)]);
	await page.reload();
	await cell(page, /^Tue Dec 1, /).click();
	await expect(block(/^Shoulder press/)).toContainText('2/6');
	await expect(block(/^Warm-up/)).toContainText('10');
	await expect(block(/^Pull-ups/)).toContainText('8');
	await expect(pane(page).getByRole('img', { name: 'Done' })).toHaveCount(0);

	await seedLog(page, [
		press(3, 0, 2),
		...[0, 1, 2].map((i) => press(4 + i, 1, i)),
		{ id: '01938a5e-0000-7000-8000-000000000299', kind: 'session', sessionId: 'evo5-w01-tue', sessionDate: '2026-12-01', rpe: 7, loggedAt: at(40), deviceId: 'e2e' }
	]);
	await page.reload();
	await cell(page, /^Tue Dec 1, /).click();
	await expect(doneMark(/^Shoulder press/)).toBeVisible();
	await expect(doneMark(/^Warm-up/)).toBeVisible();
	// why: the block names have no digits, so the summary holding the minutes and no "/" means minutes, not a k/N count
	for (const [name, minutes] of [[/^Pull-ups/, '8'], [/^Accessory/, '12']] as const) {
		await expect(block(name), String(name)).toContainText(minutes);
		await expect(block(name), String(name)).not.toContainText('/');
		await expect(doneMark(name), String(name)).toHaveCount(0);
	}
	await expect(doneMark(/^Cool-down/)).toBeVisible();
	await captureEvidence(page, testInfo, 'plan-pane-marks');
});

test('the pane for today offers Start and Time off and no Skip; a past day not logged keeps Log it into the session flow (rules out a today that only the phone can train)', async ({ page }, testInfo) => {
	await openOn(page, '2026-12-12');
	await expect(pane(page).getByRole('heading', { level: 2, name: 'Long run' })).toBeVisible();
	await expect(pane(page).getByRole('button', { name: 'Time off', exact: true })).toBeVisible();
	await expect(pane(page).getByRole('link', { name: 'Start', exact: true })).toHaveAttribute('href', '/log/2026-12-12');
	await expect(page.locator('.button.primary')).toHaveCount(1);
	await expect(page.getByRole('button', { name: /^(Skip|Missed)$/ })).toHaveCount(0);
	await captureEvidence(page, testInfo, 'plan-pane-today');
	await cell(page, /^Tue Dec 8, /).click();
	await expect(pane(page).getByRole('link', { name: 'Log it', exact: true })).toHaveAttribute('href', '/log/2026-12-08');
	await expect(pane(page).locator('.button.primary')).toHaveCount(1);
});

const at = (day: string) => `${day}T17:00:00.000-07:00`;
// why: DESIGN.md §4 Day as WS6 defines it; done = saved, in progress = a set and no save, not logged = past with no record, off = time off; today Thu Dec 10
const record = [
	{ id: '01938a5e-0000-7000-8000-000000000701', kind: 'session', sessionDate: '2026-12-01', rpe: 7, loggedAt: at('2026-12-01'), deviceId: 'e2e' },
	{ id: '01938a5e-0000-7000-8000-000000000702', sessionDate: '2026-12-02', blockIndex: 0, prescriptionIndex: 0, setIndex: 0, movement: 'back_squat', reps: 5, loggedAt: at('2026-12-02'), deviceId: 'e2e' },
	{ id: '01938a5e-0000-7000-8000-000000000703', kind: 'timeOff', from: '2026-12-04', to: '2026-12-04', reason: 'sick', loggedAt: at('2026-12-04'), deviceId: 'e2e' },
	{ id: '01938a5e-0000-7000-8000-000000000704', kind: 'timeOff', from: '2026-12-08', to: '2026-12-08', reason: 'travel', loggedAt: at('2026-12-08'), deviceId: 'e2e' },
	{ id: '01938a5e-0000-7000-8000-000000000705', kind: 'session', sessionDate: '2026-12-09', rpe: 8, loggedAt: at('2026-12-09'), deviceId: 'e2e' }
];
// why: a cell may also carry the away mark, which says where, not how the day went
const stateMarks = (page: Page, name: RegExp) => cell(page, name).locator('[data-mark]:not([data-mark="hard"]):not([data-mark="away"])');

for (const [width, height, open] of [[1440, 900, true], [1440, 900, false], [1024, 768, true], [1024, 768, false]] as const) {
	test(`at ${width} with the pane ${open ? 'open' : 'closed'} each past day draws its §4 mark, future days none, and the key lists exactly the marks in use (rules out the Logged swatch, a status word in a cell, or a key entry for a mark not drawn)`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width, height });
		await openOn(page, '2026-12-10');
		await seedLog(page, record);
		await page.reload();
		if (!open) await page.keyboard.press('Escape');
		await expect(pane(page)).toHaveCount(open ? 1 : 0);
		for (const [name, kind] of [
			[/^Tue Dec 1, .*, done$/, 'done'],
			[/^Wed Dec 2, .*, in progress$/, 'partial'],
			[/^Thu Dec 3, .*, not logged$/, 'open'],
			[/^Fri Dec 4, .*, sick$/, 'off'],
			[/^Sat Dec 5, .*, not logged$/, 'open'],
			[/^Tue Dec 8, .*, traveling$/, 'off'],
			[/^Wed Dec 9, .*, done$/, 'done']
		] as const) {
			await expect(stateMarks(page, name), String(name)).toHaveCount(1);
			await expect(stateMarks(page, name), String(name)).toHaveAttribute('data-mark', kind);
		}
		await expect(cell(page, /^Fri Dec 4, /).getByRole('img', { name: 'Sick' })).toBeAttached();
		await expect(cell(page, /^Tue Dec 8, /).getByRole('img', { name: 'Traveling' })).toBeAttached();
		const today = cell(page, /today$/);
		await expect(today).toHaveAccessibleName(/^Thu Dec 10, /);
		await expect(stateMarks(page, /today$/)).toHaveCount(0);
		await expect(today.locator('.label')).not.toBeEmpty();
		await expect(today).toHaveCSS('box-shadow', /rgb\(47, 216, 198\)/);
		for (const name of [/^Fri Dec 11, /, /^Sat Dec 12, /, /^Mon Dec 14, /, /^Sat Feb 27, /]) await expect(stateMarks(page, name), String(name)).toHaveCount(0);
		await expect(grid(page)).not.toContainText(/Done|In progress|Not logged|Sick|Traveling|Logged/);
		await expect(page.locator('.key > span')).toHaveText(['Hard', ...(await awayDrawn(page)), 'Done', 'In progress', 'Not logged', 'Sick', 'Traveling']);
		await expect(page.locator('.key .swatch')).toHaveCount(0);
		expect(await spilled(page)).toEqual([]);
		await captureEvidence(page, testInfo, `plan-states-${width}-${open ? 'pane' : 'closed'}`);
	});
}

const target = servedSession('a session with a planned rpe that is not 6', (s) => s.rpe !== undefined && s.rpe !== 6);
test(`the pane header reads "Planned RPE ${target.rpe}" before the day is saved and "RPE 6 · planned ${target.rpe}" after (${target.date}) (rules out the target on the phone only, or shown twice once rated)`, async ({ page }) => {
	await openOn(page, target.date);
	const meta = pane(page).locator('header').filter({ has: page.getByRole('heading', { level: 2 }) }).locator('p').nth(1);
	await expect(meta).toHaveText(new RegExp(`^\\d+ min · Planned RPE ${target.rpe}$`));
	await seedLog(page, [{ id: '01938a5e-0000-7000-8000-000000000951', kind: 'session', sessionDate: target.date, rpe: 6, loggedAt: at(target.date), deviceId: 'e2e' }]);
	await page.reload();
	await expect(meta).toHaveText(new RegExp(`^\\d+ min · Done · RPE 6 · planned ${target.rpe}$`));
});

test('the week summary counts done sessions by the §4 states, not any record (rules out counting an in-progress day as done)', async ({ page }) => {
	await openOn(page, '2026-12-10');
	await seedLog(page, record);
	await page.reload();
	await cell(page, /^Week 1, Leader/).click();
	await expect(pane(page).locator('dl > div').filter({ hasText: 'Done' })).toContainText('1 of 5');
	await cell(page, /^Week 2, Leader/).click();
	await expect(pane(page).locator('dl > div').filter({ hasText: 'Done' })).toContainText('1 of 6');
});
