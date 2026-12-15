import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanWeek, type Block, type Prescription } from '#lib/domain/plan.ts';
import { dayLog, type LogRecord, type SessionRecord } from '#lib/domain/log.ts';
import { blockLines, distance, duration, loggedText, movementLine } from './prescription-lines.ts';

const planWeek = (week: string) => PlanWeek.parse(JSON.parse(readFileSync(`plan/week-${week}.json`, 'utf8')));
const blockNamed = (week: string, date: string, name: string) =>
	planWeek(week)
		.find((s) => s.date === date)
		?.blocks.find((b) => b.name === name);
const linesOf = (block: Block | undefined) => (block ? blockLines(block).map(({ text, tone }) => ({ text, tone })) : []);
const work = (name: string, prescriptions: Prescription[], notes?: string): Block => ({
	name,
	kind: 'metcon',
	minutes: 10,
	hard: true,
	prescriptions,
	...(notes ? { notes } : {})
});

describe('blockLines', () => {
	it('loads percent sets from the training max and collapses a uniform group', () => {
		expect(linesOf(blockNamed('02', '2026-12-07', 'Back squat'))).toEqual([
			{ text: '140 lb × 5', tone: 'plain' },
			{ text: '160 lb × 5', tone: 'plain' },
			{ text: '185 lb × 5', tone: 'plain' },
			{ text: '3 × 5 at 140 lb', tone: 'plain' },
			{ text: 'Log every set as clean or not. One missed or ugly rep: the next training max does not rise.', tone: 'quiet' }
		]);
	});

	it('shows the week 7 test set as five reps with no plus sign, and the block note quiet and last (rules out a set that invites more than five)', () => {
		for (const [date, name, load] of [
			['2027-01-11', 'Back squat', 225],
			['2027-01-12', 'Shoulder press', 140],
			['2027-01-15', 'Deadlift', 290]
		] as const) {
			const lines = linesOf(blockNamed('07', date, name));
			expect(lines[3], name).toEqual({ text: `${load} lb × 5`, tone: 'plain' });
			expect(lines.filter((l) => l.text.includes('+')), name).toEqual([]);
			expect(lines.at(-1), name).toEqual({ text: 'Last set: for reps, stop at 5', tone: 'quiet' });
		}
	});

	it('renders a PR set strong and the lines around it quiet', () => {
		expect(linesOf(blockNamed('09', '2027-01-25', 'Back squat'))).toEqual([
			{ text: '165 lb × 3', tone: 'plain' },
			{ text: '190 lb × 3', tone: 'plain' },
			{ text: '210 lb × 3+', tone: 'strong' },
			{ text: 'Last set: at least 3, stop at 7, or sooner with one rep left in the tank. The target is a stopping point, not a requirement. Log load and reps.', tone: 'quiet' },
			{
				text: 'Projected: assumes the Week 7 test passes. Test missed or no result entered: do not lift these loads; the training max stays until it is entered.',
				tone: 'quiet'
			},
			{ text: '3 × 5 at 165 lb', tone: 'plain' }
		]);
	});

	it('leaves a block’s coach detail out of its lines (rules out showing it before More is opened)', () => {
		const press = blockNamed('01', '2026-12-01', 'Shoulder press');
		expect(press?.detail?.map((d) => d.label)).toContain('Scaling');
		expect(linesOf(press).some((l) => l.text.includes('bar speed steady'))).toBe(false);
	});

	it('heads interval, for-time and steady work with its scheme, but not with the block name', () => {
		const amrap = work('AMRAP 12', [{ kind: 'amrap', minutes: 12, movements: [{ movement: 'burpee', reps: 10 }] }]);
		expect(linesOf(amrap).map((l) => l.text)).toEqual(['10 burpees']);
		const tempo = work('3 × 10 min', [{ kind: 'intervals', rounds: 3, restSeconds: 120, movements: [{ movement: 'run', seconds: 600 }] }], 'Easy');
		expect(linesOf(tempo).map((l) => l.text)).toEqual(['3 rounds · 2 min rest', '10 min run', 'Easy']);
		const capped = work('Chipper', [{ kind: 'forTime', rounds: 1, timeCapMinutes: 30, movements: [{ movement: 'run', meters: 800 }] }]);
		expect(linesOf(capped)[0]).toEqual({ text: 'For time · 30 min cap', tone: 'quiet' });
		expect(linesOf(work('Z1', [{ kind: 'steady', movement: 'run', minutes: 35 }]))[0]).toEqual({ text: '35 min run', tone: 'plain' });
	});

	it('drops the header of a single unrested interval, such as a max hold', () => {
		const hold = work('Max L-sit', [{ kind: 'intervals', rounds: 1, restSeconds: 0, movements: [{ movement: 'l_sit', seconds: 25 }] }]);
		expect(linesOf(hold).map((l) => l.text)).toEqual(['25 s L-sit']);
	});

	it('lists the ring-dip max beside the other skill maxes, with its logged reps', () => {
		const maxes = blockNamed('13', '2027-02-23', 'Skill tests');
		if (!maxes) throw new Error('no skill tests block');
		expect(linesOf(maxes)[1]?.text).toBe('Max dips');
		const log = dayLog([set(1, 0, 11, 0, 1)], '2026-12-07');
		expect(blockLines(maxes).map((line) => loggedText(line, 1, log)).slice(0, 3)).toEqual([undefined, '✓ 11', undefined]);
	});

	it('keeps free text quiet', () => {
		expect(linesOf(blockNamed('01', '2026-12-01', 'Cool-down'))).toEqual([{ text: 'Easy walk · stretch', tone: 'quiet' }]);
	});
});

