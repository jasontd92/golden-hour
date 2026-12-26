import 'fake-indexeddb/auto';
import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { roundSplits, timerAt, timerPhases } from '#lib/domain/interval-timer.ts';
import { PlanWeek, type PlanSession } from '#lib/domain/plan.ts';
import { workoutLines } from '#lib/ui/workout-text.ts';
import { LogFlow } from './flow.svelte.ts';
import { pieceKey, rememberedPieces, rememberPieces, type TimedPiece } from './pieces.ts';
import type { Rest } from './rest.ts';
import { stepTitle } from './steps.ts';
import { openLogStore } from './store.ts';
import { savedRun, saveRun } from './timer-run.ts';

// why: frozen plan data. Week 4 is the head coach's week as served on 2026-12-21, the day the athlete found the bike's timer missing; the live head-coach/ is never read, so what the coach writes next cannot change these
const weeksIn = (dir: string) => globSync(`${dir}/week-*.json`).sort().map((file) => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8'))));
const coachWeeks = weeksIn('e2e/fixtures/coach/weeks');
const coachNumbers = new Set(coachWeeks.map((week) => week[0]!.week));
const allSessions = [...weeksIn('e2e/fixtures/plan').filter((week) => !coachNumbers.has(week[0]!.week)), ...coachWeeks].flat();
const on = (date: string): PlanSession => {
	const session = allSessions.find((s) => s.date === date);
	if (!session) throw new Error(`no frozen session on ${date}`);
	return session;
};
const bikeDay = on('2026-12-21');
const mileDay = on('2026-12-23');
const upperBodyDay = on('2026-12-24');
const coupletDay = on('2026-12-25');
const amrapDay = on('2026-12-11');
const franDay = on('2026-12-07');
const twoScores = on('2027-02-27');

class MemoryStorage implements Storage {
	#items = new Map<string, string>();
	get length() {
		return this.#items.size;
	}
	clear = () => this.#items.clear();
	getItem = (key: string) => this.#items.get(key) ?? null;
	key = (index: number) => [...this.#items.keys()][index] ?? null;
	removeItem = (key: string) => void this.#items.delete(key);
	setItem = (key: string, value: string) => void this.#items.set(key, value);
}

const minutes = (n: number) => n * 60_000;
const seconds = (n: number) => n * 1000;
const getReady = seconds(10);
let dbCount = 0;

// why: one device. Each open() is a page load: a new flow over the same log and the same browser storage, kept by the app's own functions
function device(session: PlanSession, { past = false, storage = new MemoryStorage() } = {}) {
	const store = openLogStore(`session-guide-${dbCount++}`);
	let now = Date.parse(`${session.date}T16:00:00Z`);
	let rest: Rest | undefined;
	const key = (piece: TimedPiece) => pieceKey(session.date, piece);
	const timedPiece = (flow: LogFlow, name: string): TimedPiece => {
		const piece = flow.pieces.find((p) => p.name === name);
		if (piece?.kind !== 'timed') throw new Error(`${name} is not a timed step on ${session.date}`);
		return piece;
	};
	const run = (flow: LogFlow, name: string) => {
		const saved = savedRun(key(timedPiece(flow, name)), storage);
		if (!saved) throw new Error(`${name} has no run`);
		return saved;
	};
	return {
		now: () => now,
		pass: (ms: number) => void (now += ms),
		open: async () => {
			const flow = new LogFlow(session, {
				store: () => store,
				deviceId: () => 'device-1',
				recallRest: () => rest,
				keepRest: (next) => (rest = next),
				saved: () => {},
				now: () => new Date(now),
				past,
				recallPieces: () => rememberedPieces(storage),
				keepPieces: (progress) => rememberPieces(progress, storage),
				timerRun: (piece) => savedRun(key(piece), storage),
				keepTimerRun: (piece, next) => saveRun(key(piece), next, storage)
			});
			await flow.resume();
			return flow;
		},
		start: (flow: LogFlow, name: string) => saveRun(key(timedPiece(flow, name)), { startedAt: now, marks: [] }, storage),
		stop: (flow: LogFlow, name: string) => {
			const was = run(flow, name);
			saveRun(key(timedPiece(flow, name)), { ...was, marks: [...was.marks, now] }, storage);
		},
		round: (flow: LogFlow, name: string) => {
			const was = run(flow, name);
			saveRun(key(timedPiece(flow, name)), { ...was, rounds: [...(was.rounds ?? []), now] }, storage);
		},
		reset: (flow: LogFlow, name: string) => saveRun(key(timedPiece(flow, name)), undefined, storage),
		forget: () => storage.clear(),
		runOf: (flow: LogFlow, name: string) => savedRun(key(timedPiece(flow, name)), storage),
		sessions: async () => [...(await (await store).sessions()).values()]
	};
}

const place = (flow: LogFlow) => (flow.piece ? flow.piece.name : flow.step ? stepTitle(flow.step) : 'Session');

async function finishSet(flow: LogFlow): Promise<void> {
	if (flow.loadMissing) flow.load = 100;
	await flow.done();
}

interface Stop {
	at: string;
	next: string | undefined;
	blockIndex: number;
}

async function walk(flow: LogFlow, until?: string): Promise<Stop[]> {
	const stops: Stop[] = [];
	for (let i = 0; i < 120; i++) {
		const at = place(flow);
		if (at === until) return stops;
		if (at === 'Session') return [...stops, { at, next: flow.next, blockIndex: Infinity }];
		if (flow.piece) {
			stops.push({ at, next: flow.next, blockIndex: flow.piece.blockIndex });
			flow.passPiece();
		} else {
			const { blockIndex } = flow.step!;
			await finishSet(flow);
			stops.push({ at, next: flow.next, blockIndex });
			flow.advance();
		}
	}
	throw new Error(`never left the guide; last at ${place(flow)}`);
}

const names = (stops: Stop[]) => stops.map((s) => s.at);
const sets = (name: string, count: number) => Array.from({ length: count }, (_, i) => `${name} · ${i + 1} of ${count}`);

describe('claim 1: the guide walks the plan in its order: sets, setups and timed work, then the session step', () => {
	it.each<[string, string[]]>([
		['2026-12-21', [...sets('Back squat', 3), ...sets('Strict pull-up', 4), 'Transition', 'Easy assault bike', 'Session']],
		['2026-12-22', [...sets('Shoulder press', 3), 'Transition', 'Easy run', 'Session']],
		['2026-12-23', ['Test setup', 'One-mile time trial', 'Easy running', 'Session']],
		['2026-12-26', ['Run setup', 'Long easy run', 'Session']]
	])('%s stops at every block that is not a warm-up or cool-down (rules out the old guide, which went from the last set to Session)', async (date, expected) => {
		expect(names(await walk(await device(on(date)).open()))).toEqual(expected);
	});

	it('Dec 25: the couplet comes after the deadlifts and before the rows (rules out all sets first and timed work after)', async () => {
		const stops = names(await walk(await device(coupletDay).open()));
		expect(stops.slice(0, 5)).toEqual([...sets('Deadlift', 3), 'Transition', 'Bike and burpees']);
		expect(stops.slice(5, -1).toSorted()).toEqual([...sets('Ring row', 3), ...sets('Sit-up', 3)].toSorted());
		expect(stops.at(-1)).toBe('Session');
	});

	it('Dec 24: the last Transition only leads to the cool-down, so it is no step (rules out a step for every text-only block)', async () => {
		const stops = names(await walk(await device(upperBodyDay).open()));
		expect(stops).not.toContain('Transition');
		expect(stops.slice(-2)).toEqual(['L-sit · 4 of 4', 'Session']);
	});

	it('every frozen session of the 13 weeks: each set once, each timed prescription once, in block order, no warm-up or cool-down, and Session last (rules out an order or a kind that only works for week 4)', async () => {
		const timed = new Set(['amrap', 'emom', 'forTime', 'intervals', 'steady']);
		let timedSeen = 0;
		for (const session of allSessions) {
			const flow = await device(session).open();
			const stops = await walk(flow);
			const expected = session.blocks.flatMap((b) => b.prescriptions.filter((p) => timed.has(p.kind)).map(() => b.name));
			expect(flow.pieces.filter((p) => p.kind === 'timed').map((p) => p.name), session.date).toEqual(expected);
			expect(stops, session.date).toHaveLength(flow.steps.length + flow.pieces.length + 1);
			expect(stops.map((s) => s.blockIndex), session.date).toEqual(stops.map((s) => s.blockIndex).toSorted((a, b) => a - b));
			for (const { blockIndex } of stops.slice(0, -1)) expect(['warmup', 'cooldown'], session.date).not.toContain(session.blocks[blockIndex]!.kind);
			timedSeen += expected.length;
		}
		expect(allSessions.length).toBeGreaterThan(60);
		expect(timedSeen).toBeGreaterThan(20);
	});
});

describe('claim 2: "Next" names the real next step, and "Session" only when nothing else is left', () => {
	it('Dec 21: the last pull-up says "Transition · 5 min", the Transition "Easy assault bike · 18 min", the bike "Session" (rules out the reported "Next Session" after the last set)', async () => {
		const stops = await walk(await device(bikeDay).open());
		expect(stops.slice(-4).map((s) => [s.at, s.next])).toEqual([
			['Strict pull-up · 4 of 4', 'Transition · 5 min'],
			['Transition', 'Easy assault bike · 18 min'],
			['Easy assault bike', 'Session'],
			['Session', undefined]
		]);
	});

	it('Dec 25: the couplet is followed by the rows by name and amount (rules out a timed step that can only lead to Session)', async () => {
		const stops = await walk(await device(coupletDay).open());
		expect(stops.find((s) => s.at === 'Transition')?.next).toMatch(/^Bike and burpees · 4 rounds for time/);
		expect(stops.find((s) => s.at === 'Bike and burpees')?.next).toMatch(/^Ring rows 3 × 10/);
	});

	it('every frozen session: Next starts with the name of the step that then opens, and reads "Session" exactly on the last stop (rules out a label computed from another list than the walk)', async () => {
		for (const session of allSessions) {
			const flow = await device(session).open();
			const pieces = new Set(flow.pieces.map((p) => p.name));
			const stops = await walk(flow);
			for (const [i, stop] of stops.slice(0, -1).entries()) {
				const then = stops[i + 1]!.at;
				expect(stop.next === 'Session', `${session.date} ${stop.at} → ${then}: ${stop.next}`).toBe(then === 'Session');
				expect(stop.next, session.date).not.toContain('undefined');
				if (pieces.has(then)) expect(stop.next?.startsWith(then), `${session.date} ${stop.at} → ${then}: ${stop.next}`).toBe(true);
			}
		}
	});
});

describe('claim 3: a setup counts its minutes from the moment the work before it ends', () => {
	it('Dec 21: arriving at the Transition ends it 5 min later, whatever time the session began (rules out counting from when the page opened, or a fixed time)', async () => {
		const d = device(bikeDay);
		const flow = await d.open();
		d.pass(minutes(23));
		await walk(flow, 'Transition');
		expect(flow.piece).toMatchObject({ kind: 'setup', lines: ['Put away the bar and set up the assault bike.'], minutes: 5 });
		expect(flow.setupEndsAt).toBe(d.now() + minutes(5));
	});

	it.each([mileDay, on('2026-12-26')])('$date opens on its setup with no clock, also after a reload (rules out a countdown that starts when the page is opened)', async (session) => {
		const d = device(session);
		for (let load = 0; load < 2; load++) {
			const flow = await d.open();
			expect(flow.piece?.kind).toBe('setup');
			expect(flow.setupEndsAt).toBeUndefined();
			d.pass(minutes(2));
		}
	});

	it('Next leaves the setup before and after its time is up (rules out a setup that holds the athlete until zero)', async () => {
		for (const wait of [seconds(3), minutes(9)]) {
			const d = device(bikeDay);
			const flow = await d.open();
			await walk(flow, 'Transition');
			d.pass(wait);
			flow.passPiece();
			expect(place(flow)).toBe('Easy assault bike');
			expect(flow.setupEndsAt).toBeUndefined();
		}
	});
});

describe('claim 4: steady work is a countdown of its planned minutes, and the time done fills Duration', () => {
	const atTheBike = async () => {
		const d = device(bikeDay);
		const flow = await d.open();
		await walk(flow, 'Easy assault bike');
		return { d, flow };
	};

	it('the bike: 10 s get-ready, then 18:00 down to its own end, on a whiteboard line "18 min bike" (rules out a clock with no end, or minutes that include the get-ready)', () => {
		const p = bikeDay.blocks.flatMap((b) => b.prescriptions).find((x) => x.kind === 'steady')!;
		if (p.kind !== 'steady') throw new Error('unreachable');
		expect(workoutLines(p)).toEqual(['18 min bike']);
		const at = (ms: number) => timerAt(timerPhases(p), { startedAt: 0, marks: [] }, ms);
		expect(at(seconds(9))).toMatchObject({ index: -1, left: 1 });
		expect(at(getReady)).toMatchObject({ index: 0, left: 1080, finished: false });
		expect(at(getReady + minutes(18) - seconds(1))).toMatchObject({ left: 1, finished: false });
		expect(at(getReady + minutes(18))).toMatchObject({ finished: true, total: 1080 });
		expect(at(getReady + minutes(60))).toMatchObject({ finished: true, total: 1080 });
	});

	it('run to its end and left much later, Duration is 18:00 (rules out the wall-clock time since Start)', async () => {
		const { d, flow } = await atTheBike();
		d.start(flow, 'Easy assault bike');
		d.pass(getReady + minutes(25));
		flow.passPiece();
		expect([place(flow), flow.duration, flow.distance]).toEqual(['Session', '18:00', '']);
	});

	it('stopped at 7:30, Duration is 7:30 (rules out always filling the planned minutes)', async () => {
		const { d, flow } = await atTheBike();
		d.start(flow, 'Easy assault bike');
		d.pass(getReady + seconds(450));
		d.stop(flow, 'Easy assault bike');
		d.pass(minutes(3));
		flow.passPiece();
		expect(flow.duration).toBe('7:30');
	});

	it.each<[string, (flow: LogFlow) => void]>([
		['Skip timer', (flow) => flow.passPiece()],
		['Finish', (flow) => flow.finishEarly()]
	])('left with %s while it runs, it ends there: 7:30 now, ten minutes later and after a reload (rules out a clock that runs on behind the session step, or a lost time)', async (_how, leave) => {
		const { d, flow } = await atTheBike();
		d.start(flow, 'Easy assault bike');
		d.pass(getReady + seconds(450));
		leave(flow);
		expect([place(flow), flow.duration]).toEqual(['Session', '7:30']);
		d.pass(minutes(10));
		flow.readTimers();
		expect(flow.duration).toBe('7:30');
		const reloaded = await d.open();
		expect([place(reloaded), reloaded.duration]).toEqual(['Session', '7:30']);
	});

	it.each([0, 4])('left %i s into the get-ready, or never started, there is no time and no clock left running (rules out a 0:00, or a run that counts on unseen)', async (into) => {
		const { d, flow } = await atTheBike();
		d.start(flow, 'Easy assault bike');
		d.pass(seconds(into));
		flow.passPiece();
		d.pass(minutes(30));
		flow.readTimers();
		expect(flow.duration).toBe('');
		const untouched = await atTheBike();
		untouched.flow.passPiece();
		expect(untouched.flow.duration).toBe('');
	});

	it('a typed Duration is kept when the timer is run afterwards (rules out the clock overwriting the athlete)', async () => {
		const { d, flow } = await atTheBike();
		flow.passPiece();
		flow.duration = '20:15';
		d.start(flow, 'Easy assault bike');
		d.pass(getReady + minutes(18));
		flow.readTimers();
		expect(flow.duration).toBe('20:15');
	});

	it('Duration saves as the run of the session (rules out a filled field that is only shown)', async () => {
		const { d, flow } = await atTheBike();
		d.start(flow, 'Easy assault bike');
		d.pass(getReady + minutes(18));
		flow.passPiece();
		flow.distance = '5.4';
		flow.sessionRpe = 4;
		await flow.done();
		expect(await d.sessions()).toMatchObject([{ rpe: 4, run: { distanceMi: 5.4, seconds: 1080 } }]);
	});
});

describe('claim 4: the notes of a timed block go with its timer', () => {
	it('every frozen timed step carries its own block\'s notes, or none (rules out a whiteboard that drops the pacing notes)', async () => {
		let withNotes = 0;
		for (const session of allSessions) {
			for (const piece of (await device(session).open()).pieces) {
				if (piece.kind !== 'timed') continue;
				const { notes } = session.blocks[piece.blockIndex]!;
				expect(piece.notes, `${session.date} ${piece.name}`).toBe(notes);
				if (notes !== undefined) withNotes++;
			}
		}
		expect(withNotes).toBeGreaterThan(0);
	});
});

describe('claims 5, 10 and 11: a timed step with work after it keeps its result, beside a second timer', () => {
	async function mileThenEasyRun(reload: boolean) {
		const d = device(mileDay);
		let flow = await d.open();
		const load = async () => (reload ? (flow = await d.open()) : flow);
		await walk(flow, 'One-mile time trial');
		d.start(flow, 'One-mile time trial');
		await load();
		d.pass(getReady + seconds(425));
		d.stop(flow, 'One-mile time trial');
		d.pass(seconds(40));
		await load();
		expect([place(flow), flow.next], 'the finished mile waits for Next').toEqual(['One-mile time trial', 'Easy running · 15 min']);
		flow.passPiece();
		await load();
		expect(place(flow)).toBe('Easy running');
		d.start(flow, 'Easy running');
		d.pass(getReady + minutes(15));
		await load();
		flow.passPiece();
		await load();
		return { d, flow };
	}

	it.each([false, true])('Dec 23, reloaded at every step: %s. The mile 7:05 is the score and the easy 15:00 the duration, and both save (rules out the second run replacing the first, a score lost on the way, or the mile filled into Duration)', async (reload) => {
		const { d, flow } = await mileThenEasyRun(reload);
		expect([place(flow), flow.score, flow.duration, flow.asksForRun]).toEqual(['Session', '7:05', '15:00', true]);
		flow.distance = '1.6';
		flow.sessionRpe = 9;
		await flow.done();
		expect(await d.sessions()).toMatchObject([{ score: { blockIndex: 2, prescriptionIndex: 0, type: 'time', value: 425 }, run: { distanceMi: 1.6, seconds: 900 } }]);
	});

	it('Dec 25: the couplet score and its four rounds are still there after the rows and a reload (rules out a score kept only on the timer step)', async () => {
		const d = device(coupletDay);
		const flow = await d.open();
		await walk(flow, 'Bike and burpees');
		d.start(flow, 'Bike and burpees');
		d.pass(getReady);
		for (let round = 0; round < 4; round++) {
			d.pass(seconds(110));
			d.round(flow, 'Bike and burpees');
		}
		d.stop(flow, 'Bike and burpees');
		await walk(flow, 'Session');
		expect(flow.score).toBe('7:20');
		const reloaded = await d.open();
		expect([place(reloaded), reloaded.score]).toEqual(['Session', '7:20']);
		expect(roundSplits(d.runOf(reloaded, 'Bike and burpees')!)).toEqual([110, 110, 110, 110]);
	});

	it('Feb 27 (400, then Grace): each timer fills its own field (rules out every finished timer filling the first score)', async () => {
		const d = device(twoScores);
		const flow = await d.open();
		await walk(flow, '400 test');
		d.start(flow, '400 test');
		d.pass(getReady + seconds(72));
		d.stop(flow, '400 test');
		flow.passPiece();
		await walk(flow, 'Grace');
		d.start(flow, 'Grace');
		d.pass(getReady + seconds(185));
		d.stop(flow, 'Grace');
		flow.passPiece();
		expect([flow.score, flow.otherScoreTexts]).toEqual(['1:12', ['3:05']]);
		d.reset(flow, '400 test');
		flow.readTimers();
		expect([flow.score, flow.otherScoreTexts], 'Reset of the 400 leaves Grace').toEqual(['', ['3:05']]);
		flow.otherScoreTexts[0] = '3:10';
		d.reset(flow, 'Grace');
		flow.readTimers();
		expect(flow.otherScoreTexts, 'a typed second score outlives Reset').toEqual(['3:10']);
	});

	it('two runs of one day are stored side by side, resetting one leaves the other, and a new day drops both (rules out one shared run, or runs that pile up)', () => {
		const storage = new MemoryStorage();
		const mile = { startedAt: 1_000, marks: [426_000] };
		const easy = { startedAt: 900_000, marks: [] };
		saveRun('2026-12-23:2:0', mile, storage);
		saveRun('2026-12-23:3:0', easy, storage);
		expect([savedRun('2026-12-23:2:0', storage), savedRun('2026-12-23:3:0', storage)]).toEqual([mile, easy]);
		saveRun('2026-12-23:3:0', undefined, storage);
		expect([savedRun('2026-12-23:2:0', storage), savedRun('2026-12-23:3:0', storage)]).toEqual([mile, undefined]);
		saveRun('2026-12-25:3:0', easy, storage);
		expect(savedRun('2026-12-23:2:0', storage)).toBeUndefined();
	});

	it('the single object an older build stored still resumes, and survives a second timer (rules out a running clock lost by the update)', () => {
		const storage = new MemoryStorage();
		storage.setItem('golden-hour.timer', JSON.stringify({ key: '2026-12-23:2:0', startedAt: 1_000, marks: [], rounds: [5_000] }));
		expect(savedRun('2026-12-23:2:0', storage)).toEqual({ startedAt: 1_000, marks: [], rounds: [5_000] });
		saveRun('2026-12-23:3:0', { startedAt: 9_000, marks: [] }, storage);
		expect(savedRun('2026-12-23:2:0', storage)).toEqual({ startedAt: 1_000, marks: [], rounds: [5_000] });
	});

	it('only scored days with steady work ask for a run: Dec 23 does; Dec 25, Fran and the AMRAP do not (rules out run fields on every scored day)', async () => {
		const asks = async (session: PlanSession) => (await device(session).open()).asksForRun;
		expect(await Promise.all([mileDay, coupletDay, franDay, amrapDay].map(asks))).toEqual([true, false, false, false]);
	});
});

describe('claim 6: a reload keeps the place', () => {
	it('in a setup, with the same end; in a running timer, with the same run; and on the session step after them (rules out a reload that restarts the count, or goes back to the last set)', async () => {
		const d = device(bikeDay);
		const flow = await d.open();
		await walk(flow, 'Transition');
		const endsAt = flow.setupEndsAt;
		d.pass(minutes(2));
		const inSetup = await d.open();
		expect([place(inSetup), inSetup.setupEndsAt]).toEqual(['Transition', endsAt]);
		inSetup.passPiece();
		d.start(inSetup, 'Easy assault bike');
		const run = d.runOf(inSetup, 'Easy assault bike');
		d.pass(minutes(6));
		const inTimer = await d.open();
		expect([place(inTimer), d.runOf(inTimer, 'Easy assault bike')]).toEqual(['Easy assault bike', run]);
		d.pass(minutes(13));
		inTimer.passPiece();
		const after = await d.open();
		expect([place(after), after.duration]).toEqual(['Session', '18:00']);
	});

	it('Dec 25, on the rows after the couplet: the reload opens the next row, not the couplet or its Transition (rules out pieces walked twice)', async () => {
		const d = device(coupletDay);
		const flow = await d.open();
		await walk(flow, 'Bike and burpees');
		flow.passPiece();
		const first = place(flow);
		expect(place(await d.open())).toBe(first);
		await finishSet(flow);
		flow.advance();
		expect(place(await d.open())).toBe(place(flow));
		expect(flow.piece).toBeUndefined();
	});

	it('after Finish from a set, a started timer holds the place; one not started goes back to the open set (rules out Finish being forgotten mid-workout, or sticking when nothing was begun)', async () => {
		const d = device(coupletDay);
		const flow = await d.open();
		await finishSet(flow);
		flow.advance();
		flow.finishEarly();
		expect(place(flow)).toBe('Bike and burpees');
		expect(place(await d.open())).toBe('Deadlift · 2 of 3');
		const again = await d.open();
		again.finishEarly();
		d.start(again, 'Bike and burpees');
		d.pass(minutes(3));
		expect(place(await d.open())).toBe('Bike and burpees');
	});

	it.each<[string, string, number, Partial<Pick<LogFlow, 'score' | 'duration'>>]>([
		['2026-12-21', 'Easy assault bike', 1080, { duration: '18:00' }],
		['2026-12-25', 'Bike and burpees', 440, { score: '7:20' }]
	])('%s: Finish with sets open, %s started: a reload stays on the running timer, and once it is done and left, on the session step with its time (rules out a place held only while the timer is the current step, which sent the athlete back to the lifts)', async (date, work, length, filled) => {
		const d = device(on(date));
		const flow = await d.open();
		await finishSet(flow);
		flow.advance();
		flow.finishEarly();
		d.start(flow, work);
		d.pass(getReady + seconds(length - 60));
		const running = await d.open();
		expect(place(running)).toBe(work);
		d.pass(seconds(60));
		if (work === 'Bike and burpees') d.stop(running, work);
		running.passPiece();
		for (let load = 0; load < 2; load++) {
			d.pass(minutes(5));
			const reloaded = await d.open();
			expect(place(reloaded)).toBe('Session');
			expect(reloaded).toMatchObject(filled);
		}
	});

	it('Dec 21, the bike left at 7:30 with sets open: a reload stays on the session step with 7:30 (rules out holding the place only for work run to its end)', async () => {
		const d = device(bikeDay);
		const flow = await d.open();
		flow.finishEarly();
		d.start(flow, 'Easy assault bike');
		d.pass(getReady + seconds(450));
		flow.passPiece();
		const reloaded = await d.open();
		expect([place(reloaded), reloaded.duration]).toEqual(['Session', '7:30']);
	});

	it.each<[string, boolean]>([
		['skipped without starting', false],
		['done, then Reset on the session step', true]
	])('Dec 21, Finish with sets open and the bike %s: a reload opens the next open set, with the Transition and the bike ahead again (rules out holding the place because Finish was tapped or the session step was reached)', async (_how, ran) => {
		const d = device(bikeDay);
		const flow = await d.open();
		await finishSet(flow);
		flow.advance();
		flow.finishEarly();
		if (ran) {
			d.start(flow, 'Easy assault bike');
			d.pass(getReady + minutes(18));
		}
		flow.passPiece();
		expect([place(flow), flow.duration]).toEqual(['Session', ran ? '18:00' : '']);
		if (ran) {
			d.reset(flow, 'Easy assault bike');
			flow.readTimers();
		}
		expect(names(await walk(await d.open()))).toEqual([...sets('Back squat', 3).slice(1), ...sets('Strict pull-up', 4), 'Transition', 'Easy assault bike', 'Session']);
	});

	it.each([0, 1])('Dec 25, the couplet done, rows logged: %i, then Finish: a reload opens the next row, and the couplet keeps its 7:20 (rules out any started timer holding the place, also one from before the open set)', async (rows) => {
		const d = device(coupletDay);
		const flow = await d.open();
		await walk(flow, 'Bike and burpees');
		d.start(flow, 'Bike and burpees');
		d.pass(getReady + seconds(440));
		d.stop(flow, 'Bike and burpees');
		flow.passPiece();
		for (let row = 0; row < rows; row++) {
			await finishSet(flow);
			flow.advance();
		}
		const openRow = place(flow);
		expect(openRow).not.toBe('Session');
		flow.finishEarly();
		expect([place(flow), flow.score]).toEqual(['Session', '7:20']);
		const reloaded = await d.open();
		expect(place(reloaded)).toBe(openRow);
		await walk(reloaded, 'Session');
		expect(reloaded.score).toBe('7:20');
	});

	it('Finish, nothing started, reopened: the work after the open set is all still ahead, its Transition too (rules out steps lost to a Finish that was not used)', async () => {
		const d = device(coupletDay);
		const flow = await d.open();
		await finishSet(flow);
		flow.advance();
		flow.finishEarly();
		expect(names(await walk(await d.open())).slice(0, 4)).toEqual(['Deadlift · 2 of 3', 'Deadlift · 3 of 3', 'Transition', 'Bike and burpees']);
	});

	it('with the kept place gone, the first row logged still puts the couplet behind (rules out a place known only from browser storage)', async () => {
		const d = device(coupletDay);
		const flow = await d.open();
		await walk(flow, 'Bike and burpees');
		flow.passPiece();
		await finishSet(flow);
		flow.advance();
		d.forget();
		expect(place(await d.open())).toBe(place(flow));
	});

	it('the place kept on one day does not move another (rules out Dec 23 opening past its setup because Dec 21 was finished)', async () => {
		const storage = new MemoryStorage();
		await walk(await device(bikeDay, { storage }).open());
		expect(place(await device(mileDay, { storage }).open())).toBe('Test setup');
	});
});

describe('claim 7: Finish from a set goes to the timed work left; from a setup or a timer, to the session step', () => {
	it.each<[string, string]>([
		['2026-12-21', 'Easy assault bike'],
		['2026-12-22', 'Easy run'],
		['2026-12-25', 'Bike and burpees'],
		['2026-12-24', 'Session']
	])('%s: from the first set to %s (rules out Finish skipping the cardio, or stopping at a setup)', async (date, expected) => {
		const flow = await device(on(date)).open();
		flow.finishEarly();
		expect(place(flow)).toBe(expected);
	});

	it('from the Dec 21 Transition, and from the Dec 23 mile with an easy run after it, straight to the session step (rules out Finish moving one step at a time)', async () => {
		const bike = await device(bikeDay).open();
		await walk(bike, 'Transition');
		bike.finishEarly();
		expect(place(bike)).toBe('Session');
		const mile = await device(mileDay).open();
		await walk(mile, 'One-mile time trial');
		mile.finishEarly();
		expect(place(mile)).toBe('Session');
	});

	it('Dec 11 AMRAP: three rounds tapped, then Finish: the score is 3 and the rounds stay stored (rules out Finish dropping the run)', async () => {
		const d = device(amrapDay);
		const flow = await d.open();
		flow.finishEarly();
		const [amrap] = flow.pieces.filter((p) => p.kind === 'timed');
		expect(place(flow)).toBe(amrap!.name);
		d.start(flow, amrap!.name);
		d.pass(getReady);
		for (let round = 0; round < 3; round++) {
			d.pass(minutes(2));
			d.round(flow, amrap!.name);
		}
		flow.finishEarly();
		expect([place(flow), flow.score]).toEqual(['Session', '3']);
		expect(d.runOf(flow, amrap!.name)?.rounds).toHaveLength(3);
		expect(d.runOf(flow, amrap!.name)?.marks, 'only steady work is ended by leaving it').toEqual([]);
	});
});

describe('claim 8: a past day is not walked through setups or steady work', () => {
	it('Dec 21 logged later: the last set says "Session" and leads there (rules out an 18 min countdown to fix the record)', async () => {
		const stops = await walk(await device(bikeDay, { past: true }).open());
		expect(stops.at(-2)).toMatchObject({ at: 'Strict pull-up · 4 of 4', next: 'Session' });
	});

	it('Dec 23 and Dec 25 logged later still offer the mile and the couplet, and nothing else timed (rules out dropping every timer on a past day)', async () => {
		expect(names(await walk(await device(mileDay, { past: true }).open()))).toEqual(['One-mile time trial', 'Session']);
		const couplet = names(await walk(await device(coupletDay, { past: true }).open()));
		expect(couplet).toContain('Bike and burpees');
		expect(couplet).not.toContain('Transition');
	});

	it('a saved day reopens saved, never on a step it skipped; undone, it is the session step with the values kept (rules out the guide reopening over a saved record)', async () => {
		const d = device(bikeDay);
		const flow = await d.open();
		await walk(flow, 'Transition');
		flow.finishEarly();
		flow.duration = '18:00';
		flow.sessionRpe = 4;
		await flow.done();
		const reopened = await d.open();
		expect([place(reopened), reopened.savedSession?.rpe]).toEqual(['Session', 4]);
		await reopened.undo();
		expect([place(reopened), reopened.duration, reopened.sessionRpe]).toEqual(['Session', '18:00', 4]);
		const later = await d.open();
		expect([place(later), later.savedSession, later.duration]).toEqual(['Session', undefined, '18:00']);
	});
});

describe('claim 9: the fields follow the saved clocks, and never a value the athlete chose', () => {
	async function coupletDone(at: number) {
		const d = device(coupletDay);
		const flow = await d.open();
		await walk(flow, 'Bike and burpees');
		d.start(flow, 'Bike and burpees');
		d.pass(getReady + seconds(at));
		d.stop(flow, 'Bike and burpees');
		await walk(flow, 'Session');
		return { d, flow };
	}
	const rerun = (d: ReturnType<typeof device>, flow: LogFlow, at: number) => {
		d.reset(flow, 'Bike and burpees');
		flow.readTimers();
		d.start(flow, 'Bike and burpees');
		d.pass(getReady + seconds(at));
		d.stop(flow, 'Bike and burpees');
		flow.readTimers();
	};

	it('Reset empties the score that timer filled, and a fresh run fills it, even with the same time (rules out a stale score, or a second run that fills nothing)', async () => {
		const { d, flow } = await coupletDone(440);
		expect(flow.score).toBe('7:20');
		d.reset(flow, 'Bike and burpees');
		flow.readTimers();
		expect(flow.score).toBe('');
		rerun(d, flow, 440);
		expect(flow.score).toBe('7:20');
	});

	it('a typed score outlives Reset and a fresh run (rules out Reset clearing by field, or a rerun overwriting)', async () => {
		const { d, flow } = await coupletDone(440);
		flow.score = '7:15';
		d.reset(flow, 'Bike and burpees');
		flow.readTimers();
		expect(flow.score).toBe('7:15');
		rerun(d, flow, 400);
		expect(flow.score).toBe('7:15');
	});

	it('Reset of the mile leaves the easy run\'s Duration, and the other way round (rules out a Reset that clears every filled field)', async () => {
		const d = device(mileDay);
		const flow = await d.open();
		await walk(flow, 'One-mile time trial');
		d.start(flow, 'One-mile time trial');
		d.pass(getReady + seconds(425));
		d.stop(flow, 'One-mile time trial');
		flow.passPiece();
		d.start(flow, 'Easy running');
		d.pass(getReady + minutes(15));
		flow.passPiece();
		d.reset(flow, 'One-mile time trial');
		flow.readTimers();
		expect([flow.score, flow.duration]).toEqual(['', '15:00']);
	});

	it('saved, undone and reloaded, Reset still takes back the Duration its run filled (rules out forgetting which value was the clock\'s)', async () => {
		const d = device(bikeDay);
		const flow = await d.open();
		await walk(flow, 'Easy assault bike');
		d.start(flow, 'Easy assault bike');
		d.pass(getReady + minutes(18));
		flow.passPiece();
		flow.sessionRpe = 4;
		await flow.done();
		await flow.undo();
		const reloaded = await d.open();
		expect(reloaded.duration).toBe('18:00');
		d.reset(reloaded, 'Easy assault bike');
		reloaded.readTimers();
		expect(reloaded.duration).toBe('');
	});

	it('a run that reaches the 10 min cap switches to reps, empty; a cap set by hand stays when a run then finishes in time (rules out filling 10:00 as a finish, or the clock undoing the athlete\'s cap)', async () => {
		const d = device(coupletDay);
		const flow = await d.open();
		await walk(flow, 'Bike and burpees');
		d.start(flow, 'Bike and burpees');
		d.pass(getReady + minutes(11));
		await walk(flow, 'Session');
		expect([flow.capped, flow.score]).toEqual([true, '']);

		const byHand = await device(coupletDay);
		const other = await byHand.open();
		await walk(other, 'Session');
		other.toggleCap();
		rerun(byHand, other, 440);
		expect([other.capped, other.score]).toEqual([true, '']);
	});
});

describe('claim 13: a result is asked for where its work ends, and kept from there', () => {
	const rows = coupletDay.blocks.find((b) => b.name === 'Rows and trunk')!;
	// why: no frozen day puts work after Fight Gone Bad or after a second score, so the Dec 25 rows follow the real sessions here
	const thenRows = (session: PlanSession): PlanSession => ({ ...session, blocks: [...session.blocks, rows] });
	const fightGoneBadThenRows = thenRows(on('2027-02-08'));
	const twoScoresThenRows = thenRows(twoScores);

	async function asked(session: PlanSession): Promise<string[]> {
		const flow = await device(session).open();
		const found: string[] = [];
		for (let i = 0; i < 120 && place(flow) !== 'Session'; i++) {
			if (flow.piece) {
				if (flow.result) found.push(`${session.date} ${place(flow)}: ${flow.result.kind}`);
				flow.passPiece();
			} else {
				await finishSet(flow);
				flow.advance();
			}
		}
		return found;
	}

	it('of all 13 weeks, only the run of Dec 8, the mile, the couplet and the first 400 of Feb 27 ask on their own step (rules out asking on the last timed work, on the EMOM of Jan 4, or on no run)', async () => {
		const found = (await Promise.all(allSessions.map(asked))).flat();
		expect(found.toSorted()).toEqual(['2026-12-08 Easy run: run', '2026-12-23 One-mile time trial: score', '2026-12-25 Bike and burpees: score', '2027-02-27 400 test: score']);
	});

	it('with rows after them, Fight Gone Bad asks for its station reps and Grace for the second score (rules out only the first score of a day being asked in order)', async () => {
		expect(await asked(fightGoneBadThenRows)).toEqual(['2027-02-08 Fight Gone Bad: stations']);
		expect(await asked(twoScoresThenRows)).toEqual(['2027-02-27 400 test: score', '2027-02-27 Grace: otherScore']);
	});

	const typed: [string, PlanSession, string, (flow: LogFlow) => void, object][] = [
		['the couplet score', coupletDay, 'Bike and burpees', (flow) => (flow.score = '7:15'), { score: { type: 'time', value: 435 } }],
		['the couplet reps at the cap', coupletDay, 'Bike and burpees', (flow) => (flow.toggleCap(), (flow.score = '92')), { score: { type: 'reps', value: 92 } }],
		['the mile with a lap', mileDay, 'One-mile time trial', (flow) => ((flow.score = '7:05'), (flow.splits[0] = '1:45')), { score: { value: 425 }, splits: [105, null, null, null] }],
		['the Dec 8 run', on('2026-12-08'), 'Easy run', (flow) => ((flow.distance = '2.1'), (flow.duration = '20:00')), { run: { distanceMi: 2.1, seconds: 1200 } }],
		['a capped Grace before rows', twoScoresThenRows, 'Grace', (flow) => (flow.toggleOtherCap(0), (flow.otherScoreTexts[0] = '21')), { otherScores: [{ type: 'reps', value: 21 }] }],
		['station reps before rows', fightGoneBadThenRows, 'Fight Gone Bad', (flow) => (flow.stationTexts[1]![2] = '14'), { stationReps: { reps: [[null, null, null, null, null], [null, null, 14, null, null], [null, null, null, null, null]] } }]
	];
	it.each(typed)('%s, with a reload at every later step, is saved with the session (rules out a later set, a reload or the session step emptying one kind of result)', async (_what, session, work, type, stored) => {
		const d = device(session);
		let flow = await d.open();
		await walk(flow, work);
		type(flow);
		flow.passPiece();
		for (let i = 0; i < 60 && place(flow) !== 'Session'; i++) {
			const at = place(flow);
			flow = await d.open();
			expect(place(flow)).toBe(at);
			if (flow.piece) flow.passPiece();
			else {
				await finishSet(flow);
				flow.advance();
			}
		}
		flow = await d.open();
		expect(place(flow)).toBe('Session');
		flow.sessionRpe = 7;
		await flow.done();
		expect(await d.sessions()).toMatchObject([stored]);
	});

	it('Dec 25, progress stored by the previous build on the first row, with its finished clock: it resumes on that row, and the session step has 7:20, which Reset takes back (rules out unreadable old progress, or old fills hiding the time)', async () => {
		const storage = new MemoryStorage();
		const d = device(coupletDay, { storage });
		const flow = await d.open();
		await walk(flow, 'Bike and burpees');
		d.start(flow, 'Bike and burpees');
		d.pass(getReady + seconds(440));
		d.stop(flow, 'Bike and burpees');
		flow.passPiece();
		const { passed, sessionDate } = rememberedPieces(storage)!;
		const block = coupletDay.blocks.findIndex((b) => b.name === 'Bike and burpees');
		storage.setItem('golden-hour.pieces', JSON.stringify({ sessionDate, passed, fills: { [`${block}:0`]: '7:20' } }));
		const updated = await d.open();
		expect(place(updated)).toBe(place(flow));
		await walk(updated, 'Session');
		expect(updated.score).toBe('7:20');
		d.reset(updated, 'Bike and burpees');
		updated.readTimers();
		expect(updated.score).toBe('');
	});

	it('Dec 25 left unsaved with its clock done, then Dec 26 begun: only opening Dec 25 again leaves Dec 26 past its setup (rules out the old clock filling its field and taking the one kept place)', async () => {
		const storage = new MemoryStorage();
		const before = device(coupletDay, { storage });
		const flow = await before.open();
		await walk(flow, 'Bike and burpees');
		before.start(flow, 'Bike and burpees');
		before.pass(getReady + seconds(440));
		before.stop(flow, 'Bike and burpees');
		await walk(flow, 'Session');

		const training = device(on('2026-12-26'), { storage });
		(await training.open()).passPiece();
		expect(place(await training.open())).toBe('Long easy run');
		const kept = rememberedPieces(storage);

		expect((await before.open()).score).toBe('7:20');
		expect(rememberedPieces(storage)).toEqual(kept);
		expect(place(await training.open())).toBe('Long easy run');
	});
});

describe('claim 12: a session saved while an AMRAP runs stores the rounds tapped by then', () => {
	async function twoRoundsThenAThird() {
		const d = device(amrapDay);
		const flow = await d.open();
		flow.finishEarly();
		const { name } = flow.pieces.find((p) => p.kind === 'timed')!;
		d.start(flow, name);
		d.pass(getReady);
		for (let round = 0; round < 2; round++) {
			d.pass(minutes(2));
			d.round(flow, name);
		}
		flow.passPiece();
		expect(flow.score).toBe('2');
		d.pass(minutes(2));
		return { d, flow, name };
	}

	it('a third round tapped just before Save is in the score (rules out saving the score last read from the clock)', async () => {
		const { d, flow, name } = await twoRoundsThenAThird();
		d.round(flow, name);
		flow.sessionRpe = 8;
		await flow.done();
		expect(await d.sessions()).toMatchObject([{ score: { type: 'rounds_reps', value: 3 } }]);
	});

	it('a typed 2+15 is saved as typed (rules out the save overwriting the athlete)', async () => {
		const { d, flow, name } = await twoRoundsThenAThird();
		flow.score = '2+15';
		d.round(flow, name);
		flow.sessionRpe = 8;
		await flow.done();
		expect(await d.sessions()).toMatchObject([{ score: { type: 'rounds_reps', value: 2.015 } }]);
	});
});
