import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlanWeek, type Block, type PlanSession } from '#lib/domain/plan.ts';
import { canSkip, logSteps } from '#lib/features/log/steps.ts';
import { blockLines } from '#lib/features/today/prescription-lines.ts';
import { measured, planUnits } from './coach/units.ts';
import { readSettings } from './coach/settings.ts';
import { blockText } from './plan-fixes.ts';
import { planVariables, resolveText } from './plan-formula.ts';
import { planDir, readInputs, renderPlan } from './plan-generate.ts';
import { generatePlan } from './plan-sessions.ts';

const approved = vi.hoisted(() => ({ override: undefined as string | undefined }));

vi.mock('node:fs', async (importOriginal) => {
	const fs = await importOriginal<typeof import('node:fs')>();
	const read = (...args: Parameters<typeof fs.readFileSync>) =>
		approved.override !== undefined && String(args[0]).endsWith('app-text.json') ? approved.override : fs.readFileSync(...args);
	return { ...fs, readFileSync: read, default: { ...fs, readFileSync: read } };
});

afterEach(() => {
	approved.override = undefined;
});

type Pair = [string, string];
type Texts = Record<string, { check?: string; blocks?: Record<string, Record<string, unknown>> }>;

const source = readFileSync('team/evo5/app-text.json', 'utf8');
const committedFiles = Object.fromEntries(readdirSync(planDir).filter((f) => /^week-\d+\.json$/.test(f)).map((f) => [f, readFileSync(path.join(planDir, f), 'utf8')]));
const committed = Object.values(committedFiles).flatMap((text) => PlanWeek.parse(JSON.parse(text)));
const sessionOf = (plan: readonly PlanSession[], id: string) => plan.find((s) => s.id === id) ?? expect.fail(`no session ${id}`);
const blockOf = (plan: readonly PlanSession[], id: string, name: string): Block =>
	sessionOf(plan, id).blocks.find((b) => b.name === name) ?? expect.fail(`no block ${id} ${name}`);

function textsWith(edit: (texts: Texts) => void): string {
	const texts = JSON.parse(source) as Texts;
	edit(texts);
	return JSON.stringify(texts);
}

function withFix(id: string, block: string, fix: Pair[]): string {
	return textsWith((texts) => {
		const session = (texts[id] ??= {});
		const blocks = (session.blocks ??= {});
		blocks[block] = { ...blocks[block], fix };
	});
}

function generated(texts: string, inputs = readInputs()): PlanSession[] {
	approved.override = texts;
	return generatePlan(inputs).flat();
}

function rendered(texts: string): Record<string, string> {
	approved.override = texts;
	return renderPlan(readInputs());
}

// why: since r1 app-text.json holds the coaches' real fixes and the committed block already shows them; a fix is written against the text before it, the block generated with its own fix entry removed
function withoutFix(id: string, block: string): string {
	return textsWith((texts) => {
		const entry = texts[id]?.blocks?.[block];
		if (entry) delete entry.fix;
	});
}
const shownBefore = (id: string, name: string) => blockText(blockOf(generated(withoutFix(id, name)), id, name));

function fixedText(id: string, block: string, fix: Pair[]): string {
	let text = shownBefore(id, block);
	for (const [wrong, right] of fix) {
		expect(text.split(wrong), `"${wrong}" appears once in ${id} ${block}`).toHaveLength(2);
		text = text.replace(wrong, () => right);
	}
	return text;
}

const tue1 = 'evo5-w01-tue';
const tue7 = 'evo5-w07-tue';
const tue8 = 'evo5-w08-tue';
const floorPressAndRow: Pair[] = [
	['FACE 3 rounds: A. DB floor press x 8-10; B. barbell row x 8-10. Rest', 'WORK DB floor press 3 × 8-10\nWORK Barbell row 3 × 8-10\nFACE Rest']
];
const closeHand: Pair[] = [['FACE Close-hand push-up 2 x 6-8, vest if needed', 'WORK Close-hand push-up 2 × 6-8\nFACE Vest if needed']];
const optionalSets: Pair[] = [['\nFACE Short of time or legs heavy', '\nWORK Floor press 2 × 8\nWORK Barbell row 2 × 8\nFACE Short of time or legs heavy']];

