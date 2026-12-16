import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LocationCalendar, calendarProblems, equipment, equipmentProblems, optionsFor } from './locations.ts';
import type { MovementId } from './movements.ts';
import { Location, PlanWeek, locations, type PlanSession, type Prescription } from './plan.ts';

const readWeek = (file: string) => PlanWeek.parse(JSON.parse(readFileSync(file, 'utf8')));
const committeeWeeks = readdirSync('plan')
	.filter((f) => /^week-\d{2}\.json$/.test(f))
	.map((f) => `plan/${f}`);
// why: pinned claims use the frozen first travel versions; no claim reads the live coach weeks, which the coach rewrites daily
const headCoachWeek2 = readWeek('team/head-coach/samples/week-02-travel-v1.json');
const readCalendarFile = (file: string) => LocationCalendar.parse(JSON.parse(readFileSync(file, 'utf8')));

const session = (location: Location, ...prescriptions: Prescription[]): PlanSession => ({
	id: 'evo5-w02-mon',
	date: '2026-12-07',
	week: 2,
	title: 'Test',
	why: 'Test.',
	signedBy: [],
	location,
	blocks: [{ name: 'Main', kind: 'strength', minutes: 10, hard: false, prescriptions }]
});

const fixed = (movement: MovementId, load?: number): Prescription => ({
	kind: 'fixedSets',
	movement,
	sets: 3,
	reps: 5,
	...(load === undefined ? {} : { load })
});

describe('locations: a plan session can be home, rec, globo, hotel or outdoor', () => {
	it('the schema accepts exactly the five locations (rules out a schema still limited to home and rec)', () => {
		expect([...locations].toSorted()).toEqual(['globo', 'home', 'hotel', 'outdoor', 'rec']);
		for (const l of locations) expect(Location.safeParse(l).success).toBe(true);
		expect(Location.safeParse('beach').success).toBe(false);
	});

	it('every location has an equipment definition (rules out a location the validator cannot look up)', () => {
		expect(Object.keys(equipment).toSorted()).toEqual([...locations].toSorted());
	});

	it('the emitted JSON schema lists the same five locations the model is constrained to (rules out a stale schemas/ file)', () => {
		const schema = JSON.parse(readFileSync('schemas/plan-session.json', 'utf8')) as { properties: { location: { enum: string[] } } };
		expect(schema.properties.location.enum.toSorted()).toEqual([...locations].toSorted());
	});
});

describe('equipmentProblems: a movement the location lacks', () => {
	it('a run outdoors is fine, a pull-up outdoors is not (rules out outdoor allowing any bodyweight-adjacent work)', () => {
		expect(equipmentProblems(session('outdoor', { kind: 'steady', movement: 'run', minutes: 30 }))).toEqual([]);
		expect(equipmentProblems(session('outdoor', fixed('push_up')))).toEqual([]);
		const problems = equipmentProblems(session('outdoor', fixed('pull_up')));
		expect(problems).toHaveLength(1);
		expect(problems[0]).toContain('pull_up');
	});

	it('a rower at the hotel is reported; a treadmill run at the hotel is not (rules out hotel treated as home)', () => {
		expect(equipmentProblems(session('hotel', { kind: 'steady', movement: 'row', minutes: 20 }))).toHaveLength(1);
		expect(equipmentProblems(session('hotel', { kind: 'steady', movement: 'run', minutes: 20 }))).toEqual([]);
	});

	it('a movement inside a metcon is checked, not only top-level sets (rules out checking only fixedSets/percentSets)', () => {
		const metcon: Prescription = { kind: 'forTime', rounds: 3, movements: [{ movement: 'run', meters: 400 }, { movement: 'kb_swing', reps: 15, load: 35 }] };
		expect(equipmentProblems(session('outdoor', metcon)).join(' ')).toContain('kb_swing');
	});
});

describe('equipmentProblems: barbell work where there is no barbell', () => {
	it('percent sets at the hotel are reported (rules out ignoring Wendler sets because the lift name alone looks fine)', () => {
		const press: Prescription = { kind: 'percentSets', lift: 'shoulder_press', trainingMax: 40, sets: [{ pct: 0.65, reps: 5, amrap: false }] };
		expect(equipmentProblems(session('hotel', press)).length).toBeGreaterThan(0);
		expect(equipmentProblems(session('globo', press))).toEqual([]);
	});

	it('a barbell-only lift at a place with no barbell is reported even with a light load (rules out relying on the load cap alone)', () => {
		for (const lift of ['deadlift', 'back_squat', 'power_clean'] as const) {
			expect(equipmentProblems(session('hotel', fixed(lift, 40))), lift).not.toEqual([]);
			expect(equipmentProblems(session('outdoor', fixed(lift))), lift).not.toEqual([]);
		}
	});

	it('a dumbbell press at the hotel is fine (rules out treating every press as barbell work)', () => {
		expect(equipmentProblems(session('hotel', fixed('shoulder_press', 35)))).toEqual([]);
	});
});

