import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlanWeek, type Block, type PlanSession } from '#lib/domain/plan.ts';
import { blockLines } from '#lib/features/today/prescription-lines.ts';
import { withAlternation } from './plan-app-text.ts';
import { blockText } from './plan-fixes.ts';
import { planDir, readInputs, renderPlan } from './plan-generate.ts';

// why: real data, copied verbatim from PR #54 (plan/round-1 at 2ed6d30): app text, week-01.md, and its plan generated before this change
const fixtureDir = 'scripts/fixtures/pr54-app-text';
const swapped = vi.hoisted(() => ({ appText: undefined as string | undefined, weekOne: undefined as string | undefined }));

vi.mock('node:fs', async (importOriginal) => {
	const fs = await importOriginal<typeof import('node:fs')>();
	const read = (...args: Parameters<typeof fs.readFileSync>) => {
		const file = String(args[0]);
		if (swapped.appText !== undefined && file.endsWith('team/evo5/app-text.json')) return swapped.appText;
		if (swapped.weekOne !== undefined && file.endsWith('team/evo5/weeks/week-01.md')) return swapped.weekOne;
		return fs.readFileSync(...args);
	};
	return { ...fs, readFileSync: read, default: { ...fs, readFileSync: read } };
});

afterEach(() => {
	swapped.appText = undefined;
	swapped.weekOne = undefined;
});

const weekNames = Array.from({ length: 13 }, (_, i) => `week-${String(i + 1).padStart(2, '0')}.json`);
const pr54AppText = readFileSync(path.join(fixtureDir, 'app-text.json'), 'utf8');
const pr54WeekOne = readFileSync(path.join(fixtureDir, 'week-01.txt'), 'utf8');
const pr54Committed = weekNames.map((name) => JSON.parse(readFileSync(path.join(fixtureDir, 'plan', name), 'utf8')) as unknown);

function generateWithPr54(appText = pr54AppText): Record<string, string> {
	swapped.appText = appText;
	swapped.weekOne = pr54WeekOne;
	return renderPlan(readInputs());
}
const sessionsOf = (rendered: Record<string, string>): PlanSession[] => weekNames.flatMap((name) => PlanWeek.parse(JSON.parse(rendered[name]!)));
const marked = (sessions: PlanSession[]) => sessions.flatMap((s) => s.blocks.flatMap((b) => (b.alternate === true ? [`${s.id} ${b.name}`] : [])));
// why: intervals prescriptions already had their own restSeconds; only the block-level field is new
// why: re-prescribed for session phases, which adds the session-level rpe (read from "RPE N for the day"); a set-level rpe does not exist in the plan
const withoutAddedFields = (value: unknown): unknown =>
	JSON.parse(
		JSON.stringify(value, function (this: Record<string, unknown>, key, v: unknown) {
			if (key === 'alternate') return undefined;
			if (key === 'restSeconds' && 'prescriptions' in this) return undefined;
			if (key === 'rpe' && 'blocks' in this) return undefined;
			// why: re-prescribed for movement variants, which adds hang on a metcon movement (Weeks 3 and 7 Monday); only on a movement, so a hang anywhere else still fails
			if (key === 'hang' && 'movement' in this) return undefined;
			return v;
		})
	);

const tuesdayAccessory = (week: number) => `evo5-w${String(week).padStart(2, '0')}-tue Accessory`;
const weeksOneToSeven = [1, 2, 3, 4, 5, 6, 7].map(tuesdayAccessory);