describe('claim 5: a coach fix is applied to the block text as coaches see it, and the block renders exactly that text', () => {
	it('the week 1 Tuesday floor press and row become two named 3 × 8-10 set lines, and the whole fixed block reads back exactly (rules out applying the fix to the app data instead of the shown text, or a lossy read-back)', () => {
		const plan = generated(withFix(tue1, 'Accessory', floorPressAndRow));
		const block = blockOf(plan, tue1, 'Accessory');
		expect(blockText(block)).toBe(fixedText(tue1, 'Accessory', floorPressAndRow));
		expect(block.prescriptions.slice(0, 2)).toEqual([
			{ kind: 'fixedSets', movement: 'bench_press', name: 'DB floor press', sets: 3, reps: 8, repsTo: 10 },
			{ kind: 'fixedSets', movement: 'weighted_row', name: 'Barbell row', sets: 3, reps: 8, repsTo: 10 }
		]);
		// why: this fix touches only face lines, so the note and More stay as they were before it (the committed block also carries the real fix's MORE edit)
		const before = blockOf(generated(withoutFix(tue1, 'Accessory')), tue1, 'Accessory');
		expect(block.notes).toBe(before.notes);
		expect(block.detail).toEqual(before.detail);
	});

	it('claim 1: the generated lines show on Today as work lines "DB floor press 3 × 8-10" and "Barbell row 3 × 8-10" (rules out the movement label "Bench press" replacing the coach\'s name, or dropping the upper bound)', () => {
		const block = blockOf(generated(withFix(tue1, 'Accessory', floorPressAndRow)), tue1, 'Accessory');
		expect(blockLines(block).slice(0, 2).map(({ text, tone }) => ({ text, tone }))).toEqual([
			{ text: 'DB floor press 3 × 8-10', tone: 'plain' },
			{ text: 'Barbell row 3 × 8-10', tone: 'plain' }
		]);
	});

	it('only the fixed block and session change; every other session is generated as before (rules out a fix leaking into other blocks or days)', () => {
		const plan = generated(withFix(tue1, 'Accessory', floorPressAndRow));
		const others = (all: readonly PlanSession[]) => all.filter((s) => s.id !== tue1);
		expect(others(plan)).toEqual(others(committed));
		const session = sessionOf(plan, tue1);
		expect(session.blocks.filter((b) => b.name !== 'Accessory')).toEqual(sessionOf(committed, tue1).blocks.filter((b) => b.name !== 'Accessory'));
	});

	it('takes the movement from data/curated/movements.json: floor press -> bench_press, barbell row -> weighted_row, close-hand push-up -> push_up (rules out a hard-coded or name-guessed movement)', () => {
		const week8 = blockOf(generated(withFix(tue8, 'Accessory', closeHand)), tue8, 'Accessory');
		expect(week8.prescriptions[0]).toEqual({ kind: 'fixedSets', movement: 'push_up', name: 'Close-hand push-up', sets: 2, reps: 6, repsTo: 8 });
		expect(blockText(week8)).toBe(fixedText(tue8, 'Accessory', closeHand));
		const week7 = blockOf(generated(withFix(tue7, 'Accessory', optionalSets)), tue7, 'Accessory');
		expect(week7.prescriptions.filter((p) => p.kind === 'fixedSets')).toEqual([
			{ kind: 'fixedSets', movement: 'bench_press', name: 'Floor press', sets: 2, reps: 8 },
			{ kind: 'fixedSets', movement: 'weighted_row', name: 'Barbell row', sets: 2, reps: 8 }
		]);
	});

	it('claim 3 end to end: set lines added to the optional week 7 Accessory are logged set by set and can be skipped; the week 1 ones cannot (rules out skipping keyed to anything but the block being optional)', () => {
		const week7 = sessionOf(generated(withFix(tue7, 'Accessory', optionalSets)), tue7);
		const accessory = week7.blocks.findIndex((b) => b.name === 'Accessory');
		const steps = logSteps(week7).filter((s) => s.blockIndex === accessory);
		expect(steps.map((s) => [s.movement, s.setIndex, canSkip(s)])).toEqual([
			['bench_press', 0, true],
			['bench_press', 1, true],
			['weighted_row', 0, true],
			['weighted_row', 1, true]
		]);
		const week1 = sessionOf(generated(withFix(tue1, 'Accessory', floorPressAndRow)), tue1);
		expect(logSteps(week1).filter((s) => s.name !== undefined).map(canSkip)).toEqual(Array(6).fill(false));
	});

	it('a no-op fix on every block of every session generates the committed plan byte for byte (rules out a read-back that loses or reorders anything in any real block)', () => {
		const everywhere = textsWith((texts) => {
			for (const session of committed) {
				const entry = (texts[session.id] ??= {});
				const blocks = (entry.blocks ??= {});
				// why: after the signed fixes, not instead of them; replacing them would compare an unfixed plan with the committed one
				for (const block of session.blocks) {
					const fixes = (blocks[block.name]?.fix as Pair[] | undefined) ?? [];
					blocks[block.name] = { ...blocks[block.name], fix: [...fixes, [`## ${block.name} |`, `## ${block.name} |`]] };
				}
			}
		});
		expect(committed.flatMap((s) => s.blocks)).toHaveLength(222);
		expect(rendered(everywhere)).toEqual(committedFiles);
	});

	it("every coach fix signed in app-text.json is in the committed plan word for word: each block reads exactly its pre-fix text with each wrong replaced by its right, once (rules out a fix applied inexactly, a lossy read-back of real blocks, or a committed plan that predates its fixes)", () => {
		const texts = JSON.parse(source) as Texts;
		const noFixes = textsWith((all) => {
			for (const entry of Object.values(all)) for (const block of Object.values(entry.blocks ?? {})) delete block.fix;
		});
		const before = generated(noFixes);
		const inputs = readInputs();
		let count = 0;
		for (const [id, entry] of Object.entries(texts)) {
			for (const [name, block] of Object.entries(entry.blocks ?? {})) {
				const fixes = block.fix as Pair[] | undefined;
				if (!fixes) continue;
				const variables = planVariables(inputs, sessionOf(committed, id).week);
				let text = blockText(blockOf(before, id, name));
				for (const [wrong, right] of fixes) {
					const shownWrong = resolveText(wrong, variables);
					expect(text.split(shownWrong).length - 1, `${id}, ${name}: "${shownWrong}"`).toBe(1);
					text = text.replace(shownWrong, () => resolveText(right, variables));
					count++;
				}
				expect(blockText(blockOf(committed, id, name)), `${id}, ${name}`).toBe(text);
			}
		}
		// why: r1-r3 signed 149 exact fixes; a count that drops means fixes were lost from the file, not applied
		expect(count).toBeGreaterThanOrEqual(149);
	});

	it('a block with no fix entry is generated exactly as committed, with every fix entry removed (rules out the fix step changing a block that has no fixes)', () => {
		// why: since r1 the committed plan carries real fixes, so "no fix entries anywhere" no longer gives the committed plan; the claim holds per block
		const noFixes = textsWith((texts) => {
			for (const entry of Object.values(texts)) for (const block of Object.values(entry.blocks ?? {})) delete block.fix;
		});
		expect(noFixes).not.toContain('"fix"');
		const texts = JSON.parse(source) as Texts;
		const unfixed = committed.flatMap((s) => s.blocks.filter((b) => texts[s.id]?.blocks?.[b.name]?.fix === undefined).map((b) => [s.id, b.name] as const));
		expect(unfixed.length).toBeGreaterThan(100);
		const plan = generated(noFixes);
		for (const [id, name] of unfixed) expect(blockOf(plan, id, name), `${id}, ${name}`).toEqual(blockOf(committed, id, name));
	});
});

