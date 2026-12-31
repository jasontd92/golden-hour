import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clock, intervalSplits, isTimed, leadSeconds, phaseCue, timerAt, timerPhases, timesRounds, type Phase, type TimedPrescription, type TimerRun } from './interval-timer.ts';
import { PlanSession, PlanWeek } from './plan.ts';
import { runName } from './run-text.ts';

const read = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));
// why: the real day the athlete could not log, copied from head-coach/weeks/week-05.json
const repeatsThenRun = PlanSession.parse(read('e2e/fixtures/interval-day/2026-12-30.json'));
const frozen = [...globSync('e2e/fixtures/plan/week-*.json'), ...globSync('e2e/fixtures/coach/weeks/week-*.json')].flatMap((file) => PlanWeek.parse(read(file)));
// why: the coach's week comes last and replaces the plan's
const on = (date: string) => frozen.findLast((s) => s.date === date)!;
const timedOf = (session: PlanSession) => session.blocks.flatMap((b) => b.prescriptions).filter(isTimed);
const intervalsOf = (session: PlanSession) => timedOf(session).find((p) => p.kind === 'intervals')!;
const repeats = intervalsOf(repeatsThenRun);
const fightGoneBad = intervalsOf(on('2027-02-08'));

const start = 1_000_000;
const lead = leadSeconds * 1000;

// why: work ended by a tap is tapped after work(i) ms; everything else runs out by the clock
function tapped(phases: readonly Phase[], work: (i: number) => number): { run: TimerRun; ends: number[] } {
	const marks: number[] = [];
	const ends: number[] = [];
	let at = start + lead;
	for (const [i, phase] of phases.entries()) {
		at += phase.open ? Math.min(work(i), (phase.seconds ?? Infinity) * 1000) : phase.seconds! * 1000;
		if (phase.open) marks.push(at);
		ends.push(at);
	}
	return { run: { startedAt: start, marks }, ends };
}

function cuesOf(phases: readonly Phase[], run: TimerRun, until: number): { cue: string; at: number }[] {
	const cues: { cue: string; at: number }[] = [];
	let from = timerAt(phases, run, start);
	for (let now = start; now <= until; now += 200) {
		const to = timerAt(phases, run, now);
		const cue = phaseCue(from, to);
		if (cue) cues.push({ cue, at: now });
		from = to;
	}
	return cues;
}

describe('claim 4: each change of phase has one cue, named for what starts', () => {
	it('4 x 800 m: work, rest, work, rest, work, rest, work, end (rules out silence from rest to work, one sound for both, or a rest cue after the last round)', () => {
		const phases = timerPhases(repeats);
		const { run, ends } = tapped(phases, () => 251_300);
		const cues = cuesOf(phases, run, ends.at(-1)! + 5000);
		expect(cues.map((c) => c.cue)).toEqual(['work', 'rest', 'work', 'rest', 'work', 'rest', 'work', 'end']);
		const changes = [start + lead, ...ends];
		for (const [i, { at }] of cues.entries()) {
			expect(at - changes[i]!, `cue ${i}`).toBeGreaterThanOrEqual(0);
			expect(at - changes[i]!, `cue ${i}`).toBeLessThan(200);
		}
	});

	it('Fight Gone Bad: a new station is a change within work, a new round after rest is work (rules out saying Work at every station)', () => {
		const phases = timerPhases(fightGoneBad);
		const { run, ends } = tapped(phases, () => 0);
		const stations = ['mark', 'mark', 'mark', 'mark'];
		expect(cuesOf(phases, run, ends.at(-1)! + 5000).map((c) => c.cue)).toEqual(['work', ...stations, 'rest', 'work', ...stations, 'rest', 'work', ...stations, 'end']);
	});

	it('every timed workout of the frozen 13 weeks has one cue per change: work first, end last, each rest and each return from it named (rules out a kind of timer left without cues)', () => {
		const kinds = new Set<string>();
		for (const p of frozen.flatMap(timedOf)) {
			kinds.add(p.kind);
			const phases = timerPhases(p);
			const { run, ends } = tapped(phases, () => 45_000);
			const cues = cuesOf(phases, run, ends.at(-1)! + 1000).map((c) => c.cue);
			const rests = phases.filter((phase) => phase.kind === 'rest').length;
			const count = (cue: string) => cues.filter((c) => c === cue).length;
			expect({ first: cues[0], last: cues.at(-1), all: cues.length, rest: count('rest'), work: count('work'), end: count('end') }, JSON.stringify(p)).toEqual({ first: 'work', last: 'end', all: phases.length + 1, rest: rests, work: rests + 1, end: 1 });
		}
		expect([...kinds].toSorted()).toEqual(['amrap', 'emom', 'forTime', 'intervals', 'steady']);
	});
});

