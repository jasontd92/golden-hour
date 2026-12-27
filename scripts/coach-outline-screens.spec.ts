import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { withAway, type AwayRecord } from '#lib/domain/away.ts';
import { addDays } from '#lib/domain/calendar.ts';
import { outlinedWeeks } from '#lib/domain/coach-outline.ts';
import { coachUpdates, type DecisionRecord, type Outline } from '#lib/domain/coach-updates.ts';
import type { AnyRecord } from '#lib/domain/log.ts';
import type { PlanSession } from '#lib/domain/plan.ts';
import { readLivePlan } from './coach-tick.ts';
import { blockStart, blockWeek, dayOf, daysAs, inputOn, inTheEvening, makeScratch, mondayOf, night, startBlock, stay, weekNumbers, withTraining, writtenWeeks, type Kind } from './fixtures/coach-nights.ts';
import { judge, type Take } from './fixtures/coach-stand-in.ts';
import { aheadSections, placedTests, type OutlineInput } from './head-coach/outline.ts';

// why: the tick follows an outline and the screens show it, each from the same log but by its own reading. These ask both the same question: first after each of the tick's own nights over the frozen block plan, then over every state a few nights and a failed or refused write can leave. Only the model is a stand-in, and all trips are invented
vi.mock('./head-coach/gateway.ts', async () => (await import('./fixtures/coach-stand-in.ts')).gateway);

const repo = process.cwd();
let scratch: string;
beforeAll(() => {
	scratch = makeScratch();
	process.chdir(scratch);
});
afterAll(() => {
	process.chdir(repo);
	rmSync(scratch, { recursive: true, force: true });
});

const moveWords = (id: string, from: number, to: number | null) => `${id} ${from}>${to ?? 'dropped'}`;

function compare(input: OutlineInput, plan: readonly PlanSession[], written: readonly number[]) {
	const shown = outlinedWeeks(coachUpdates(input.decisions, {}), plan, written);
	const placed = placedTests(input).filter((t) => t.at !== t.from);
	const wrong: string[] = [];
	let [moves, intents] = [0, 0];
	for (const week of weekNumbers.filter((w) => mondayOf(w) >= input.today && !written.includes(w))) {
		const screen = shown.find((w) => w.week === week);
		const follows = placed.filter((t) => t.from === week || t.at === week).map((t) => moveWords(t.id, t.from, t.at)).toSorted();
		const says = screen?.tests.map((t) => moveWords(t.id, t.from, t.to)).toSorted() ?? [];
		moves += follows.length;
		if (JSON.stringify(says) !== JSON.stringify(follows)) wrong.push(`${input.today}, week ${week}: the screen says [${says}], the tick follows [${follows}]`);
		const intent = new RegExp(`^Week ${week}: (.*)$`, 'm').exec(aheadSections(input, week).split('<outline>')[1] ?? '')?.[1];
		if (intent) intents++;
		if (screen?.intent !== intent) wrong.push(`${input.today}, week ${week}: the screen says "${screen?.intent}", the tick follows "${intent}"`);
	}
	return { wrong, moves, intents, onWritten: shown.filter((w) => written.includes(w.week)).map((w) => `${input.today}: week ${w.week} is written`) };
}

const removed = (record: AnyRecord, on: string) => ({ ...record, revision: 2, deletedAt: inTheEvening(on) }) as AnyRecord;
const whole = (n: number, kind: Kind) => daysAs(dayOf(n, 0), dayOf(n, 5), kind);

