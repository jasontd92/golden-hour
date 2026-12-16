import { describe, expect, it } from 'vitest';
// why: frozen copies of the weeks served on 2026-12-16, so these prove how Today renders rest, not what the coach writes next
import headCoachWeek2 from '../../../../scripts/fixtures/served-2026-12-16/head-coach/weeks/week-02.json' with { type: 'json' };
import weekOne from '../../../../scripts/fixtures/served-2026-12-16/plan/week-01.json' with { type: 'json' };
import { PlanWeek, type Block } from '#lib/domain/plan.ts';
import { blockLines } from './prescription-lines.ts';

const live = PlanWeek.parse(headCoachWeek2);
const legacy = PlanWeek.parse(weekOne);
const blockOn = (sessions: PlanWeek, date: string, name: string) => sessions.find((s) => s.date === date)!.blocks.find((b) => b.name === name)!;
const texts = (block: Block) => blockLines(block).map((l) => l.text);
const restMentions = (block: Block) => texts(block).filter((t) => /\brest\b/i.test(t));

describe('claim: Today renders rest from the fields, exactly once', () => {
	// why: re-prescribed for the fixed-set caption: the plank line now carries its hold, "Plank 3 × 1 · 60 s hold"
	it('Dec 8 Trunk (alternate, 45 s): the sets, then "Alternate · 45 s rest after each round", then the notes (rules out no line, the removed free text, or a separate "45 s rest" line as well)', () => {
		expect(texts(blockOn(live, '2026-12-08', 'Trunk'))).toEqual([
			'V-ups 3 × 15-20',
			'Plank 3 × 1 · 60 s hold',
			'Alternate · 45 s rest after each round',
			'Controlled reps; last set of each within 1-2 reps of failure.'
		]);
	});

	it('Dec 7 Back squat: "2 min rest" sits under the main sets, above the back-off line "3 × 5 at 140 lb · 1 min rest" (rules out the rest line at the block end, the override not shown, or 60-90 s text)', () => {
		const lines = blockLines(blockOn(live, '2026-12-07', 'Back squat'));
		const restAt = lines.findIndex((l) => l.text === '2 min rest');
		expect(restAt).toBeGreaterThan(0);
		expect(lines.slice(0, restAt).every((l) => l.at?.prescriptionIndex === 0)).toBe(true);
		expect(lines[restAt + 1]).toMatchObject({ text: '3 × 5 at 140 lb · 1 min rest', at: { prescriptionIndex: 1 } });
		expect(lines.filter((l) => l.text.includes('2 min rest'))).toHaveLength(1);
		expect(lines.filter((l) => l.text.includes('1 min rest'))).toHaveLength(1);
	});

	it('Dec 10 Shoulder press and Dec 11 Deadlift follow the same shape: main sets, "2 min rest", back-off "… · 1 min rest" (rules out Monday being special-cased)', () => {
		for (const [date, name, backOff] of [['2026-12-10', 'Shoulder press', '5 × 5 at 90 lb · 1 min rest'], ['2026-12-11', 'Deadlift', '5 × 5 at 180 lb · 1 min rest']] as const) {
			const lines = texts(blockOn(live, date, name));
			const restAt = lines.indexOf('2 min rest');
			expect(restAt, name).toBe(3);
			expect(lines[restAt + 1], name).toBe(backOff);
			expect(restMentions(blockOn(live, date, name)), name).toHaveLength(2);
		}
	});

	it('a plain block with one rest: Dec 10 L-sit shows "1 min rest" once, right after its sets (rules out a rest line only for multi-prescription blocks)', () => {
		const lines = texts(blockOn(live, '2026-12-10', 'L-sit'));
		expect(lines[1]).toBe('1 min rest');
		expect(restMentions(blockOn(live, '2026-12-10', 'L-sit'))).toEqual(['1 min rest']);
	});

	it('a prescription whose own rest equals the block\'s gets no suffix: back-off at 120 lb on a 120 block shows one "2 min rest" (rules out restating rest on every prescription that carries the field)', () => {
		const squat = blockOn(live, '2026-12-07', 'Back squat');
		const same: Block = { ...squat, prescriptions: squat.prescriptions.map((p) => (p.kind === 'percentSets' && p.restSeconds ? { ...p, restSeconds: 120 } : p)) };
		expect(restMentions(same)).toEqual(['2 min rest']);
		expect(texts(same)).toContain('3 × 5 at 140 lb');
	});

	it('every frozen coach week 2 block shows at most one line per distinct rest value, and no set block with rest is silent (rules out duplicates anywhere in a real coach week)', () => {
		for (const session of live) {
			for (const block of session.blocks.filter((b) => b.restSeconds !== undefined)) {
				const mentions = restMentions(block);
				expect(mentions.length, `${session.date} ${block.name}`).toBeGreaterThan(0);
				expect(new Set(mentions).size, `${session.date} ${block.name}`).toBe(mentions.length);
			}
		}
	});
});

describe('claim: legacy generated blocks whose own text states rest get no rendered rest line', () => {
	it('Dec 1 Accessory (alternate, 60 s, free text "rest 60-75 s after each pair") renders no "Alternate ·" or "1 min rest" line (rules out a duplicate of the coach\'s own text)', () => {
		const accessory = blockOn(legacy, '2026-12-01', 'Accessory');
		expect(accessory).toMatchObject({ alternate: true, restSeconds: 60 });
		expect(texts(accessory).some((t) => t.startsWith('Alternate ·') || t === '1 min rest' || t.endsWith('after each round'))).toBe(false);
	});

	it('Dec 1 Shoulder press (120 s from its Rest detail) renders no "2 min rest" line (rules out rendering rest the detail already states)', () => {
		const press = blockOn(legacy, '2026-12-01', 'Shoulder press');
		expect(press.restSeconds).toBe(120);
		expect(texts(press)).not.toContain('2 min rest');
		expect(texts(press).some((t) => t.includes('min rest'))).toBe(false);
	});

	it('the same Dec 1 Shoulder press without its Rest detail does render "2 min rest" (rules out the field never rendering on generated weeks)', () => {
		const press = blockOn(legacy, '2026-12-01', 'Shoulder press');
		const noDetail: Block = { ...press, detail: (press.detail ?? []).filter((d) => d.label !== 'Rest') };
		expect(texts(noDetail)).toContain('2 min rest');
	});
});
