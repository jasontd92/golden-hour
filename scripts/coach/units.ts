import { readFileSync } from 'node:fs';
import { sessionId, type PlanInputs, type Weekday } from '#lib/domain/evolution.ts';
import { coachNames, isHardSession, planWeeks, sessionMinutes, type Block, type Coach, type PlanSession, type PlanWeek } from '#lib/domain/plan.ts';
import { RulesPage } from '#lib/domain/rules.ts';
import { blockLines as appLines } from '#lib/features/today/prescription-lines.ts';
import { resolveText, planVariables } from '../plan-formula.ts';
import { generatePlan, weekSource } from '../plan-sessions.ts';
import { parseWeek, plainWords, type Piece } from '../plan-text.ts';
import type { CoachSettings } from './settings.ts';

export interface Unit {
	id: string;
	owners: Coach[];
	text: string;
	week?: number;
	day?: Weekday;
	block?: Block;
}

const dayOf = (session: PlanSession) => session.id.slice(-3) as Weekday;

const blockLines = (block: Block): string[] => [
	`## ${block.name} | ${block.minutes} min${block.hard ? ' | hard' : ''}${block.optional ? ' | optional, not in the session minutes' : ''}`,
	...appLines(block).map((line) => `${line.tone === 'quiet' ? 'FACE' : 'WORK'} ${line.text}`),
	...block.prescriptions.flatMap((p) => (p.kind === 'fixedSets' && p.caption ? [`LOG STEP ${p.caption}`] : [])),
	...(block.detail ?? []).map((d) => `MORE ${d.label}: ${d.text}`)
];

const planningOnly = /^(?:Minutes|Why|Source|Variables|Main|FSL|Purpose)/;
const bare = (text: string) => text.toLowerCase().replaceAll(/[^a-z0-9]+/g, ' ').trim();
const sentences = (text: string) => text.split(/(?<=[.;!?])\s+/).filter((s) => bare(s).split(' ').length > 2);

function sourceSentences(piece: Piece, inputs: PlanInputs, week: number): string[] {
	const variables = planVariables(inputs, week);
	return piece.fields
		.filter((f) => !planningOnly.test(f.label))
		.flatMap((f) => sentences(plainWords(resolveText(f.text, variables))));
}

const everyString = (value: unknown): string[] =>
	typeof value === 'string' ? [value] : typeof value === 'object' && value !== null ? Object.values(value).flatMap(everyString) : [];

export const notShown = (source: readonly string[], rendered: unknown): string[] => {
	const shown = bare(everyString(rendered).join(' | '));
	return [...new Set(source.filter((s) => !shown.includes(bare(s))))];
};

function omissions(inputs: PlanInputs): Map<string, string[]> {
	const found = new Map<string, string[]>();
	const sessions = new Map(generatePlan(inputs).flat().map((s) => [s.id, s]));
	for (let week = 1; week <= planWeeks; week++) {
		for (const day of parseWeek(readFileSync(weekSource(week), 'utf8'))) {
			const session = sessions.get(sessionId(week, day.day));
			if (!session) continue;
			for (const piece of day.pieces) {
				const key = `${session.id}:${piece.coach}`;
				const missing = notShown(sourceSentences(piece, inputs, week), session);
				found.set(key, [...(found.get(key) ?? []), ...missing]);
			}
		}
	}
	return found;
}

export const measured = (inputs: PlanInputs): PlanInputs => ({
	...inputs,
	mileSeconds: 360,
	run400Week8Seconds: 68,
	cleanAndJerk: 185,
	handstandPushUps: 8,
	ringDips: 12,
	lSitSeconds: 25,
	testReps: { squat: 5, press: 5, dl: 5 }
});

export const missed = (inputs: PlanInputs): PlanInputs => ({
	...measured(inputs),
	handstandPushUps: 0,
	ringDips: 0,
	missedRepInCycle1: { squat: true, press: true, dl: true },
	missedRepInCycle2: { squat: true, press: true, dl: true },
	testReps: { squat: 2, press: 'skipped', dl: 0 }
});

const variantLines = (plan: PlanWeek[]) => new Map(coachedBlocks(plan).map(({ block, id }) => [id, blockLines(block)] as const));

const onlyIn = (lines: readonly string[], base: readonly string[], mark: string) => lines.filter((l) => !base.includes(l)).map((l) => `${mark} ${l}`);

export const coachesOf = (session: PlanSession): Coach[] => [...new Set(session.blocks.flatMap((b) => (b.coach ? [b.coach] : [])))];

const frame = (session: PlanSession) =>
	[
		`TITLE ${session.title} | ${sessionMinutes(session)} min | ${session.location}${session.label ? ` | ${session.label}` : ''}`,
		...(session.check ? [`UNDER THE TITLE ${session.check}`] : []),
		`ORDER ${session.blocks.map((b) => `${b.name} ${b.minutes}${b.hard ? ' hard' : ''}`).join(' > ')}`,
		`WHY ${session.why}`,
		...session.blocks.filter((b) => !b.coach).flatMap(blockLines)
	].join('\n');

