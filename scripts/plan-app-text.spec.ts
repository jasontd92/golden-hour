import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlanWeek } from '#lib/domain/plan.ts';
import { readInputs, renderPlan } from './plan-generate.ts';

const approved = vi.hoisted(() => ({ override: undefined as string | undefined }));

vi.mock('node:fs', async (importOriginal) => {
	const fs = await importOriginal<typeof import('node:fs')>();
	const read = (...args: Parameters<typeof fs.readFileSync>) =>
		approved.override !== undefined && String(args[0]).endsWith('app-text.json') ? approved.override : fs.readFileSync(...args);
	return { ...fs, readFileSync: read, default: { ...fs, readFileSync: read } };
});

interface BlockText {
	before?: string[];
	after?: string[];
	replace?: Record<string, string>;
	extend?: Record<string, string>;
	more?: Record<string, string>;
	rewrite?: Record<string, string>;
	dropNote?: true;
	swap?: Record<string, [string, string][]>;
	reword?: Record<string, [string, string][]>;
}
type Texts = Record<string, { check?: string; blocks?: Record<string, BlockText> }>;

const source = readFileSync('team/evo5/app-text.json', 'utf8');
const texts = () => JSON.parse(source) as Texts;
// why: since r1 coaches' exact fixes apply after these edits and may split or reword the lines placed here, so the verbatim claims below run on the plan generated with every fix entry removed; scripts/plan-fixes.spec.ts proves each fix then lands word for word
const unfixed = () => {
	const all = texts();
	for (const entry of Object.values(all)) for (const block of Object.values(entry.blocks ?? {})) delete (block as { fix?: unknown }).fix;
	return all;
};

function generateWith(changed: Texts) {
	approved.override = JSON.stringify(changed);
	return Object.values(renderPlan(readInputs())).flatMap((week) => PlanWeek.parse(JSON.parse(week)));
}

afterEach(() => {
	approved.override = undefined;
});

const renamed = (record: Record<string, unknown>, name: string) => {
	record[`${name} typo`] = record[name];
	delete record[name];
};

const blocksOf = (all: Texts) => Object.entries(all).flatMap(([id, { blocks = {} }]) => Object.keys(blocks).map((name) => [id, name] as const));

const lineNames = blocksOf(texts()).flatMap(([id, name]) =>
	(['replace', 'extend', 'swap', 'reword', 'rewrite'] as const).flatMap((kind) => Object.keys(texts()[id]!.blocks![name]![kind] ?? {}).map((line) => [id, name, kind, line] as const))
);

const session = (id: string) => generateWith(texts()).find((s) => s.id === id)!;
const meanings = [' (last set for extra reps up to a target)', ' (one extra heavier single)'];
const unexplained = (text: string) => meanings.reduce((out, meaning) => out.replaceAll(meaning, ''), text);
const faceOf = (texted: Texts, id: string, name: string) =>
	generateWith(texted)
		.find((s) => s.id === id)!
		.blocks.find((b) => b.name === name)!
		.prescriptions.map((p) => (p.kind === 'freeText' ? p.text : p.kind));
const spoken = (id: string, name: string) => session(id).blocks.find((b) => b.name === name)!.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [p.text] : []));

