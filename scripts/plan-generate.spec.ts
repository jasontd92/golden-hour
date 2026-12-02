import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PlanInputs } from '#lib/domain/evolution.ts';
import { isHardSession, PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { wendlerSet } from '#lib/domain/strength.ts';
import { blockText } from './plan-fixes.ts';
import { planDir, readInputs, renderPlan } from './plan-generate.ts';
import { generatePlan } from './plan-sessions.ts';

const inputs = readInputs();
const weekFile = (week: number) => `week-${String(week).padStart(2, '0')}`;
const weekNumbers = Array.from({ length: 13 }, (_, i) => i + 1);
const committed = weekNumbers.map((n) => PlanWeek.parse(JSON.parse(readFileSync(path.join(planDir, `${weekFile(n)}.json`), 'utf8'))));
const sessions = committed.flat();
const on = (date: string) => sessions.find((s) => s.date === date);

interface SignedDay {
	id: string;
	date: string;
	header: string;
	body: string;
	signedBy: string[];
}

function signedDays(week: number): SignedDay[] {
	const markdown = readFileSync(`team/evo5/weeks/${weekFile(week)}.md`, 'utf8');
	return markdown.split(/^## /m).flatMap((section): SignedDay[] => {
		const header = section.split('\n')[0] ?? '';
		const day = /^(Mon|Tue|Wed|Thu|Fri|Sat) (\d\d-\d\d)/.exec(header);
		if (!day?.[1] || !day[2]) return [];
		return [
			{
				id: `evo5-w${String(week).padStart(2, '0')}-${day[1].toLowerCase()}`,
				date: `${/^1[12]/.test(day[2]) ? 2026 : 2027}-${day[2]}`,
				header,
				body: section,
				signedBy: /^Signed: (.+)$/m.exec(section)?.[1]?.split(', ') ?? []
			}
		];
	});
}

const restDays = ['evo5-w01-mon', 'evo5-w12-tue', 'evo5-w12-fri', 'evo5-w13-wed', 'evo5-w13-fri'];
const allDays = weekNumbers.flatMap(signedDays);
const trainingDays = allDays.filter((d) => !restDays.includes(d.id));

type Lift = 'squat' | 'press' | 'dl';
type TrainingMaxes = Record<Lift, readonly [number, number, number]>;
const planned: TrainingMaxes = { squat: [215, 225, 235], press: [135, 140, 145], dl: [280, 290, 300] };
const lifts = { back_squat: 'squat', shoulder_press: 'press', deadlift: 'dl' } as const;

function signedSets(body: string, maxes: TrainingMaxes): string[][] {
	const load = (pct: string, lift: string, cycle: string) => Math.round((Number(pct) * (maxes[lift as Lift][Number(cycle) - 1] ?? 0)) / 5 + 1e-9) * 5;
	const formula = String.raw`\{\{MROUND\(([\d.]+)\*TM_(squat|press|dl)_c(\d),5\)\}\}`;
	const main = /^\*\*Main.*$/m.exec(body)?.[0] ?? '';
	const straight = [...main.matchAll(new RegExp(String.raw`(\d) @ ${formula}`, 'g'))].map((m) => `${load(m[2]!, m[3]!, m[4]!)}x${m[1]}`);
	const record = [...main.matchAll(new RegExp(String.raw`PR set @ ${formula}: at least (\d)`, 'g'))].map((m) => `${load(m[1]!, m[2]!, m[3]!)}x${m[4]}+`);
	const test = [...main.matchAll(new RegExp(String.raw`${formula} for reps, stop at (\d)`, 'g'))].map((m) => `${load(m[1]!, m[2]!, m[3]!)}x${m[4]}`);
	const backOff = new RegExp(String.raw`^\*\*FSL:\*\* (\d)x5 @ ${formula}`, 'm').exec(body);
	const mainSets = [...straight, ...record, ...test];
	return [
		...(mainSets.length > 0 ? [mainSets] : []),
		...(backOff ? [Array<string>(Number(backOff[1])).fill(`${load(backOff[2]!, backOff[3]!, backOff[4]!)}x5`)] : [])
	];
}

const plannedSets = (session: PlanSession | undefined) =>
	(session?.blocks ?? []).flatMap((b) =>
		b.prescriptions.flatMap((p) => (p.kind === 'percentSets' ? [p.sets.map((s) => `${wendlerSet(p.trainingMax, s.pct)}x${s.reps}${s.amrap ? '+' : ''}`)] : []))
	);

