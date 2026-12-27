import { z } from 'zod';
import { addDays } from '#lib/domain/calendar.ts';
import { calendarDates } from '#lib/domain/away.ts';
import { planWeeks, spentItems, weekOf } from '#lib/domain/coach-decide.ts';
import type { DecisionRecord, Outline, OutlineCause } from '#lib/domain/coach-updates.ts';
import { mainLifts, phaseName } from '#lib/domain/evolution.ts';
import { equipment, optionsFor, type LocationCalendar } from '#lib/domain/locations.ts';
import { isAwayRecord, isTimeOffRecord, type AnyRecord } from '#lib/domain/log.ts';
import type { PlanSession } from '#lib/domain/plan.ts';
import { timeOffOn } from '#lib/domain/time-off.ts';
import { plannedTests, weekday, weekMonday, type PlannedTest } from './context.ts';
import { splitTests, testWork, withTestPlaces } from './tests.ts';

// why: one decision about the weeks ahead, made when a trip or days off break a week's shape, so each weekly write follows it instead of guessing again. It says only what no other file says: why an unwritten week departs from the block plan, and which week takes a test it loses. A written week's sessions always win over it

export interface OutlineInput {
	today: string;
	blockStart: string;
	block: (week: number) => PlanSession[];
	// why: the coach's weeks as they stand; a week absent here is unwritten, and only such a week can still be shaped
	written: ReadonlyMap<number, PlanSession[]>;
	calendar: LocationCalendar;
	records: readonly AnyRecord[];
	decisions: readonly DecisionRecord[];
}

export interface WeekLoss {
	week: number;
	days: { date: string; where: string }[];
	lifts: string[];
	tests: string[];
}

export interface OutlineDecision {
	action: 'outline';
	week: number;
	losses: WeekLoss[];
	open: number[];
	// why: each lost test with the unwritten weeks that have a day able to hold it
	moves: { id: string; from: number; lostIn: number; weeks: number[] }[];
	fingerprint: string;
}

const saturday = [0, 1, 2, 3, 4, 5];
const setDates = (records: readonly AnyRecord[]) => calendarDates(records.filter(isAwayRecord));
const daysOf = (input: OutlineInput, week: number) => saturday.map((n) => addDays(weekMonday(input.blockStart, week), n));
const liftsIn = (session: PlanSession) => mainLifts.filter((lift) => session.blocks.some((b) => b.prescriptions.some((p) => p.kind === 'percentSets' && p.lift === lift)));

const offOn = (input: OutlineInput, date: string) => timeOffOn(input.records.filter(isTimeOffRecord), date);

const openDays = (input: OutlineInput, week: number, sessions: readonly PlanSession[]) => {
	const calendar = withTestPlaces(input.calendar, sessions, weekMonday(input.blockStart, week), setDates(input.records));
	return daysOf(input, week)
		.filter((date) => !offOn(input, date))
		.map((date) => ({ date, options: optionsFor(calendar, date) }));
};

// why: a day the athlete set to home is a cause too: unlike a day nobody set, it offers no rec center, so it can strand a test
const causeOf = (input: OutlineInput, week: number) => {
	const set = setDates(input.records);
	return daysOf(input, week).flatMap((date) => {
		const off = offOn(input, date);
		const place = [input.calendar[date] ?? 'home'].flat().join('/');
		return off ? [{ date, where: `off ${off.reason}` }] : place === 'home' && !set.includes(date) ? [] : [{ date, where: place }];
	});
};

// why: a week holds its lifts while every lift day it loses has another free day with a barbell; the weekly write moves those by itself. Past that, or when a test has no day at all, other weeks have to help
export function weekLoss(input: OutlineInput, week: number): WeekLoss | undefined {
	const sessions = weekWithMoves(input, week);
	const open = openDays(input, week, sessions);
	const canLift = new Set(open.filter((d) => d.options.some((place) => equipment[place].barbell)).map((d) => d.date));
	const liftDays = input.block(week).filter((s) => liftsIn(s).length > 0);
	const lost = liftDays.filter((s) => !canLift.has(s.date));
	const spare = [...canLift].filter((date) => !liftDays.some((s) => s.date === date));
	const lifts = lost.length > spare.length ? [...new Set(lost.flatMap(liftsIn))] : [];
	const tests = splitTests(plannedTests(sessions), open).unheld.flatMap((t) => t.ids);
	return lifts.length === 0 && tests.length === 0 ? undefined : { week, days: causeOf(input, week), lifts, tests };
}

