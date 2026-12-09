import { readFileSync } from 'node:fs';
import { evolutionWeeks, sessionDate, sessionId, type MainLift, type PlanInputs, type Weekday } from '#lib/domain/evolution.ts';
import { type Block, type BlockKind, type PercentSet, type PlanSession, type PlanWeek, type Prescription } from '#lib/domain/plan.ts';
import { readAppText, withAlternation, withAppText, withRest, withSessionRpe } from './plan-app-text.ts';
import { collectProblems, withFixes } from './plan-fixes.ts';
import { withNamesExplained } from './plan-names.ts';
import { evaluate, planVariables, resolveText, type Variables } from './plan-formula.ts';
import { sessionTests, structuredWork, type Structured } from './plan-metcons.ts';
import { assertPlain, parseWeek, plainWords, type Day, type Field, type Piece } from './plan-text.ts';

export const weekSource = (week: number) => `team/evo5/weeks/week-${String(week).padStart(2, '0')}.md`;

const lifts: Record<string, { movement: MainLift; name: string }> = {
	squat: { movement: 'back_squat', name: 'Back squat' },
	press: { movement: 'shoulder_press', name: 'Shoulder press' },
	dl: { movement: 'deadlift', name: 'Deadlift' }
};

const text = (value: string): Prescription => ({ kind: 'freeText', text: value });
const internal = /^(?:Minutes|Why|Why \(profile\)|Source|Variables|Warmup|Main|FSL|Prescription|step|Order$|Note)/;

interface Context {
	day: Weekday;
	week: number;
	where: string;
	variables: Variables;
	inputs: PlanInputs;
}

const say = (ctx: Context, value: string) => {
	const words = plainWords(resolveText(value, ctx.variables));
	return assertPlain(words.charAt(0).toUpperCase() + words.slice(1), ctx.where);
};

const field = (piece: Piece, pattern: RegExp) => piece.fields.find((f) => pattern.test(f.label))?.text;

function detailOf(ctx: Context, fields: Field[]): NonNullable<Block['detail']> {
	const byLabel = new Map<string, string>();
	for (const f of fields) {
		const label = say(ctx, f.label || 'How').slice(0, 40).trim();
		byLabel.set(label, [byLabel.get(label), say(ctx, f.text)].filter(Boolean).join(' '));
	}
	return [...byLabel].flatMap(([label, text]) => (text ? [{ label, text }] : []));
}