describe('claim 1: a round is timed by its work alone, in the seconds the clock showed', () => {
	const phases = timerPhases(repeats);

	it('each round reads what the timer showed as it was tapped, for taps at every tenth of a second (rules out rounding up, or the rest or the get-ready counted in)', () => {
		for (let tenth = 0; tenth < 10; tenth++) {
			const { run, ends } = tapped(phases, (i) => 240_000 + i * 1000 + tenth * 100);
			const shown = phases.flatMap((phase, i) => (phase.kind === 'work' ? [timerAt(phases, { ...run, marks: run.marks.slice(0, i / 2) }, ends[i]!).elapsed] : []));
			expect(shown).toEqual([240, 242, 244, 246]);
			expect(intervalSplits(phases, run, ends.at(-1)!)).toEqual(shown);
		}
		expect(clock(240)).toBe('4:00');
	});

	it('a round still being worked has no time, and a finished one has it as its rest starts (rules out filling a running time, or waiting for the rest to end)', () => {
		const { run, ends } = tapped(phases, () => 250_000);
		expect(intervalSplits(phases, run, ends[0]!)).toEqual([250]);
		expect(intervalSplits(phases, { ...run, marks: run.marks.slice(0, 1) }, ends[1]! + 100_000)).toEqual([250]);
	});

	it('a round of two movements is one time, also with no rest between rounds (rules out a time per movement, or two rounds run together)', () => {
		const mixed: TimedPrescription = { kind: 'intervals', rounds: 2, restSeconds: 0, movements: [{ movement: 'run', meters: 400 }, { movement: 'burpee', seconds: 60 }] };
		const both = timerPhases(mixed);
		const { run, ends } = tapped(both, () => 100_600);
		expect(intervalSplits(both, run, ends.at(-1)!)).toEqual([160, 160]);
	});

	it('any work ended by a tap makes the rounds timed; only timed stations do not (rules out times on Fight Gone Bad, or none on a mixed round)', () => {
		expect(timesRounds(repeats)).toBe(true);
		expect(timesRounds(fightGoneBad)).toBe(false);
		expect(timesRounds({ kind: 'intervals', rounds: 3, restSeconds: 60, movements: [{ movement: 'burpee', seconds: 60 }, { movement: 'run', meters: 400 }] })).toBe(true);
	});
});

describe('claim 3: the run is named only where it could be mistaken for something else', () => {
	it.each<[string, PlanSession, string | undefined]>([
		['4 x 800 m then easy running', repeatsThenRun, 'Easy running'],
		['5 x 800 m alone', on('2026-12-09'), 'Total'],
		['a mile test then easy running', on('2026-12-23'), 'Easy running'],
		['presses then an easy run', on('2026-12-22'), undefined],
		['a long easy run', on('2026-12-26'), undefined]
	])('%s (rules out an unnamed easy run, the warm-up jog taken as the steady block, or a name on a plain run)', (_, session, name) => {
		expect(runName(session)).toBe(name);
	});
});
