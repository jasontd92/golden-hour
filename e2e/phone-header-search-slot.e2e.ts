import { expect, test } from './test.ts';
import { openOn } from './clock.ts';

interface Frame {
	search: boolean;
	rules: number[];
	sync: number[];
}

// why: records Rules and Sync in the phone header on every painted frame from the first, so a shift between frames is seen, not only the settled layout
function recordHeaderFrames(): void {
	const frames: Frame[] = [];
	(window as unknown as { headerFrames: Frame[] }).headerFrames = frames;
	const shown = (el: Element) => (el as HTMLElement).offsetParent !== null;
	const at = (el: Element) => {
		const r = el.getBoundingClientRect();
		return [Math.round(r.x * 2) / 2, Math.round(r.y * 2) / 2, Math.round(r.width * 2) / 2];
	};
	const tick = () => {
		const links = [...document.querySelectorAll('a')].filter(shown);
		const rules = links.find((a) => a.textContent?.trim() === 'Rules');
		const sync = links.find((a) => a.getAttribute('href')?.endsWith('/sync'));
		if (rules && sync) frames.push({ search: [...document.querySelectorAll('input')].some((i) => shown(i) && (i.type === 'search' || i.getAttribute('role') === 'searchbox')), rules: at(rules), sync: at(sync) });
		requestAnimationFrame(tick);
	};
	requestAnimationFrame(tick);
}

const frames = (page: import('@playwright/test').Page) => page.evaluate(() => (window as unknown as { headerFrames: Frame[] }).headerFrames);

// why: DESIGN.md §1.8, a control that exists for the whole mode keeps its place; the header search loads lazily after the page paints
test('at 390 × 844 on /week, Rules and Sync sit at the same coordinates on the first painted frame and after the search field arrives (rules out a search slot that takes its width only when the field loads, pushing Rules and Sync left)', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.addInitScript(recordHeaderFrames);
	// why: holds the lazily loaded search chunk back, so frames without the field are certainly painted first
	await page.route('**/_app/immutable/**/*.js', async (route) => {
		const response = await route.fetch();
		const body = await response.text();
		if (body.includes('Search this evolution')) await new Promise((done) => setTimeout(done, 1000));
		await route.fulfill({ response, body });
	});
	await openOn(page, '2026-12-07', '/week');
	await expect(page.getByRole('searchbox', { name: 'Search this evolution' })).toBeVisible();
	await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

	// why: WebKit runs a few frames before the stylesheet applies, with the links unstyled at the foot of the page; the header's frames are the ones with Rules at the top
	const seen = (await frames(page)).filter((f) => f.rules[1]! < 100);
	const before = seen.filter((f) => !f.search);
	const after = seen.filter((f) => f.search);
	expect(before.length, 'frames painted before the search field').toBeGreaterThan(0);
	expect(after.length, 'frames painted with the search field').toBeGreaterThan(0);

	// why: the claim itself: the field's arrival moves nothing, to the half pixel
	const settled = before.at(-1)!;
	for (const frame of after) {
		expect(frame.rules, 'Rules after the search field arrives').toEqual(settled.rules);
		expect(frame.sync, 'Sync after the search field arrives').toEqual(settled.sync);
	}

	// why: from the first painted frame; a 1 px tolerance absorbs the web font replacing the fallback in "Rules" (a judgment call, listed for review), while a search slot sized late moves Rules by the field's width
	const first = seen[0]!;
	for (const frame of seen) {
		for (const [name, box, from] of [['Rules', frame.rules, first.rules], ['Sync', frame.sync, first.sync]] as const) {
			expect(Math.abs(box[0]! - from[0]!), `${name} x against the first frame`).toBeLessThanOrEqual(1);
			expect(Math.abs(box[1]! - from[1]!), `${name} y against the first frame`).toBeLessThanOrEqual(1);
		}
	}
});
