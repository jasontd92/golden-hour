import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PlanInputs } from '#lib/domain/evolution.ts';
import { isHardSession, sessionMinutes, type Block, type PlanSession, type PlanWeek } from '#lib/domain/plan.ts';
import { RulesPage } from '#lib/domain/rules.ts';
import { runLines } from '#lib/features/log/session-step.ts';
import { readInputs } from './plan-generate.ts';
import { generatePlan } from './plan-sessions.ts';

const inputs = readInputs();
const none = { squat: null, press: null, dl: null };
const withInputs = (change: Partial<PlanInputs>) => generatePlan(PlanInputs.parse({ ...inputs, ...change }));
const base = withInputs({});
const sessions = base.flat();
const find = (plan: PlanWeek[], id: string): PlanSession => {
	const found = plan.flat().find((s) => s.id === id);
	if (!found) throw new Error(`no session ${id}`);
	return found;
};
const face = (block: Block) => block.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [p.text] : []));
const blockOf = (plan: PlanWeek[], id: string, name: string): Block => {
	const found = find(plan, id).blocks.find((b) => b.name === name);
	if (!found) throw new Error(`no block ${name} on ${id}`);
	return found;
};
const work = (plan: PlanWeek[], id: string) => find(plan, id).blocks.flatMap(face).join('\n');

describe('names the athlete has to know', () => {
	// why: the generator writes the first form and signed r1 fixes reword it in some sessions (w07 Joker, w10 Tue); the claim is where and how often a name is explained, so either signed form counts, nothing else in brackets does
	const explanations = {
		'PR set': ['(last set for extra reps up to a target)', '(last set, for extra reps)'],
		Joker: ['(one extra heavier single)', '(extra heavier single)']
	} as const;
	const explainedBy = (name: keyof typeof explanations, mark: string | undefined) => (explanations[name] as readonly string[]).includes(mark ?? '');
	const blockText = (s: PlanSession) => s.blocks.flatMap((b) => [...face(b), ...(b.detail ?? []).map((d) => d.text)]);
	const uses = (name: string) => sessions.filter((s) => blockText(s).some((t) => new RegExp(String.raw`\b${name}\b`).test(t)));

	it.each(['PR set', 'Joker'] as const)("%s is explained at its first use in a session's blocks and never again there (rules out explaining every use, or only once per block or plan)", (name) => {
		expect(uses(name).length).toBeGreaterThan(2);
		for (const session of uses(name)) {
			const all = blockText(session).join('\n');
			const marks = [...all.matchAll(new RegExp(String.raw`\b${name}\b( \([^)]*\))?`, 'g'))];
			expect(explainedBy(name, marks[0]?.[1]?.trim()), `${session.id}: first use "${marks[0]?.[0]}"`).toBe(true);
			expect(marks.slice(1).filter((m) => m[1] !== undefined), session.id).toEqual([]);
		}
	});

	it.each(['PR set', 'Joker'] as const)('%s is explained in Why this session, at its first use there, only when no block uses the name (rules out spending the explanation on Why, leaving a Why-only name unexplained, or one check for both names)', (name) => {
		const named = new RegExp(String.raw`\b${name}\b( \([^)]*\))?`, 'g');
		const inBlocks = new Set(uses(name).map((s) => s.id));
		const whys = sessions.map((s) => ({ id: s.id, marks: [...s.why.matchAll(named)].map((m) => m[1]?.trim()) })).filter((w) => w.marks.length > 0);
		const whyOnly = whys.filter((w) => !inBlocks.has(w.id));
		expect(whyOnly.map((w) => w.id)).toEqual(name === 'Joker' ? ['evo5-w10-mon', 'evo5-w10-fri'] : ['evo5-w10-thu', 'evo5-w10-sat']);
		for (const { id, marks } of whyOnly) expect(marks, id).toEqual([explanations[name][0], ...marks.slice(1).map(() => undefined)]);
		for (const { id, marks } of whys.filter((w) => inBlocks.has(w.id))) expect(marks, id).toEqual(marks.map(() => undefined));
	});

	it.each(['PR set', 'Joker'] as const)('every session naming %s explains it exactly once, wherever the text is (rules out once in blocks and again in Why or a note)', (name) => {
		const naming = sessions.map((s) => [s.id, JSON.stringify(s)] as const).filter(([, all]) => new RegExp(String.raw`\b${name}\b`).test(all));
		expect(naming.length).toBeGreaterThan(5);
		const count = (all: string) => explanations[name].reduce((sum, meaning) => sum + all.split(`${name} ${meaning}`).length - 1, 0);
		expect(naming.filter(([, all]) => count(all) !== 1).map(([id]) => id)).toEqual([]);
	});

	it('Leader, Anchor and 5/3/1 week reach no plan text, while the signed weeks do say them (rules out dropping the check with the words)', () => {
		const coachNames = /\bLeader\b|\bAnchor\b|5\/3\/1/;
		const signed = Array.from({ length: 13 }, (_, i) => readFileSync(`team/evo5/weeks/week-${String(i + 1).padStart(2, '0')}.md`, 'utf8')).join('\n');
		for (const word of ['Leader', 'Anchor', '5/3/1 week']) expect(signed).toContain(word);
		expect(sessions.filter((s) => coachNames.test(JSON.stringify(s))).map((s) => s.id)).toEqual([]);
	});
});