const causeText = (days: WeekLoss['days']) => days.map((d) => `${d.date}@${d.where.replace(' ', '_')}`).join('+');
const shapeItem = (loss: WeekLoss) => `${loss.week}=${causeText(loss.days)}`;

const weeksFrom = (first: number) => Array.from({ length: Math.max(0, planWeeks - first + 1) }, (_, i) => first + i);
const lossesAhead = (input: OutlineInput): WeekLoss[] => weeksFrom(firstAhead(input)).flatMap((week) => weekLoss(input, week) ?? []);

interface Standing {
	outline: Outline;
	// why: how the log read after this outline, because a trip can end, come back and be outlined again
	since: readonly DecisionRecord[];
}
const applied = (input: OutlineInput): Standing[] => input.decisions.flatMap((d, i) => (d.action === 'outline' && d.outcome === 'applied' && d.outline ? [{ outline: d.outline, since: input.decisions.slice(i + 1) }] : []));

// why: the night that opens a week still speaks for the day before it, so what the athlete changed on Sunday is a change made ahead of the trip
const begun = (input: OutlineInput, week: number) => weekMonday(input.blockStart, week) < input.today;
const firstAhead = (input: OutlineInput) => {
	const now = Math.max(1, weekOf(input.blockStart, input.today));
	return begun(input, now) ? now + 1 : now;
};

// why: a home day added beside a trip leaves the trip as it was
const unchanged = (input: OutlineInput, week: number, cause: string) => {
	const days = causeOf(input, week);
	const [then, now] = [cause.split('+'), days.map((d) => causeText([d]))];
	return then.every((day) => now.includes(day)) && days.every((d, i) => d.where === 'home' || then.includes(now[i]!));
};

const hasEnded = (since: readonly DecisionRecord[], { week, cause }: OutlineCause) => since.some((d) => d.ended?.some((e) => e.week === week && e.cause === cause));

// why: a trip changed before its week and one cut short during it leave the same calendar behind, and only the first undoes what was decided. So the change is logged on the night it is seen, and a week under way reads the log
export const endedCauses = (input: OutlineInput): OutlineCause[] => {
	const ended = applied(input).flatMap(({ outline, since }) => outline.causes.filter((c) => !begun(input, c.week) && !unchanged(input, c.week, c.cause) && !hasEnded(since, c)));
	return ended.filter((c, i) => ended.findIndex((e) => e.week === c.week && e.cause === c.cause) === i);
};

const causeStands = (input: OutlineInput, { outline, since }: Standing, week: number) => {
	const cause = outline.causes.find((c) => c.week === week);
	return cause !== undefined && !hasEnded(since, cause) && (begun(input, week) || unchanged(input, week, cause.cause));
};

// why: an outline is tied to what caused it; once a trip ahead is moved or cancelled its intents no longer speak, with no one having to delete them
export function standingOutline(input: OutlineInput): Outline | undefined {
	const latest = applied(input).at(-1);
	return latest?.outline.causes.every(({ week }) => causeStands(input, latest, week)) ? latest.outline : undefined;
}

// why: a session on a day since marked off will not be trained, so a test there is not held
const holdsTest = (input: OutlineInput, week: number, id: string) => input.written.get(week)?.some((s) => s.tests?.includes(id) && !offOn(input, s.date)) === true;

// why: the trip that moved a test speaks for it, unless its week is under way and was written with the test after all
const hasLeft = (input: OutlineInput, standing: Standing, week: number, id: string) => causeStands(input, standing, week) && !(begun(input, week) && holdsTest(input, week, id));

// why: where each of the block plan's tests is now, the one answer everything else reads. A written week that holds it settles it; otherwise the latest move whose test has left the week it was lost in, whatever a later outline is about; otherwise the block plan. at is null for a test the coach dropped
export interface PlacedTest {
	id: string;
	from: number;
	at: number | null;
}

export function placedTests(input: OutlineInput): PlacedTest[] {
	const outlines = applied(input).toReversed();
	return weeksFrom(1).flatMap((from) =>
		[...new Set(input.block(from).flatMap((s) => s.tests ?? []))].map((id): PlacedTest => {
			for (const standing of outlines) {
				const move = standing.outline.tests.find((m) => m.id === id && m.from === from);
				if (!move) continue;
				const held = move.to !== null && holdsTest(input, move.to, id);
				// why: a week written without the test gives it back to the week it came from, while that one can still be asked about
				const refused = move.to !== null && !held && input.written.has(move.to) && !begun(input, move.lostIn);
				if (held || (!refused && hasLeft(input, standing, move.lostIn, id))) return { id, from, at: move.to };
			}
			return { id, from, at: from };
		})
	);
}