describe('claim 1: the generator marks a block that tells the athlete to alternate two set lines (real PR #54 app text)', () => {
	const sessions = sessionsOf(generateWithPr54());

	it('marks exactly weeks 1-7 Tuesday Accessory, every one "Alternate ..." with two set lines (rules out no marking at all, or marking every block with two set lines)', () => {
		expect(marked(sessions)).toEqual(weeksOneToSeven);
	});

	it('the field is the literal true in the generated JSON, not a string or a count (rules out a flag the app has to re-derive)', () => {
		const block = sessions.find((s) => s.id === 'evo5-w01-tue')!.blocks.find((b) => b.name === 'Accessory')!;
		expect(block.alternate).toBe(true);
	});

	it('week 8 Tuesday Accessory says "All push-up sets first, then rows" and is not marked (rules out marking any two-lift block, or matching "first, then")', () => {
		const week8 = sessions.find((s) => s.id === 'evo5-w08-tue')!.blocks.find((b) => b.name === 'Accessory')!;
		expect(week8.prescriptions.filter((p) => p.kind === 'fixedSets')).toHaveLength(2);
		expect(week8.prescriptions.some((p) => p.kind === 'freeText' && p.text.startsWith('All push-up sets first, then rows'))).toBe(true);
		expect(week8.alternate).toBeUndefined();
	});

	it('weeks 2-7 say "Alternate" and also "cut these sets first, then back-off sets", and are still marked (rules out "first, then" anywhere vetoing the mark)', () => {
		const week2 = sessions.find((s) => s.id === 'evo5-w02-tue')!.blocks.find((b) => b.name === 'Accessory')!;
		expect(week2.prescriptions.some((p) => p.kind === 'freeText' && p.text.includes('first, then'))).toBe(true);
		expect(week2.alternate).toBe(true);
	});

	it('the CrossFit Total (21 set lines, no "Alternate") is not marked (rules out marking by set-line count alone)', () => {
		const total = sessions.find((s) => s.id === 'evo5-w12-mon')!.blocks.find((b) => b.name === 'CrossFit Total')!;
		expect(total.prescriptions.filter((p) => p.kind === 'fixedSets').length).toBeGreaterThan(2);
		expect(total.alternate).toBeUndefined();
	});

	it('"Alternate" with only one set line left is not marked (rules out marking on the word alone)', () => {
		const onePress = pr54AppText.replace('WORK DB floor press 3 × 8-10\\nWORK Barbell row 3 × 8-10\\nFACE Alternate', 'WORK DB floor press 3 × 8-10\\nFACE Alternate');
		expect(onePress).not.toBe(pr54AppText);
		const generated = sessionsOf(generateWithPr54(onePress));
		const week1 = generated.find((s) => s.id === 'evo5-w01-tue')!.blocks.find((b) => b.name === 'Accessory')!;
		expect(week1.prescriptions.filter((p) => p.kind === 'fixedSets')).toHaveLength(1);
		expect(marked(generated)).toEqual(weeksOneToSeven.slice(1));
	});

	it('the text decides: week 8 rewritten to "Alternate push-up and row" is marked (rules out a hard-coded list of sessions or weeks)', () => {
		const rewritten = pr54AppText.replace('All push-up sets first, then rows.', 'Alternate push-up and row.');
		expect(rewritten).not.toBe(pr54AppText);
		expect(marked(sessionsOf(generateWithPr54(rewritten)))).toEqual([...weeksOneToSeven, tuesdayAccessory(8)]);
	});
});

