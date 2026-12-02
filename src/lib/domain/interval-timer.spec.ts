import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isTimed, timerAt, timerPhases, type TimedPrescription, type TimerRun } from './interval-timer.ts';
import { PlanWeek } from './plan.ts';

const plan = Array.from({ length: 13 }, (_, i) =>
	PlanWeek.parse(JSON.parse(readFileSync(new URL(`../../../plan/week-${String(i + 1).padStart(2, '0')}.json`, import.meta.url), 'utf8')))
).flat();
function timed(date: string, block: number, index: number): TimedPrescription {
	const p = plan.find((s) => s.date === date)?.blocks[block]?.prescriptions[index];
	if (!p || !isTimed(p)) throw new Error(`no timed prescription on ${date} at ${block}:${index}`);
	return p;
}
const fightGoneBad = timed('2027-02-08', 2, 0);
const emom8 = timed('2027-01-18', 2, 0);
const amrap10 = timed('2026-12-11', 2, 0);
const fran = timed('2026-12-07', 2, 0);
// why: r1 split the mile test's long face lines, so its forTime prescription moved from index 5 to 9
const mile = timed('2026-12-23', 0, 9);

const s = 1000;
const lead = 10 * s;
const started: TimerRun = { startedAt: 0, marks: [] };
const at = (p: TimedPrescription, ms: number, run: TimerRun = started) => timerAt(timerPhases(p), run, ms);

describe('the timer opens with a 10 s get-ready countdown', () => {
	it('shows 10 then 1 before any work phase, and the first phase at exactly 10 s (rules out no lead, or a lead counted into the first phase)', () => {
		expect(at(amrap10, 0)).toMatchObject({ phase: undefined, left: 10, finished: false });
		expect(at(amrap10, 9.5 * s)).toMatchObject({ phase: undefined, left: 1 });
		expect(at(amrap10, lead)).toMatchObject({ phase: { kind: 'work' }, left: 600 });
	});
});

describe('AMRAP N is one N-minute countdown', () => {
	it('AMRAP 10 counts down 10:00 to the end with no rounds, then finishes (rules out a per-minute split or a count-up)', () => {
		expect(at(amrap10, lead + 299 * s)).toMatchObject({ left: 301, phase: { kind: 'work' } });
		expect(at(amrap10, lead + 299 * s).phase?.round).toBeUndefined();
		expect(at(amrap10, lead + 600 * s - 1).finished).toBe(false);
		expect(at(amrap10, lead + 600 * s).finished).toBe(true);
	});
});

describe('EMOM N is N one-minute phases numbered k/N', () => {
	it('EMOM 8 starts at 1/8 with 1:00, is 4/8 three minutes in, ends after 8 minutes (rules out one 8-minute countdown, or rounds counted from 0)', () => {
		expect(at(emom8, lead)).toMatchObject({ left: 60, phase: { kind: 'work', round: 1, rounds: 8 } });
		expect(at(emom8, lead + 59.5 * s)).toMatchObject({ left: 1, phase: { round: 1 } });
		expect(at(emom8, lead + 180.5 * s)).toMatchObject({ left: 60, phase: { round: 4, rounds: 8 } });
		expect(at(emom8, lead + 479.5 * s)).toMatchObject({ left: 1, phase: { round: 8 } });
		expect(at(emom8, lead + 480 * s).finished).toBe(true);
	});
});

describe('intervals run each movement for its seconds, rest between rounds but not after the last', () => {
	it('Fight Gone Bad: thruster 1/3, SDHP after a minute, rest 1/3 after five, thruster 2/3 after the rest (rules out no rest, rest after every movement, or no movement label)', () => {
		expect(at(fightGoneBad, lead)).toMatchObject({ left: 60, phase: { kind: 'work', movement: 'thruster', round: 1, rounds: 3 } });
		expect(at(fightGoneBad, lead + 60 * s)).toMatchObject({ left: 60, phase: { kind: 'work', movement: 'sdhp', round: 1 } });
		expect(at(fightGoneBad, lead + 300 * s)).toMatchObject({ left: 60, phase: { kind: 'rest' } });
		expect(at(fightGoneBad, lead + 360 * s)).toMatchObject({ left: 60, phase: { kind: 'work', movement: 'thruster', round: 2, rounds: 3 } });
	});

	it('Fight Gone Bad ends after 3 × 5 min plus 2 rests, 17 min, with burpees 3/3 last (rules out a rest after the last round)', () => {
		const end = lead + (3 * 300 + 2 * 60) * s;
		expect(at(fightGoneBad, end - 0.5 * s)).toMatchObject({ left: 1, phase: { kind: 'work', movement: 'burpee', round: 3, rounds: 3 } });
		expect(at(fightGoneBad, end)).toMatchObject({ finished: true, phase: undefined, total: 17 * 60 });
	});
});

describe('for time counts up until Done or the cap', () => {
	it('Fran counts up from 0:00 (rules out counting down from the cap)', () => {
		expect(at(fran, lead + 30.5 * s)).toMatchObject({ elapsed: 30, finished: false, phase: { kind: 'work' } });
	});

	it('a Done tap stops the clock at the tapped time, however long after (rules out a clock that keeps running after Done)', () => {
		const run = { startedAt: 0, marks: [lead + 283 * s] };
		expect(at(fran, lead + 400 * s, run)).toMatchObject({ finished: true, total: 283 });
		expect(at(fran, lead + 282.5 * s, run).finished).toBe(false);
	});

	it('Fran ends on its own at the 10:00 cap (rules out an open-ended count-up when a cap exists)', () => {
		expect(at(fran, lead + 599.5 * s).finished).toBe(false);
		expect(at(fran, lead + 605 * s)).toMatchObject({ finished: true, total: 600 });
	});

	it('the mile, with no cap, keeps counting past an hour (rules out a default cap)', () => {
		expect(at(mile, lead + 3600.5 * s)).toMatchObject({ finished: false, elapsed: 3600 });
	});
});

describe('the timer runs from the stored start time, not from when the page opened', () => {
	it('the same run read at the same wall-clock time gives the same phase however it was reached (rules out state kept only in memory)', () => {
		const run = { startedAt: 1_700_000_000_000, marks: [] };
		const now = run.startedAt + lead + 75 * s;
		expect(timerAt(timerPhases(fightGoneBad), structuredClone(run), now)).toEqual(timerAt(timerPhases(fightGoneBad), run, now));
		expect(timerAt(timerPhases(fightGoneBad), run, now)).toMatchObject({ left: 45, phase: { movement: 'sdhp', round: 1 } });
	});
});
