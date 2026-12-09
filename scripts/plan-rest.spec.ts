import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PlanWeek, type Block, type PlanSession, type Prescription } from '#lib/domain/plan.ts';
import { blockLines } from '#lib/features/today/prescription-lines.ts';
import { withRest } from './plan-app-text.ts';
import { blockText } from './plan-fixes.ts';
import { planDir, readInputs, renderPlan } from './plan-generate.ts';

const weekNames = Array.from({ length: 13 }, (_, i) => `week-${String(i + 1).padStart(2, '0')}.json`);
const committed = weekNames.flatMap((name) => PlanWeek.parse(JSON.parse(readFileSync(path.join(planDir, name), 'utf8'))));
const generated = (() => {
	const rendered = renderPlan(readInputs());
	return weekNames.flatMap((name) => PlanWeek.parse(JSON.parse(rendered[name]!)));
})();

const sessionOn = (sessions: PlanSession[], date: string) => sessions.find((s) => s.date === date)!;
const blockOf = (session: PlanSession, name: string) => session.blocks.find((b) => b.name === name)!;
const spoken = (block: Block) => block.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [p.text] : []));
const loggable = (block: Block) => block.prescriptions.some((p) => p.kind === 'fixedSets' || p.kind === 'percentSets' || p.kind === 'maxReps');

const dec1 = sessionOn(committed, '2026-12-01');
const dec4 = sessionOn(committed, '2026-12-04');
const jan12 = sessionOn(committed, '2027-01-12');

function withText(session: PlanSession, blockName: string, text: string): PlanSession {
	return {
		...session,
		blocks: session.blocks.map((b) => {
			if (b.name !== blockName) return b;
			const { restSeconds: _rest, ...plain } = b;
			const prescriptions: Prescription[] = [...plain.prescriptions.filter((p) => p.kind !== 'freeText'), { kind: 'freeText', text }];
			return { ...plain, prescriptions };
		})
	};
}