const numbers = (value: string) => [...value.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

function minutesOf(piece: Piece, fallback: number): number {
	const inHeading = piece.heading.startsWith('Run') ? undefined : /(\d+) min/.exec(piece.heading)?.[1];
	if (inHeading) return Number(inHeading);
	const stated = field(piece, /^Minutes/);
	if (stated !== undefined) {
		const lifting = /(\d+)(?:-(\d+))? (?:of 40|of lifting)/.exec(stated);
		const range = lifting ?? /(\d+)(?:-(\d+))?/.exec(stated);
		return Math.max(1, Number(range?.[2] ?? range?.[1] ?? fallback));
	}
	const about = /about (\d+) min/i.exec(piece.fields.filter((f) => !f.label || f.label === 'step').map((f) => f.text).reverse().join(' '));
	const total = piece.fields.find((f) => /^(?:\*\*About \d+ min|Total [\d.]+ mi)/.test(f.text))?.text;
	return Number(/(?:about |About )(\d+) min/.exec(total ?? '')?.[1] ?? about?.[1] ?? fallback);
}

function liftSets(source: string): { lift: string; cycle: string; sets: PercentSet[] } | undefined {
	const steps = [
		...source.matchAll(/(?:(\d+)x)?(?:(\d+) @ )?(?:(PR set) @ )?(?:\d+ @ )?\{\{MROUND\(([\d.]+)\*TM_(\w+?)_(c\d),5\)\}\}/g)
	];
	const first = steps[0];
	if (!first?.[5] || !first[6]) return undefined;
	const sets = steps.map((m): PercentSet => {
		const record = m[3] !== undefined;
		const least = /at least (\d)/.exec(source)?.[1];
		return { pct: Number(m[4]), reps: Number(m[2] ?? (record ? least : 5)), amrap: record };
	});
	const count = /^(\d)x(\d)/.exec(source);
	const [only] = sets;
	const repeated = count && only ? Array.from({ length: Number(count[1]) }, () => ({ ...only, reps: Number(count[2]) })) : sets;
	return { lift: first[5], cycle: first[6], sets: repeated };
}

function percentSets(ctx: Context, source: string): Prescription {
	const parsed = liftSets(source);
	const lift = parsed && lifts[parsed.lift];
	const trainingMax = parsed && ctx.variables(`TM_${parsed.lift}_${parsed.cycle}`);
	if (!parsed || !lift || trainingMax === undefined) throw new Error(`${ctx.where}: no sets in "${source}"`);
	return { kind: 'percentSets', lift: lift.movement, trainingMax, sets: parsed.sets };
}

function unwellNote(ctx: Context, piece: Piece): string[] {
	if (piece.fields.some((f) => f.label.endsWith('first yes decides'))) return ['Any symptoms left? Read Scaling under More first'];
	const found = /(?:Not back to normal|Not fully recovered from Monday[^:]*|If not back to normal)[:,] [^.]+\./.exec(field(piece, /^Scaling/) ?? '')?.[0];
	return found && ctx.week === 1 ? [say(ctx, found.replace(/\.$/, ''))] : [];
}

function restText(main: string, backOff: string | undefined): string {
	const rest = (source: string) => /[Rr]est (\d[\d-]* (?:min|s))/.exec(source)?.[1];
	const last = /rest 3 min, then/.test(main) ? ', 3 min before the last set' : /3 before the PR set/.test(main) ? ', 3 min before the PR set' : '';
	const between = rest(main) ?? '2 min';
	const after = backOff === undefined ? undefined : rest(backOff);
	return `Main sets ${between}${last}.${after ? ` Back-off sets ${after}.` : ''}`;
}

const singleMinutes = 12;

function singleBlock(piece: Piece): Block[] {
	if (!piece.fields.some((f) => f.label.startsWith('Clean and jerk'))) return [];
	return [
		{
			name: 'Clean and jerk single',
			kind: 'strength',
			minutes: singleMinutes,
			hard: false,
			coach: piece.coach,
			prescriptions: [{ kind: 'fixedSets', movement: 'clean_and_jerk', sets: 1, reps: 1, enterLoad: true, caption: 'Last sound single' }]
		}
	];
}

const splitMinutes = { skill: 8, backOff: 6 };

function backOffBlock(ctx: Context, piece: Piece): Block[] {
	const backOff = field(piece, /^FSL/);
	if (backOff === undefined || field(piece, /^Order/) === undefined) return [];
	return [{ name: 'Back-off sets', kind: 'strength', minutes: splitMinutes.backOff, hard: false, coach: piece.coach, prescriptions: [percentSets(ctx, backOff)], detail: [{ label: 'Rest', text: '60-90 s.' }] }];
}

function projected(ctx: Context, main: string): Prescription[] {
	const lift = /TM_(\w+?)_c3/.exec(main)?.[1];
	if (lift !== 'squat' && lift !== 'press' && lift !== 'dl') return [];
	if (ctx.inputs.testReps[lift] !== null) return [];
	return [text('Projected: assumes the Week 7 test passes. Test missed or no result entered: do not lift these loads; the training max stays until it is entered.')];
}

function liftBlock(ctx: Context, piece: Piece): Block {
	const key = /Squat/.test(piece.heading) ? 'squat' : /Press/.test(piece.heading) ? 'press' : 'dl';
	const main = field(piece, /^Main/);
	if (main === undefined) throw new Error(`${ctx.where}: no main sets`);
	const backOff = field(piece, /^FSL/);
	const extras = piece.fields.filter((f) => /^(?:Joker|Order)/.test(f.label));
	const single = piece.fields.some((f) => f.label.startsWith('Clean and jerk'));
	const spoken = (label: string) => extras.filter((f) => f.label.startsWith(label)).map((f) => text(say(ctx, `${f.label.startsWith('Joker') ? f.label : f.label.replace(/, .*/, '')}: ${f.text}`)));
	const target = /target (\{\{.*?\}\}) reps/.exec(main)?.[1];
	const least = /at least (\d)/.exec(main)?.[1];
	const record = target === undefined ? [] : [text(`Last set: at least ${least ?? 1}, stop at ${say(ctx, target)}, or sooner with one rep left in the tank. The target is a stopping point, not a requirement. Log load and reps.`)];
	const split = extras.some((f) => f.label.startsWith('Order'));
	const notes = [
		...unwellNote(ctx, piece),
		/for reps, stop at 5/.test(main) ? 'Last set: for reps, stop at 5' : '',
	].filter(Boolean);
	return {
		name: lifts[key]?.name ?? piece.heading,
		kind: 'strength',
		minutes: minutesOf(piece, 15) - (single ? singleMinutes : 0) - (split ? splitMinutes.skill + splitMinutes.backOff : 0),
		hard: false,
		coach: piece.coach,
		prescriptions: [
			percentSets(ctx, main),
			...record,
			...projected(ctx, main),
			...spoken('Joker'),
			...(backOff === undefined || split ? [] : [percentSets(ctx, backOff)])
		],
		...(notes.length > 0 ? { notes: notes.join(' · ') } : {}),
		detail: detailOf(ctx, [
			...piece.fields.filter((f) => !internal.test(f.label) && !/^(?:Clean and jerk|Joker|Order)/.test(f.label)),
			{ label: 'Rest', text: restText(main, backOff) }
		])
	};
}

const totalLifts = [
	['squat', 1.075],
	['press', 1.05],
	['dl', 1.05]
] as const;
const ramp = [[0.4, 5], [0.6, 3], [0.75, 1], [0.83, 1]] as const;

function totalLines(ctx: Context, key: (typeof totalLifts)[number][0], growth: number): Prescription[] {
	const lift = lifts[key];
	if (!lift) return [];
	const november = ctx.variables(`RM_${key}`) ?? 0;
	const estimate = ctx.variables(`E_${key}`) ?? november;
	const load = (share: number) => evaluate(`MROUND(${share}*${estimate},5)`, ctx.variables) ?? estimate;
	const set = (reps: number, weight: number): Prescription => ({ kind: 'fixedSets', movement: lift.movement, sets: 1, reps, load: weight });
	const second = load(0.97);
	const ceiling = Math.max(Math.floor((growth * second) / 5 + 1e-9) * 5, estimate >= november ? november + 5 : 0);
	return [
		text(lift.name),
		text('Ramp'),
		...ramp.map(([pct, reps]) => set(reps, load(pct))),
		text('Attempt 1: must be easy'),
		set(1, load(0.9)),
		text('Attempt 2: a lift you expect to make'),
		set(1, second),
		text(`Attempt 3: by feel, up to ${ceiling}: full jump only if attempt 2 was fast, about half if slow, none if it was a grind`),
		{ kind: 'fixedSets', movement: lift.movement, sets: 1, reps: 1, enterLoad: true, caption: 'Attempt 3' }
	];
}

function totalBlock(ctx: Context, piece: Piece): Block {
	return {
		name: 'CrossFit Total',
		kind: 'strength',
		minutes: 36,
		hard: true,
		coach: piece.coach,
		prescriptions: totalLifts.flatMap(([key, growth]) => totalLines(ctx, key, growth)),
		notes: 'Squat, press, deadlift · three attempts each, best good lift counts',
		detail: detailOf(ctx, piece.fields.filter((f) => /^(?:Purpose|Scaling)$/.test(f.label)))
	};
}

const kindOf = (piece: Piece): BlockKind =>
	/^Skill|^Pull-ups/.test(piece.heading) ? 'skill' : /^Run/.test(piece.heading) ? 'conditioning' : /^Accessory/.test(piece.heading) ? 'strength' : 'metcon';

function nameOf(piece: Piece, day: Weekday): string {
	if (piece.heading.startsWith('Accessory')) return /side plank|dead bug/.test(field(piece, /^Prescription/) ?? '') ? 'Trunk' : 'Accessory';
	if (piece.heading.startsWith('Skill')) return /pull-up|cutback, 8|cutback, 6/.test(piece.heading) ? 'Pull-ups' : 'Skill practice';
	const interval = /\d x \d+ min/.exec(piece.fields.find((f) => f.label === 'step' && /\*\*\d x/.test(f.text))?.text ?? '')?.[0];
	if (piece.heading === 'Run' && interval) return interval;
	if (piece.heading === 'Run' && day === 'sat') return 'Long run';
	const inner = /^Run \(([^)]+)\)/.exec(piece.heading)?.[1]?.replace(/[,;].*/, '').replace(/ at mile gear/, '');
	if (inner) return inner.charAt(0).toUpperCase() + inner.slice(1);
	return /^(?:Off|Run)/.test(piece.heading) ? 'Easy run' : piece.heading;
}