// why: the block plan's week as the outlines leave it: a moved test's own session comes along, because it names the place the test needs
export function weekWithMoves(input: OutlineInput, week: number): PlanSession[] {
	const placed = placedTests(input);
	const gone = new Set(placed.filter((t) => t.from === week && t.at !== week).map((t) => t.id));
	const stay = input.block(week).map((s) => (s.tests?.some((id) => gone.has(id)) ? { ...s, tests: s.tests.filter((id) => !gone.has(id)) } : s));
	const arrive = placed
		.filter((t) => t.at === week && t.from !== week)
		.flatMap((t) => {
			const source = input.block(t.from).find((s) => s.tests?.includes(t.id));
			const date = input.written.get(week)?.find((s) => s.tests?.includes(t.id))?.date;
			return source ? [{ ...source, week, title: `Moved here from week ${t.from}; any open day this week can take it`, date: date ?? weekMonday(input.blockStart, week), tests: [t.id] }] : [];
		});
	return [...stay, ...arrive];
}

// why: a moved test has no day of its own yet, so it is offered on any day still open
export function testsOf(input: OutlineInput, week: number, from: string): PlannedTest[] {
	const sessions = weekWithMoves(input, week);
	const written = input.written.has(week);
	return plannedTests(sessions.map((s) => (!written && s.week === week && !input.block(week).some((b) => b.id === s.id) && s.date < from ? { ...s, date: from } : s)), from);
}

export function decideOutline(input: OutlineInput): OutlineDecision | undefined {
	const now = weekOf(input.blockStart, input.today);
	if (now < 1 || now >= planWeeks) return undefined;
	const open = weeksFrom(now + 1).filter((week) => !input.written.has(week));
	const losses = lossesAhead(input);
	if (open.length === 0 || losses.length === 0) return undefined;
	const placed = placedTests(input);
	const moves = losses.flatMap((loss) =>
		placed
			.filter((t) => t.at === loss.week && loss.tests.includes(t.id))
			.flatMap(({ id, from }) => {
				const source = input.block(from).filter((s) => s.tests?.includes(id));
				const weeks = open.filter((week) => !placed.some((t) => t.id === id && t.at === week) && splitTests([{ date: '', title: '', ids: [id] }], openDays(input, week, [...weekWithMoves(input, week), ...source])).held.length > 0);
				return weeks.length > 0 ? [{ id, from, lostIn: loss.week, weeks }] : [];
			})
	);
	const covered = new Set(standingOutline(input)?.causes.map((c) => c.week));
	if (moves.length === 0 && losses.every((l) => covered.has(l.week))) return undefined;
	const spent = spentItems(input.decisions);
	if (losses.every((l) => spent.has(`shape:${shapeItem(l)}`))) return undefined;
	return { action: 'outline', week: losses[0]!.week, losses, open, moves, fingerprint: `outline|shape:${losses.map(shapeItem).join(',')}` };
}

export const intentLimit = 160;
export const OutlineAnswer = z.strictObject({
	weeks: z.array(z.strictObject({ week: z.int(), intent: z.string().min(1) })),
	tests: z.array(z.strictObject({ id: z.string().min(1), week: z.int().nullable() }))
});
export type OutlineAnswer = z.infer<typeof OutlineAnswer>;

// why: loads, paces and set counts belong to the sessions; in an outline they would be a second copy that drifts. No digits is a rule the coach can follow and a check cannot misread, so only the numbers that name something may stay
const weekNumber = '(?:1[0-3]|[1-9])\\b';
// why: right after "week" a number can only be a week; further along a list it may be a quantity
const listed = `${weekNumber}(?! ?(?:%|(?:lbs?|pounds?|kgs?|kilos?|reps?|sets?|miles?|km|min|minutes?|hours?|x|(?:easy|hard) (?:miles?|min|minutes?|sets?|reps?))\\b))`;
const names = new RegExp(
	[
		`\\bweeks ${weekNumber}(?:(?:,? (?:and|or|to|through) |, ?| ?[-–] ?)${listed})*`,
		`\\b(?:week|cycle|zones?) ${weekNumber}(?: (?:and|or) ${listed})?`,
		...Object.keys(testWork).filter((id) => /\d/.test(id)).map((id) => `\\b${id}\\b`),
		'\\b(?:the|retest(?: the)?) 400[ -]?m\\b(?! (?:repeats?|intervals?))',
		'\\b400(?:[ -]?m(?:et(?:er|re)s?)?(?= (?:re)?(?:test|check|benchmark|time trial)))?\\b(?![ -]?m(?:et|\\b))(?! ?(?:%|(?:lbs?|pounds?|kgs?|kilos?|reps?)\\b))',
		'\\b(?:[12][ -]?mi(?:le)?|(?:5|10)[ -]?k|1[ -]?rep[ -]max|1rm|5/3/1)\\b',
		'\\bWOD #?3\\b'
	].join('|'),
	'gi'
);
const namesSpecifics = (intent: string) => /\d/.test(intent.replace(names, ''));