const mainWork = (block: Block) =>
	appLines(block)
		.filter((l) => l.tone !== 'quiet' || /^(?:Main|Total|About|\d)/.test(l.text))
		.map((l) => (l.tone === 'quiet' ? (sentences(l.text)[0] ?? l.text) : l.text))
		.join(' / ');

const weekView = (week: PlanWeek) =>
	week
		.flatMap((s) => [
			`${s.id} | ${s.title} | ${sessionMinutes(s)} min${isHardSession(s) ? ' | hard' : ''}${s.label ? ` | ${s.label}` : ''}`,
			...s.blocks.filter((b) => b.coach).map((b) => `- ${b.name} ${b.minutes}${b.coach ? ` [${coachNames[b.coach]}]` : ''}: ${mainWork(b)}`)
		])
		.join('\n');

const monthOf = (week: number) => Math.min(3, Math.ceil(week / 4));

function monthView(weeks: PlanWeek[]): string {
	return weeks
		.map((week) => {
			const minutes = (kind: Block['kind']) => week.flatMap((s) => s.blocks).filter((b) => b.kind === kind && !b.optional).reduce((sum, b) => sum + b.minutes, 0);
			const tests = week.flatMap((s) => (s.label ? [s.label] : []));
			return `week ${week[0]?.week}: ${week.length} sessions, ${week.filter(isHardSession).length} hard | strength ${minutes('strength')} min, metcon ${minutes('metcon')}, running ${minutes('conditioning')}, skill ${minutes('skill')} | ${tests.join(', ') || 'no tests'}`;
		})
		.join('\n');
}

const blockId = (session: PlanSession, block: Block, index: number) => {
	const repeats = session.blocks.slice(0, index).filter((b) => b.name === block.name).length;
	return `${session.id}:${block.name}${repeats > 0 ? `#${repeats + 1}` : ''}`;
};

const coachedBlocks = (plan: PlanWeek[]) =>
	plan.flat().flatMap((session) =>
		session.blocks.flatMap((block, i) =>
			block.coach ? [{ session, block, coach: block.coach, id: blockId(session, block, i) }] : []
		)
	);

const place = (session: PlanSession, block?: Block) => ({ week: session.week, day: dayOf(session), ...(block ? { block } : {}) });

export const shownUnits = (plan: PlanWeek[]): Unit[] =>
	coachedBlocks(plan).map(({ session, block, coach, id }) => ({
		id: `block:${id}`,
		owners: [coach],
		text: blockLines(block).join('\n'),
		...place(session, block)
	}));

function laterUnits(inputs: PlanInputs, plan: PlanWeek[]): Unit[] {
	const after = [
		['ONCE RESULTS ARE IN', variantLines(generatePlan(measured(inputs)))],
		['IF REPS ARE MISSED OR TESTS SKIPPED', variantLines(generatePlan(missed(inputs)))]
	] as const;
	const missing = omissions(inputs);
	const told = new Set<string>();
	return coachedBlocks(plan).flatMap(({ session, block, coach, id }): Unit[] => {
		const piece = `${session.id}:${coach}`;
		const left = told.has(piece) ? [] : (missing.get(piece) ?? []);
		told.add(piece);
		const base = blockLines(block);
		const lines = [
			...after.flatMap(([mark, variant]) => onlyIn(variant.get(id) ?? [], base, mark)),
			...left.map((s) => `IN YOUR SOURCE, NOT IN THE APP ${s}`)
		];
		return lines.length === 0 ? [] : [{ id: `later:${id}`, owners: [coach], text: lines.join('\n'), ...place(session, block) }];
	});
}

export function planUnits(inputs: PlanInputs, settings: CoachSettings, rules: RulesPage = RulesPage.parse(JSON.parse(readFileSync('plan/rules.json', 'utf8')))): Unit[] {
	const plan = generatePlan(inputs);
	const ownerless = rules.sections.filter((s) => !settings.rules[s.title]).map((s) => s.title);
	if (ownerless.length > 0) throw new Error(`team/coaches.json names no owner for rules: ${ownerless.join(', ')}`);
	return [
		...shownUnits(plan),
		...laterUnits(inputs, plan),
		...plan.flat().map((s): Unit => ({ id: `session:${s.id}`, owners: coachesOf(s), text: frame(s), ...place(s) })),
		...rules.sections.map((s): Unit => ({ id: `rules:${s.title}`, owners: settings.rules[s.title] ?? [], text: s.lines.join('\n') })),
		...plan.map((week): Unit => ({ id: `week:${String(week[0]?.week).padStart(2, '0')}`, owners: [settings.judge], text: weekView(week) })),
		...[1, 2, 3].map((month): Unit => ({ id: `month:${month}`, owners: [settings.judge], text: monthView(plan.filter((w) => monthOf(w[0]?.week ?? 0) === month)) }))
	];
}