describe('claim 1: the generator reads a set block\'s own "rest N s" or "rest N-M s" into restSeconds, taking the low end', () => {
	it('week 1 Tue (Dec 1) Accessory "rest 60-75 s after each pair" gives 60 (rules out taking the high end, 75, or the old 90)', () => {
		const accessory = blockOf(dec1, 'Accessory');
		expect(spoken(accessory).some((t) => t.includes('rest 60-75 s after each pair'))).toBe(true);
		expect(accessory.restSeconds).toBe(60);
	});

	it('week 1 Tue Pull-ups "rest 60–75 s", with an en dash, gives 60 (rules out reading only a hyphenated range)', () => {
		const pullUps = blockOf(dec1, 'Pull-ups');
		expect(spoken(pullUps).some((t) => t.includes('rest 60–75 s'))).toBe(true);
		expect(pullUps.restSeconds).toBe(60);
	});

	it('Jan 12 Pull-ups "rest 75 s" gives 75 (rules out requiring a range, or a fixed 60)', () => {
		const pullUps = blockOf(jan12, 'Pull-ups');
		expect(spoken(pullUps).some((t) => t.includes('rest 75 s'))).toBe(true);
		expect(pullUps.restSeconds).toBe(75);
	});

	it('Dec 4 Clean and jerk single "Rest 60-90 s", capitalised, gives 60 (rules out a case-sensitive match)', () => {
		const single = blockOf(dec4, 'Clean and jerk single');
		expect(spoken(single).some((t) => t.includes('Rest 60-90 s'))).toBe(true);
		expect(single.restSeconds).toBe(60);
	});

	// why: re-prescribed for the typed-rest change: the generator now also reads a detail labelled Rest, and Dec 1 Shoulder press has one
	it('Dec 1 Shoulder press, Rest detail "Main sets 2 min. Back-off sets 60-90 s.", gives 120 (rules out reading minutes as seconds, 2, or the back-off 60)', () => {
		const press = blockOf(dec1, 'Shoulder press');
		expect(loggable(press)).toBe(true);
		expect(press.detail?.find((d) => d.label === 'Rest')?.text).toBe('Main sets 2 min. Back-off sets 60-90 s.');
		expect(press.restSeconds).toBe(120);
	});

	it('Dec 1 Shoulder press without its Rest detail says "rest, the whole session" but no number: no field (rules out writing a default into the plan, or matching "rest" alone)', () => {
		const session: PlanSession = {
			...dec1,
			blocks: dec1.blocks.map((b) => {
				if (b.name !== 'Shoulder press') return b;
				const { restSeconds: _rest, ...plain } = b;
				return { ...plain, detail: (b.detail ?? []).filter((d) => d.label !== 'Rest') };
			})
		};
		const press = blockOf(withRest(session), 'Shoulder press');
		expect(spoken(press).some((t) => /\brest\b/i.test(t))).toBe(true);
		expect(press).not.toHaveProperty('restSeconds');
	});

	it('a Rest detail\'s first duration: "60-90 s" gives 60, "Main sets 2 min" 120, "90 s between rounds" 90 (rules out the high end, minutes read as seconds, or requiring a range)', () => {
		const withDetail = (text: string) => {
			const session: PlanSession = {
				...dec1,
				blocks: dec1.blocks.map((b) => {
					if (b.name !== 'Shoulder press') return b;
					const { restSeconds: _rest, ...plain } = b;
					return { ...plain, detail: [{ label: 'Rest', text }] };
				})
			};
			return blockOf(withRest(session), 'Shoulder press').restSeconds;
		};
		expect([withDetail('60-90 s'), withDetail('Main sets 2 min'), withDetail('90 s between rounds')]).toEqual([60, 120, 90]);
	});

	it('only a detail labelled Rest is read: the same "2 min" under Scaling gives no field (rules out reading any detail that has a duration)', () => {
		const session: PlanSession = {
			...dec1,
			blocks: dec1.blocks.map((b) => {
				if (b.name !== 'Shoulder press') return b;
				const { restSeconds: _rest, ...plain } = b;
				return { ...plain, detail: [{ label: 'Scaling', text: 'Main sets 2 min.' }] };
			})
		};
		expect(blockOf(withRest(session), 'Shoulder press')).not.toHaveProperty('restSeconds');
	});

	it('a block with no loggable sets gets no field even when it states a rest: Dec 1 Cool-down given "rest 60 s" (rules out reading rest from free-text-only blocks)', () => {
		const session = withText(dec1, 'Cool-down', 'Walk, then rest 60 s.');
		expect(loggable(blockOf(session, 'Cool-down'))).toBe(false);
		expect(blockOf(withRest(session), 'Cool-down')).not.toHaveProperty('restSeconds');
	});

	it('the rest number, not another "N s" in the line: "5 x 20 s holds, rest 40 s" gives 40 and "REST 45–50 S" gives 45 (rules out the first seconds figure, or a lowercase-only match)', () => {
		expect(blockOf(withRest(withText(dec1, 'Pull-ups', '5 x 20 s holds, rest 40 s.')), 'Pull-ups').restSeconds).toBe(40);
		expect(blockOf(withRest(withText(dec1, 'Pull-ups', 'Strict, REST 45–50 S.')), 'Pull-ups').restSeconds).toBe(45);
	});

	// why: re-prescribed for the typed-rest change: a detail labelled Rest is now a second source, read when no free-text line states rest
	it('every week: each block has restSeconds exactly when it has loggable sets and a free-text "rest N s" line or a Rest detail, and the value is the line\'s first number, else the detail\'s first duration (rules out only the first week or first session getting it, or the field on the wrong block)', () => {
		const stated = /\brest (\d+)\s*(?:[-–]\s*\d+\s*)?s\b/i;
		const duration = /(\d+)\s*(?:[-–]\s*\d+\s*)?(s|min)\b/i;
		const fromDetail = (block: Block) => {
			const text = block.detail?.find((d) => d.label.toLowerCase() === 'rest')?.text;
			const m = text === undefined ? null : duration.exec(text);
			return m ? Number(m[1]) * (m[2]!.toLowerCase() === 'min' ? 60 : 1) : undefined;
		};
		let withField = 0;
		for (const session of committed) {
			for (const block of session.blocks) {
				const found = spoken(block).map((t) => stated.exec(t)?.[1]).find((n) => n !== undefined);
				const read = found !== undefined ? Number(found) : fromDetail(block);
				const expected = loggable(block) ? read : undefined;
				expect(block.restSeconds, `${session.id} ${block.name}`).toBe(expected);
				if (expected !== undefined) withField++;
			}
		}
		expect(withField).toBeGreaterThan(15);
		expect(committed.filter((s) => s.blocks.some((b) => b.restSeconds !== undefined)).map((s) => s.id.slice(0, 8)).filter((w, i, all) => all.indexOf(w) === i)).toHaveLength(11);
	});

	it('the committed plan carries what the generator writes (rules out a hand-edited restSeconds; the byte-for-byte check lives in plan-generate.spec)', () => {
		const rests = (sessions: PlanSession[]) => sessions.flatMap((s) => s.blocks.flatMap((b) => (b.restSeconds === undefined ? [] : [`${s.id} ${b.name} ${b.restSeconds}`])));
		expect(rests(committed)).toEqual(rests(generated));
	});

	it('every block with restSeconds reads the same as coach-signed text and on Today with and without the field (rules out the field changing signed or shown text)', () => {
		const blocks = committed.flatMap((s) => s.blocks.filter((b) => b.restSeconds !== undefined));
		expect(blocks.length).toBeGreaterThan(15);
		for (const block of blocks) {
			const { restSeconds: _rest, ...plain } = block;
			expect(blockText(block)).toBe(blockText(plain as Block));
			expect(blockLines(block)).toEqual(blockLines(plain as Block));
		}
	});
});
