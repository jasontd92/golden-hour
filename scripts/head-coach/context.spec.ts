import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LocationCalendar, equipment } from '#lib/domain/locations.ts';
import { PlanWeek } from '#lib/domain/plan.ts';
import { readDocs, weekDays } from '../head-coach.ts';
import { buildMessage, coachNames, outputSchema, stamp, weekMonday, type CoachRequest } from './context.ts';

const docs = readDocs('.');
// why: frozen first travel versions, so the pinned dates and options below do not move when the coach revises the live files
const calendar = LocationCalendar.parse(JSON.parse(readFileSync('team/head-coach/samples/locations-travel-v1.json', 'utf8')));
const week1 = PlanWeek.parse(JSON.parse(readFileSync('plan/week-01.json', 'utf8')));
const week2 = PlanWeek.parse(JSON.parse(readFileSync('team/head-coach/samples/week-02-travel-v1.json', 'utf8')));
const monday = weekMonday('2026-11-30', 2);
const base = { week: 2, monday, days: weekDays(monday, calendar), prior: [week1] };
const write: CoachRequest = { ...base, mode: 'write' };
const revise: CoachRequest = { ...base, mode: 'revise', current: week2, note: 'Hotel gym Wednesday and Thursday.' };

const between = (text: string, open: string, close: string) => {
	const start = text.indexOf(open);
	const end = text.indexOf(close, start);
	return start < 0 || end < 0 ? '' : text.slice(start, end);
};

describe('buildMessage carries everything the head coach needs', () => {
	const message = buildMessage(write, docs);

	it('week 2 starts Monday 2026-12-07 (rules out an off-by-one-week Monday)', () => {
		expect(monday).toBe('2026-12-07');
	});

	it('includes the athlete brief and the current state verbatim (rules out dropping either input)', () => {
		expect(message).toContain(docs.athlete.trim());
		expect(message).toContain(docs.current.trim());
	});

	it('includes each of the six profiles, named (rules out a subset or unnamed profiles)', () => {
		expect(coachNames).toHaveLength(6);
		for (const name of coachNames) {
			expect(message, name).toContain(`name="${name}"`);
			expect(message, name).toContain(readFileSync(`profiles/${name}.md`, 'utf8').trim());
		}
	});

	it('includes prior weeks as data, by number (rules out writing week 2 blind to week 1)', () => {
		expect(message).toContain(JSON.stringify(week1));
		expect(message).toMatch(/number="1"/);
	});

	it("the where-section lists each date Monday to Saturday with that date's location options (rules out listing only calendar entries)", () => {
		const where = between(message, '<where>', '</where>');
		expect(where).not.toBe('');
		for (const date of ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']) expect(where).toMatch(new RegExp(`${date}.*globo.*outdoor`));
		for (const date of ['2026-12-11', '2026-12-12']) expect(where).toMatch(new RegExp(`${date}.*home`));
		expect(where).not.toContain('2026-12-13');
	});

	it("the where-section gives each listed location's equipment and not the others' (rules out omitting the hotel's 50 lb cap when it matters, or dumping every location)", () => {
		const where = between(message, '<where>', '</where>');
		for (const l of ['globo', 'outdoor', 'home'] as const) expect(where, l).toContain(equipment[l].summary);
		expect(where).not.toContain(equipment.hotel.summary);
	});

	it('a hotel day carries the hotel equipment, including its 50 lb limit (rules out a fixed equipment list)', () => {
		const hotel = buildMessage({ ...write, days: [{ date: '2026-12-09', options: ['hotel'] }] }, docs);
		expect(between(hotel, '<where>', '</where>')).toContain(equipment.hotel.summary);
		expect(equipment.hotel.summary).toContain('50 lb');
	});

	it('write mode does not include a current week (rules out leaking revise context into a fresh write)', () => {
		expect(message).not.toContain('<current_week>');
	});
});

describe('buildMessage in revise mode', () => {
	const message = buildMessage(revise, docs);

	it('includes the current week and the change (rules out revising without the week being revised, or without the reason)', () => {
		expect(between(message, '<current_week>', '</current_week>')).toContain(JSON.stringify(week2));
		expect(between(message, '<change>', '</change>')).toContain('Hotel gym Wednesday and Thursday.');
	});
});

describe('outputSchema wraps the emitted plan-week schema without the code-filled fields', () => {
	const planWeek = JSON.parse(readFileSync('schemas/plan-week.json', 'utf8')) as {
		items: { properties: Record<string, unknown>; required: string[] };
		minItems: number;
		maxItems: number;
	};
	const schema = outputSchema(planWeek) as unknown as {
		type: string;
		required: string[];
		properties: { sessions: { items: { properties: Record<string, unknown>; required: string[]; additionalProperties?: boolean }; minItems: number; maxItems: number } };
	};
	const session = schema.properties.sessions.items;

	it('is an object with a required sessions array (rules out a bare array the CLI cannot take as structured output)', () => {
		expect(schema.type).toBe('object');
		expect(schema.required).toEqual(['sessions']);
		expect(schema.properties.sessions.minItems).toBe(planWeek.minItems);
		expect(schema.properties.sessions.maxItems).toBe(planWeek.maxItems);
	});

	it('removes id and signedBy from properties and required (rules out asking the model for ids or coach signatures)', () => {
		expect(Object.keys(session.properties)).not.toContain('id');
		expect(Object.keys(session.properties)).not.toContain('signedBy');
		expect(session.required).not.toContain('id');
		expect(session.required).not.toContain('signedBy');
	});

	it('keeps every other session field, including location (rules out dropping more than the two)', () => {
		const expected = Object.keys(planWeek.items.properties).filter((k) => k !== 'id' && k !== 'signedBy');
		expect(Object.keys(session.properties).toSorted()).toEqual(expected.toSorted());
		expect(session.required.toSorted()).toEqual(planWeek.items.required.filter((k) => k !== 'id' && k !== 'signedBy').toSorted());
		expect(session.properties.location).toEqual(planWeek.items.properties.location);
	});

	it('still forbids extra session properties (rules out loosening the schema)', () => {
		expect(session.additionalProperties).toBe(false);
	});

	it('does not mutate the input schema (rules out deleting keys in place)', () => {
		expect(Object.keys(planWeek.items.properties)).toContain('id');
		expect(planWeek.items.required).toContain('signedBy');
	});
});

describe('stamp fills id and signedBy in code', () => {
	const raw = week2.map(({ id: _id, signedBy: _signed, ...rest }) => rest);

	it('id is evo5-wNN-<mon..sat> from week and date, signedBy is empty, and the result is a valid PlanWeek (rules out a weekday off by one or a wrong pad)', () => {
		const stamped = PlanWeek.parse(stamp(5, raw));
		expect(stamped.map((s) => s.id)).toEqual(['evo5-w02-mon', 'evo5-w02-tue', 'evo5-w02-wed', 'evo5-w02-thu', 'evo5-w02-fri', 'evo5-w02-sat']);
		expect(stamped.every((s) => s.signedBy.length === 0)).toBe(true);
	});

	it('pads two-digit weeks without a third digit: week 12 Monday 2027-02-15 is evo5-w12-mon', () => {
		const [first] = raw;
		if (!first) throw new Error('no session');
		expect(stamp(5, [{ ...first, week: 12, date: '2027-02-15' }])[0]?.id).toBe('evo5-w12-mon');
	});

	it('a signedBy the model returns anyway is replaced by an empty list (rules out trusting model-claimed signatures)', () => {
		const [first] = raw;
		expect(stamp(5, [{ ...first, signedBy: ['wendler'] }])[0]?.signedBy).toEqual([]);
	});
});