function workLines(ctx: Context, piece: Piece): { lines: Prescription[]; rest: Field[] } {
	const isRun = piece.heading.startsWith('Run');
	const isSkill = kindOf(piece) === 'skill';
	const hasSteps = piece.fields.some((f) => f.label === 'step' || f.label === 'Prescription');
	const taken = piece.fields.filter(
		(f) => (isRun && !hasSteps && /^\*\*About/.test(f.text)) || f.label === 'Prescription' || f.label === 'step' || (isSkill && f.label === '') || (isRun && f.label === '' && /^Total /.test(f.text))
	);
	const lines = taken.flatMap((f): Prescription[] => {
		const ladder = /^(\d) x (\{\{FLOOR\([\d.]+\*PU,1\)\}\}) strict[,. ]*/.exec(f.text);
		const sentences = say(ctx, ladder ? f.text.slice(ladder[0].length) : f.text);
		const longRun = /MIN\([\d.]+, ?1\.10\*longest_30d\)/.test(f.text);
		const spoken = text(longRun ? `${sentences.replace(/\.$/, '')}. Never more than 10% past your longest run of the last 30 days.` : sentences);
		if (!ladder?.[2]) return [spoken];
		const count = Number(numbers(resolveText(ladder[2], ctx.variables))[0]);
		return [{ kind: 'fixedSets', movement: 'pull_up', sets: Number(ladder[1]), reps: count }, spoken];
	});
	return { lines, rest: piece.fields.filter((f) => !taken.includes(f)) };
}