const set = (blockIndex: number, setIndex: number, reps: number, minute = 0, prescriptionIndex = 0): LogRecord => ({
	id: `01938a5e-0000-7000-8000-${String(prescriptionIndex * 1000 + blockIndex * 100 + setIndex * 10 + minute).padStart(12, '0')}`,
	sessionDate: '2026-12-07',
	blockIndex,
	prescriptionIndex,
	setIndex,
	movement: 'back_squat',
	reps,
	loggedAt: `2026-12-07T10:0${minute}:00Z`,
	deviceId: 'd',
	revision: 1
});

const sessionRecord = (score?: SessionRecord['score']): SessionRecord => ({
	kind: 'session',
	id: '01938a5e-0000-7000-8000-000000009999',
	sessionDate: '2026-12-07',
	rpe: 8,
	...(score ? { score } : {}),
	loggedAt: '2026-12-07T11:00:00Z',
	deviceId: 'd',
	revision: 1
});

describe('loggedText', () => {
	const squat = blockNamed('02', '2026-12-07', 'Back squat');

	it('puts the logged reps beside each set line, and every set of a collapsed group on its line', () => {
		if (!squat) throw new Error('no squat block');
		const log = dayLog([set(1, 0, 5), set(1, 1, 5), set(1, 2, 7), set(1, 0, 5, 3, 1), set(1, 1, 4, 4, 1)], '2026-12-07');
		expect(blockLines(squat).map((line) => loggedText(line, 1, log))).toEqual(['✓ 5', '✓ 5', '✓ 7', '✓ 5/4', undefined]);
	});

	it('shows nothing for sets that are not logged, and the latest of a set logged twice', () => {
		if (!squat) throw new Error('no squat block');
		const log = dayLog([set(1, 2, 9, 2), set(1, 2, 6, 1)], '2026-12-07');
		expect(blockLines(squat).map((line) => loggedText(line, 1, log))).toEqual([undefined, undefined, '✓ 9', undefined, undefined]);
		expect(blockLines(squat).map((line) => loggedText(line, 0, log))).toEqual([undefined, undefined, undefined, undefined, undefined]);
	});

	it("puts the session score on the scored prescription's first line", () => {
		const fran = work('Fran', [{ kind: 'forTime', rounds: 1, movements: [{ movement: 'thruster', reps: 21, load: 95 }] }]);
		const log = dayLog([sessionRecord({ blockIndex: 2, prescriptionIndex: 0, type: 'time', value: 283 })], '2026-12-07');
		expect(blockLines(fran).map((line) => loggedText(line, 2, log))).toEqual(['✓ 4:43', undefined]);
		expect(blockLines(fran).map((line) => loggedText(line, 1, log))).toEqual([undefined, undefined]);
		expect(blockLines(fran).map((line) => loggedText(line, 2, dayLog([sessionRecord()], '2026-12-07')))).toEqual([undefined, undefined]);
	});
});