function trainingMaxesOf(plan: readonly PlanWeek[]): TrainingMaxes {
	const found: Record<Lift, number[]> = { squat: [], press: [], dl: [] };
	for (const [i, week] of plan.entries()) {
		if (i > 10) continue;
		for (const p of week.flatMap((s) => s.blocks.flatMap((b) => b.prescriptions))) {
			if (p.kind === 'percentSets') found[lifts[p.lift as keyof typeof lifts]][i < 3 ? 0 : i < 7 ? 1 : 2] = p.trainingMax;
		}
	}
	return found as unknown as TrainingMaxes;
}

const withInputs = (change: Partial<PlanInputs>) => generatePlan(PlanInputs.parse({ ...inputs, ...change }));

it('committed plan/ is what the generator makes, byte for byte (rules out hand edits and stale files)', () => {
	const rendered = renderPlan(inputs);
	for (const [name, content] of Object.entries(rendered)) expect(content, name).toBe(readFileSync(path.join(planDir, name), 'utf8'));
	const weeks = (names: string[]) => names.filter((n) => n.startsWith('week-')).toSorted();
	expect(weeks(readdirSync(planDir)), 'no week file left from the 17-week plan').toEqual(weeks(Object.keys(rendered)));
});

describe('the plan follows the signed weeks', () => {
	it('reads every day of the markdown (positive control: 78 days, five of them rest)', () => {
		expect(allDays).toHaveLength(13 * 6);
		expect(allDays.filter((d) => restDays.includes(d.id))).toHaveLength(5);
	});

	it('has one session per signed training day, on its date, with its id, and none on a rest day (rules out a made-up Mon 11-30)', () => {
		expect(sessions.map((s) => [s.id, s.date])).toEqual(trainingDays.map((d) => [d.id, d.date]));
		expect(sessions[0]?.date).toBe('2026-12-01');
		expect(sessions.at(-1)?.date).toBe('2027-02-27');
		expect(new Set(sessions.map((s) => s.id)).size).toBe(sessions.length);
	});

	it('carries the signatures of its day, in order (rules out signing with the piece authors or the weekly signer)', () => {
		expect(sessions.map((s) => [s.id, s.signedBy])).toEqual(trainingDays.map((d) => [d.id, d.signedBy]));
	});

	it('is hard, or at the rec center, exactly when the signed day says so', () => {
		expect(sessions.map((s) => [s.id, isHardSession(s), s.location])).toEqual(
			trainingDays.map((d) => [d.id, d.header.includes('HARD'), d.header.includes('rec center') ? 'rec' : 'home'])
		);
	});

	it('opens Tue 12-01 with press 90/100/115 x5, then 3x5 at 90', () => {
		expect(plannedSets(on('2026-12-01'))).toEqual([['90x5', '100x5', '115x5'], ['90x5', '90x5', '90x5']]);
	});

	it('has the sets, reps and loads of every Main and FSL line (rules out a wrong cycle, percentage, set count or PR set)', () => {
		const lifting = trainingDays.filter((d) => !d.id.startsWith('evo5-w12') && signedSets(d.body, planned).length > 0);
		expect(lifting).toHaveLength(11 * 3 - 1);
		for (const day of lifting) expect(plannedSets(on(day.date)), day.id).toEqual(signedSets(day.body, planned));
		const others = trainingDays.filter((d) => !d.id.startsWith('evo5-w12') && !lifting.includes(d));
		for (const day of others) expect(plannedSets(on(day.date)), day.id).toEqual([]);
	});

	it("gives each PR set its minimum, its target from November's max and the rep left in the tank (rules out one target for every lift, or the old line)", () => {
		const target = (date: string) =>
			on(date)?.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'freeText' && p.text.startsWith('Last set') ? [p.text] : [])));
		const line = (least: number, stop: number) => [
			`Last set: at least ${least}, stop at ${stop}, or sooner with one rep left in the tank. The target is a stopping point, not a requirement. Log load and reps.`
		];
		expect(['2027-01-25', '2027-01-26', '2027-02-01', '2027-02-02', '2027-02-05'].map(target)).toEqual([line(3, 7), line(3, 7), line(1, 4), line(1, 5), line(1, 6)]);
		expect(target('2027-01-29')).toEqual([]);
		expect(JSON.stringify(committed)).not.toContain('reps ends it');
	});

	it('runs the miles of every easy and long run at the 10:04 ceiling (rules out the 30-day cap replacing the distance)', () => {
		const runs = trainingDays.flatMap((d) => {
			const miles = /^\*\*Prescription:\*\* (?:`\{\{MIN\(([\d.]+), ?1\.10\*longest_30d\)\}\}`|([\d.]+)) mi easy/m.exec(d.body);
			return miles ? [{ ...d, miles: miles[1] ?? miles[2], capped: miles[1] !== undefined }] : [];
		});
		expect(runs.length).toBeGreaterThan(20);
		// why: r1 fixes split long face lines, so the 30-day cap may be its own face line in the run's block rather than in the miles line
		for (const run of runs) {
			const faces = on(run.date)?.blocks.map((b) => b.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [p.text] : []))) ?? [];
			const isMiles = (l: string) => l.startsWith(`${run.miles} mi easy, no faster than 10:04/mi`) || l.includes(`: ${run.miles} mi easy, no faster than 10:04/mi`);
			const face = faces.find((lines) => lines.some(isMiles));
			expect(face, run.id).toBeDefined();
			expect(face?.some((l) => l.includes('10% past your longest run of the last 30 days')), run.id).toBe(run.capped);
		}
	});

	it('floors the pull-up ladder to its share of 13 (rules out rounding up)', () => {
		const ladders = trainingDays.flatMap((d) => {
			const ladder = /^(\d) x \{\{FLOOR\(([\d.]+)\*PU,1\)\}\} strict/m.exec(d.body);
			return ladder ? [{ ...d, sets: Number(ladder[1]), reps: Math.floor(Number(ladder[2]) * 13) }] : [];
		});
		expect(ladders.length).toBeGreaterThanOrEqual(9);
		for (const { id, date, sets, reps } of ladders) {
			const work = on(date)?.blocks.flatMap((b) => b.prescriptions);
			expect(work, id).toContainEqual({ kind: 'fixedSets', movement: 'pull_up', sets, reps });
		}
	});

	it('runs the 12-03 easy run as 2.5 mi in a 28 min block, in a 45 min session (rules out the old 1.5 mi, a block that keeps its old 17 min, or a session total that ignores them)', () => {
		const thursday = on('2026-12-03');
		const run = thursday?.blocks.find((b) => b.name === 'Easy run');
		expect(run?.minutes).toBe(28);
		expect(run?.prescriptions[0]).toEqual({ kind: 'freeText', text: '2.5 mi easy, no faster than 10:04/mi. First 10 min slower, as the warm-up.' });
		expect(thursday?.blocks.reduce((sum, b) => sum + b.minutes, 0)).toBe(45);
	});

	describe('the 12-04 clean and jerk single', () => {
		const friday = on('2026-12-04');
		const block = (name: string) => friday?.blocks.find((b) => b.name === name);
		const face = (name: string) => block(name)?.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [p.text] : [])) ?? [];

		// why: r1 added deadlift back-off sets, 3 × 5 at 180, so Deadlift is 14 min and the session 50
		it('is its own 12 min block straight before a 14 min Deadlift, under the same title, in a 50 min session (rules out appending it after the main sets, double-counting its minutes or retitling the day)', () => {
			expect(friday).toMatchObject({ id: 'evo5-w01-fri', title: 'Deadlift + Metcon' });
			expect(friday?.blocks.map((b) => [b.name, b.minutes])).toEqual([
				['Warm-up', 10],
				['Clean and jerk single', 12],
				['Deadlift', 14],
				['Metcon', 9],
				['Cool-down', 5]
			]);
			expect(friday?.blocks.reduce((sum, b) => sum + b.minutes, 0)).toBe(50);
		});

		it('is no longer inside Deadlift, on its face or behind More; Deadlift holds only its main sets and the 3 × 5 at 180 back-off sets (rules out copying the paragraph instead of moving it)', () => {
			expect(block('Deadlift')).toBeDefined();
			expect(JSON.stringify(block('Deadlift'))).not.toMatch(/clean.and.jerk|empty bar/i);
			const sets = block('Deadlift')?.prescriptions.flatMap((p) => (p.kind === 'percentSets' ? [[p.lift, p.sets.map((s) => [s.pct, s.reps])]] : []));
			expect(sets).toEqual([
				['deadlift', [[0.65, 5], [0.75, 5], [0.85, 5]]],
				['deadlift', [[0.65, 5], [0.65, 5], [0.65, 5]]]
			]);
			expect(blockText(block('Deadlift')!)).toContain('WORK 3 × 5 at 180');
		});

		it('says on its face that a day still unwell is dropped, not made up (rules out the line only behind More, or only the session check)', () => {
			expect(face('Clean and jerk single')).toContain('Still unwell: rest the whole session; dropped, not made up.');
		});

		it('has the clean-or-not line on the face of Deadlift (rules out the line only on the press day, or behind More)', () => {
			expect(face('Deadlift')).toContain('Log every set as clean or not. One missed or ugly rep: the next training max does not rise.');
		});

		it('is one set of one rep whose weight is entered, and the only such step outside the CrossFit Total (rules out build-up sets, or weights left blank on other lifts)', () => {
			const entered = sessions.flatMap((s) => s.blocks.flatMap((b) => b.prescriptions.flatMap((p) => ('enterLoad' in p && p.enterLoad ? [[s.id, b.name, p]] : []))));
			const single = (movement: string, caption: string) => ({ kind: 'fixedSets', movement, sets: 1, reps: 1, enterLoad: true, caption });
			expect(entered).toEqual([
				['evo5-w01-fri', 'Clean and jerk single', single('clean_and_jerk', 'Last sound single')],
				...['back_squat', 'shoulder_press', 'deadlift'].map((lift) => ['evo5-w12-mon', 'CrossFit Total', single(lift, 'Attempt 3')])
			]);
		});

		it('gets no target from a measured clean and jerk, and moves no training max (rules out a prefilled number from the inputs)', () => {
			const measured = withInputs({ cleanAndJerk: 185 });
			const single = measured[0]?.find((s) => s.date === '2026-12-04')?.blocks.find((b) => b.name === 'Clean and jerk single');
			expect(single).toEqual(block('Clean and jerk single'));
			expect(JSON.stringify(single)).not.toContain('185');
			expect(trainingMaxesOf(measured)).toEqual(planned);
		});
	});

	it('keeps the condition on the Week 10 press Joker: only after 3 or more clean, fast reps (rules out an unconditional max single)', () => {
		const press = on('2027-02-02')?.blocks.find((b) => b.name === 'Shoulder press');
		const joker = JSON.stringify(press);
		expect(joker).toContain('Joker');
		// why: Wendler's r1 fix shortened "3 or more" to "3+" on its own face line
		expect(press?.prescriptions).toContainEqual({ kind: 'freeText', text: 'Only if the PR set (last set, for extra reps) was 3+ clean, fast reps and the shoulders are fresh.' });
	});

	it.each([
		['2026-12-04', 'forTime', [['bike', 402.336], ['push_press', 8], ['pull_up', 5]]],
		['2026-12-07', 'forTime', [['thruster', 21], ['pull_up', 21], ['thruster', 15], ['pull_up', 15], ['thruster', 9], ['pull_up', 9]]],
		['2026-12-18', 'forTime', [['run', 241.4016], ['pull_up', 6], ['push_press', 10]]],
		['2027-01-15', 'forTime', [['burpee', 8], ['push_press', 8], ['bike', 241.4016]]],
		['2027-01-29', 'forTime', [['run', 241.4016], ['pull_up', 4], ['push_press', 8]]],
		['2027-02-01', 'forTime', [['row', 500], ['sit_up', 25], ['run', 400], ['push_up', 15]]],
		['2027-02-08', 'intervals', [['thruster', 60], ['sdhp', 60], ['box_jump', 60], ['push_press', 60], ['burpee', 60]]],
		['2027-02-27', 'forTime', [['clean_and_jerk', 30]]]
	])('%s has the signed metcon (rules out a metcon keyed to the wrong day or week)', (date, kind, movements) => {
		const work = on(date)?.blocks.find((b) => b.kind === 'metcon')?.prescriptions.find((p) => p.kind === kind);
		const amounts = work && 'movements' in work ? work.movements.map((m) => [m.movement, 'reps' in m ? m.reps : 'meters' in m ? m.meters : 'seconds' in m ? m.seconds : m.calories]) : [];
		expect(amounts).toEqual(movements);
	});
});