describe('PR #56 claim 6: the trigger is "alternate" as a whole word, in any case', () => {
	// why: real week 1 Tuesday, its flag removed and its "Alternate press and row; ..." line reworded, so only the trigger decides
	const committedTuesday = PlanWeek.parse(JSON.parse(readFileSync(path.join(planDir, weekNames[0]!), 'utf8'))).find((s) => s.id === 'evo5-w01-tue')!;
	const sayingOnAccessory = (text: string): PlanSession => ({
		...committedTuesday,
		blocks: committedTuesday.blocks.map((b) => {
			if (b.name !== 'Accessory') return b;
			const { alternate: _alternate, ...plain } = b;
			return { ...plain, prescriptions: plain.prescriptions.map((p) => (p.kind === 'freeText' && p.text.startsWith('Alternate press and row') ? { kind: 'freeText' as const, text } : p)) };
		})
	});
	const accessoryMarked = (text: string) => {
		const session = sayingOnAccessory(text);
		expect(session.blocks.find((b) => b.name === 'Accessory')!.prescriptions.some((p) => p.kind === 'freeText' && p.text === text)).toBe(true);
		return withAlternation(session).blocks.find((b) => b.name === 'Accessory')!.alternate === true;
	};

	it('"Alternate", "alternate" and "ALTERNATE" each mark the block (rules out the old capitalised-only match)', () => {
		expect(accessoryMarked('Alternate press and row; rest 60-75 s after each pair.')).toBe(true);
		expect(accessoryMarked('Press and row, alternate them; rest 60-75 s after each pair.')).toBe(true);
		expect(accessoryMarked('ALTERNATE press and row; rest 60-75 s after each pair.')).toBe(true);
	});

	it('"alternative" and "alternates" do not (rules out a prefix or substring match)', () => {
		expect(accessoryMarked('An alternative: press, then row; rest 60-75 s.')).toBe(false);
		expect(accessoryMarked('Press alternates with row; rest 60-75 s.')).toBe(false);
		expect(accessoryMarked('Alternative press and row; rest 60-75 s.')).toBe(false);
	});

	it('the word on a block with one set line still marks nothing (rules out case-insensitivity loosening the two-set-line rule)', () => {
		const onePress: PlanSession = {
			...committedTuesday,
			blocks: committedTuesday.blocks.map((b) => {
				if (b.name !== 'Accessory') return b;
				const { alternate: _alternate, ...plain } = b;
				return { ...plain, prescriptions: [plain.prescriptions[0]!, { kind: 'freeText' as const, text: 'alternate press and row.' }] };
			})
		};
		expect(marked([withAlternation(onePress)])).toEqual([]);
	});

	it('the committed plan is the generator\'s output, so its marked blocks are unchanged by the any-case trigger: exactly weeks 1-7 Tuesday Accessory (rules out a new lowercase "alternate" marking another block)', () => {
		expect(marked(sessionsOf(renderPlan(readInputs())))).toEqual(weeksOneToSeven);
	});
});