describe('the week 7 test and the loads that follow it', () => {
	const liftIn = { squat: 'Back squat', press: 'Shoulder press', dl: 'Deadlift' } as const;
	const line = 'Projected: assumes the Week 7 test passes. Test missed or no result entered: do not lift these loads; the training max stays until it is entered.';
	const projected = (plan: PlanWeek[]) => plan.flat().flatMap((s) => s.blocks.flatMap((b) => face(b).filter((t) => t.startsWith('Projected')).map((t) => [s.week, b.name, t] as const)));
	const expected = (lifts: string[]) => [8, 9, 10, 11].flatMap((week) => lifts.map((name) => [week, name, line]));

	it('is five reps at 100%, not a set for as many as possible (rules out a plus sign on the test set)', () => {
		const tests = find(base, 'evo5-w07-mon').blocks.concat(find(base, 'evo5-w07-tue').blocks, find(base, 'evo5-w07-fri').blocks).flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'percentSets' ? [p.sets] : [])));
		expect(tests.map((sets) => sets.at(-1))).toEqual(Array(3).fill({ pct: 1, reps: 5, amrap: false }));
	});

	it('says on every lift block of weeks 8-11, and nowhere else, that the loads are projected and not to be lifted (rules out week 8 only, or a line behind More)', () => {
		expect(projected(base)).toEqual(expected(Object.values(liftIn)));
	});

	it.each(['squat', 'press', 'dl'] as const)('once %s has a result, a number, a fail or skipped, the line leaves that lift only (rules out treating 0 or skipped as blank, or one result clearing all lifts)', (lift) => {
		const left = Object.values(liftIn).filter((name) => name !== liftIn[lift]);
		for (const result of [5, 0, 'skipped'] as const) expect(projected(withInputs({ testReps: { ...none, [lift]: result } })), String(result)).toEqual(expected(left));
	});
});

describe('training maxes after a gap or a skipped test', () => {
	const lift = { squat: 'back_squat', press: 'shoulder_press', dl: 'deadlift' } as const;
	const cycles = (plan: PlanWeek[], key: keyof typeof lift) =>
		[[1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11]].map((weeks) => [
			...new Set(
				plan
					.flat()
					.filter((s) => weeks.includes(s.week))
					.flatMap((s) => s.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'percentSets' && p.lift === lift[key] ? [p.trainingMax] : []))))
			)
		]);

	it('a skipped test keeps the training max, a blank one is projected to rise (rules out reading skipped as blank, or as a fail)', () => {
		expect(cycles(withInputs({ testReps: { squat: 'skipped', press: null, dl: 'skipped' } }), 'squat')).toEqual([[215], [225], [225]]);
		expect(cycles(withInputs({ testReps: { squat: 'skipped', press: null, dl: 'skipped' } }), 'press')).toEqual([[135], [140], [145]]);
	});

	it.each([
		[1, 190, [[190], [200], [210]]],
		[2, 190, [[215], [190], [200]]],
		[3, 190, [[215], [225], [190]]]
	] as const)('a returning max replaces cycle %i and later cycles build on it, for that lift only (rules out capping one week, replacing every cycle, or raising from the uncut max)', (cycle, pounds, squat) => {
		const plan = withInputs({ returnTrainingMax: { ...none, squat: { cycle, pounds } } });
		expect(cycles(plan, 'squat')).toEqual(squat);
		expect(cycles(plan, 'press')).toEqual([[135], [140], [145]]);
		expect(cycles(plan, 'dl')).toEqual([[280], [290], [300]]);
	});

	it('holds, skips and fails apply to the returning max (rules out a fail cut from the uncut max)', () => {
		const cut = { returnTrainingMax: { ...none, squat: { cycle: 2 as const, pounds: 190 } } };
		expect(cycles(withInputs({ ...cut, testReps: { ...none, squat: 2 } }), 'squat')).toEqual([[215], [190], [170]]);
		expect(cycles(withInputs({ ...cut, testReps: { ...none, squat: 'skipped' } }), 'squat')).toEqual([[215], [190], [190]]);
	});
});