// why: two tests can share an id (Grace in weeks 9 and 13), so the answers for an id are matched to its moves rather than read in order
function assign(moves: OutlineDecision['moves'], answers: readonly (number | null)[]): (number | null)[] | undefined {
	const [move, ...rest] = moves;
	if (!move) return answers.length === 0 ? [] : undefined;
	for (const [i, week] of answers.entries()) {
		if (week !== null && !move.weeks.includes(week)) continue;
		const others = assign(rest, answers.toSpliced(i, 1));
		if (others) return [week, ...others];
	}
	return undefined;
}

function movesOf(decision: OutlineDecision, answer: OutlineAnswer): Map<string, (number | null)[] | undefined> {
	const ids = [...new Set(decision.moves.map((m) => m.id))];
	return new Map(
		ids.map((id) => {
			const weeks = answer.tests.filter((t) => t.id === id).map((t) => t.week);
			const taken = weeks.filter((w) => w !== null);
			return [id, new Set(taken).size === taken.length ? assign(decision.moves.filter((m) => m.id === id), weeks) : undefined];
		})
	);
}

export function outlineProblems(decision: OutlineDecision, answer: OutlineAnswer): string[] {
	const weeks = answer.weeks.map((w) => w.week);
	return [
		...weeks.filter((week, i) => weeks.indexOf(week) !== i).map((week) => `week ${week} appears twice; give it one intent`),
		...weeks.filter((week) => !decision.open.includes(week)).map((week) => `week ${week} cannot be shaped; use only weeks ${decision.open.join(', ')}`),
		...decision.losses.filter((l) => decision.open.includes(l.week) && !weeks.includes(l.week)).map((l) => `week ${l.week} is out of shape and has no intent`),
		...(weeks.length === 0 ? ['give at least one week an intent'] : []),
		...answer.weeks.filter((w) => w.intent.length > intentLimit).map((w) => `week ${w.week}: the intent is ${w.intent.length} characters; the most is ${intentLimit}`),
		...answer.weeks.filter((w) => namesSpecifics(w.intent)).map((w) => `week ${w.week}: write no numbers in an intent except week numbers and the names of tests (400, 5k, 1 mile); loads, percentages, sets, reps, distances and minutes belong to its sessions`),
		...[...movesOf(decision, answer)].filter(([, weeks]) => !weeks).map(([id]) => {
			const moves = decision.moves.filter((m) => m.id === id);
			return `test "${id}" needs ${moves.length === 1 ? 'one entry' : `${moves.length} entries, in different weeks`}: ${moves.map((m) => `week ${m.weeks.join(', ')} or null`).join('; and ')}`;
		}),
		...answer.tests.filter((t) => !decision.moves.some((m) => m.id === t.id)).map((t) => `test "${t.id}" is not one to move; leave it out`)
	];
}

export function outlineFrom(decision: OutlineDecision, answer: OutlineAnswer): Outline {
	const moves = movesOf(decision, answer);
	return {
		causes: decision.losses.map((loss) => ({ week: loss.week, cause: causeText(loss.days) })),
		weeks: answer.weeks.toSorted((a, b) => a.week - b.week),
		tests: [...moves].flatMap(([id, weeks]) => decision.moves.filter((m) => m.id === id).map(({ from, lostIn }, i) => ({ id, from, lostIn, to: weeks?.[i] ?? null })))
	};
}

const liftText = (session: PlanSession) =>
	session.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'percentSets' && (mainLifts as readonly string[]).includes(p.lift) ? [`${p.lift} ${p.sets.map((s) => `${Math.round(s.pct * 100)}%x${s.reps}`).join(' ')}`] : [])));