describe('claim 6: no rendered text changes and the only plan change is the new field', () => {
	// why: since PR #54 rebased on #55, the committed plan carries the signed "Alternate press and row" text, so weeks 1-7 Tuesday are marked
	const committed = () => weekNames.flatMap((name) => PlanWeek.parse(JSON.parse(readFileSync(path.join(planDir, name), 'utf8'))));

	it('the committed plan marks exactly weeks 1-7 Tuesday Accessory, as the generator does from the committed inputs (rules out a stale plan, or a hand-edited flag; the byte-for-byte check lives in plan-generate.spec)', () => {
		expect(marked(committed())).toEqual(weeksOneToSeven);
		expect(marked(sessionsOf(renderPlan(readInputs())))).toEqual(weeksOneToSeven);
	});

	it('every committed marked block says "Alternate"; weeks 8-10 Tuesday say "All push-up sets first" and are not marked (rules out marking any two-lift Accessory)', () => {
		const accessories = committed().flatMap((s) => s.blocks.filter((b) => b.name === 'Accessory' && s.id.endsWith('-tue')).map((b) => ({ id: s.id, b })));
		const says = (b: Block, words: string) => b.prescriptions.some((p) => p.kind === 'freeText' && p.text.includes(words));
		for (const { id, b } of accessories.filter((a) => a.b.alternate === true)) expect(says(b, 'Alternate'), id).toBe(true);
		for (const week of [8, 9, 10]) {
			const b = accessories.find((a) => a.id === `evo5-w${String(week).padStart(2, '0')}-tue`)!.b;
			expect(b.prescriptions.filter((p) => p.kind === 'fixedSets'), `week ${week}`).toHaveLength(2);
			expect(says(b, 'All push-up sets first'), `week ${week}`).toBe(true);
			expect(b.alternate, `week ${week}`).toBeUndefined();
		}
	});

	it('each committed marked block reads the same, on Today and as coach-signed text, with and without the field (rules out the flag changing signed text)', () => {
		const blocks = committed().flatMap((s) => s.blocks.filter((b) => b.alternate === true));
		expect(blocks).toHaveLength(7);
		for (const block of blocks) {
			const { alternate: _alternate, ...plain } = block;
			expect(blockText(block)).toBe(blockText(plain as Block));
			expect(blockLines(block)).toEqual(blockLines(plain as Block));
		}
	});

	// why: re-prescribed for PR #56, which adds restSeconds; alternate and restSeconds are the only fields allowed to differ from PR #54's plan
	// why: re-prescribed for session phases, which adds the session rpe; alternate, restSeconds and rpe are the only fields allowed to differ
	// why: re-prescribed for movement variants: hang on a movement joins the fields allowed to differ; the text and every other field must still match
	it("with PR #54's app text, the generated plan minus the alternate, restSeconds, session rpe and movement hang fields equals PR #54's committed plan exactly (rules out any other text or field changing)", () => {
		const rendered = generateWithPr54();
		for (const [i, name] of weekNames.entries()) expect(withoutAddedFields(JSON.parse(rendered[name]!)), name).toEqual(pr54Committed[i]);
	});

	it('the added fields are really there: weeks 1-7 Tuesday Accessory carry alternate, and Dec 1 Pull-ups carries restSeconds (positive control for the comparison above)', () => {
		const sessions = sessionsOf(generateWithPr54());
		expect(marked(sessions)).toEqual(weeksOneToSeven);
		expect(sessions.find((s) => s.id === 'evo5-w01-tue')!.blocks.find((b) => b.name === 'Pull-ups')!.restSeconds).toBe(60);
	});

	it('the hang field is really there and nowhere else: exactly Weeks 3 and 7 Monday Long metcon power_clean (positive control, so stripping hang hides nothing more)', () => {
		const hung = sessionsOf(generateWithPr54()).flatMap((s) =>
			s.blocks.flatMap((b) => b.prescriptions.flatMap((p) => ('movements' in p ? p.movements.filter((m) => m.hang === true).map((m) => `${s.id} ${b.name} ${m.movement}`) : [])))
		);
		expect(hung).toEqual(['evo5-w03-mon Long metcon power_clean', 'evo5-w07-mon Long metcon power_clean']);
	});

	// why: re-prescribed for session phases: the session-level "rpe": N line is new too, and removed with the rest lines
	it('every week with no marked block renders byte for byte as PR #54 committed it once its restSeconds and session rpe lines are removed (rules out reordering keys or reformatting the JSON)', () => {
		const rendered = generateWithPr54();
		const blockRest = /^\t{4}"restSeconds": \d+,\n/gm;
		const sessionRpe = /^\t{2}"rpe": \d+,\n/gm;
		for (const name of weekNames.slice(7)) expect(rendered[name]!.replaceAll(blockRest, '').replaceAll(sessionRpe, ''), name).toBe(readFileSync(path.join(fixtureDir, 'plan', name), 'utf8'));
		expect(weekNames.slice(7).filter((name) => /^\t{2}"rpe": \d+,$/m.test(rendered[name]!)).length).toBeGreaterThan(0);
		expect(weekNames.slice(7).filter((name) => /^\t{4}"restSeconds": \d+,$/m.test(rendered[name]!))).toEqual(['week-08.json', 'week-09.json', 'week-10.json', 'week-11.json']);
	});

	it('a marked block reads the same, on Today and as coach-signed text, with and without the field (rules out the flag adding or rewording a line)', () => {
		const blocks = sessionsOf(generateWithPr54()).flatMap((s) => s.blocks.filter((b) => b.alternate === true));
		expect(blocks).toHaveLength(7);
		for (const block of blocks) {
			const { alternate: _alternate, ...plain } = block;
			expect(blockText(block)).toBe(blockText(plain as Block));
			expect(blockLines(block)).toEqual(blockLines(plain as Block));
		}
	});
});
