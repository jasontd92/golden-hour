import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { DayLog, LogRecord, SessionRecord } from './log.ts';
import { PlanWeek } from './plan.ts';
import { planSessions } from './schedule.ts';
import { dayState, stateLabel, type TimeOffRecord } from './time-off.ts';

const plan = planSessions([PlanWeek.parse(JSON.parse(readFileSync('plan/week-01.json', 'utf8')))]);
const tue = plan.find((s) => s.date === '2026-12-01')!;
const stamp = { loggedAt: '2026-12-01T08:00:00.000-07:00', deviceId: 'unit', revision: 1 };

const set = (setIndex: number): LogRecord => ({
	id: `01938a5e-0000-7000-8000-${String(setIndex).padStart(12, '0')}`,
	sessionDate: tue.date,
	blockIndex: 0,
	prescriptionIndex: 0,
	setIndex,
	movement: 'back_squat',
	reps: 5,
	...stamp
});
const saved = { id: '01938a5e-0000-7000-8000-000000000999', kind: 'session', sessionDate: tue.date, rpe: 8, ...stamp } as SessionRecord;
const sick = { kind: 'timeOff', id: '01938a5e-0000-7000-8000-000000000777', from: tue.date, reason: 'sick', ...stamp } as TimeOffRecord;

const none: DayLog = { sets: [], session: undefined };
const oneSet: DayLog = { sets: [set(0)], session: undefined };
const savedOnly: DayLog = { sets: [], session: saved };
const savedPartly: DayLog = { sets: [set(0)], session: saved };

describe('dayState (DESIGN.md §4 Day: done is a saved session, in progress is anything logged short of a save)', () => {
	it('today with one set logged and no save is in progress, not planned (rules out the started session reading as untouched)', () => {
		expect(dayState(tue.date, tue, oneSet, [], tue.date)).toEqual({ kind: 'inProgress' });
		expect(stateLabel({ kind: 'inProgress' })).toBe('In progress');
	});

	it('a past or future day with sets and no save is in progress too: one state, one mark, one word (rules out a separate "Partly done")', () => {
		expect(dayState(tue.date, tue, oneSet, [], '2026-12-05')).toEqual({ kind: 'inProgress' });
		expect(dayState(tue.date, tue, oneSet, [], '2026-11-30')).toEqual({ kind: 'inProgress' });
	});

	it('a saved session is done on any date, however many sets it logged (rules out done meaning every planned set)', () => {
		for (const log of [savedOnly, savedPartly]) {
			expect(dayState(tue.date, tue, log, [], tue.date)).toEqual({ kind: 'done' });
			expect(dayState(tue.date, tue, log, [], '2026-12-05')).toEqual({ kind: 'done' });
		}
	});

	it('every set logged but not saved is still in progress (rules out done without a save)', () => {
		const every: DayLog = { sets: Array.from({ length: 40 }, (_, i) => set(i)), session: undefined };
		expect(dayState(tue.date, tue, every, [], '2026-12-05')).toEqual({ kind: 'inProgress' });
	});

	it('keeps the other states: planned, not logged, off, rest', () => {
		expect(dayState(tue.date, tue, none, [], tue.date)).toEqual({ kind: 'planned' });
		expect(dayState(tue.date, tue, none, [], '2026-11-30')).toEqual({ kind: 'planned' });
		expect(dayState(tue.date, tue, none, [], '2026-12-02')).toEqual({ kind: 'notLogged' });
		expect(dayState(tue.date, tue, none, [sick], '2026-12-02')).toEqual({ kind: 'off', timeOff: sick });
		expect(dayState('2026-12-06', undefined, none, [], '2026-12-07')).toEqual({ kind: 'rest' });
		expect(stateLabel({ kind: 'planned' })).toBeUndefined();
	});

	it('logged work outranks time off on the same day (rules out hiding a logged set behind a reason)', () => {
		expect(dayState(tue.date, tue, oneSet, [sick], '2026-12-02')).toEqual({ kind: 'inProgress' });
		expect(dayState(tue.date, tue, savedOnly, [sick], '2026-12-02')).toEqual({ kind: 'done' });
	});
});
