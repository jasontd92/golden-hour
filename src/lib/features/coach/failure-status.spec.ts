import { readdirSync, readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { coachUpdates, type DecisionRecord, type WeekChange } from '#lib/domain/coach-updates.ts';
import { PlanWeek } from '#lib/domain/plan.ts';
import CoachFeed from './CoachFeed.svelte';
import CoachUpdate from './CoachUpdate.svelte';
import { caption } from './words.ts';

// why: the frozen decision log the e2e build serves, whose last success is the 12-08 rewrite (+43 min), and after it three invented failures nothing has replaced: one on 12-10 (sick on 12-11), and the write of week 3 on 12-11 and again on 12-12. Until 2026-12-20 the failures of 12-02 and 12-05 stood here, but the 12-08 rewrite now clears them
const dir = 'e2e/fixtures/coach';
const records = readFileSync(`${dir}/decisions.jsonl`, 'utf8')
	.split('\n')
	.filter((line) => line.trim())
	.map((line) => JSON.parse(line) as DecisionRecord);
const failure = (today: string, over: Pick<DecisionRecord, 'fingerprint' | 'action' | 'week' | 'signals'> & { from?: string }): DecisionRecord => ({ at: `${today}T07:17:00.000Z`, today, model: 'test/model', outcome: 'failed', costUsd: 0.04, seconds: 60, error: 'checks failed', ...over });
const writeOf3 = { fingerprint: 'rewrite-week|w3|next:3', action: 'rewrite-week' as const, week: 3, signals: [{ kind: 'nextWeekUnwritten' as const, week: 3 }] };
const stillOpen = [
	failure('2026-12-10', { fingerprint: 'rewrite-days|w2|off:2026-12-11=sick', action: 'rewrite-days', week: 2, from: '2026-12-11', signals: [{ kind: 'timeOffAhead', days: [{ date: '2026-12-11', reason: 'sick' }] }] }),
	failure('2026-12-11', writeOf3),
	failure('2026-12-12', writeOf3)
];
const changes: Record<string, WeekChange> = Object.fromEntries(
	readdirSync(`${dir}/changes`).map((name) => {
		const json = JSON.parse(readFileSync(`${dir}/changes/${name}`, 'utf8')) as { before: unknown; after: unknown };
		return [name.replace(/\.json$/, ''), { before: PlanWeek.parse(json.before), after: PlanWeek.parse(json.after) }];
	})
);
const updates = coachUpdates([...records, ...stillOpen], changes);
const open = updates.find((u) => u.outcome === 'failed' && u.today === '2026-12-10')!;
const stopped = updates.find((u) => u.outcome === 'failed' && u.action === 'rewrite-week')!;
const rewrite = updates.find((u) => u.outcome === 'applied' && u.today === '2026-12-08')!;
const text = (html: string) => html.replaceAll(/<!--[\s\S]*?-->/g, '').replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ').trim();
const captions = (html: string) => [...html.matchAll(/<span class="caption[^"]*"[^>]*>([\s\S]*?)<\/span>/g)].map((m) => m[1]!.replaceAll(/<!--[\s\S]*?-->/g, ''));
const feed = (today: string) => render(CoachFeed, { props: { updates, coachWeeks: [2], blockStart: '2026-11-30', today } }).body;
const page = (update: typeof open, today: string) => text(render(CoachUpdate, { props: { update, blockStart: '2026-11-30', today } }).body);

describe('an open coach failure promises a retry only on the day it failed', () => {
	it('the log holds the open failure of 12-10 and the weekly write stopped on its second failure', () => {
		expect(open.retry).toBe('tomorrow');
		expect(stopped.retry).toBe('stopped');
		expect(stopped.today).toBe('2026-12-12');
	});

	it('on its own day (12-10) the open failure says "Tries again tomorrow" (rules out "Not applied" from the moment it fails, i.e. a strict < on the day)', () => {
		expect(caption(open, '2026-12-10')).toBe('Tries again tomorrow');
	});

	it('the next day (12-11) it says "Not applied" (rules out an off-by-one that keeps the promise after the night the retry was due)', () => {
		expect(caption(open, '2026-12-11')).toBe('Not applied');
	});

	it('days and weeks later (12-17, 12-31) it still says "Not applied", never "Tries again tomorrow" (rules out the old caption that promised a retry forever)', () => {
		for (const today of ['2026-12-17', '2026-12-31']) {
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
		for (const today of ['2026-12-12', '2026-12-13', '2026-12-17', '2026-12-24']) expect(caption(stopped, today), today).toBe('Stopped after two tries');
	});

	it('an applied update keeps its numbers, whatever the date (rules out the failure wording leaking onto applied updates)', () => {
		for (const today of ['2026-12-08', '2026-12-17']) expect(caption(rewrite, today), today).toBe('+43 min · +98 min steady run · +2.5 mi');
	});
});

describe('the feed caption', () => {
	it('reads "Tue Dec 8 · +43 min", with a space on both sides of the middle dot (rules out "Tue Dec 8· +43 min" from markup whitespace being trimmed)', () => {
		expect(captions(feed('2026-12-10'))).toContain('Tue Dec 8 · +43 min · +98 min steady run · +2.5 mi');
	});

	it('the open failure row reads "Thu Dec 10 · Tries again tomorrow" on 12-10 and "Thu Dec 10 · Not applied" on 12-17; the stopped one "Sat Dec 12 · Stopped after two tries" (rules out the feed ignoring the date it is shown on)', () => {
		expect(captions(feed('2026-12-10'))).toContain('Thu Dec 10 · Tries again tomorrow');
		const later = captions(feed('2026-12-17'));
		expect(later).toContain('Thu Dec 10 · Not applied');
		expect(later).toContain('Sat Dec 12 · Stopped after two tries');
		expect(later.join('\n')).not.toContain('Tries again');
	});
});

describe('the update page header', () => {
	it('the open failure\'s page says "Tries again tomorrow" on 12-10 and "Not applied" on 12-17 (rules out the page and the feed disagreeing, or the page keeping the old promise)', () => {
		expect(page(open, '2026-12-10')).toContain('Tries again tomorrow');
		expect(page(open, '2026-12-10')).not.toContain('Not applied');
		expect(page(open, '2026-12-17')).toContain('Not applied');
		expect(page(open, '2026-12-17')).not.toContain('Tries again');
	});

	it('the stopped failure\'s page says "Stopped after two tries" on 12-17', () => {
		expect(page(stopped, '2026-12-17')).toContain('Stopped after two tries');
	});
});

describe('the failed rows and pages themselves', () => {
	it('the open failure is titled "Couldn\'t rewrite Fri–Sat" and shows its time off; the stopped weekly write shows no mark, in the feed and on its page (rules out marking the default weekly write, or a failure that does not say what it was about)', () => {
		const rows = [...feed('2026-12-17').matchAll(/<a [\s\S]*?<\/a>/g)].map((m) => m[0]);
		const row = (title: string) => rows.find((r) => text(r).includes(title)) ?? '';
		expect(row("Couldn't rewrite Fri–Sat")).toContain('data-mark="off"');
		expect(row("Couldn't write week 3")).not.toBe('');
		expect(row("Couldn't write week 3")).not.toContain('data-mark');
		const html = (update: typeof open) => render(CoachUpdate, { props: { update, blockStart: '2026-11-30', today: '2026-12-17' } }).body;
		expect(html(open)).toContain('data-mark="off"');
		expect(html(stopped)).not.toContain('data-mark');
	});

	it('the failures of 12-02 and 12-05 are gone from the feed: a later try and the 12-08 rewrite replaced them (rules out failures that stand for good)', () => {
		const body = text(feed('2026-12-17'));
		expect(body).not.toContain("Couldn't write week 2");
		expect(body).not.toContain("Couldn't rewrite Thu");
	});
});