describe('the order of two Tuesdays', () => {
	it('week 2 is press main sets 11, handstand push-up max 8, back-off 3 x 5 for 6, then Accessory (rules out back-off inside the press block, or its minutes counted twice)', () => {
		const day = find(base, 'evo5-w02-tue');
		expect(day.blocks.map((b) => [b.name, b.minutes])).toEqual([
			['Warm-up', 10],
			['Shoulder press', 11],
			['Handstand push-up max', 8],
			['Back-off sets', 6],
			['Accessory', 12],
			['Cool-down', 5]
		]);
		const sets = (name: string) => blockOf(base, day.id, name).prescriptions.flatMap((p) => (p.kind === 'percentSets' ? [p.sets.map((s) => `${s.pct}x${s.reps}`)] : []));
		expect(sets('Shoulder press')).toEqual([['0.7x5', '0.8x5', '0.9x5']]);
		expect(sets('Back-off sets')).toEqual([['0.7x5', '0.7x5', '0.7x5']]);
		expect(sessions.filter((s) => s.blocks.some((b) => b.name === 'Back-off sets')).map((s) => s.id)).toEqual([day.id]);
	});

	it('week 7 ends its work with an optional Accessory outside the 54 minutes, the only optional block (rules out dropping it, placing it before the run, or counting its 8 minutes)', () => {
		const day = find(base, 'evo5-w07-tue');
		expect(day.blocks.map((b) => b.name)).toEqual(['Warm-up', 'Shoulder press', 'Pull-ups', 'Easy run', 'Accessory', 'Cool-down']);
		expect(sessionMinutes(day)).toBe(54);
		expect(day.blocks.reduce((sum, b) => sum + b.minutes, 0)).toBe(62);
		expect(sessions.flatMap((s) => s.blocks.filter((b) => b.optional).map((b) => [s.id, b.name]))).toEqual([[day.id, 'Accessory']]);
	});
});