// why: what each coming week was for and what the athlete has set in it, a line a day; the full sessions of weeks not yet written would only invite copying them
export function weeksAhead(input: OutlineInput, weeks: readonly number[]): string {
	return weeks
		.map((week) => {
			const sessions = input.written.get(week) ?? weekWithMoves(input, week);
			const block = sessions.filter((s) => input.written.has(week) || input.block(week).some((b) => b.id === s.id));
			const calendar = withTestPlaces(input.calendar, sessions, weekMonday(input.blockStart, week), setDates(input.records));
			const lines = daysOf(input, week).map((date) => {
				const off = offOn(input, date);
				const session = block.find((s) => s.date === date);
				const where = off ? `off (${off.reason})` : optionsFor(calendar, date).join(' or ');
				return [`${date} ${weekday(date)}`, where, session?.title ?? 'rest', ...(session ? liftText(session) : []), ...(session?.tests?.length ? [`tests ${session.tests.join(', ')}`] : [])].join(' | ');
			});
			const arriving = placedTests(input).filter((m) => m.at === week && m.from !== week && !input.written.has(week)).map((m) => `also holds the test ${m.id}, moved from week ${m.from}`);
			return [`Week ${week} (${phaseName(week)}${input.written.has(week) ? ', already written' : ''})`, ...lines, ...arriving].join('\n');
		})
		.join('\n\n');
}

const outlineText = (outline: Outline) => [...outline.weeks.map((w) => `Week ${w.week}: ${w.intent}`), ...outline.tests.map((t) => `Test ${t.id}: ${t.to === null ? `dropped from week ${t.from}` : `from week ${t.from} to week ${t.to}`}`)].join('\n');

const lookAhead = 4;

// why: the weekly write sees what is coming and the one decision made about it, so it can prepare for a week it is not writing
export function aheadSections(input: OutlineInput, week: number): string {
	const standing = standingOutline(input);
	const coming = weeksFrom(week + 1).slice(0, lookAhead);
	const parts = [
		...(coming.length > 0 ? [`<coming_weeks>\nThe weeks after this one, as they stand. Do not write them; use them to judge what this week should prepare for.\n${weeksAhead(input, coming)}\n</coming_weeks>`] : []),
		...(standing?.weeks.some((w) => w.week >= week) ? [`<outline>\nYour own decision about the weeks ahead. Write week ${week} to serve it. If the athlete's record now calls for something else, follow the record and say so in "why".\n${outlineText(standing)}\n</outline>`] : [])
	];
	return parts.join('\n\n');
}

export function outlineTask(input: OutlineInput, decision: OutlineDecision): string {
	const lost = decision.losses.map((l) => `Week ${l.week}: ${l.days.map((d) => `${d.date} ${weekday(d.date)} ${d.where}`).join(', ')}. ${[l.lifts.length > 0 ? `Not enough days with a barbell for ${l.lifts.join(', ')}.` : '', l.tests.length > 0 ? `No day can hold the tests ${l.tests.join(', ')}.` : ''].filter(Boolean).join(' ')}`);
	const previous = applied(input).at(-1)?.outline;
	const now = weekOf(input.blockStart, input.today);
	return [
		`<block_ahead>\n${weeksAhead(input, weeksFrom(firstAhead(input)))}\n</block_ahead>`,
		`<weeks_out_of_shape>\n${lost.join('\n')}\n</weeks_out_of_shape>`,
		`<tests_to_move>\n${decision.moves.length > 0 ? `Give each of these a new week, or null to drop it when no week can take it well. List only these under "tests"; one listed twice is two tests, and needs two weeks:\n${decision.moves.map((m) => `${m.id} (from week ${m.from}): week ${m.weeks.join(' or ')}`).join('\n')}` : 'None: "tests" is an empty list.'}\nEvery other test stays in the week it is in, so no intent moves one. A check of the training max is a lift, not one of these tests: it goes in an intent.\n</tests_to_move>`,
		...(previous ? [`<previous_outline>\n${outlineText(previous)}\n</previous_outline>`] : []),
		`Today is ${input.today}, in week ${now}. Outline the block around the weeks out of shape. Leave out every week that goes on as the block plan has it. You can shape weeks ${decision.open.join(', ')}.\n\nReturn {"weeks": [{"week", "intent"}], "tests": [{"id", "week"}]} matching the schema.`
	].join('\n\n');
}
