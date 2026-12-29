import { z } from 'zod';
import { MovementId } from './movements.ts';

export const planWeeks = 13;

export const coaches = ['glassman', 'wendler', 'hinshaw', 'seiler', 'first', 'bare'] as const;
export const Coach = z.enum(coaches);
export type Coach = z.infer<typeof Coach>;

export const coachNames: Record<Coach, string> = {
	glassman: 'Glassman',
	wendler: 'Wendler',
	hinshaw: 'Hinshaw',
	seiler: 'Seiler',
	first: 'FIRST',
	bare: 'Bare'
};

export const locations = ['home', 'rec', 'globo', 'hotel', 'outdoor'] as const;
export const Location = z.enum(locations);
export type Location = z.infer<typeof Location>;

export const SessionId = z.string().regex(/^evo\d+-w\d{2}-(mon|tue|wed|thu|fri|sat)$/);
export type SessionId = z.infer<typeof SessionId>;

const positiveInt = z.int().positive();
const loadLb = z.number().positive();

export const PercentSet = z.strictObject({
	pct: z.number().positive().max(1.1),
	reps: positiveInt,
	amrap: z.boolean()
});
export type PercentSet = z.infer<typeof PercentSet>;

const hang = z.literal(true).optional().describe('Done from the hang (a hang power clean): the line names it, and the log keeps the movement.');
const work = { movement: MovementId, load: loadLb.optional(), heightInches: z.number().positive().optional(), hang };

export const MovementWork = z.union([
	z.strictObject({ ...work, reps: positiveInt }),
	z.strictObject({ ...work, meters: z.number().positive() }),
	z.strictObject({ ...work, calories: positiveInt }),
	z.strictObject({ ...work, seconds: positiveInt })
]);
export type MovementWork = z.infer<typeof MovementWork>;

const movements = z.array(MovementWork).min(1);

export const maxHoldSeconds = 3600;
const holdSeconds = positiveInt.max(maxHoldSeconds);

const rateEffort = z
	.literal(true)
	.optional()
	.describe('The method judges these sets by effort (a PR set, reps to near failure, a load rule): the athlete rates each set\'s RPE. Leave out otherwise; the day gets one whole-session RPE.');

const setRest = z
	.int()
	.positive()
	.describe('Seconds of rest after each set of this prescription, when it differs from the block restSeconds (e.g. back-off sets after main sets).');

export const Prescription = z.discriminatedUnion('kind', [
	z.strictObject({
		kind: z.literal('percentSets'),
		lift: MovementId,
		trainingMax: loadLb,
		sets: z.array(PercentSet).min(1),
		restSeconds: setRest.optional(),
		rateEffort
	}),
	z
		.strictObject({
			kind: z.literal('fixedSets'),
			movement: MovementId,
			name: z.string().min(1).max(40).optional(),
			sets: positiveInt,
			reps: positiveInt,
			repsTo: positiveInt.optional(),
			load: loadLb.optional(),
			enterLoad: z.literal(true).optional(),
			caption: z.string().min(1).max(40).optional(),
			restSeconds: setRest.optional(),
			rateEffort
		})
		.refine((p) => p.repsTo === undefined || p.repsTo > p.reps, { message: 'repsTo is above reps' }),
	z
		.strictObject({
			kind: z.literal('holdSets'),
			movement: MovementId,
			name: z.string().min(1).max(40).optional(),
			sets: positiveInt,
			seconds: holdSeconds.describe('Seconds to hold each set; the low end when secondsTo is given.'),
			secondsTo: holdSeconds.optional().describe('The high end of a range (15-20 s). Leave out for a single target.'),
			load: loadLb.optional(),
			caption: z.string().min(1).max(40).optional().describe('How the hold is set up (dip bars). Never its time.'),
			restSeconds: setRest.optional(),
			rateEffort
		})
		.refine((p) => p.secondsTo === undefined || p.secondsTo > p.seconds, { message: 'secondsTo is above seconds' })
		.describe('Sets of a position held for time (L-sit, plank). The app times each hold and logs its seconds; never write a hold as reps.'),
	z.strictObject({ kind: z.literal('maxReps'), movement: MovementId, rateEffort }),
	z.strictObject({ kind: z.literal('amrap'), minutes: positiveInt, movements }),
	z.strictObject({
		kind: z.literal('forTime'),
		rounds: positiveInt,
		timeCapMinutes: positiveInt.optional(),
		movements
	}),
	z.strictObject({ kind: z.literal('emom'), minutes: positiveInt, movements }),
	z.strictObject({
		kind: z.literal('intervals'),
		rounds: positiveInt,
		restSeconds: z.int().nonnegative(),
		movements
	}),
	z.strictObject({ kind: z.literal('steady'), movement: MovementId, minutes: positiveInt }),
	z.strictObject({ kind: z.literal('freeText'), text: z.string().min(1) })
]);
export type Prescription = z.infer<typeof Prescription>;
export type PrescriptionKind = Prescription['kind'];

export const BlockKind = z.enum(['warmup', 'strength', 'metcon', 'conditioning', 'skill', 'cooldown']);
export type BlockKind = z.infer<typeof BlockKind>;