function estimated(ctx: Context): string[] {
	const key = `${ctx.week}-${ctx.day}`;
	const mile = ['6-wed', '10-wed', '12-wed', '13-thu'].includes(key) && ctx.inputs.mileSeconds === null;
	const sprint = ['10-wed', '13-sat'].includes(key) && ctx.inputs.run400Week8Seconds === null;
	return [
		...(mile ? ['Estimate: your measured mile is not entered'] : []),
		...(sprint ? [`Uses ${ctx.inputs.run400Seconds} s: your Week 8 400 is not entered`] : [])
	];
}

function pieceBlock(ctx: Context, piece: Piece, structured: Structured | undefined): Block {
	const { lines, rest } = workLines(ctx, piece);
	const notes = [structured?.notes, ...unwellNote(ctx, piece)].filter(Boolean).join(' · ');
	const work = structured ? [...(structured.keepText ? lines : []), ...structured.work] : lines;
	const shown = structured?.keepText || !structured ? rest : piece.fields;
	return {
		name: structured?.name ?? nameOf(piece, ctx.day),
		kind: kindOf(piece),
		minutes: structured?.minutes ?? minutesOf(piece, 8),
		hard: structured?.hard ?? false,
		coach: piece.coach,
		...(isOptional(piece) ? { optional: true as const } : {}),
		prescriptions: [...work, ...(piece.heading.startsWith('Run') ? estimated(ctx).map(text) : [])],
		...(notes ? { notes } : {}),
		detail: detailOf(ctx, shown.filter((f) => !internal.test(f.label) || (structured && !structured.keepText && f.label === 'step')))
	};
}

const isRest = (day: Day) => day.pieces.every((p) => p.heading === 'Lift: none' || /^off\b/.test(field(p, /^Prescription/) ?? ''));
const isSkipped = (piece: Piece) => /^Lift: none/.test(piece.heading);
const isOptional = (piece: Piece) => /^expect to skip/.test(field(piece, /^Prescription/) ?? '');

function dayBlocks(ctx: Context, day: Day): Block[] {
	const structured = structuredWork(ctx.variables)[`${ctx.week}-${day.day}`] ?? [];
	const blocks: Block[] = [];
	const pieces = day.pieces.filter((p) => !isSkipped(p));
	for (const piece of [...pieces.filter((p) => !isOptional(p)), ...pieces.filter(isOptional)]) {
		if (piece.heading.includes('gear note')) {
			const before = blocks.at(-1);
			if (before) before.detail = [...(before.detail ?? []), ...detailOf(ctx, piece.fields.filter((f) => /^(?:Pace rule|Gear|Warmup)$/.test(f.label)))];
		} else if (piece.heading.startsWith('Lift')) blocks.push(...singleBlock(piece), liftBlock(ctx, piece));
		else if (piece.heading === 'CrossFit Total') blocks.push(totalBlock(ctx, piece));
		else blocks.push(pieceBlock(ctx, piece, structured.find((s) => s.piece.test(piece.heading))));
	}
	const held = day.pieces.find((p) => p.heading.startsWith('Lift') && field(p, /^Order/) !== undefined);
	const after = blocks.findIndex((b) => b.kind === 'skill') + 1;
	if (held) blocks.splice(after, 0, ...backOffBlock(ctx, held));
	const hardest = blocks.findLast((b) => b.kind === 'metcon') ?? blocks.findLast((b) => b.kind === 'conditioning') ?? blocks[0];
	if (day.hard && hardest) hardest.hard = true;
	return blocks;
}

