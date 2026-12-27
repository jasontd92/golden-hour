import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { decide, type DecideInput, type Decision } from '#lib/domain/coach-decide.ts';
import { addDays } from '#lib/domain/calendar.ts';
import type { LocationCalendar } from '#lib/domain/locations.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import { PlanWeek, restProblems, saysRestOrAlternation, type PlanSession } from '#lib/domain/plan.ts';
import { blockStart, mergeRevision } from '../../../scripts/head-coach.ts';
import { actOutline } from '../../../scripts/coach-tick.ts';
import { decideOutline, type OutlineInput } from '../../../scripts/head-coach/outline.ts';
import { compactJson, weekFileName } from '../../../scripts/plan-generate.ts';
import { loadCoachUpdates, parseDecisions } from './coach.ts';
import { loadPlan } from './plan.ts';

const model = vi.hoisted(() => ({ answer: undefined as unknown }));
vi.mock('../../../scripts/head-coach/gateway.ts', () => ({ viaGateway: () => true, runGateway: async () => ({ output: model.answer, costUsd: 0, seconds: 0 }) }));

// why: the tick's fault lived between decide, mergeRevision and loadPlan, each right on its own, so these compose the three over every signed week instead of testing one at a time. plan/ is read live because the claim is about every signed week; the coach's answers are a frozen coach week, so no new coach week can fail these
const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));
const weekNumbers = Array.from({ length: 13 }, (_, i) => i + 1);
const signedFiles = Object.fromEntries(weekNumbers.map((n) => [`/plan/${weekFileName(n)}`, readJson(`plan/${weekFileName(n)}`)]));
const signedWeeks = new Map(weekNumbers.map((n) => [n, PlanWeek.parse(signedFiles[`/plan/${weekFileName(n)}`])]));
const signed = (n: number) => signedWeeks.get(n) ?? [];
const coachTemplates = PlanWeek.parse(readJson('scripts/fixtures/served-2026-12-16/head-coach/weeks/week-02.json'));

const dayNames = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const mondayOfWeek = (n: number) => addDays(blockStart, (n - 1) * 7);
const trainingDays = (n: number) => dayNames.map((_, i) => addDays(mondayOfWeek(n), i));
const onDay = (session: PlanSession, n: number, date: string): PlanSession => ({
	...structuredClone(session),
	week: n,
	date,
	id: `evo5-w${String(n).padStart(2, '0')}-${dayNames[trainingDays(n).indexOf(date)]}`
});
const coachDay = (n: number, date: string) => onDay({ ...coachTemplates[trainingDays(n).indexOf(date) % coachTemplates.length]!, title: 'Coach day' }, n, date);

let serial = 0;
const stamp = () => ({ id: `01a2a000-0000-7000-8000-${String(++serial).padStart(12, '0')}`, loggedAt: '2026-12-01T00:00:00.000Z', deviceId: 'fixture', revision: 1 });
const saved = (date: string) => ({ kind: 'session', sessionDate: date, ...stamp() }) as AnyRecord;
const oneSet = (date: string) => ({ sessionDate: date, blockIndex: 0, prescriptionIndex: 0, setIndex: 0, movement: 'back_squat', load: 135, reps: 5, ...stamp() }) as AnyRecord;
const off = (date: string) => ({ kind: 'timeOff', from: date, to: date, reason: 'unavailable', ...stamp() }) as AnyRecord;

type Rewrite = Extract<Decision, { action: 'rewrite-days' }>;
const rewriteDays = (decisions: readonly Decision[]) => decisions.find((d): d is Rewrite => d.action === 'rewrite-days');
const away = (n: number): LocationCalendar => Object.fromEntries(trainingDays(n).map((date) => [date, 'hotel']));
const tickInput = (n: number, today: string, over: Partial<DecideInput> = {}): DecideInput => ({
	today,
	blockStart,
	plan: signed(n),
	coachWeeks: weekNumbers,
	records: [],
	calendar: {},
	handled: [],
	...over
});

// why: as the tick publishes it: days before from are dropped from the answer, then the week goes through the file it is written to
const publish = (current: PlanSession[], answer: PlanSession[], from: string): PlanSession[] =>
	JSON.parse(compactJson(PlanWeek.parse(mergeRevision(current, answer.filter((s) => s.date >= from), from)))) as PlanSession[];