export const Block = z.strictObject({
	name: z.string().min(1).max(40),
	kind: BlockKind,
	minutes: positiveInt,
	hard: z.boolean(),
	optional: z.literal(true).optional(),
	alternate: z
		.literal(true)
		.optional()
		.describe('The block\'s set prescriptions are done in rounds: one set of each, back to back, then rest. The app shows and times this; never say it in text.'),
	restSeconds: z
		.int()
		.positive()
		.optional()
		.describe('Seconds of rest after each set (after each round when alternate). Required on any block with sets to log. The app shows and times this; never say rest in text.'),
	prescriptions: z.array(Prescription).min(1),
	notes: z.string().min(1).max(140).optional(),
	coach: Coach.optional(),
	detail: z.array(z.strictObject({ label: z.string().min(1).max(40), text: z.string().min(1) })).optional()
});
export type Block = z.infer<typeof Block>;

export const PlanSession = z.strictObject({
	id: SessionId,
	date: z.iso.date(),
	week: z.int().min(1).max(planWeeks),
	title: z.string().min(1).max(40),
	why: z.string().min(1).max(280),
	label: z.string().min(1).max(24).optional(),
	tests: z.array(z.string().min(1)).optional(),
	check: z.string().min(1).max(200).optional(),
	rpe: z
		.int()
		.min(1)
		.max(10)
		.optional()
		.describe('Planned RPE for the whole session, 1-10. The athlete rates the whole day against it; never say it in text.'),
	signedBy: z.array(Coach),
	location: Location,
	blocks: z.array(Block).min(1)
});
export type PlanSession = z.infer<typeof PlanSession>;

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

const isOneWeek = (sessions: PlanSession[]) => {
	const days = sessions.map((s) => dayNumber(s.date));
	const first = days[0] ?? 0;
	return days.every((day, i) => i === 0 || day > (days[i - 1] ?? day)) && (days.at(-1) ?? first) - first < 7;
};

export const PlanWeek = z
	.array(PlanSession)
	.min(1)
	.max(7)
	.refine((sessions) => sessions.every((s) => s.week === sessions[0]?.week), {
		message: 'every session in a week file has the same week number'
	})
	.refine(isOneWeek, { message: 'sessions are in date order, at most one per day, within seven days' });
export type PlanWeek = z.infer<typeof PlanWeek>;

export const sessionMinutes = (session: PlanSession) =>
	session.blocks.reduce((total, block) => total + (block.optional ? 0 : block.minutes), 0);

export const isHardSession = (session: PlanSession) => session.blocks.some((block) => block.hard);

export interface FreeTextUse {
	date: string;
	block: string;
	text: string;
}

const routineKinds: ReadonlySet<BlockKind> = new Set(['warmup', 'cooldown']);

// why: a warm-up or cool-down is read on Today, never walked or logged (DESIGN-SYSTEM.md §1), even when the coach writes it as sets
export const isRoutine = (block: Block) => routineKinds.has(block.kind);

export const freeTextInWorkBlocks = (sessions: PlanSession[]): FreeTextUse[] =>
	sessions.flatMap((session) =>
		session.blocks
			.filter((block) => !isRoutine(block))
			.flatMap((block) =>
				block.prescriptions.flatMap((p) =>
					p.kind === 'freeText' ? [{ date: session.date, block: block.name, text: p.text }] : []
				)
			)
	);

export type SetPrescription = Extract<Prescription, { kind: 'percentSets' | 'fixedSets' | 'holdSets' | 'maxReps' }>;

export const hasSets = (p: Prescription): p is SetPrescription => p.kind === 'percentSets' || p.kind === 'fixedSets' || p.kind === 'holdSets' || p.kind === 'maxReps';

export const prescriptionRest = (block: Block, p: Prescription): number | undefined =>
	(p.kind === 'percentSets' || p.kind === 'fixedSets' || p.kind === 'holdSets' ? p.restSeconds : undefined) ?? block.restSeconds;