describe('equipmentProblems: a load above the location maximum', () => {
	it('hotel dumbbells go to 50 lb: 50 passes, 55 is reported (rules out an off-by-one or a missing cap)', () => {
		expect(equipmentProblems(session('hotel', fixed('weighted_row', 50)))).toEqual([]);
		const over = equipmentProblems(session('hotel', fixed('weighted_row', 55)));
		expect(over).toHaveLength(1);
		expect(over[0]).toContain('55');
	});

	it('a load inside a hotel metcon is capped too (rules out checking only fixedSets loads)', () => {
		const metcon: Prescription = { kind: 'amrap', minutes: 12, movements: [{ movement: 'db_snatch', reps: 10, load: 70 }] };
		expect(equipmentProblems(session('hotel', metcon))).toHaveLength(1);
	});

	it('home has no cap: an 80 lb dumbbell row at home passes (rules out applying the hotel cap everywhere)', () => {
		expect(equipmentProblems(session('home', fixed('weighted_row', 80)))).toEqual([]);
	});
});

describe('equipmentProblems on real plans', () => {
	it.each(committeeWeeks)("every session in the committee's %s yields no problems (rules out a validator that rejects the existing plan)", (file) => {
		expect(readWeek(file).flatMap(equipmentProblems)).toEqual([]);
	});

	it('head-coach week 2, v1 and the frozen Dec 16 revision, yields no problems (rules out a validator that rejects real travel weeks)', () => {
		expect(headCoachWeek2.flatMap(equipmentProblems)).toEqual([]);
		expect(readWeek('scripts/fixtures/served-2026-12-16/head-coach/weeks/week-02.json').flatMap(equipmentProblems)).toEqual([]);
	});

	it('head-coach week 2 v1: Monday is at the globo gym, Tuesday to Thursday outdoors (the real travel case)', () => {
		const where = Object.fromEntries(headCoachWeek2.map((s) => [s.date, s.location]));
		expect(where).toMatchObject({ '2026-12-07': 'globo', '2026-12-08': 'outdoor', '2026-12-09': 'outdoor', '2026-12-10': 'outdoor' });
	});

	it('moving head-coach Monday (barbell squat and press) outdoors is reported (rules out a validator that passes everything)', () => {
		const monday = headCoachWeek2.find((s) => s.date === '2026-12-07');
		expect(monday).toBeDefined();
		if (monday) expect(equipmentProblems({ ...monday, location: 'outdoor' }).length).toBeGreaterThan(0);
	});
});

describe('location calendar', () => {
	const calendar = readCalendarFile('team/head-coach/samples/locations-travel-v1.json');

	it('the v1 travel calendar parses with Dec 7 as globo or outdoor (rules out a calendar the script cannot read)', () => {
		expect(calendar['2026-12-07']).toEqual(['globo', 'outdoor']);
	});

	// why: reads the live calendar on purpose: it is the athlete's input, not the coach's output, and coach-tick reads it before every run; a live week may legitimately not fit it until the coach rewrites ("away, not yet planned")
	it('the live head-coach/locations.json parses (rules out committing a calendar the coach script cannot read)', () => {
		expect(LocationCalendar.safeParse(JSON.parse(readFileSync('head-coach/locations.json', 'utf8'))).success).toBe(true);
	});

	it('a date maps to one location or to a list of choices', () => {
		const parsed = LocationCalendar.parse({ '2026-12-14': 'hotel', '2026-12-15': ['globo', 'outdoor'] });
		expect(optionsFor(parsed, '2026-12-14')).toEqual(['hotel']);
		expect(optionsFor(parsed, '2026-12-15')).toEqual(['globo', 'outdoor']);
	});

	it('a date not listed means home (rules out an unlisted date allowing anywhere, or nowhere)', () => {
		expect(optionsFor(calendar, '2026-12-11')).toEqual(['home']);
		expect(optionsFor({}, '2027-01-04')).toEqual(['home']);
	});

	it('the calendar rejects an unknown location and a non-ISO date key (rules out an unvalidated record)', () => {
		expect(LocationCalendar.safeParse({ '2026-12-14': 'beach' }).success).toBe(false);
		expect(LocationCalendar.safeParse({ Monday: 'hotel' }).success).toBe(false);
	});

	it('calendarProblems: v1 head-coach week 2 fits the v1 calendar (rules out a check that rejects allowed choices)', () => {
		expect(calendarProblems(headCoachWeek2, calendar)).toEqual([]);
	});

	it('calendarProblems reports a session at a location not allowed on its date, naming the date (rules out checking only listed dates)', () => {
		const friday = headCoachWeek2.find((s) => s.date === '2026-12-11');
		const tuesday = headCoachWeek2.find((s) => s.date === '2026-12-08');
		expect(friday && tuesday).toBeTruthy();
		if (!friday || !tuesday) return;
		const atHotelOnUnlistedDay = calendarProblems([{ ...friday, location: 'hotel' }], calendar);
		expect(atHotelOnUnlistedDay).toHaveLength(1);
		expect(atHotelOnUnlistedDay[0]).toContain('2026-12-11');
		expect(calendarProblems([{ ...tuesday, location: 'home' }], calendar)).toHaveLength(1);
	});

	it('the committee plan (all at home) breaks the v1 travel calendar on Dec 7-10 (rules out a calendar check that ignores the calendar)', () => {
		const committee2 = readWeek('scripts/fixtures/served-2026-12-16/plan/week-02.json');
		const flagged = calendarProblems(committee2, calendar).map((p) => p.slice(0, 10));
		expect(flagged).toEqual(committee2.map((s) => s.date).filter((d) => d >= '2026-12-07' && d <= '2026-12-10'));
	});
});
