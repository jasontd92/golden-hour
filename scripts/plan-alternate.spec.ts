import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlanWeek, type Block, type PlanSession } from '#lib/domain/plan.ts';
import { blockLines } from '#lib/features/today/prescription-lines.ts';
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
const withoutAlternate = (value: unknown): unknown =>
	JSON.parse(JSON.stringify(value, (key, v: unknown) => (key === 'alternate' ? undefined : v)));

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

	it("with PR #54's app text, the generated plan minus the alternate field equals PR #54's committed plan exactly (rules out any other text or field changing)", () => {
		const rendered = generateWithPr54();
		for (const [i, name] of weekNames.entries()) expect(withoutAlternate(JSON.parse(rendered[name]!)), name).toEqual(pr54Committed[i]);
	});

	it('every week with no marked block renders byte for byte as PR #54 committed it (rules out reordering keys or reformatting the JSON)', () => {
		const rendered = generateWithPr54();
		for (const name of weekNames.slice(7)) expect(rendered[name], name).toBe(readFileSync(path.join(fixtureDir, 'plan', name), 'utf8'));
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