const statesRest = /\d+(?:\s*[-–]\s*\d+)?\s*(?:s|sec|secs|seconds?|min|mins|minutes?)\s+(?:of\s+)?rest\b|\d\s*(?:s|sec|secs|seconds?|min|mins|minutes?)\s+of\s+recovery\b|\brest(?:\s+\w+){0,3}?\s+\d+(?:\s*[-–]\s*\d+)?\s*(?:s|sec|secs|seconds?|min|mins|minutes?)\b/i;
const statesAlternation = /\balternat/i;
// why: rest said in words ("Rest two minutes between sets", "rest as needed") disagrees with the timer as surely as digits do
const amount = String.raw`(?:a|one|two|three|four|five|half a|a few|a couple of|\d+(?:\s*[-–]\s*\d+)?)\s*(?:minutes?|mins?|seconds?|secs?|s)(?:'s)?`;
const gap = String.raw`(?:between|after each)\s+(?:sets|rounds|pairs|efforts|intervals|movements|exercises)`;
const statesRestInWords = new RegExp(
	[
		String.raw`\brest\s+(?:(?:one|two|three|four|five|a|half a|a few|a couple of)\s+(?:minutes?|min)|as needed|between (?:sets|rounds|pairs)|after each (?:set|round|pair))\b`,
		String.raw`\b${amount}\s+(?:(?:of\s+)?rest|of\s+recovery)\b`,
		String.raw`\b${amount}\s+(?:(?:of\s+)?(?:rest|recovery|easy|off)\s+)?${gap}\b`
	].join('|'),
	'i'
);
// why: a stated day target, not a 1-10 scale, a logging instruction or a condition ("at session RPE 5 or more")
const dayRpeNumber = String.raw`\d+(?:\.\d)?(?!\d|\.\d|\s*[-–]\s*\d|\s*(?:\+|or (?:more|higher|above|less|lower|below)))`;
const statesDayRpe = new RegExp(
	String.raw`\brpe\s*(?:of\s+)?${dayRpeNumber}\s+(?:for|on)\s+(?:the\s+)?(?:whole\s+)?(?:day|session|today)\b(?!')|\b(?:session|day|daily|day's|whole[- ]day|overall)\s+rpe(?:\s*\(whole day\))?\s*(?:of\s+|is\s+|[:=]\s*)?${dayRpeNumber}`,
	'i'
);

const blockTexts = (block: Block) => [
	...block.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [p.text] : [])),
	...(block.notes ? [block.notes] : []),
	...(block.detail ?? []).map((part) => `${part.label}: ${part.text}`)
];

const restates = (text: string) => statesRest.test(text) || statesRestInWords.test(text) || statesAlternation.test(text) || /^rest:/i.test(text);

export const saysRestOrAlternation = (block: Block) => blockTexts(block).some(restates);

// why: the app decides when the planned RPE is shown (never while the athlete rates the day), so a coach week states it as a field, never as text
export function sessionRpeProblems(session: PlanSession): string[] {
	const texts = session.blocks.flatMap(blockTexts);
	return [
		...(session.rpe === undefined ? [`${session.date}: state the planned whole-session rpe`] : []),
		...texts.filter((text) => statesDayRpe.test(text)).map((text) => `${session.date}: the day's RPE goes in rpe, not text ("${text}")`)
	];
}

// why: rest and alternation drive the set order and rest timer, so they are typed fields; text that restates them can disagree with what the app does
export function restProblems(session: PlanSession): string[] {
	return session.blocks.flatMap((block) => {
		const at = `${session.date} ${block.name}`;
		const sets = block.prescriptions.filter(hasSets);
		return [
			...(sets.some((p) => prescriptionRest(block, p) === undefined) ? [`${at}: a block with sets to log states restSeconds`] : []),
			...(block.alternate && sets.length < 2 ? [`${at}: alternate needs two or more set prescriptions`] : []),
			...blockTexts(block)
				.filter(restates)
				.map((text) => `${at}: rest and alternation go in restSeconds and alternate, not text ("${text}")`)
		];
	});
}

const heldMovements: ReadonlySet<MovementId> = new Set(['l_sit', 'plank']);
const heldPosition = /\b(?:l-sits?|planks?|dead hangs?|wall sits?|handstand holds?)\b/i;
const saysHold = /\bholds?\b/i;
const statesSeconds = /(\d+)[\s-]*(?:s|secs?|seconds?)\b/i;

// why: a pause inside a rep ("2 s hold" on sets of 5, or on a loaded single) is not a set held for time
function timeAsReps(p: Extract<Prescription, { kind: 'fixedSets' }>): boolean {
	const text = `${p.name ?? ''} ${p.caption ?? ''}`;
	const seconds = statesSeconds.exec(text)?.[1];
	if (!saysHold.test(text)) return false;
	if (seconds === undefined) return saysHold.test(p.name ?? '');
	return Number(seconds) === p.reps || (p.reps === 1 && p.load === undefined && !p.enterLoad);
}

// why: a hold written as reps ("4 × 1", its time in the caption) is shown and logged as "1 rep", so the time must be the typed field
function holdAsReps(p: Prescription): boolean {
	switch (p.kind) {
		case 'fixedSets':
			return heldMovements.has(p.movement) || heldPosition.test(p.name ?? '') || timeAsReps(p);
		case 'maxReps':
			return heldMovements.has(p.movement);
		case 'amrap':
		case 'emom':
		case 'forTime':
		case 'intervals':
			return p.movements.some((m) => heldMovements.has(m.movement) && 'reps' in m);
		case 'percentSets':
		case 'holdSets':
		case 'steady':
		case 'freeText':
			return false;
	}
}

export const holdProblems = (session: PlanSession): string[] =>
	session.blocks.flatMap((block) =>
		block.prescriptions.some(holdAsReps) ? [`${session.date} ${block.name}: a hold is timed, not counted; write its sets as holdSets with seconds, or as seconds inside a workout (a max hold with no target is freeText)`] : []
	);

// why: a contingency ("If ...", "Short of time ...") is for the rare day it applies, so screens keep it a tap away
const contingency = /^(?:if |when |short of |time left|pain\b|poor sleep|missed\b)|\?\s/i;
export const isContingency = (text: string) => contingency.test(text);