describe('training maxes', () => {
	it('start at 85% of the 1RM floored to 5 lb and add 10/5/10 per cycle when every rep is made', () => {
		expect(trainingMaxesOf(committed)).toEqual(planned);
		expect(trainingMaxesOf(withInputs({ maxes: { squat: 259, press: 164, dl: 339 } }))).toEqual({ squat: [220, 230, 240], press: [135, 140, 145], dl: [285, 295, 305] });
	});

	it('hold the lift, and only that lift, whose Leader 1 rep was missed (rules out holding all three or skipping the next raise)', () => {
		const plan = withInputs({ missedRepInCycle1: { squat: true, press: false, dl: false } });
		expect(trainingMaxesOf(plan)).toEqual({ ...planned, squat: [215, 215, 225] });
	});

	it('hold cycle 3 after a missed Leader 2 rep, even when the week 7 test passes', () => {
		const plan = withInputs({ missedRepInCycle2: { squat: false, press: true, dl: false }, testReps: { squat: 5, press: 5, dl: 5 } });
		expect(trainingMaxesOf(plan)).toEqual({ ...planned, press: [135, 140, 140] });
	});

	it('cut to 90% floored to 5 lb under 3 reps in week 7, and raise at exactly 3 (rules out ≤ 3 and cutting a blank)', () => {
		const plan = withInputs({ testReps: { squat: 2, press: 3, dl: 0 } });
		expect(trainingMaxesOf(plan)).toEqual({ squat: [215, 225, 200], press: [135, 140, 145], dl: [280, 290, 260] });
	});

	it('reach the loads: the week 8 signed sets follow the cut training max', () => {
		const plan = withInputs({ testReps: { squat: 2, press: 5, dl: 5 } });
		const monday = plan[7]?.[0];
		const day = allDays.find((d) => d.id === 'evo5-w08-mon');
		expect(plannedSets(monday)).toEqual(signedSets(day?.body ?? '', { ...planned, squat: [215, 225, 200] }));
	});
});