describe('the approved wording reaches the plan verbatim', () => {
	it('the seam works: the unchanged file generates, and a changed line reaches the plan (positive control)', () => {
		expect(generateWith(texts())).not.toHaveLength(0);
		const changed = texts();
		changed['evo5-w01-fri']!.check = 'Changed by the test.';
		expect(generateWith(changed).find((s) => s.id === 'evo5-w01-fri')).toMatchObject({ check: 'Changed by the test.' });
	});

	it('covers every one of weeks 1-13 (positive control)', () => {
		const weeks = new Set(Object.keys(texts()).map((id) => Number(id.slice(6, 8))));
		expect([...weeks].toSorted((a, b) => a - b)).toEqual(Array.from({ length: 13 }, (_, i) => i + 1));
	});

	it('the fix-free plan used below still generates, and differs from the real one (positive control: the fixes are what was removed)', () => {
		expect(source).toContain('"fix"');
		expect(JSON.stringify(unfixed())).not.toContain('"fix"');
		expect(generateWith(unfixed())).not.toEqual(generateWith(texts()));
	});

	it('puts before lines first and after lines last, in order (rules out the go/no-go conditions landing under the work)', () => {
		const plan = generateWith(unfixed());
		for (const [id, { blocks = {} }] of Object.entries(texts())) {
			for (const [name, { before = [], after = [] }] of Object.entries(blocks)) {
				const all = plan.find((s) => s.id === id)!.blocks.find((b) => b.name === name)!.prescriptions.map((p) => (p.kind === 'freeText' ? unexplained(p.text) : p.kind));
				expect(all.slice(0, before.length), `${id}, ${name}`).toEqual(before);
				expect(all.slice(all.length - after.length), `${id}, ${name}`).toEqual(after);
			}
		}
	});

	it('puts every more and rewrite text behind More under its label, and drops the note it says to drop (rules out appending to the old text)', () => {
		const plan = generateWith(unfixed());
		for (const [id, { blocks = {} }] of Object.entries(texts())) {
			for (const [name, edit] of Object.entries(blocks)) {
				const found = plan.find((s) => s.id === id)!.blocks.find((b) => b.name === name)!;
				const shown = new Map((found.detail ?? []).map((d) => [d.label, unexplained(d.text)]));
				for (const [label, text] of Object.entries({ ...edit.more, ...edit.rewrite })) expect(shown.get(label), `${id}, ${name}, ${label}`).toBe(text);
				if (edit.dropNote) expect(found.notes, `${id}, ${name}`).toBeUndefined();
			}
		}
	});

	it('reword changes the approved part and keeps the rest of the line (rules out replacing the whole line, or leaving the old part)', () => {
		const reworded = blocksOf(texts()).filter(([id, name]) => texts()[id]!.blocks![name]!.reword);
		expect(reworded.length).toBeGreaterThanOrEqual(5);
		for (const [id, name] of reworded) {
			const without = unfixed();
			delete without[id]!.blocks![name]!.reword;
			const before = faceOf(without, id, name);
			const pairsFor = (line: string) => Object.entries(texts()[id]!.blocks![name]!.reword!).flatMap(([start, pairs]) => (line.startsWith(start) ? pairs : []));
			const expected = before.map((line) => pairsFor(line).reduce((out, [from, to]) => out.replace(from, () => to), line));
			expect(expected, `${id}, ${name}`).not.toEqual(before);
			expect(faceOf(unfixed(), id, name), `${id}, ${name}`).toEqual(expected);
		}
	});

	it('puts every before, after, replace and extend text in its block, and check on its session, first-use meanings aside (rules out trimmed or reworded text)', () => {
		const plan = generateWith(unfixed());
		for (const [id, text] of Object.entries(texts())) {
			const found = plan.find((s) => s.id === id);
			expect(found?.check, id).toBe(text.check);
			for (const [name, edit] of Object.entries(text.blocks ?? {})) {
				const lines = found?.blocks.find((b) => b.name === name)?.prescriptions.flatMap((p) => (p.kind === 'freeText' ? [unexplained(p.text)] : [])) ?? [];
				for (const line of [...(edit.before ?? []), ...(edit.after ?? []), ...Object.values(edit.replace ?? {})]) expect(lines, `${id}, ${name}`).toContain(line);
				for (const tail of Object.values(edit.extend ?? {})) expect(lines.filter((l) => l.endsWith(` ${tail}`)), `${id}, ${name}`).toHaveLength(1);
			}
		}
	});

	it('opens the Wed Dec 2 4 x 4 block with the symptom check, warm-up next (rules out a check appended after the work)', () => {
		const lines = session('evo5-w01-wed').blocks[0];
		expect(lines?.name).toBe('4 x 4 min');
		// why: Seiler's r1 fix splits the check into four face lines; the warm-up follows the last of them, and the work follows the warm-up
		const said = spoken('evo5-w01-wed', '4 x 4 min');
		expect(lines?.prescriptions[0]).toEqual({ kind: 'freeText', text: said[0] });
		expect(said[0]).toBe('First yes decides. Fever in the last 24 h, chest symptoms, or worse than Tuesday: rest, no run.');
		expect(said.slice(1, 4)).toEqual([
			expect.stringMatching(/^Other symptom today/),
			expect.stringMatching(/^Heavy legs, no symptoms/),
			expect.stringMatching(/^Symptoms come back during the reps/)
		]);
		expect(said[4]).toMatch(/^Warmup, 10 min/);
		expect(said.findIndex((l) => l.startsWith('4 x 4 min at RPE 7'))).toBe(5);
	});
});