describe('claim 5: generation fails loudly, naming the session and block', () => {
	const fails = (id: string, block: string, fix: Pair[]) => () => generated(withFix(id, block, fix));
	const where = (id: string, block: string) => new RegExp(`${id}, ${block}`);

	it('when a wrong text is not found (rules out a fix silently doing nothing)', () => {
		expect(fails(tue1, 'Accessory', [['FACE 4 rounds:', 'FACE 2 rounds:']])).toThrow(where(tue1, 'Accessory'));
	});

	it('when a wrong text is found more than once (rules out fixing whichever occurrence comes first)', () => {
		expect(shownBefore(tue1, 'Accessory').split('at RPE 8 or less').length - 1).toBeGreaterThan(1);
		expect(fails(tue1, 'Accessory', [['at RPE 8 or less', 'at RPE 7 or less']])).toThrow(where(tue1, 'Accessory'));
	});

	it('when a fix removes structured work (rules out dropping the back-off sets or the pull-up sets)', () => {
		expect(fails(tue1, 'Shoulder press', [['\nWORK 3 × 5 at 90', '']])).toThrow(where(tue1, 'Shoulder press'));
		expect(fails(tue1, 'Pull-ups', [['WORK Pull-ups 5 × 5\n', '']])).toThrow(where(tue1, 'Pull-ups'));
	});

	it('when a fix alters structured work (rules out re-reading "Pull-ups 5 × 6" as a new set line, or changing a computed load)', () => {
		expect(fails(tue1, 'Pull-ups', [['Pull-ups 5 × 5', 'Pull-ups 5 × 6']])).toThrow(where(tue1, 'Pull-ups'));
		expect(fails(tue1, 'Shoulder press', [['WORK 3 × 5 at 90', 'WORK 3 × 5 at 95']])).toThrow(where(tue1, 'Shoulder press'));
	});

	it('when a new WORK line is not a set line (rules out keeping it as free text)', () => {
		expect(fails(tue1, 'Accessory', [['FACE Per hand: ', 'WORK Per hand: ']])).toThrow(where(tue1, 'Accessory'));
	});

	it('when a WORK line names no movement, or several (rules out a default movement, or taking the first one)', () => {
		expect(fails(tue1, 'Accessory', [['FACE Per hand: ', 'WORK Hollow hold 3 × 8\nFACE Per hand: ']])).toThrow(where(tue1, 'Accessory'));
		expect(fails(tue1, 'Accessory', [['FACE Per hand: ', 'WORK DB floor press and barbell row 3 × 8\nFACE Per hand: ']])).toThrow(where(tue1, 'Accessory'));
	});

	it('when the read-back cannot reproduce the text exactly (rules out "at 95.0" or "08" quietly becoming "at 95" or "8")', () => {
		expect(fails(tue1, 'Accessory', [['FACE Per hand: ', 'WORK Barbell row 3 × 8 at 95.0\nFACE Per hand: ']])).toThrow(where(tue1, 'Accessory'));
		expect(fails(tue1, 'Accessory', [['FACE Per hand: ', 'WORK Barbell row 3 × 08\nFACE Per hand: ']])).toThrow(where(tue1, 'Accessory'));
	});

	it('when a rep range does not go up: writing the plan with "3 × 10-8" or "3 × 8-8" fails (rules out a repsTo at or below reps reaching the app)', () => {
		for (const range of ['10-8', '8-8']) expect(() => rendered(withFix(tue1, 'Accessory', [['FACE Per hand: ', `WORK Barbell row 3 × ${range}\nFACE Per hand: `]])), range).toThrow(/repsTo/);
		expect(rendered(withFix(tue1, 'Accessory', [['FACE Per hand: ', 'WORK Barbell row 3 × 8-9\nFACE Per hand: ']]))['week-01.json']).toMatch(/"repsTo": ?9\b/);
	});
});

