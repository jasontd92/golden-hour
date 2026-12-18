import { readdirSync, readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { coachUpdates, type DecisionRecord, type WeekChange } from '#lib/domain/coach-updates.ts';
import { PlanWeek } from '#lib/domain/plan.ts';
import CoachFeed from './CoachFeed.svelte';
import CoachUpdate from './CoachUpdate.svelte';
import { caption } from './words.ts';

// why: the real frozen decision log the e2e build serves: an open failure ticked on 2026-12-02 (sick on 12-03), the weekly write of week 2 that failed on 12-04 and again on 12-05 for the same fingerprint, and the 12-08 rewrite (+43 min)
const dir = 'e2e/fixtures/coach';
const records = readFileSync(`${dir}/decisions.jsonl`, 'utf8')
	.split('\n')
	.filter((line) => line.trim())
	.map((line) => JSON.parse(line) as DecisionRecord);
const changes: Record<string, WeekChange> = Object.fromEntries(
	readdirSync(`${dir}/changes`).map((name) => {
		const json = JSON.parse(readFileSync(`${dir}/changes/${name}`, 'utf8')) as { before: unknown; after: unknown };
		return [name.replace(/\.json$/, ''), { before: PlanWeek.parse(json.before), after: PlanWeek.parse(json.after) }];
	})
);
const updates = coachUpdates(records, changes);
const open = updates.find((u) => u.outcome === 'failed' && u.today === '2026-12-02')!;
const stopped = updates.find((u) => u.outcome === 'failed' && u.action === 'rewrite-week')!;
const rewrite = updates.find((u) => u.outcome === 'applied')!;
const text = (html: string) => html.replaceAll(/<!--[\s\S]*?-->/g, '').replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ').trim();
const captions = (html: string) => [...html.matchAll(/<span class="caption[^"]*"[^>]*>([\s\S]*?)<\/span>/g)].map((m) => m[1]!.replaceAll(/<!--[\s\S]*?-->/g, ''));
const feed = (today: string) => render(CoachFeed, { props: { updates, coachWeeks: [2], blockStart: '2026-11-30', today } }).body;
const page = (update: typeof open, today: string) => text(render(CoachUpdate, { props: { update, blockStart: '2026-11-30', today } }).body);

describe('an open coach failure promises a retry only on the day it failed', () => {
	it('the fixture holds the open failure of 12-02 and the weekly write stopped on its second failure', () => {
		expect(open.retry).toBe('tomorrow');
		expect(stopped.retry).toBe('stopped');
		expect(stopped.today).toBe('2026-12-05');
	});

	it('on its own day (12-02) the open failure says "Tries again tomorrow" (rules out "Not applied" from the moment it fails, i.e. a strict < on the day)', () => {
		expect(caption(open, '2026-12-02')).toBe('Tries again tomorrow');
	});

	it('the next day (12-03) it says "Not applied" (rules out an off-by-one that keeps the promise through the morning the retry was due)', () => {
		expect(caption(open, '2026-12-03')).toBe('Not applied');
	});

	it('weeks later (12-10, 12-17) it still says "Not applied", never "Tries again tomorrow" (rules out the old caption that promised a retry forever)', () => {
		for (const today of ['2026-12-10', '2026-12-17']) {
			expect(caption(open, today), today).toBe('Not applied');
			expect(caption(open, today), today).not.toContain('Tries again');
		}
	});

	it('across month and year boundaries the comparison is by date, not by string fragments (rules out comparing day-of-month only)', () => {
		const late = { ...open, today: '2026-12-31' };
		expect(caption(late, '2026-12-31')).toBe('Tries again tomorrow');
		expect(caption(late, '2027-01-01')).toBe('Not applied');
		expect(caption(late, '2027-01-30')).toBe('Not applied');
	});

	it('a failure stopped after its second try says "Stopped after two tries" on its day and on every later day (rules out the date rule overriding the stop, so a stopped failure reads "Not applied" or "Tries again tomorrow")', () => {
		for (const today of ['2026-12-05', '2026-12-06', '2026-12-10', '2026-12-17']) expect(caption(stopped, today), today).toBe('Stopped after two tries');
	});

	it('an applied update keeps its numbers, whatever the date (rules out the failure wording leaking onto applied updates)', () => {
		for (const today of ['2026-12-08', '2026-12-17']) expect(caption(rewrite, today), today).toBe('+43 min · +98 min steady run · +2.5 mi');
	});
});

describe('the feed caption', () => {
	it('reads "Tue Dec 8 · +43 min", with a space on both sides of the middle dot (rules out "Tue Dec 8· +43 min" from markup whitespace being trimmed)', () => {
		expect(captions(feed('2026-12-10'))).toContain('Tue Dec 8 · +43 min · +98 min steady run · +2.5 mi');
	});

	it('the open failure row reads "Wed Dec 2 · Tries again tomorrow" on 12-02 and "Wed Dec 2 · Not applied" on 12-10; the stopped one "Sat Dec 5 · Stopped after two tries" (rules out the feed ignoring the date it is shown on)', () => {
		expect(captions(feed('2026-12-02'))).toContain('Wed Dec 2 · Tries again tomorrow');
		const later = captions(feed('2026-12-10'));
		expect(later).toContain('Wed Dec 2 · Not applied');
		expect(later).toContain('Sat Dec 5 · Stopped after two tries');
		expect(later.join('\n')).not.toContain('Tries again');
	});
});

describe('the update page header', () => {
	it('the open failure\'s page says "Tries again tomorrow" on 12-02 and "Not applied" on 12-10 (rules out the page and the feed disagreeing, or the page keeping the old promise)', () => {
		expect(page(open, '2026-12-02')).toContain('Tries again tomorrow');
		expect(page(open, '2026-12-02')).not.toContain('Not applied');
		expect(page(open, '2026-12-10')).toContain('Not applied');
		expect(page(open, '2026-12-10')).not.toContain('Tries again');
	});

	it('the stopped failure\'s page says "Stopped after two tries" on 12-10', () => {
		expect(page(stopped, '2026-12-10')).toContain('Stopped after two tries');
	});
});