describe('a name that matches nothing fails generation', () => {
	it.each(Object.keys(texts()))('session %s misspelled (rules out skipping an unknown session)', (id) => {
		const changed = texts();
		renamed(changed, id);
		expect(() => generateWith(changed)).toThrow(`${id} typo`);
	});

	it('a session that only has a check line, and a rest day (rules out checking only entries with blocks)', () => {
		for (const id of ['evo5-w99-mon', 'evo5-w01-mon']) expect(() => generateWith({ ...texts(), [id]: { check: 'Still unwell: rest.' } }), id).toThrow(id);
	});

	it.each(blocksOf(texts()))('%s block %s misspelled (rules out applying only the blocks that match)', (id, name) => {
		const changed = texts();
		renamed(changed[id]!.blocks!, name);
		expect(() => generateWith(changed)).toThrow(`${name} typo`);
	});

	it('the line names are read from the real file (positive control: replace, extend, swap, reword and rewrite all appear)', () => {
		expect(new Set(lineNames.map(([, , kind]) => kind))).toEqual(new Set(['replace', 'extend', 'swap', 'reword', 'rewrite']));
	});

	it.each(lineNames.filter(([, , kind]) => kind === 'reword'))('%s, %s, %s "%s" whose part is not in the line (rules out a reword that quietly keeps the old line)', (id, name, _kind, line) => {
		const changed = texts();
		changed[id]!.blocks![name]!.reword![line]![0]![0] = 'words the coaches never wrote';
		expect(() => generateWith(changed)).toThrow('words the coaches never wrote');
	});

	it.each(lineNames)('%s, %s, %s "%s" misspelled (rules out an edit that quietly does nothing)', (id, name, kind, line) => {
		const changed = texts();
		renamed(changed[id]!.blocks![name]![kind]!, line);
		expect(() => generateWith(changed)).toThrow();
	});

	it.each(lineNames.filter(([, , kind]) => kind === 'swap'))('%s, %s, %s "%s" whose old words are not there (rules out String.replace finding nothing)', (id, name, _kind, label) => {
		const changed = texts();
		changed[id]!.blocks![name]!.swap![label]![0]![0] = 'words the coaches never wrote';
		expect(() => generateWith(changed)).toThrow('words the coaches never wrote');
	});

	it("Saturday's Scaling line misspelled, which replaces the signed Scaling wording (rules out adding the typo as a new line and keeping the old wording)", () => {
		const changed = texts();
		const kinds = Object.values(changed['evo5-w01-sat']!.blocks!['Long run']!).filter((kind): kind is Record<string, string> => typeof kind === 'object' && 'Scaling' in kind);
		expect(kinds).toHaveLength(1);
		renamed(kinds[0]!, 'Scaling');
		expect(() => generateWith(changed)).toThrow('Scaling typo');
	});

	it('an unknown key beside check and blocks, such as a misspelled check (rules out a loose schema that drops it)', () => {
		const changed = texts() as Record<string, Record<string, unknown>>;
		renamed(changed['evo5-w01-wed']!, 'check');
		expect(() => generateWith(changed as Texts)).toThrow();
	});
});

describe('the go/no-go line in week 1', () => {
	it('is the exact coach wording on Dec 2 and Dec 4 and absent on Dec 1, 3 and 5 (rules out a default line, or one on every session)', () => {
		const plan = PlanWeek.parse(JSON.parse(readFileSync('plan/week-01.json', 'utf8')));
		expect(plan.map((s) => [s.date, s.check])).toEqual([
			['2026-12-01', undefined],
			[
				'2026-12-02',
				'Fever in the last 24 h, chest symptoms or worse than Tuesday: rest. Any other symptom, or Tuesday skipped or cut short because of how you felt: easy run only. In doubt: easy.'
			],
			['2026-12-03', undefined],
			// why: r1 added Glassman's second line under the Friday title
			[
				'2026-12-04',
				'Still unwell: rest, the whole session.\nFelt light? Planned: after time off, CrossFit starts at about half for two weeks. Week 2 has Fran Mon and full deadlift volume Fri. – Glassman'
			],
			['2026-12-05', undefined]
		]);
	});
});