interface Told {
	from: string;
	records: AnyRecord[];
}
const stories: [string, Take, (n: number) => Told[]][] = [
	['a week off', 'drop', (n) => [{ from: dayOf(n - 2, 1), records: [whole(n, 'off')] }]],
	['a week outdoors, cancelled the Wednesday before', 'next', (n) => {
		const trip = whole(n, 'outdoor');
		return [{ from: dayOf(n - 2, 1), records: [trip] }, { from: dayOf(n - 1, 2), records: [removed(trip, dayOf(n - 1, 2))] }];
	}],
	['a week outdoors, its tests sent to the week before, changed to home the Saturday before', 'first', (n) => {
		const trip = whole(n, 'outdoor');
		return [{ from: dayOf(n - 2, 1), records: [trip] }, { from: dayOf(n - 1, 5), records: [trip, stay(dayOf(n, 0), dayOf(n, 5), 'home', inTheEvening(dayOf(n - 1, 5)))] }];
	}],
	['a week outdoors, then the week after it too', 'next', (n) => {
		const trip = whole(n, 'outdoor');
		return [{ from: dayOf(n - 2, 1), records: [trip] }, { from: dayOf(n - 2, 3), records: [trip, whole(n + 1, 'outdoor')] }];
	}],
	['a week outdoors, then a week off two weeks later', 'last', (n) => {
		const trip = whole(n, 'outdoor');
		return [{ from: dayOf(n - 2, 1), records: [trip] }, { from: dayOf(n - 1, 1), records: [trip, whole(n + 2, 'off')] }];
	}],
	['a week off, marked the Saturday after the week was written', 'last', (n) => [{ from: dayOf(n - 2, 1), records: [] }, { from: dayOf(n - 1, 5), records: [whole(n, 'off')] }]],
	['a week outdoors, then the week its tests went to off, marked the Saturday after that week was written', 'next', (n) => {
		const trip = whole(n, 'outdoor');
		return [{ from: dayOf(n - 2, 1), records: [trip] }, { from: dayOf(n, 5), records: [trip, whole(n + 1, 'off')] }];
	}]
];
// why: the weeks with a test that outdoors cannot hold, and room for a second trip after them
const tripWeeks = [6, 8, 9, 10];