describe("Fight Gone Bad's reps per station on Today's block line", () => {
	const day = planWeek('11').find((s) => s.date === '2027-02-08')!;
	const blockIndex = day.blocks.findIndex((b) => b.name === 'Fight Gone Bad');
	const block = day.blocks[blockIndex]!;
	const prescriptionIndex = block.prescriptions.findIndex((p) => p.kind === 'intervals');
	const withStations = (reps: (number | null)[][], at = { blockIndex, prescriptionIndex }): SessionRecord => ({ ...sessionRecord(), sessionDate: '2027-02-08', stationReps: { ...at, reps } });
	const shown = (record: SessionRecord, index = blockIndex) => blockLines(day.blocks[index]!).map((line) => loggedText(line, index, dayLog([record], '2027-02-08')));

	it('the intervals line reads "✓ N reps" with N the sum of every station of every round, blanks counted as nothing (rules out the first round only, a count of filled fields, or no line at all)', () => {
		const lines = shown(
			withStations([
				[20, 18, null, 15, 12],
				[18, 16, 14, 13, 11],
				[17, null, 12, 12, 10]
			])
		);
		expect(blockIndex).toBeGreaterThan(-1);
		expect(lines.filter((text) => text !== undefined)).toEqual(['✓ 188 reps']);
		expect(lines[0]).toBe('✓ 188 reps');
	});

	it('station reps for another prescription leave this block and the other blocks bare (rules out the total shown on every block of the day)', () => {
		expect(shown(withStations([[20]], { blockIndex, prescriptionIndex: prescriptionIndex + 1 })).filter((text) => text !== undefined)).toEqual([]);
		const squat = day.blocks.findIndex((b) => b.name === 'Back squat');
		expect(shown(withStations([[20]]), squat).filter((text) => text !== undefined)).toEqual([]);
	});
});

describe('the Friday clean and jerk single on the day', () => {
	const friday = planWeek('01').find((s) => s.id === 'evo5-w01-fri')!;
	const blockIndex = friday.blocks.findIndex((b) => b.name === 'Clean and jerk single');
	const deadlift = friday.blocks.findIndex((b) => b.name === 'Deadlift');
	const prescriptionIndex = friday.blocks[blockIndex]!.prescriptions.findIndex((p) => p.kind === 'fixedSets');
	const single = (load: number, minute = 0): LogRecord => ({ ...set(blockIndex, 0, 1, minute, prescriptionIndex), movement: 'clean_and_jerk', load });
	const shown = (records: (LogRecord | SessionRecord)[]) => blockLines(friday.blocks[blockIndex]!).map((line) => loggedText(line, blockIndex, dayLog(records, '2026-12-07'))).filter((text) => text !== undefined);

	it('names the single with no number to aim for (rules out a target load in its line)', () => {
		const line = blockLines(friday.blocks[blockIndex]!)[prescriptionIndex];
		expect(line?.text).toMatch(/^Clean and jerk/);
		expect(line?.text).not.toMatch(/\d/);
	});

	it('shows the logged weight, fractions kept, and the latest when logged twice (rules out showing 1 rep, rounding, or the older weight)', () => {
		expect(shown([single(132.5)])).toEqual(['✓ 132.5 lb']);
		expect(shown([single(135, 1), single(145, 2)])).toEqual(['✓ 145 lb']);
	});

	it('reads blank before it is reached, Skipped once a later set or the session is logged (rules out one mark for both)', () => {
		expect(shown([])).toEqual([]);
		expect(shown([set(0, 0, 5)])).toEqual([]);
		expect(shown([set(deadlift, 0, 5)])).toEqual(['Skipped']);
		expect(shown([sessionRecord()])).toEqual(['Skipped']);
	});

	it('is not Skipped when it was logged and later sets followed (rules out Skipped from later sets alone)', () => {
		expect(shown([single(135), set(deadlift, 0, 5, 1), sessionRecord()])).toEqual(['✓ 135 lb']);
	});

	it('leaves a deadlift set that was not logged blank, never Skipped (rules out Skipped on every step)', () => {
		const lines = blockLines(friday.blocks[deadlift]!);
		const log = dayLog([set(deadlift, 2, 5), sessionRecord()], '2026-12-07');
		expect(lines.map((line) => loggedText(line, deadlift, log)).slice(0, 3)).toEqual([undefined, undefined, '✓ 5']);
	});
});