const serve = (week: PlanSession[]) => loadPlan(signedFiles, { '/head-coach/weeks/revised.json': week });
const errorOf = (action: () => unknown): string | undefined => {
	try {
		action();
		return undefined;
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
};
const statesRestInText = (session: PlanSession) => session.blocks.some(saysRestOrAlternation);

// why: every planned day away from home is a reason to revise on any day of any week, so decide() itself picks each cut
const cuts = weekNumbers.flatMap((n) =>
	trainingDays(n).map((today) => {
		const records = signed(n).filter((s) => s.date < today).map((s) => saved(s.date));
		return { n, today, from: rewriteDays(decide(tickInput(n, today, { records, calendar: away(n) })))?.from };
	})
);
const decidedCuts = cuts.flatMap(({ from, ...cut }) => (from === undefined ? [] : [{ ...cut, from }]));
const answerFrom = (n: number, from: string) => trainingDays(n).filter((date) => date >= from).map((date) => coachDay(n, date));

// why: a week away with no barbell and no rower, outlined by the tick's own steps; only the model is a stand-in
async function outlineOf(n: number) {
	const input: OutlineInput = { today: mondayOfWeek(n - 1), blockStart, block: signed, written: new Map(weekNumbers.slice(0, n - 1).map((w) => [w, signed(w)])), calendar: Object.fromEntries(trainingDays(n).map((date) => [date, 'outdoor'])), records: [], decisions: [] };
	const decision = decideOutline(input);
	if (!decision) throw new Error(`week ${n} outdoors raises no outline`);
	model.answer = { weeks: [{ week: n, intent: 'Run outside and rest from lifting.' }], tests: decision.moves.map((m) => ({ id: m.id, week: m.weeks[0]! })) };
	return actOutline(decision, input, [...signedWeeks.values()].flat(), 'test/judge');
}

describe('closure: what the tick keeps when it revises a week is servable', () => {
	it('away from home all week, every one of the 13 x 6 days decides a rewrite-days, and the coach answer has no rest problem of its own (rules out a tick that never rewrites, which would make the claims below empty)', () => {
		expect(cuts.filter((c) => c.from === undefined)).toEqual([]);
		expect(decidedCuts).toHaveLength(78);
		expect(coachTemplates.flatMap(restProblems)).toEqual([]);
	});

	it('every signed week, revised on every day, loads with the days behind the athlete word for word, and so does the log with an outline of every week beside it (rules out refusing signed text that states rest, exempting only week 3, rewriting the text to make it pass, or a log line the app cannot read)', async () => {
		const refused = decidedCuts.flatMap(({ n, today, from }) => {
			const week = publish(signed(n), answerFrom(n, from), from);
			const problem = errorOf(() => {
				const served = serve(week).filter((s) => s.week === n);
				expect(served.filter((s) => s.date < from)).toEqual(signed(n).filter((s) => s.date < from));
				expect(served.filter((s) => s.date >= from)).toEqual(answerFrom(n, from));
			});
			return problem === undefined ? [] : [`week ${n} on ${today}: ${problem.slice(0, 200)}`];
		});
		expect(refused).toEqual([]);
		const keepsRestText = decidedCuts.filter(({ n, from }) => signed(n).some((s) => s.date < from && statesRestInText(s)));
		expect(new Set(keepsRestText.map((c) => c.n)).size, 'weeks where a kept day states rest in text').toBe(13);

		const revision = (n: number) => ({ at: '2026-12-01T07:00:00.000Z', today: mondayOfWeek(n), fingerprint: `rewrite-days|w${n}|away:${mondayOfWeek(n)}=hotel`, action: 'rewrite-days', week: n, from: mondayOfWeek(n), signals: [], model: 'test/judge', outcome: 'applied', costUsd: 0, seconds: 0 });
		const log: object[] = [revision(1)];
		for (const n of weekNumbers.slice(1)) log.push(await outlineOf(n), revision(n));
		const text = log.map((r) => `${JSON.stringify(r)}\n`).join('');
		expect(log.filter((r) => 'outline' in r).length, 'weeks outlined').toBe(12);
		expect(parseDecisions(text)).toEqual(log);
		expect(loadCoachUpdates({ log: text }, {}).map((u) => [u.action, u.week])).toEqual(weekNumbers.toReversed().flatMap((n) => [['rewrite-days', n], ...(n > 1 ? [['outline', n]] : [])]));
	});

	it('away through this week and the next, on every night of weeks 1 to 12: next week is revised that night from its first session, and the app loads the answers of both weeks together (rules out a next-week question that waits for Monday, or two rewrites of one night that do not load side by side)', () => {
		const wrong = weekNumbers.slice(1).flatMap((n) =>
			Array.from({ length: 7 }, (_, i) => addDays(mondayOfWeek(n - 1), i)).flatMap((today) => {
				const rewrites = decide(tickInput(n - 1, today, { plan: [...signed(n - 1), ...signed(n)], calendar: { ...away(n - 1), ...away(n) } })).filter((d): d is Rewrite => d.action === 'rewrite-days');
				const problem = errorOf(() => {
					expect(rewrites.find((d) => d.week === n)?.from).toBe(signed(n)[0]!.date);
					const served = loadPlan(signedFiles, Object.fromEntries(rewrites.map((d) => [`/head-coach/weeks/${weekFileName(d.week)}`, publish(signed(d.week), answerFrom(d.week, d.from), d.from)])));
					for (const d of rewrites) expect(served.filter((s) => s.week === d.week && s.date >= d.from)).toEqual(answerFrom(d.week, d.from));
				});
				return problem === undefined ? [] : [`week ${n} on ${today}: ${problem.slice(0, 200)}`];
			})
		);
		expect(wrong).toEqual([]);
	});

	it('a week revised twice, on every pair of days, loads: it holds signed days, then first-revision days, then second-revision days (rules out an exemption that works only when the week before the revision was the signed one)', () => {
		const refused = weekNumbers.flatMap((n) => {
			const days = trainingDays(n);
			return days.flatMap((first, i) =>
				days.slice(i + 1).flatMap((second) => {
					const once = PlanWeek.parse(publish(signed(n), answerFrom(n, first), first));
					const problem = errorOf(() => serve(publish(once, answerFrom(n, second), second)));
					return problem === undefined ? [] : [`week ${n}, ${first} then ${second}: ${problem.slice(0, 200)}`];
				})
			);
		});
		expect(refused).toEqual([]);
	});

	it('the coach\'s own first day stating rest in text is refused on every cut, naming that day and no kept day (rules out a loader that skips the rest check, or exempts a whole week because it holds signed days)', () => {
		const wrong = decidedCuts.flatMap(({ n, from }) => {
			const answer = answerFrom(n, from);
			answer[0]!.blocks[0]!.notes = 'Rest two minutes between sets.';
			const problem = errorOf(() => serve(publish(signed(n), answer, from)));
			const keptNamed = signed(n).filter((s) => s.date < from && problem?.includes(s.date));
			return problem?.includes(from) && keptNamed.length === 0 ? [] : [`week ${n} from ${from}: ${problem ?? 'loaded'}`];
		});
		expect(wrong).toEqual([]);
	});

	const alterations: [string, (s: PlanSession) => PlanSession][] = [
		['its title', (s) => ({ ...s, title: 'Changed' })],
		['its why', (s) => ({ ...s, why: 'Changed.' })],
		['a block\'s minutes', (s) => ({ ...s, blocks: s.blocks.map((b, i) => (i === 0 ? { ...b, minutes: b.minutes + 1 } : b)) })],
		['its text by one added line', (s) => ({ ...s, blocks: s.blocks.map((b, i) => (i === 0 ? { ...b, prescriptions: [...b.prescriptions, { kind: 'freeText' as const, text: 'Go easy.' }] } : b)) })]
	];
	it.each(alterations)('a signed day that states rest in text is refused once the coach changes %s, for every such day (rules out an exemption keyed on the day\'s id or date, or on the rest text alone)', (_, alter) => {
		const days = weekNumbers.flatMap((n) => signed(n).filter(statesRestInText).map((s) => ({ n, s })));
		expect(days.length).toBeGreaterThan(13);
		const loaded = days.filter(({ n, s }) => {
			const week = signed(n).map((day) => (day.date === s.date ? alter(structuredClone(day)) : day));
			return !errorOf(() => serve(week))?.includes(s.date);
		});
		expect(loaded.map(({ s }) => s.date)).toEqual([]);
	});

	it('a signed day that states rest in text is refused when the coach moves it to another day (rules out an exemption that ignores the date)', () => {
		const moves = weekNumbers.flatMap((n) =>
			signed(n)
				.filter(statesRestInText)
				.flatMap((s) => trainingDays(n).filter((date) => date !== s.date).map((date) => ({ n, s, date })))
		);
		const loaded = moves.filter(({ n, s, date }) => !errorOf(() => serve([onDay(s, n, date)]))?.includes(date));
		expect(loaded.map(({ s, date }) => `${s.date} to ${date}`)).toEqual([]);
	});
});

// why: every state a day can be in when the tick looks at it; a day with no session is empty, and can be off too
const dayStates = ['planned', 'saved', 'started', 'off', 'empty', 'emptyOff'] as const;
type DayKind = (typeof dayStates)[number];
const hasSession = (state: DayKind) => state !== 'empty' && state !== 'emptyOff';
const writable = (state: DayKind) => state === 'planned' || state === 'empty';
const stateRecords = (date: string, state: DayKind): AnyRecord[] => {
	if (state === 'saved') return [saved(date)];
	if (state === 'started') return [oneSet(date)];
	return state === 'off' || state === 'emptyOff' ? [off(date)] : [];
};
const combinations = (choices: (readonly DayKind[])[]): DayKind[][] =>
	choices.reduce<DayKind[][]>((all, options) => all.flatMap((prefix) => options.map((o) => [...prefix, o])), [[]]);

interface Scenario {
	n: number;
	today: string;
	ahead: { date: string; state: DayKind }[];
	past: 'saved' | 'blank' | 'off';
	away: boolean;
}

const sessionOn = (n: number, date: string) => signed(n).find((s) => s.date === date) ?? coachDay(n, date);
const run = ({ n, today, ahead, past, away: isAway }: Scenario) => {
	const before = signed(n).filter((s) => s.date < today);
	const plan = [...before, ...ahead.filter((d) => hasSession(d.state)).map((d) => sessionOn(n, d.date))];
	const records = [...(past === 'blank' ? [] : before.map((s) => (past === 'saved' ? saved(s.date) : off(s.date)))), ...ahead.flatMap((d) => stateRecords(d.date, d.state))];
	return { plan, decisions: decide(tickInput(n, today, { plan, records, calendar: isAway ? away(n) : {}, coachWeeks: [] })) };
};
const label = (s: Scenario) => `week ${s.n} on ${s.today}, past ${s.past}${s.away ? ', away' : ''}: ${s.ahead.map((d) => `${d.date.slice(5)} ${d.state}`).join(', ') || 'Sunday'}`;

// why: the coach answers as well as it can, with a session on every day it may write on; the decision has a valid answer only if one of them is still there after the tick drops days before from and merges
const canAnswer = (s: Scenario, plan: PlanSession[], from: string) => {
	const answer = s.ahead.filter((d) => writable(d.state)).map((d) => ({ ...sessionOn(s.n, d.date), title: 'Answer' }));
	return mergeRevision(plan, answer.filter((a) => a.date >= from), from).some((a) => a.title === 'Answer');
};

const scenarios = (n: number, states: (date: string) => readonly DayKind[], pasts: Scenario['past'][], aways: boolean[]): Scenario[] =>
	Array.from({ length: 7 }, (_, i) => addDays(mondayOfWeek(n), i)).flatMap((today) => {
		const days = trainingDays(n).filter((date) => date >= today);
		return combinations(days.map(states)).flatMap((kinds) =>
			pasts.flatMap((past) => aways.map((isAway) => ({ n, today, ahead: days.map((date, i) => ({ date, state: kinds[i]! })), past, away: isAway })))
		);
	});

// why: each signed week with its own rest days, then one week with a session or none on any day, as after earlier revisions
const asSigned = () =>
	weekNumbers.flatMap((n) =>
		scenarios(n, (date) => (signed(n).some((s) => s.date === date) ? ['planned', 'saved', 'off'] : ['empty', 'emptyOff']), ['saved', 'blank', 'off'], [false, true])
	);
const anyShape = () => scenarios(3, () => dayStates, ['off'], [false]);
const grids: [string, () => Scenario[]][] = [
	['every signed week as planned', asSigned],
	['week 3 with any day planned, trained, started, off or empty', anyShape]
];

describe('satisfiability: a rewrite-days always has a valid answer', () => {
	describe.each(grids)('%s', (_, grid) => {
		const results = grid().map((s) => ({ s, ...run(s) }));
		const rewrites = results.flatMap((r) => {
			const rewrite = rewriteDays(r.decisions);
			return rewrite ? [{ ...r, from: rewrite.from }] : [];
		});

		it('with no day left to write on from today to Saturday, no rewrite-days is decided (rules out asking for a week whose remaining days are all off or trained, where the model invents a session)', () => {
			const closed = results.filter(({ s }) => !s.ahead.some((d) => writable(d.state)));
			expect(closed.length).toBeGreaterThan(0);
			expect(closed.filter((r) => rewriteDays(r.decisions)).map((r) => label(r.s)).slice(0, 5)).toEqual([]);
		});

		it('every rewrite-days keeps at least one day the coach may write on once the tick has dropped the days before from (rules out counting an empty day that comes before from, whose session is thrown away)', () => {
			expect(rewrites.length).toBeGreaterThan(0);
			expect(rewrites.filter((r) => !canAnswer(r.s, r.plan, r.from)).map((r) => `${label(r.s)}; from ${r.from}`).slice(0, 5)).toEqual([]);
		});

		it('a planned day off or away, with a day to write on at or after the first day to revise, is decided (rules out a tick that never rewrites, or that counts only planned days as open)', () => {
			const due = results.filter(({ s }) => {
				const toRevise = s.ahead.filter((d) => d.state === 'planned' || d.state === 'off');
				const first = toRevise[0]?.date;
				const reason = toRevise.some((d) => d.state === 'off' || s.away);
				return first !== undefined && reason && s.ahead.some((d) => d.date >= first && writable(d.state));
			});
			expect(due.some(({ s }) => !s.ahead.some((d) => d.state === 'planned')), 'some due case has only empty days open').toBe(true);
			expect(due.filter((r) => !rewriteDays(r.decisions)).map((r) => label(r.s)).slice(0, 5)).toEqual([]);
		});

		it('a main-lift day behind marked off is decided when a planned day and a day to write on are left, and a blank one never adds a reason (rules out a proof that never reaches the missed-lift question, or a tick that still asks about blank days)', () => {
			const raised = (r: (typeof results)[number]) => rewriteDays(r.decisions)?.signals.some((x) => x.kind === 'missedMainLift') ?? false;
			const lost = results.filter(({ s }) => s.past === 'off' && s.ahead.some((d) => d.state === 'planned') && !s.ahead.some((d) => d.state === 'saved' || d.state === 'started') && signed(s.n).some((day) => day.date < s.today && day.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'percentSets'))));
			expect(lost.length).toBeGreaterThan(0);
			expect(lost.filter((r) => !raised(r)).map((r) => label(r.s)).slice(0, 5)).toEqual([]);
			expect(results.filter((r) => r.s.past !== 'off' && raised(r)).map((r) => label(r.s)).slice(0, 5)).toEqual([]);
		});

		it('next week is written from Friday on in weeks 1 to 12 whatever this week\'s days are (rules out dropping the weekly write along with the rewrite)', () => {
			const wrong = results.filter(({ s, decisions }) => {
				const written = decisions.filter((d) => d.action === 'rewrite-week').map((d) => d.week);
				const expected = s.n < 13 && s.today >= addDays(mondayOfWeek(s.n), 4) ? [s.n + 1] : [];
				return JSON.stringify(written) !== JSON.stringify(expected);
			});
			expect(wrong.map((r) => label(r.s)).slice(0, 5)).toEqual([]);
		});
	});

	it('2026-12-19, the day that failed: Monday to Friday trained and Saturday off decides only next week (rules out a rewrite for a day off)', () => {
		const { decisions } = run({ n: 3, today: '2026-12-19', ahead: [{ date: '2026-12-19', state: 'off' }], past: 'saved', away: false });
		expect(decisions).toEqual([expect.objectContaining({ action: 'rewrite-week', week: 4 })]);
	});

	it('week 13 on Friday 2027-02-26, which has no session, with Saturday off: if a rewrite-days is decided, a session written on Friday survives it (rules out from = the Saturday off, which drops the only day open)', () => {
		const s: Scenario = { n: 13, today: '2027-02-26', ahead: [{ date: '2027-02-26', state: 'empty' }, { date: '2027-02-27', state: 'off' }], past: 'saved', away: false };
		expect(signed(13).map((day) => day.date)).not.toContain('2027-02-26');
		const { plan, decisions } = run(s);
		const rewrite = rewriteDays(decisions);
		expect(rewrite === undefined || canAnswer(s, plan, rewrite.from), `from ${rewrite?.from}`).toBe(true);
	});

	it('a session on Sunday does not open a week with every day to Saturday off or past (rules out counting Sunday, which the coach is never offered)', () => {
		const sunday = { ...signed(3).at(-1)!, date: '2026-12-20' };
		const plan = [...signed(3).filter((s) => s.date < '2026-12-19'), sunday];
		const records = [...plan.filter((s) => s.date < '2026-12-19').map((s) => saved(s.date)), off('2026-12-19')];
		for (const today of ['2026-12-19', '2026-12-20']) {
			expect(decide(tickInput(3, today, { plan, records, calendar: { '2026-12-20': 'hotel' } })), today).toEqual([]);
		}
	});
});