describe('the CrossFit Total', () => {
	const movements = { squat: 'back_squat', press: 'shoulder_press', dl: 'deadlift' } as const;
	type Lift = keyof typeof movements;
	function total(lift: Lift, change: Partial<PlanInputs>) {
		const { prescriptions } = blockOf(withInputs(change), 'evo5-w12-mon', 'CrossFit Total');
		const sets = prescriptions.flatMap((p) => (p.kind === 'fixedSets' && p.movement === movements[lift] ? [p] : []));
		const caps = prescriptions.flatMap((p) => (p.kind === 'freeText' && p.text.startsWith('Attempt 3') ? [Number(/up to (\d+)/.exec(p.text)?.[1])] : []));
		return { sets: sets.map((s) => [s.load, s.reps]), third: sets.at(-1), cap: caps[Object.keys(movements).indexOf(lift)] };
	}
	const loads = (...six: number[]) => [5, 3, 1, 1, 1, 1].map((reps, i) => [six[i], reps]);

	it.each([
		['squat', loads(100, 155, 190, 210, 230, 245), 260],
		['press', loads(65, 95, 120, 135, 145, 155), 165],
		['dl', loads(135, 200, 250, 280, 300, 325), 340]
	] as const)('%s from November: ramp 40/60/75/83%%, attempts 90 and 97%%, then one entered single captioned Attempt 3 (rules out attempts in the ramp, or a prescribed third)', (lift, six, cap) => {
		const { sets, third, cap: shown } = total(lift, {});
		expect(sets).toEqual([...six, [undefined, 1]]);
		expect(third).toEqual({ kind: 'fixedSets', movement: movements[lift], sets: 1, reps: 1, enterLoad: true, caption: 'Attempt 3' });
		expect(shown).toBe(cap);
	});

	it('a better PR set raises the estimate and a worse one does not lower it (rules out always using the PR set)', () => {
		const better = total('squat', { bestPrSet: { ...none, squat: { load: 225, reps: 9 } } });
		expect([better.sets.slice(0, 6), better.cap]).toEqual([loads(115, 175, 220, 245, 265, 285), 305]);
		const worse = total('squat', { bestPrSet: { ...none, squat: { load: 190, reps: 3 } } });
		expect([worse.sets.slice(0, 6), worse.cap]).toEqual([loads(100, 155, 190, 210, 230, 245), 260]);
	});

	it('a lift that failed week 7 uses its PR set though November is larger (rules out November as a floor after a fail)', () => {
		const { sets, cap } = total('squat', { testReps: { ...none, squat: 2 }, bestPrSet: { ...none, squat: { load: 200, reps: 5 } } });
		expect([sets.slice(0, 6), cap]).toEqual([loads(95, 140, 175, 195, 210, 225), 240]);
	});

	it('a failed lift with no PR set uses its cut training max over 0.85, and gets no November + 5 (rules out the uncut max, or + 5 always)', () => {
		const { sets, cap } = total('squat', { testReps: { ...none, squat: 2 } });
		expect([sets.slice(0, 6), cap]).toEqual([loads(95, 140, 175, 195, 210, 230), 245]);
	});

	it.each([
		['0 reps fails', 0, 245],
		['3 reps passes', 3, 260],
		['a skipped test does not fail', 'skipped', 260]
	] as const)('%s (rules out reading 0 as blank, 3 as a fail or skipped as a fail)', (_name, squat, cap) => {
		expect(total('squat', { testReps: { ...none, squat } }).cap).toBe(cap);
	});

	it('gives November + 5 to a failed lift whose PR set reached November, and not at a hundredth of a pound under (rules out keying + 5 to the fail alone)', () => {
		const failed = (load: number, reps: number) => total('press', { testReps: { ...none, press: 1 }, bestPrSet: { ...none, press: { load, reps } } }).cap;
		expect([failed(155, 1), failed(150, 2)]).toEqual([165, 160]);
	});

	it('caps press and deadlift at 5% and squat at 7.5% above attempt 2, floored to 5 lb (rules out one growth, or rounding to nearest)', () => {
		const best = { squat: { load: 225, reps: 9 }, press: { load: 150, reps: 10 }, dl: { load: 330, reps: 5 } };
		expect((['squat', 'press', 'dl'] as const).map((lift) => total(lift, { bestPrSet: best }).cap)).toEqual([305, 200, 390]);
	});
});