describe('the CrossFit Total third attempts on the day', () => {
	const total = planWeek('12').find((s) => s.id === 'evo5-w12-mon')!;
	const blockIndex = total.blocks.findIndex((b) => b.name === 'CrossFit Total');
	const block = total.blocks[blockIndex]!;
	const thirds = block.prescriptions.flatMap((p, i) => (p.kind === 'fixedSets' && p.enterLoad ? [i] : []));
	const firstPress = block.prescriptions.findIndex((p) => p.kind === 'fixedSets' && p.movement === 'shoulder_press');
	const marks = (records: LogRecord[]) =>
		blockLines(block)
			.filter((line) => line.at?.enterLoad)
			.map((line) => loggedText(line, blockIndex, dayLog(records, '2026-12-07')));

	it('are three, and the press starts after the first (positive control)', () => {
		expect(thirds).toHaveLength(3);
		expect(firstPress).toBeGreaterThan(thirds[0]!);
	});

	it('show the weight on the lift it was typed for (rules out one weight for all three)', () => {
		expect(marks([{ ...set(blockIndex, 0, 1, 0, thirds[0]), load: 257.5 }])).toEqual(['✓ 257.5 lb', undefined, undefined]);
	});

	it('read Skipped on squat once a press set is logged, and the later two stay blank (rules out Skipped only from a later block, or on every unlogged attempt)', () => {
		expect(marks([set(blockIndex, 0, 5, 0, firstPress)])).toEqual(['Skipped', undefined, undefined]);
	});
});

describe('movementLine', () => {
	it('uses the singular for one rep and for distance, time and calories', () => {
		expect(movementLine({ movement: 'burpee', reps: 1 })).toBe('1 burpee');
		expect(movementLine({ movement: 'l_sit', seconds: 15 })).toBe('15 s L-sit');
		expect(movementLine({ movement: 'row', calories: 20 })).toBe('20 cal row');
	});
});

describe('distance and duration', () => {
	it('reads fractional miles as miles, as the plan prescribes them (rules out 322 m, 0.20 mi and floating-point tails)', () => {
		expect([0.15, 0.2, 0.25, 0.3, 1.5].map((miles) => distance(miles * 1609.344))).toEqual(['0.15 mi', '0.2 mi', '0.25 mi', '0.3 mi', '1.5 mi']);
		const bike = blockNamed('02', '2026-12-11', 'Metcon');
		expect(linesOf(bike).map((l) => l.text)).toContain('0.2 mi bike');
	});

	it('leaves track distances in meters (rules out 400 m reading as a quarter mile and 800 m as a half)', () => {
		expect([100, 200, 400, 500, 800, 1200].map(distance)).toEqual(['100 m', '200 m', '400 m', '500 m', '800 m', '1200 m']);
	});

	it('reads whole miles and whole kilometers in those units, everything else in meters', () => {
		expect([1609, 3219, 10000, 5000, 400, 1500].map(distance)).toEqual(['1 mi', '2 mi', '10 km', '5 km', '400 m', '1500 m']);
	});

	it('reads whole minutes in minutes, everything else in seconds', () => {
		expect([600, 120, 90, 45].map(duration)).toEqual(['10 min', '2 min', '90 s', '45 s']);
	});
});
