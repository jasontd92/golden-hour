import { describe, expect, it } from 'vitest';
// why: frozen copies of the weeks served on 2026-12-16, so these prove how Today renders captions, not what the coach writes next
import headCoachWeek2 from '../../../../scripts/fixtures/served-2026-12-16/head-coach/weeks/week-02.json' with { type: 'json' };
import weekOne from '../../../../scripts/fixtures/served-2026-12-16/plan/week-01.json' with { type: 'json' };
import weekTwelve from '../../../../scripts/fixtures/served-2026-12-16/plan/week-12.json' with { type: 'json' };
import { PlanWeek, type Block, type Prescription } from '#lib/domain/plan.ts';
import { blockLines } from './prescription-lines.ts';

const live = PlanWeek.parse(headCoachWeek2);
const blockOn = (sessions: PlanWeek, date: string, name: string) => sessions.find((s) => s.date === date)!.blocks.find((b) => b.name === name)!;
const texts = (block: Block) => blockLines(block).map((l) => l.text);
const fixedWithCaption = (sessions: PlanWeek) =>
	sessions.flatMap((s) => s.blocks.flatMap((b) => b.prescriptions.flatMap((p) => (p.kind === 'fixedSets' && p.caption !== undefined ? [{ block: b, p }] : []))));

describe('claim: Today shows a fixed set\'s caption after its counted line', () => {
	it('Dec 8 Trunk plank reads "Plank 3 × 1 · 60 s hold", on the prescription\'s own line (rules out the caption dropped, put on its own line, or before the count)', () => {
		const lines = blockLines(blockOn(live, '2026-12-08', 'Trunk'));
		const plank = lines.filter((l) => l.text.startsWith('Plank'));
		expect(plank).toHaveLength(1);
		expect(plank[0]).toMatchObject({ text: 'Plank 3 × 1 · 60 s hold', at: { prescriptionIndex: 1, setIndexes: [0, 1, 2] } });
		expect(lines.filter((l) => l.text.includes('60 s hold'))).toHaveLength(1);
	});

	it('Dec 10 L-sit ends its counted line with " · 15-20 s hold, dip bars", and the rest line still follows (rules out a fix for the plank alone)', () => {
		const lines = texts(blockOn(live, '2026-12-10', 'L-sit'));
		expect(lines[0]).toMatch(/ 4 × 1 · 15-20 s hold, dip bars$/);
		expect(lines[1]).toBe('1 min rest');
	});

	it('every captioned fixed set without enterLoad in the frozen coach week shows "<count> · <caption>" exactly once (rules out the caption on some kinds of line only)', () => {
		const captioned = fixedWithCaption(live).filter(({ p }) => !(p as Extract<Prescription, { kind: 'fixedSets' }>).enterLoad);
		expect(captioned.length).toBeGreaterThanOrEqual(2);
		for (const { block, p } of captioned) {
			const caption = (p as Extract<Prescription, { kind: 'fixedSets' }>).caption!;
			expect(texts(block).filter((t) => t.endsWith(` · ${caption}`)), caption).toHaveLength(1);
		}
	});

	it('a fixed set with no caption gets no trailing " · " (rules out an empty caption suffix): Dec 8 v-ups stay "V-ups 3 × 15-20"', () => {
		expect(texts(blockOn(live, '2026-12-08', 'Trunk'))[0]).toBe('V-ups 3 × 15-20');
	});
});

describe('claim: an enterLoad line ("· log the weight") does not show the caption', () => {
	it('Dec 4 clean and jerk single (enterLoad, caption "Last sound single") reads "… · log the weight" and nowhere says "Last sound single" (rules out appending the caption to every fixed-set line, which changes signed generated weeks)', () => {
		const single = blockOn(PlanWeek.parse(weekOne), '2026-12-04', 'Clean and jerk single');
		const lines = texts(single);
		expect(lines.filter((t) => t.endsWith(' · log the weight'))).toHaveLength(1);
		expect(lines.some((t) => t.includes('Last sound single'))).toBe(false);
	});

	it('the week 12 CrossFit Total third attempts (enterLoad, caption "Attempt 3") each end "· log the weight", with no caption on those lines (rules out the same leak on the other real captions)', () => {
		const captioned = fixedWithCaption(PlanWeek.parse(weekTwelve));
		expect(captioned.length).toBe(3);
		const block = captioned[0]!.block;
		const weightLines = blockLines(block).filter((l) => l.at?.enterLoad);
		expect(weightLines).toHaveLength(3);
		for (const line of weightLines) {
			expect(line.text).toMatch(/ · log the weight$/);
			expect(line.text).not.toContain('Attempt 3');
		}
	});

	it('the frozen coach DB bench press (enterLoad, no caption) stays "DB bench press · log the weight" (rules out the enterLoad line changing at all)', () => {
		expect(texts(blockOn(live, '2026-12-10', 'DB bench + row'))).toContain('DB bench press · log the weight');
	});
});