function warmUp(ctx: Context, day: Day): Block[] {
	const lift = day.pieces.find((p) => p.heading.startsWith('Lift') && !isSkipped(p));
	const source = lift ? field(lift, /^Warmup/) : undefined;
	const needsOne = source !== undefined || /Total|Bike|Skill \(retests/.test(day.pieces[0]?.heading ?? '');
	if (!needsOne) return [];
	const stated = source === undefined ? 'General warm-up.' : source.replace(/^In the 10-min warmup: /, 'General warm-up, then ');
	return [
		{
			name: 'Warm-up',
			kind: 'warmup',
			minutes: /^8 min/.test(stated) || day.pieces[0]?.heading === 'CrossFit Total' ? 8 : 10,
			hard: false,
			prescriptions: [text(say(ctx, stated.replace(/^8 min: /, '')))]
		}
	];
}

const coolDown: Block = { name: 'Cool-down', kind: 'cooldown', minutes: 5, hard: false, prescriptions: [text('Easy walk · stretch')] };

function titleOf(blocks: Block[]): string {
	const named = blocks.filter((b) => !['Trunk', 'Accessory', 'Warm-up', 'Cool-down', 'Clean and jerk single', 'Back-off sets'].includes(b.name));
	const short = named.map((b) => b.name.replace('Back squat', 'Squat').replace('Shoulder press', 'Press'));
	const title = short.slice(0, 2).join(' + ');
	return title.length <= 40 ? title : (short[0] ?? 'Session').slice(0, 40);
}

const firstSentences = (value: string) => {
	if (value.length <= 280) return value;
	const cut = value.slice(0, 280);
	return cut.slice(0, cut.lastIndexOf('. ') + 1) || cut.slice(0, cut.lastIndexOf(' '));
};

function buildSession(inputs: PlanInputs, week: number, day: Day): PlanSession {
	const ctx: Context = { week, day: day.day, where: sessionId(week, day.day), variables: planVariables(inputs, week), inputs };
	const work = dayBlocks(ctx, day);
	const lifting = day.pieces.some((p) => p.heading.startsWith('Lift') && !isSkipped(p));
	const ends = lifting || day.day === 'thu' || /Total|Bike/.test(day.pieces[0]?.heading ?? '');
	const runsItself = day.pieces.length === 1 && day.pieces[0]?.heading.startsWith('Run');
	const key = `${week}-${day.day}`;
	const explained = work.find((b) => b.detail?.some((d) => d.label === 'Purpose'));
	const purpose = explained?.detail?.find((d) => d.label === 'Purpose')?.text ?? work[0]?.name ?? '';
	if (explained && purpose.length <= 280) explained.detail = explained.detail?.filter((d) => d.label !== 'Purpose');
	const tests = sessionTests[key];
	return {
		id: sessionId(week, day.day),
		date: sessionDate(inputs.firstMonday, week, day.day),
		week,
		title: titleOf(work),
		why: firstSentences(purpose),
		...(tests ? { label: tests.label, tests: tests.tests } : week === 7 && lifting ? { label: 'Max-rep set' } : {}),
		signedBy: day.signedBy,
		location: day.rec ? 'rec' : 'home',
		blocks: [...warmUp(ctx, day), ...work, ...(ends && !runsItself ? [day.pieces[0]?.heading === 'CrossFit Total' ? { ...coolDown, minutes: 3 } : coolDown] : [])]
	};
}

export function generatePlan(inputs: PlanInputs): PlanWeek[] {
	const texts = readAppText();
	const plan = collectProblems(Array.from({ length: evolutionWeeks }, (_, i) => i + 1), (week) => {
		const days = parseWeek(readFileSync(weekSource(week), 'utf8'));
		const variables = planVariables(inputs, week);
		return collectProblems(days.filter((day) => !isRest(day)), (day) => withSessionRpe(withRest(withAlternation(withFixes(withNamesExplained(withAppText(buildSession(inputs, week, day), texts)), texts, variables)))));
	});
	const ids = new Set(plan.flat().map((s) => s.id));
	const unused = Object.keys(texts).filter((id) => !ids.has(id));
	if (unused.length > 0) throw new Error(`no session for ${unused.join(', ')}`);
	return plan;
}
