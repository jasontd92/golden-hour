import { readdirSync, readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { coachUpdates, type DecisionRecord, type WeekChange } from '#lib/domain/coach-updates.ts';
import { PlanWeek } from '#lib/domain/plan.ts';
import CoachFeed from './CoachFeed.svelte';

// why: the e2e build always carries the frozen history, so the feed with no updates (main before the coach's first decision) is proven here, by rendering the component as the server does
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
const html = (props: { updates: typeof updates }) => render(CoachFeed, { props: { ...props, coachWeeks: [2], blockStart: '2026-11-30', today: '2026-12-15' } }).body;
const text = (part: string) => part.replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ').trim();
// why: the feed's own region: inside main, past the header, without the next-write facts and the disclosure
const outsideDetails = (body: string) => (/<main[^>]*>([\s\S]*?)<\/main>/.exec(body)?.[1] ?? '').replaceAll(/<details[\s\S]*?<\/details>/g, '').replaceAll(/<dl[\s\S]*?<\/dl>/g, '');
const details = (body: string, summary: string) => [...body.matchAll(/<details[\s\S]*?<\/details>/g)].map((m) => m[0]).find((d) => text(d).startsWith(summary)) ?? '';

describe('the Coach feed with no updates', () => {
	const empty = html({ updates: [] });

	it('says in one line what will appear, instead of a blank region (DESIGN-SYSTEM §5 empty state; rules out rendering nothing when the log is empty)', () => {
		const lines = [...outsideDetails(empty).matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) => text(m[1]!)).filter(Boolean);
		expect(lines).toHaveLength(1);
		expect(lines[0]!.length).toBeGreaterThan(10);
	});

	it('shows no week group', () => {
		expect(empty).not.toMatch(/<h2[^>]*>\s*Week \d+/);
	});

	it('the empty line is gone once there are updates', () => {
		const full = html({ updates });
		const emptyLine = [...outsideDetails(empty).matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) => text(m[1]!))[0]!;
		expect(text(full)).not.toContain(emptyLine);
	});
});

describe('What the coach reads', () => {
	it('is a disclosure that says the coach does not read the loads, reps, scores or effort the athlete logs (rules out implying the coach judges performance)', () => {
		for (const body of [html({ updates: [] }), html({ updates })]) {
			const part = text(details(body, 'What the coach reads'));
			expect(part).toMatch(/^What the coach reads/);
			const not = part.split(/(?<=\.)\s/).find((sentence) => /\bnot\b/.test(sentence)) ?? '';
			for (const word of ['loads', 'reps', 'scores', 'effort']) expect(not, word).toContain(word);
		}
	});
});

describe('the feed groups updates by week, newest first', () => {
	it('Week 2 (the 12-08 rewrite) comes before Week 1 (the stopped weekly write, then the open failure)', () => {
		const body = text(html({ updates }));
		const at = (s: string) => body.indexOf(s);
		expect(at('Week 2')).toBeGreaterThan(-1);
		expect(at('Rewrote Tue–Sat')).toBeGreaterThan(at('Week 2'));
		expect(at('Week 1')).toBeGreaterThan(at('Rewrote Tue–Sat'));
		expect(at("Couldn't write week 2")).toBeGreaterThan(at('Week 1'));
		expect(at("Couldn't rewrite Thu")).toBeGreaterThan(at("Couldn't write week 2"));
	});
});