describe('what Plan shows of an outline is what the tick follows', () => {
	it.each(stories)('%s, tests to the "%s" week: after every night, each week not yet written shows exactly the moved tests and the intent its write would be given, and a written week shows nothing (rules out a screen that keeps an ended or replaced intent, forgets an older move that still stands, leaves an outline beside the sessions that replaced it, or counts a test on a day off as held)', async (_name, take, story) => {
		const wrong: string[] = [];
		let [moves, intents] = [0, 0];
		for (const n of tripWeeks) {
			startBlock(n - 2);
			judge.take = take;
			const told = story(n);
			const log: DecisionRecord[] = [];
			for (let today = told[0]!.from; today <= dayOf(n + 1, 1); today = addDays(today, 1)) {
				const records = withTraining(today, told.findLast((t) => t.from <= today)!.records);
				await night(today, records, log);
				const { plan, coachWeeks } = readLivePlan();
				const seen = compare(inputOn(today, records, log), plan, coachWeeks);
				moves += seen.moves;
				intents += seen.intents;
				wrong.push(...[...seen.wrong, ...seen.onWritten].map((w) => `trip in week ${n}: ${w}`));
			}
			expect(writtenWeeks().size).toBeGreaterThan(n - 2);
		}
		expect(moves, 'moved tests compared').toBeGreaterThan(0);
		expect(intents, 'intents compared').toBeGreaterThan(0);
		expect(wrong.slice(0, 6), `${wrong.length} disagreements`).toEqual([]);
	}, 60_000);

	// why: the 5k row of week 8, moved once and perhaps again when its new week is lost too. The coach writes the weeks in order, and a week it wrote may hold the row or not: a write can leave a test out, and a rewrite that fails leaves it where it was
	const row = 'row-5k';
	// why: the row is always written on a Monday, so days off that start on Tuesday leave it held
	const losses = { outdoors: { first: 0, kind: 'outdoor', where: 'outdoor' }, off: { first: 0, kind: 'off', where: 'off_unavailable' }, 'off from Tuesday': { first: 1, kind: 'off', where: 'off_unavailable' } } as const;
	type Loss = keyof typeof losses;
	const pairs: [Loss, Loss][] = [['outdoors', 'outdoors'], ['off', 'off'], ['off from Tuesday', 'off from Tuesday'], ['outdoors', 'off'], ['off', 'outdoors']];
	const cause = (week: number, loss: Loss) => ({ week, cause: [0, 1, 2, 3, 4, 5].slice(losses[loss].first).map((i) => `${dayOf(week, i)}@${losses[loss].where}`).join('+') });
	const line = (today: string, over: Partial<DecisionRecord>): DecisionRecord => ({ at: `${today}T07:00:00.000Z`, today, fingerprint: `outline|shape:${today}`, action: 'outline', week: 8, signals: [], model: 'test/judge', costUsd: 0, seconds: 0, outcome: 'applied', ...over });
	const outlineOf = (lostIn: number, to: number | null, loss: Loss): Outline => ({ causes: [cause(lostIn, loss)], weeks: [{ week: lostIn, intent: `Lost in week ${lostIn}, to ${to ?? 'no week'}.` }], tests: [{ id: row, from: 8, lostIn, to }] });
	const sessionsOf = (n: number, holdsRow: boolean): PlanSession[] => blockWeek(n).map((s, i) => {
		const { tests = [], ...rest } = s;
		const kept = [...tests.filter((t) => t !== row), ...(holdsRow && i === 0 ? [row] : [])];
		return kept.length > 0 ? { ...rest, tests: kept } : rest;
	});

	interface State {
		what: string;
		input: OutlineInput;
		plan: PlanSession[];
		written: number[];
	}
	function everyState([firstLoss, secondLoss]: [Loss, Loss]): State[] {
		const states: State[] = [];
		const lossOf = (week: number) => (week === 8 ? firstLoss : secondLoss);
		for (const first of [7, 9, 10, null])
			for (const second of first === null ? [undefined] : [undefined, ...[7, 9, 10, 11, null].filter((w) => w !== first)])
				for (const last of [6, 7, 8, 9, 10]) {
					const [lostIn, to] = second === undefined || first === null ? [8, first] : [first, second];
					const holders = [undefined, lostIn, ...(to === null ? [] : [to])].filter((w) => w === undefined || w <= last);
					for (const holder of holders) {
						const written = weekNumbers.filter((w) => w <= last);
						const weeks = new Map(written.map((w) => [w, sessionsOf(w, w === holder)]));
						const plan = weekNumbers.flatMap((w) => weeks.get(w) ?? blockWeek(w));
						const lost = [...new Set([8, lostIn])];
						const log = [line(dayOf(5, 1), { outline: outlineOf(8, first, firstLoss) }), ...(lostIn === 8 ? [] : [line(dayOf(5, 2), { outline: outlineOf(lostIn, to, secondLoss) })])];
						for (const over of [undefined, ...lost]) {
							const decisions = [...log, ...(over === undefined ? [] : [line(dayOf(5, 3), { action: 'outline-ended', ended: [cause(over, lossOf(over))] })])];
							const trips = lost.filter((w) => w !== over).map((w) => daysAs(dayOf(w, losses[lossOf(w)].first), dayOf(w, 5), losses[lossOf(w)].kind));
							// why: with the weeks up to one written, tonight is between the Friday that wrote it and the Thursday after
							for (const today of [dayOf(last - 1, 5), dayOf(last, 0), dayOf(last, 2)]) {
								// why: until its week begins, a week still written with the test it is about to lose can be read either way: the tick has decided to move it, and the sessions still hold it. On a day off nothing is held, so there both must say it moved
								if (holder === lostIn && !(lossOf(lostIn) === 'off' && over !== lostIn) && today <= mondayOf(lostIn)) continue;
								const what = `8>${first ?? 'dropped'}${lostIn === 8 ? '' : `, then lost in week ${lostIn}, >${to ?? 'dropped'}`}; written to week ${last}, the row in ${holder ? `week ${holder}` : 'none of them'}; ${over ? `the trip of week ${over} ended` : 'every trip stands'}`;
								states.push({ what, input: { today, blockStart, block: blockWeek, written: weeks, calendar: withAway({}, trips.filter((r): r is AwayRecord => 'kind' in r && r.kind === 'away')), records: trips, decisions }, plan, written });
							}
						}
					}
				}
		return states;
	}

	it.each(pairs)('the row lost to a week %s, and if moved twice then to a week %s, the weeks written up to any of 6 to 10 with it or without it, each trip standing or ended: the screen and the tick place it alike (rules out reading only the latest move when the week it names was written without the test, showing a move though the week it left holds the test, hiding one the new week holds because its trip ended, a test on a day off read as held, or any day off read as losing the whole week)', (...pair) => {
		const states = everyState(pair);
		const wrong = states.flatMap(({ what, input, plan, written }) => compare(input, plan, written).wrong.map((w) => `${what}: ${w}`));
		expect(states.length).toBeGreaterThan(500);
		expect(wrong.slice(0, 6), `${wrong.length} disagreements over ${states.length} states`).toEqual([]);
	});
});