describe('no coach shorthand in plan/', () => {
	const shorthand =
		/\{\{|\}\}|§|\[[A-Z]|\b(?:INFERENCE|SECONDARY|FSL|TMs?|PRO|e1RM|CFT|FGB|C&J|CJ|GRACE|FRAN|DIANE|ROW5K|BIKE2|DIP|LSIT|PU|P10k|T10k|T400|Tmile|MI3|MROUND|FLOOR|ISBLANK|undefined|NaN)\b|\bMI #3|\bW\d+\b|\b[A-Za-z]\w*_\w+|\bagree-|\bshape\b|\*\*|`/;
	const spoken = new Set(['title', 'why', 'label', 'name', 'notes', 'text']);

	function texts(value: unknown, key = ''): string[] {
		if (typeof value === 'string') return spoken.has(key) ? [value] : [];
		if (Array.isArray(value)) return value.flatMap((v) => texts(v, key));
		if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => texts(v, k));
		return [];
	}

	const leaks = (plan: unknown) => texts(plan).filter((t) => shorthand.test(t));

	it.each(['FSL 3x5', 'TM holds', "5's PRO", 'Log e1RM', '{{PU}}', '§8', 'easy [INFERENCE]', 'TM_squat_c1', 'set ROW_W1', 'longest_30d', 'log as CJ', 'as W2'])('the check sees %s (positive control)', (text) => {
		expect(leaks([{ text }])).toEqual([text]);
	});

	it('reads the text of every block (positive control: the source weeks leak on every week)', () => {
		expect(texts(committed).length).toBeGreaterThan(1000);
		for (const n of weekNumbers) expect(readFileSync(`team/evo5/weeks/${weekFile(n)}.md`, 'utf8')).toMatch(shorthand);
	});

	it('reaches no text in the committed plan', () => {
		expect(leaks(committed)).toEqual([]);
	});

	it('reaches no text once the baselines are measured (rules out formulas that were only hidden while blank)', () => {
		const measured = withInputs({ mileSeconds: 360, cleanAndJerk: 185, handstandPushUps: 8, ringDips: 12, lSitSeconds: 25, testReps: { squat: 2, press: 4, dl: 5 } });
		expect(leaks(measured)).toEqual([]);
		expect(JSON.stringify(measured)).toContain('44.7 s');
	});
});
