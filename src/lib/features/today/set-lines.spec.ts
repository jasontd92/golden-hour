import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import weekOne from '../../../../plan/week-01.json' with { type: 'json' };
import { PlanSession, PlanWeek, type Prescription } from '#lib/domain/plan.ts';
import { blockLines } from './prescription-lines.ts';
import SessionView from './SessionView.svelte';

const week = PlanWeek.parse(weekOne);
const wednesday = week.find((s) => s.id === 'evo5-w01-wed')!;
const tuesday = week.find((s) => s.id === 'evo5-w01-tue')!;

const html = (session: PlanSession) => render(SessionView, { props: { session, dayLabel: 'Today' } }).body;
// why: re-prescribed for session phases: the check moved from the header into "Why this session", one paragraph per line after the why
const checkParagraphs = (body: string) => {
	const why = /<details class="why[^"]*">([\s\S]*?)<\/details>/.exec(body)?.[1] ?? '';
	return [...why.matchAll(/<p class="why-text[^"]*">([^<]*)<\/p>/g)].map((m) => m[1]).slice(1);
};

describe('claim 4: the Today view shows each line of a session check', () => {
	it('a two-line check is two lines under Why (rules out one paragraph with a newline, which a browser shows as one line)', () => {
		const session = PlanSession.parse({ ...wednesday, check: 'Fever in the last 24 h, chest symptoms or worse than Tuesday: rest.\nIn doubt: easy.' });
		expect(checkParagraphs(html(session))).toEqual(['Fever in the last 24 h, chest symptoms or worse than Tuesday: rest.', 'In doubt: easy.']);
	});

	it('the real one-line Wednesday check is still one line, and a session without a check shows none (rules out an empty check line)', () => {
		expect(wednesday.check).toBeDefined();
		expect(checkParagraphs(html(wednesday))).toEqual([wednesday.check]);
		expect(tuesday.check).toBeUndefined();
		expect(checkParagraphs(html(tuesday))).toEqual([]);
	});
});

const withSets = (session: PlanSession, sets: Prescription[]) =>
	PlanSession.parse({ ...session, blocks: session.blocks.map((b) => (b.name === 'Accessory' ? { ...b, prescriptions: [...sets, ...b.prescriptions] } : b)) });
const ranged = withSets(tuesday, [
	{ kind: 'fixedSets', movement: 'bench_press', name: 'DB floor press', sets: 3, reps: 8, repsTo: 10 },
	{ kind: 'fixedSets', movement: 'weighted_row', name: 'Barbell row', sets: 3, reps: 8, repsTo: 10 }
]);
const textOf = (session: PlanSession, name: string) => blockLines(session.blocks.find((b) => b.name === name)!).map((l) => l.text);

describe('claim 1: a named fixedSets with a rep range on the block line', () => {
	it('reads "<name> <sets> × <reps>-<repsTo>": "DB floor press 3 × 8-10", "Barbell row 3 × 8-10" (rules out the movement label "Bench presses", or "3 × 8")', () => {
		expect(textOf(ranged, 'Accessory').slice(0, 2)).toEqual(['DB floor press 3 × 8-10', 'Barbell row 3 × 8-10']);
	});

	it('a named set line with no range reads "<name> <sets> × <reps>" (rules out a dangling "8-" or "8-undefined")', () => {
		const named = withSets(tuesday, [{ kind: 'fixedSets', movement: 'bench_press', name: 'Floor press', sets: 2, reps: 8 }]);
		expect(textOf(named, 'Accessory')[0]).toBe('Floor press 2 × 8');
	});

	// why: re-prescribed for movement variants: the movement label is now "Strict pull-ups"; the claim (no name, no range leaking in) is unchanged
	it('without name or repsTo the line is unchanged: "Strict pull-ups 5 × 5" (rules out the new fields leaking into old lines)', () => {
		expect(textOf(tuesday, 'Pull-ups')[0]).toBe('Strict pull-ups 5 × 5');
	});

	it('"Barbell row 3 × 8-10" and "DB floor press 3 × 8-10" appear in the rendered Accessory block (rules out the block row using the movement label)', () => {
		const body = html(ranged);
		expect(body).toContain('DB floor press 3 × 8-10');
		expect(body).toContain('Barbell row 3 × 8-10');
		expect(body).not.toContain('Bench press');
	});
});
