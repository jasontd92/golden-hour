import { equipment } from '#lib/domain/locations.ts';
import { mainLifts } from '#lib/domain/evolution.ts';
import type { Location, PlanSession } from '#lib/domain/plan.ts';
import { recordSection, type RecordDay } from './record.ts';
import { testNeeds } from './tests.ts';

// why: a time trial is scored by its time and asks for splits, so it never carries a cap ("Hit the cap" on a timed run)
export const timeTrials = ['mile-time-trial', 'run-400m', 'run-10k', 'row-5k', 'assault-bike-2mi'] as const;

export const coachNames = ['wendler', 'nick-bare', 'glassman-crossfit', 'seiler', 'first-running-frequency', 'hinshaw'] as const;

export interface CoachDocs {
	athlete: string;
	current: string;
	profiles: Record<string, string>;
	extra?: string;
}

export interface Day {
	date: string;
	options: Location[];
}

export interface PlannedTest {
	date: string;
	title: string;
	ids: string[];
}

interface Week {
	week: number;
	monday: string;
	days: Day[];
	prior: PlanSession[][];
	tests?: PlannedTest[];
	unheldTests?: PlannedTest[];
	keepLifts?: string[];
	record?: RecordDay[];
	ahead?: string;
}

export type CoachRequest =
	| (Week & { mode: 'write'; note?: string })
	| (Week & { mode: 'revise'; current: PlanSession[]; note: string; from?: string });

const dayMs = 86_400_000;

export const addDays = (date: string, days: number) =>
	new Date(Date.parse(`${date}T00:00:00Z`) + days * dayMs).toISOString().slice(0, 10);

export const weekMonday = (blockStart: string, week: number) => addDays(blockStart, (week - 1) * 7);

const section = (tag: string, body: string, attrs = '') => `<${tag}${attrs}>\n${body.trim()}\n</${tag}>`;

const json = (value: unknown) => JSON.stringify(value);

const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export const weekday = (date: string) => weekdays[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? 'mon';

export function whereSection(days: Day[]): string {
	const used = [...new Set(days.flatMap((d) => d.options))];
	const lines = days.map((d) => `${d.date} (${weekday(d.date)}): ${d.options.join(' or ')}`);
	const kit = used.map((l) => `${l}: ${equipment[l].summary}`);
	return section('where', `${lines.join('\n')}\n\nEquipment:\n${kit.join('\n')}`);
}

// why: the app scores, charts and asks for splits by test id, so the coach is handed the ids verbatim rather than left to guess them
export const plannedTests = (sessions: readonly PlanSession[], from = ''): PlannedTest[] =>
	sessions.filter((s) => s.date >= from && s.tests?.length).map((s) => ({ date: s.date, title: s.title, ids: s.tests ?? [] }));

export function testsSection(tests: readonly PlannedTest[]): string {
	const lines = tests.map((t) => `${t.date} (${weekday(t.date)}) ${t.title}: tests ${json(t.ids)}`);
	// why: said before the first answer, not only when it is refused, because the coach has two tries
	const work = tests.flatMap((t) => t.ids).flatMap((id) => (testNeeds(id) ? [`${id}: ${testNeeds(id)}`] : []));
	const trials = tests.flatMap((t) => t.ids).filter((id) => (timeTrials as readonly string[]).includes(id));
	const trialLine = trials.length ? `\n${trials.join(', ')}: a time trial, scored by its time; its forTime prescription has no timeCapMinutes.` : '';
	return section('tests', `The plan tests on these days. Keep every test: write its session with "tests" set to exactly these ids, on its day, or on another open day of this week if that day is now off.\n${lines.join('\n')}\nPrescribe each test's own work in fields, in the session that carries its id:\n${work.join('\n')}${trialLine}`);
}

export const unheldTestsSection = (tests: readonly PlannedTest[]) =>
	section('tests_left_out', `No open day this week is at a place that has what these tests need. Leave them out, and put their ids on no session: ${tests.flatMap((t) => t.ids).join(', ')}.`);

export const liftsOf = (session: PlanSession): string[] => session.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'percentSets' ? [p.lift as string] : [])));

// why: a revision that loses a main lift costs the athlete a week of that lift's progression; the lifts still ahead of the change, and any missed earlier in the week, must survive it
export function liftsAhead(current: readonly PlanSession[], from: string, missed: readonly string[] = []): string[] {
	const ahead = current.filter((s) => s.date >= from).flatMap(liftsOf);
	return (mainLifts as readonly string[]).filter((lift) => ahead.includes(lift) || missed.includes(lift));
}

export const keepLiftsSection = (lifts: readonly string[]) =>
	section('keep_lifts', `Every one of these main lifts stays in the days you return, as percentSets: ${lifts.join(', ')}. When days are short, two lifts share a day.`);

export const docSections = (docs: CoachDocs, prior: readonly PlanSession[][]): string[] => [
	section('athlete', docs.athlete),
	section('current_state', docs.current),
	...Object.entries(docs.profiles).map(([name, text]) => section('profile', text, ` name="${name}"`)),
	...(docs.extra ? [section('additional_guidance', docs.extra)] : []),
	...prior.map((week) => section('written_week', json(week), ` number="${week[0]?.week ?? '?'}"`))
];

export function buildMessage(request: CoachRequest, docs: CoachDocs): string {
	const parts = [
		...docSections(docs, request.prior),
		...(request.record?.length ? [recordSection(request.record)] : []),
		...(request.ahead ? [request.ahead] : []),
		whereSection(request.days),
		...(request.tests?.length ? [testsSection(request.tests)] : []),
		...(request.unheldTests?.length ? [unheldTestsSection(request.unheldTests)] : []),
		...(request.keepLifts?.length ? [keepLiftsSection(request.keepLifts)] : [])
	];
	const saturday = addDays(request.monday, 5);
	const task =
		request.mode === 'write'
			? `Write week ${request.week}: Monday ${request.monday} to Saturday ${saturday}. Every session has week = ${request.week}.`
			: `Rewrite week ${request.week} (Monday ${request.monday} to Saturday ${saturday}) after this change. Return only the sessions from ${request.from ?? 'the change'} onward${request.from ? '; the days before it are already behind the athlete and are kept as they are' : ''}.\n\n${section('current_week', json(request.current))}`;
	const note = request.note ? `\n\n${section('change', request.note)}` : '';
	return `${parts.join('\n\n')}\n\n${task}${note}\n\nReturn {"sessions": [...]} matching the schema.`;
}

const filledByCode = ['id', 'signedBy'];

interface ObjectSchema {
	properties: Record<string, unknown>;
	required: string[];
}

export function outputSchema(planWeekSchema: Record<string, unknown>) {
	const { $id: _id, $schema: _schema, ...week } = planWeekSchema;
	const items = week.items as ObjectSchema;
	const session = {
		...items,
		properties: Object.fromEntries(Object.entries(items.properties).filter(([key]) => !filledByCode.includes(key))),
		required: items.required.filter((key) => !filledByCode.includes(key))
	};
	return {
		type: 'object',
		properties: { sessions: { ...week, items: session } },
		required: ['sessions'],
		additionalProperties: false
	};
}

export const stamp = (evolution: number, sessions: unknown[]) =>
	sessions.map((s) => {
		const session = s as { date: string; week: number };
		const id = `evo${evolution}-w${String(session.week).padStart(2, '0')}-${weekday(session.date)}`;
		return { ...session, id, signedBy: [] };
	});