describe('measured runs change paces on their day and after', () => {
	const mile = withInputs({ mileSeconds: 360 });
	const sprint = withInputs({ run400Week8Seconds: 64 });
	const meters = (distance: number, mileSeconds: number) => `${Math.round((distance * mileSeconds * 10) / 1609.34) / 10} s`;
	const estimate = 70 * (1609.34 / 400) ** (Math.log(3183 / 70) / Math.log(25));

	it('a measured mile leaves weeks 1-4 alone and reaches every later mile pace (rules out changing its own test day, or only the next week)', () => {
		expect(mile.slice(0, 4)).toEqual(base.slice(0, 4));
		expect(work(mile, 'evo5-w06-wed')).toContain(`600 in ${meters(600, 360)}`);
		expect(work(mile, 'evo5-w12-wed')).toContain(`4 x 200 m in ${meters(200, 360)}`);
		// why: r1 reworded the retest's opening lap as "First 400 in"
		expect(work(mile, 'evo5-w13-thu')).toContain(`First 400 in ${meters(400, 360)}`);
		expect(work(base, 'evo5-w06-wed')).toContain(`600 in ${meters(600, estimate)}`);
		expect(work(mile, 'evo5-w10-wed')).toContain('500 in 99.7 s');
		expect(work(mile, 'evo5-w10-wed')).toContain('100 in 17.5 s');
	});

	it('the week 8 400 changes 400 paces from week 9, not weeks 1-8 (rules out changing the test it came from)', () => {
		expect(sprint.slice(0, 8)).toEqual(base.slice(0, 8));
		expect(work(sprint, 'evo5-w10-wed')).toContain('100 in 16 s');
		expect(work(sprint, 'evo5-w13-sat')).toContain('First 200 in 32 s');
	});

	it('the week 8 400 never moves the mile estimate (rules out a faster 400 refiguring the fatigue factor)', () => {
		for (const id of ['evo5-w12-wed', 'evo5-w13-thu']) expect(find(sprint, id), id).toEqual(find(base, id));
		expect(work(sprint, 'evo5-w10-wed')).toContain(`500 in ${Math.round(2500 * (estimate / 1609.34 + 64 / 400)) / 10} s`);
	});

	const mileLine = 'Estimate: your measured mile is not entered';
	const sprintLine = 'Uses 70 s: your Week 8 400 is not entered';
	const estimates = (lines: string[]) => lines.filter((t) => t === mileLine || t === sprintLine);
	const anywhere = (plan: PlanWeek[], text: string) => plan.flat().filter((s) => JSON.stringify(s).includes(text)).map((s) => s.id);

	it('the estimate lines show on the named days until that run is entered (rules out one input clearing both, or a line on the test itself)', () => {
		const mileDays = ['evo5-w06-wed', 'evo5-w10-wed', 'evo5-w12-wed', 'evo5-w13-thu'];
		const sprintDays = ['evo5-w10-wed', 'evo5-w13-sat'];
		expect([anywhere(base, mileLine), anywhere(base, sprintLine)]).toEqual([mileDays, sprintDays]);
		expect([anywhere(mile, mileLine), anywhere(mile, sprintLine)]).toEqual([[], sprintDays]);
		expect([anywhere(sprint, mileLine), anywhere(sprint, sprintLine)]).toEqual([mileDays, []]);
	});

	it.each([
		['evo5-w06-wed', 'Descending ladder', [mileLine]],
		['evo5-w10-wed', 'Bombolini', [mileLine, sprintLine]],
		['evo5-w12-wed', '4 x 200', [mileLine]],
		['evo5-w13-thu', 'Mile test', [mileLine]],
		['evo5-w13-sat', '400 test', [sprintLine]]
	])('%s: the estimate lines come right after the run lines of %s, once each, and are in the run text after Start (rules out a note the log screen drops, lines joined in one, a line on the skill or Grace, or a line and a note)', (id, name, expected) => {
		const session = find(base, id);
		const run = face(blockOf(base, id, name));
		const last = run.findIndex((t) => t.startsWith('Total '));
		expect(last).toBeGreaterThan(run.findIndex((t) => t.startsWith('Main')));
		expect(run.slice(last + 1, last + 1 + expected.length)).toEqual(expected);
		expect(session.blocks.flatMap((b) => estimates(face(b)).map((t) => [b.name, t]))).toEqual(expected.map((t) => [name, t]));
		expect(estimates(runLines(session))).toEqual(expected);
		for (const text of expected) expect(JSON.stringify(session).split(text).length - 1, text).toBe(1);
	});
});

it('the week 13 Saturday 400 is hard, and so is Grace (rules out one hard block per day)', () => {
	expect(isHardSession(find(base, 'evo5-w13-sat'))).toBe(true);
	expect(find(base, 'evo5-w13-sat').blocks.map((b) => [b.name, b.hard])).toEqual([
		['400 test', true],
		['Grace', true]
	]);
});

it('every section of plan/rules.json has a title of its own and lines (positive control for the Rules page)', () => {
	const { sections } = RulesPage.parse(JSON.parse(readFileSync('plan/rules.json', 'utf8')));
	expect(new Set(sections.map((s) => s.title)).size).toBe(sections.length);
	expect(sections.length).toBeGreaterThan(10);
});