describe('claim 5: {{formula}} placeholders in a fix resolve with the plan inputs', () => {
	const fix: Pair[] = [['6 hang power cleans at {{MROUND(0.5*CJ,5)}} lb', '6 hang power cleans at {{MROUND(0.5*CJ,5)}} lb, touch and go']];
	const howLine = (plan: readonly PlanSession[]) => blockOf(plan, 'evo5-w03-mon', 'Long metcon').detail?.find((d) => d.label === 'How')?.text ?? '';

	it('before results, the placeholder reads as words, and the fix applies (rules out matching the raw {{...}} text)', () => {
		const line = howLine(generated(withFix('evo5-w03-mon', 'Long metcon', fix)));
		expect(line).toContain('6 hang power cleans at 50% of your Week 1 clean and jerk lb, touch and go');
		expect(line).not.toContain('{{');
	});

	it('once results are entered, the same fix applies to the number (rules out a fix resolved once, from the inputs of the day it was written)', () => {
		const line = howLine(generated(withFix('evo5-w03-mon', 'Long metcon', fix), measured(readInputs())));
		expect(line).toContain('6 hang power cleans at 95 lb, touch and go');
		expect(line).not.toContain('{{');
	});
});

describe('claim 4: a session check of several lines', () => {
	const check = 'Fever in the last 24 h, chest symptoms or worse than Tuesday: rest.\nIn doubt: easy.';
	const twoLines = textsWith((texts) => {
		texts['evo5-w01-wed'] = { ...texts['evo5-w01-wed'], check };
	});

	it('is carried into the plan with its line break (rules out the generator joining or trimming the lines)', () => {
		expect(sessionOf(generated(twoLines), 'evo5-w01-wed').check).toBe(check);
	});

	it('renders each line as its own UNDER THE TITLE line in the coach packet (rules out one UNDER THE TITLE line with a bare second line under it)', () => {
		approved.override = twoLines;
		const unit = planUnits(readInputs(), readSettings()).find((u) => u.id === 'session:evo5-w01-wed') ?? expect.fail('no session unit');
		const lines = unit.text.split('\n');
		expect(lines.filter((l) => l.startsWith('UNDER THE TITLE '))).toEqual([
			'UNDER THE TITLE Fever in the last 24 h, chest symptoms or worse than Tuesday: rest.',
			'UNDER THE TITLE In doubt: easy.'
		]);
		expect(lines).not.toContain('In doubt: easy.');
	});
});
